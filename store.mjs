// Storage: one folder per project holding a journal (one JSON line per save) and
// every distinct file version once, compressed and named by its SHA-256.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { storeHome } from './config.mjs'
export { storeHome }

export const MAX_FILE = 10 * 1024 * 1024
export const MIN_FREE = 2 * 1024 ** 3
export const sha = buf => crypto.createHash('sha256').update(buf).digest('hex')
const uid = () => Date.now().toString(36) + crypto.randomBytes(3).toString('hex')

// Every project that has been recorded, newest activity first.
export function projects(home = storeHome()) {
  return fs.readdirSync(home, { withFileTypes: true }).flatMap(d => {
    try { const f = path.join(home, d.name), { root } = JSON.parse(fs.readFileSync(path.join(f, 'project.json'), 'utf8')); return [{ id: d.name, root, name: path.basename(root), t: fs.statSync(path.join(f, 'journal.jsonl')).mtimeMs, recording: recorderPid(f) > 0 }] } catch { return [] }
  }).sort((a, b) => b.t - a.t)
}

export const projectId = root => path.basename(root).replace(/[^\w.-]/g, '_') + '-' + sha(root).slice(0, 8)

export class Store {
  constructor(root, { create = false } = {}) {
    try { this.root = fs.realpathSync(root) } catch (e) { if (create || e.code !== 'ENOENT') throw e; this.root = path.resolve(root) }   // a deleted project can still be read
    this.dir = path.join(storeHome(), projectId(this.root))
    this.journal = path.join(this.dir, 'journal.jsonl')
    this.offset = 0
    this.entries = []       // saves and deletes, oldest first
    this.byId = new Map()
    this.now = new Map()    // path -> latest entry
    this.notes = []         // recorder on/off, files too big to keep
    if (create) {
      fs.mkdirSync(path.join(this.dir, 'blobs'), { recursive: true })
      fs.writeFileSync(path.join(this.dir, 'project.json'), JSON.stringify({ root: this.root }) + '\n')
    } else if (!fs.existsSync(this.journal)) throw new Error(`Nothing recorded yet for ${this.root}. Start with: tape record ${root}`)
    this.sync()
  }

  // Read lines added since last time, whoever added them. A half-written last line waits.
  // What you marked good or in need of a fix. Read again whenever another window or tool has written to it.
  get reviews() {
    const f = path.join(this.dir, 'reviews.jsonl'); let m = 0; try { m = fs.statSync(f).mtimeMs } catch {}
    if (!this.seenReviews || m !== this.reviewsAt) { this.seenReviews = new Map(); this.reviewsAt = m; try { for (const l of fs.readFileSync(f, 'utf8').split('\n')) if (l) { try { const r = JSON.parse(l); this.seenReviews.set(r.p, r) } catch {} } } catch {} }
    return this.seenReviews
  }
  review(r) { fs.appendFileSync(path.join(this.dir, 'reviews.jsonl'), JSON.stringify(r) + '\n'); return r }
  sync() {
    let fd
    try { fd = fs.openSync(this.journal, 'r') } catch (e) { if (e.code === 'ENOENT') return []; throw e }
    const fresh = []
    try {
      const size = fs.fstatSync(fd).size
      if (size <= this.offset) return fresh
      const buf = Buffer.alloc(size - this.offset)
      const n = fs.readSync(fd, buf, 0, buf.length, this.offset)
      const end = buf.subarray(0, n).lastIndexOf(10) + 1
      for (const line of buf.toString('utf8', 0, end).split('\n')) {
        if (!line) continue
        let e; try { e = JSON.parse(line) } catch { continue }   // a line cut short by a crash
        this.#apply(e); fresh.push(e)
      }
      this.offset += end
    } finally { fs.closeSync(fd) }
    return fresh
  }

  #apply(e) {
    if (e.ref) { const t = this.byId.get(e.ref); if (t) t.who = e.who; return }
    if (e.op === 'save' || e.op === 'delete') {
      this.entries.push(e); this.byId.set(e.i, e); this.now.set(e.p, e)
    } else this.notes.push(e)
  }

  append(...list) {
    const out = list.map(e => e.ref ? e : { i: uid(), t: Date.now(), ...e })
    // Start on a fresh line if a crash cut the last one short.
    let lead = ''
    try {
      const fd = fs.openSync(this.journal, 'r')
      try { const { size } = fs.fstatSync(fd), b = Buffer.alloc(1); if (size && fs.readSync(fd, b, 0, 1, size - 1) && b[0] !== 10) lead = '\n' } finally { fs.closeSync(fd) }
    } catch (e) { if (e.code !== 'ENOENT') throw e }
    fs.appendFileSync(this.journal, lead + out.map(e => JSON.stringify(e) + '\n').join(''))
    this.sync()
    return out
  }

  blobPath(h) { if (!/^[0-9a-f]{64}$/.test(h)) throw new Error('bad version id'); return path.join(this.dir, 'blobs', h.slice(0, 2), h.slice(2)) }

  put(buf) {
    const h = sha(buf), p = this.blobPath(h)
    if (!fs.existsSync(p)) {
      fs.mkdirSync(path.dirname(p), { recursive: true })
      const tmp = `${p}.${uid()}.tmp`
      fs.writeFileSync(tmp, zlib.zstdCompressSync(buf)); fs.renameSync(tmp, p)
    }
    return h
  }

  // Every read is checked against its fingerprint, so a damaged version is never handed back.
  get(h) {
    const buf = zlib.zstdDecompressSync(fs.readFileSync(this.blobPath(h)))
    if (sha(buf) !== h) throw new Error('This recorded version is damaged and was not used.')
    return buf
  }

  versions(p) { return this.entries.filter(e => e.p === p) }
  at(t) { const m = new Map(); for (const e of this.entries) { if (e.t > t) break; m.set(e.p, e) } return m }
  versionAt(p, t) { let r; for (const e of this.entries) { if (e.t > t) break; if (e.p === p) r = e } return r }
  free() { const s = fs.statfsSync(this.dir); return s.bavail * s.bsize }

  // A path inside the project whose folders are real (no link leads outside).
  resolve(p) {
    const abs = path.resolve(this.root, p)
    if (!abs.startsWith(this.root + path.sep)) throw new Error('That path is outside the project.')
    let up = path.dirname(abs)
    while (!fs.existsSync(up)) up = path.dirname(up)
    const real = fs.realpathSync(up)
    if (real !== this.root && !real.startsWith(this.root + path.sep)) throw new Error('That path leads outside the project through a link.')
    return abs
  }

  // Put one file back. What is there now is recorded first, so a restore can be undone.
  restore(id) {
    this.sync()
    const v = this.byId.get(id)
    if (!v) throw new Error('No such recorded version.')
    if (v.op === 'delete') throw new Error('That moment is when the file was deleted. Pick the version before it.')
    const buf = this.get(v.h), abs = this.resolve(v.p)
    let st = null
    try { st = fs.lstatSync(abs) } catch (e) { if (e.code !== 'ENOENT') throw e }
    if (st && !st.isFile()) throw new Error('Something other than a file is at that path now, so Tape left it alone.')
    let undo = null
    if (st) {
      const cur = fs.readFileSync(abs), last = this.now.get(v.p), h = this.put(cur)
      if (h === v.h) return { path: v.p, unchanged: true }
      undo = last?.h === h ? last.i : this.append({ op: 'save', p: v.p, h, s: cur.length, m: st.mode & 0o777, src: 'before-restore' })[0].i
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    const tmp = `${abs}.tape-${uid()}.tmp`
    try {
      fs.writeFileSync(tmp, buf, { flag: 'wx' }); fs.chmodSync(tmp, v.m ?? 0o644)
      this.append({ op: 'save', p: v.p, h: v.h, s: v.s, m: v.m, src: 'restore', from: v.i })
      fs.renameSync(tmp, abs)
    } finally { fs.rmSync(tmp, { force: true }) }
    return { path: v.p, undo }
  }

  // Undo for a restore that brought back a deleted file: record it, then take it away again.
  remove(p) {
    this.sync()
    const last = this.now.get(p), abs = this.resolve(p)
    if (last?.op !== 'save' || last.src !== 'restore') throw new Error('Tape only removes a file it just put back.')
    if (sha(fs.readFileSync(abs)) !== last.h) throw new Error('The file has changed since then, so Tape left it alone.')
    this.append({ op: 'delete', p, src: 'restore' }); fs.unlinkSync(abs)
    return { path: p }
  }

  // Write the whole project as it was at a moment into a new folder.
  copyTo(dest, t) {
    fs.mkdirSync(dest)          // fails if it already exists: nothing is overwritten
    let n = 0
    for (const [p, e] of this.at(t)) if (e.op === 'save') {
      const out = path.join(dest, p)
      fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, this.get(e.h), { mode: e.m ?? 0o644 }); n++
    }
    return n
  }
}

// The process recording a project, if there is one. After a crash or restart the saved
// number can belong to some other program, so its name is checked too.
export const held = new Set()
export function recorderPid(dir) {
  let pid; try { pid = Number(fs.readFileSync(path.join(dir, 'recorder.pid'), 'utf8')) } catch { return 0 }
  if (!pid) return 0
  if (pid === process.pid) return held.has(dir) ? pid : 0
  try { return /tape/.test(execFileSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' })) ? pid : 0 } catch { return 0 }
}
