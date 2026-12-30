// The asset library: an index of every picture, video, sound, and page your agents wrote to
// the folders you choose, with small previews. Originals stay where they are. Previews stay
// here even after an original is replaced or deleted, and Keep makes a real copy.
import fs from 'node:fs'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import crypto from 'node:crypto'
import { EventEmitter } from 'node:events'
import { storeHome, HOME } from './config.mjs'
import { skipByName } from './skip.mjs'

const KINDS = {
  image: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.heic', '.svg'], video: ['.mp4', '.mov', '.webm', '.m4v', '.mkv'],
  audio: ['.mp3', '.wav', '.m4a', '.aac', '.aif', '.aiff', '.ogg', '.flac'], page: ['.html', '.htm', '.pdf'],
}
export const KIND = Object.fromEntries(Object.entries(KINDS).flatMap(([k, l]) => l.map(e => [e, k])))
export const kindOf = f => KIND[path.extname(f).toLowerCase()]
const NOT_HERE = new Set(['node_modules', '.git', '.next', '.nuxt', '.turbo', '.cache', '.venv', 'venv', '__pycache__', '.Trash', '.tape', 'bower_components', 'Pods', 'DerivedData'])
const SEQ = /^(.*?)(\d{3,})(\.[a-z0-9]+)$/i, SEQ_MIN = 24
export const FRAMES = 24
const id = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16)
const wait = ms => new Promise(r => setTimeout(r, ms))

// Width, height, and whether there may be see-through parts, read straight from the start of a picture.
function sizeOf(f) {
  const b = Buffer.alloc(65536), fd = fs.openSync(f, 'r'); let n; try { n = fs.readSync(fd, b, 0, b.length, 0) } finally { fs.closeSync(fd) }
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), clear: b[25] > 3 || b[25] === 3 }
  if (b.readUInt16BE(0) === 0xffd8) {
    for (let i = 2; i + 9 < n;) { if (b[i] !== 0xff) return null; const m = b[i + 1]; if (m === 0xe1 && b.toString('latin1', i + 4, i + 8) === 'Exif') return null; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) }; i += 2 + b.readUInt16BE(i + 2) }
    return null
  }
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 12, 16) === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }
  return null
}

// Starting programs and reading agent logs happens on a second thread, so the viewer never has to wait for it.
let helper, asked = 0; const waiting = new Map()
function side(...msg) {
  if (!helper) {
    helper = new Worker(new URL('./helper.mjs', import.meta.url)); helper.unref()
    helper.on('message', ([n, err, out]) => { const w = waiting.get(n); waiting.delete(n); if (!waiting.size) helper?.unref(); err ? w.no(new Error(err)) : w.ok(out) })
    helper.on('error', e => { helper = null; for (const w of waiting.values()) w.no(e); waiting.clear() })
  }
  return new Promise((ok, no) => { waiting.set(++asked, { ok, no }); helper.ref(); helper.postMessage([asked, ...msg]) })
}
const run = (cmd, args, { timeout = 60_000 } = {}) => side('run', cmd, args, timeout)

export class Library extends EventEmitter {
  constructor(roots = [], home = storeHome()) {
    super(); this.setMaxListeners(0)
    this.dir = path.join(home, 'library'); this.home = home
    for (const d of ['thumbs', 'kept']) fs.mkdirSync(path.join(this.dir, d), { recursive: true })
    this.items = new Map(); this.byPath = new Map(); this.marks = new Map(); this.queue = []; this.jobs = new Map(); this.running = 0
    this.roots = [...new Set(roots.map(r => { try { return fs.realpathSync(r) } catch { return null } }).filter(Boolean))].sort((a, b) => a.length - b.length)
      .filter((r, i, all) => !all.slice(0, i).some(o => r.startsWith(o + path.sep)))
    for (const l of this.#lines('index.jsonl')) this.#set(l)
    for (const l of this.#lines('marks.jsonl')) this.#mark(l)
  }

  #lines(f) { let s; try { s = fs.readFileSync(path.join(this.dir, f), 'utf8') } catch { return [] } return s.split('\n').flatMap(l => { try { return l ? [JSON.parse(l)] : [] } catch { return [] } }) }
  #write(f, list) { if (list.length) fs.appendFileSync(path.join(this.dir, f), list.map(x => JSON.stringify(x) + '\n').join('')) }
  #set(x) { const it = { ...this.items.get(x.i), ...x }; this.items.set(x.i, it); if (it.gone) { if (this.byPath.get(it.p) === it.i) this.byPath.delete(it.p) } else this.byPath.set(it.p, it.i); return it }
  #inDir(d) { const l = []; for (const [p, i] of this.byPath) if (p.startsWith(d) && p.lastIndexOf(path.sep) === d.length) l.push(i); return l }
  #mark(m) { const o = { ...this.marks.get(m.i), ...m }; this.marks.set(m.i, o); return o }
  save(list) { if (!list.length) return; this.#write('index.jsonl', list); const full = list.map(x => this.#set(x)); this.emit('items', full) }

  // --- finding things -------------------------------------------------------

  // One folder's files, with a long numbered run (render frames) folded into a single item.
  #folder(dir, names) {
    const out = [], groups = new Map()
    for (const f of names) {
      if (!kindOf(f) || skipByName(f)) continue
      const m = kindOf(f) === 'image' && SEQ.exec(f)
      if (m) { const k = m[1] + '#' + m[3].toLowerCase(); groups.has(k) ? groups.get(k).push(f) : groups.set(k, [f]) } else out.push([f])
    }
    for (const [k, l] of groups) l.length >= SEQ_MIN ? out.push([k, l.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))]) : l.forEach(f => out.push([f]))
    return out.flatMap(([f, seq]) => {
      const p = path.join(dir, f)
      try {
        if (seq) {
          const a = fs.statSync(path.join(dir, seq[0])), b = fs.statSync(path.join(dir, seq.at(-1)))
          return [{ i: id('seq' + p + Math.round(a.mtimeMs)), p, k: 'frames', t: Math.round(Math.max(a.mtimeMs, b.mtimeMs)), s: a.size * seq.length, n: seq.length, a: seq[0], b: seq.at(-1) }]
        }
        const st = fs.lstatSync(p)
        if (!st.isFile() || st.size < 400) return []
        return [{ i: id(`${p}\0${Math.round(st.mtimeMs)}\0${st.size}`), p, k: kindOf(f), t: Math.round(st.mtimeMs), s: st.size }]
      } catch { return [] }
    })
  }

  // New and changed files become new items. An older version at the same path is marked as replaced.
  #merge(dir, found, names) {
    const fresh = [], here = new Set(found.map(x => x.p))
    for (const x of found) {
      const old = this.byPath.get(x.p)
      if (old === x.i) { const o = this.items.get(old); if (x.n && o.n !== x.n) fresh.push(x); continue }
      if (old) fresh.push({ i: old, gone: 'replaced' })
      fresh.push(x)
    }
    if (names) for (const i of this.inDir.get(dir) ?? []) { const o = this.items.get(i); if (!o.gone && !here.has(o.p)) fresh.push({ i, gone: 'deleted' }) }
    return fresh
  }

  async scan() {
    this.scanning = true; this.inDir = new Map()
    for (const o of this.items.values()) if (!o.gone) { const d = path.dirname(o.p); this.inDir.has(d) ? this.inDir.get(d).push(o.i) : this.inDir.set(d, [o.i]) }
    let batch = [], n = performance.now()
    const seen = new Set()
    for (const root of this.roots) {
      const stack = [root]
      while (stack.length) {
        const d = stack.pop(); let list
        try { list = await fs.promises.readdir(d, { withFileTypes: true }) } catch { continue }
        seen.add(d); const names = []
        for (const e of list) { if (e.isDirectory()) { if (!NOT_HERE.has(e.name) && !(e.name.startsWith('.') && d !== root)) { const p = path.join(d, e.name); if (p !== this.home) stack.push(p) } } else if (e.isFile()) names.push(e.name) }
        if (names.length || this.inDir.has(d)) batch.push(...this.#merge(d, this.#folder(d, names), names))
        if (batch.length > 400) { this.save(batch); batch = [] }
        if (performance.now() - n > 12) { await wait(4); n = performance.now() }
      }
    }
    for (const [d, ids] of this.inDir) if (!seen.has(d) && this.roots.some(r => (d + path.sep).startsWith(r + path.sep)) && !fs.existsSync(d)) for (const i of ids) batch.push({ i, gone: 'deleted' })
    this.save(batch); this.scanning = false; this.emit('scanned')
    // While nothing else is asked for, prepare previews of the last few days, newest first, one at a time.
    const recent = Date.now() - 3 * 864e5; this.idle = [...this.items.values()].filter(x => x.t > recent && !x.gone && (x.k !== 'page' || /\.pdf$/i.test(x.p))).sort((a, b) => a.t - b.t).map(x => x.i); if (this.watchers) this.#pump()
  }

  watch() {
    const dirty = new Map()
    this.watchers = this.roots.map(r => fs.watch(r, { recursive: true }, (_, f) => {
      if (!f) return
      const p = path.join(r, f)
      if (!kindOf(f) || f.split(path.sep).some(x => NOT_HERE.has(x)) || p.startsWith(this.home + path.sep)) return
      dirty.set(path.dirname(p), Date.now())
    }))
    for (const w of this.watchers) w.on('error', () => {})
    // A render keeps growing while it is written, so wait until a folder has been quiet for a moment.
    this.timer = setInterval(() => {
      for (const [d, t] of dirty) if (Date.now() - t > 1200) {
        dirty.delete(d)
        let names = []; try { names = fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name) } catch {}
        this.inDir ??= new Map(); this.inDir.set(d, this.#inDir(d)); const fresh = this.#merge(d, this.#folder(d, names), names); this.save(fresh)
        // Make previews right away, so there is something to see even if the file is deleted a minute later.
        for (const x of fresh) if (x.p && !x.gone) this.thumb(x.i, false).catch(() => {})
      }
    }, 600)
  }
  close() { this.watchers?.forEach(w => w.close()); clearInterval(this.timer); this.queue = []; this.idle = [] }

  // --- previews -------------------------------------------------------------

  source(it) {
    if (it.k === 'frames') return path.join(path.dirname(it.p), it.a)
    if (!it.gone && fs.existsSync(it.p)) return it.p
    const m = this.marks.get(it.i); if (m?.copy) { const c = path.join(this.dir, 'kept', m.copy); if (fs.existsSync(c)) return c }
    return null
  }
  preview(i) { const b = path.join(this.dir, 'thumbs', i.slice(0, 2), i); for (const e of ['.jpg', '.png']) if (fs.existsSync(b + e)) return b + e; return null }

  // Previews are made when something asks to see them. The latest request goes first.
  thumb(i, front = true) {
    const have = this.preview(i); if (have) return Promise.resolve(have)
    const old = this.jobs.get(i); if (old) { if (front) { old.later = false; const q = this.queue.indexOf(old); if (q > 0) { this.queue.splice(q, 1); this.queue.unshift(old) } } return old.done }
    const job = { i }; job.done = new Promise((ok, no) => { job.ok = ok; job.no = no }); job.done.catch(() => {})
    this.jobs.set(i, job); front ? this.queue.unshift(job) : (job.later = true, this.queue.push(job)); this.#pump(); return job.done
  }
  #pump() {
    while (this.running < 4) {
      if (!this.queue.length) { if (this.running) return; for (let i; this.queue.length < 16 && (i = this.idle?.pop());) if (!this.preview(i) && !this.jobs.has(i)) this.#later(i); if (!this.queue.length) return }
      const later = this.queue[0].later; if (later && this.running) return
      const jobs = [this.queue.shift()]; if (this.#plain(jobs[0].i)) for (let k = 0; k < this.queue.length && k < 60 && jobs.length < 16;) { const q = this.queue[k]; if (!!q.later === !!later && this.#plain(q.i)) { jobs.push(q); this.queue.splice(k, 1) } else k++ }
      this.running++
      const each = l => Promise.all(l.map(j => this.#make(j.i).then(j.ok, j.no))), all = jobs.length > 1 ? this.#batch(jobs).then(each) : each(jobs)
      all.finally(() => { this.running--; for (const j of jobs) this.jobs.delete(j.i); this.#pump() })
    }
  }
  // The viewer says what is on screen and what comes next. That moves to the front, in order.
  warm(ids) {
    const front = []; for (const i of ids.slice(0, 400)) { if (!this.items.has(i) || this.preview(i)) continue; let j = this.jobs.get(i); if (!j) { this.#later(i); j = this.queue.pop() } else { const k = this.queue.indexOf(j); if (k < 0) continue; this.queue.splice(k, 1) } j.later = false; front.push(j) }
    this.queue.unshift(...front); this.#pump()
  }
  #later(i) { const job = { i, later: true }; job.done = new Promise((ok, no) => { job.ok = ok; job.no = no }); job.done.catch(() => {}); this.jobs.set(i, job); this.queue.push(job) }
  #plain(i) { const it = this.items.get(i); return it?.k === 'image' && /\.(png|jpe?g|webp)$/i.test(it.p) }

  // Many pictures go through one ffmpeg, which is several times quicker than starting it for each. Returns the ones left over.
  async #batch(jobs) {
    const left = [], go = [], args = [], out = []
    for (const j of jobs) {
      const it = this.items.get(j.i), src = this.source(it); let z = null; try { z = src && sizeOf(src) } catch {}
      if (!z?.w || !z.h) { left.push(j); continue }
      const base = path.join(this.dir, 'thumbs', j.i.slice(0, 2), j.i), ext = z.clear ? '.png' : '.jpg'; fs.mkdirSync(path.dirname(base), { recursive: true })
      out.push('-map', `${go.length}:v:0`, '-frames:v', '1', '-vf', "scale='min(640,iw)':'min(640,ih)':force_original_aspect_ratio=decrease", '-q:v', '4', `${base}.${process.pid}${ext}`)
      args.push('-i', src); go.push({ j, z, tmp: `${base}.${process.pid}${ext}`, to: base + ext })
    }
    if (!go.length) return left
    try {
      await run('ffmpeg', ['-v', 'error', '-y', '-nostdin', ...args, ...out], { timeout: 60_000 }); const meta = []
      for (const g of go) { fs.renameSync(g.tmp, g.to); meta.push({ i: g.j.i, w: g.z.w, h: g.z.h }); g.j.ok(g.to) } this.save(meta); return left
    } catch { for (const g of go) fs.rmSync(g.tmp, { force: true }); return [...left, ...go.map(g => g.j).filter(j => !this.preview(j.i))] }
  }

  async #make(i) {
    const it = this.items.get(i); if (!it) throw new Error('No such item.')
    const src = this.source(it); if (!src) throw new Error('The original is gone and no preview was made in time.')
    const base = path.join(this.dir, 'thumbs', i.slice(0, 2), i), tmp = base + '.' + process.pid, meta = {}
    fs.mkdirSync(path.dirname(base), { recursive: true })
    const ff = (...a) => run('ffmpeg', ['-v', 'error', '-y', '-nostdin', ...a], { timeout: 90_000 })
    let ext = '.jpg'
    try {
      if (it.k === 'page') {
        if (!/\.pdf$/i.test(src) || process.platform !== 'darwin') throw new Error('Pages are shown live.')
        ext = '.png'; await run('sips', ['-s', 'format', 'png', '-Z', '640', src, '--out', tmp + ext])
      } else if (it.k === 'audio') {
        ext = '.png'; meta.d = +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src])) || 0
        await ff('-i', src, '-filter_complex', 'aformat=channel_layouts=mono,showwavespic=s=1920x240:colors=#8f9299:scale=sqrt', '-frames:v', '1', tmp + ext)
      } else {
        const pr = JSON.parse(await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,pix_fmt:stream_side_data=rotation:format=duration', '-of', 'json', src]).catch(e => { if (/\.(svg|heic)$/i.test(src)) return '{}'; throw e }))
        const v = pr.streams?.[0] ?? {}, turned = Math.abs(v.side_data_list?.[0]?.rotation ?? 0) % 180 === 90
        meta.w = turned ? v.height : v.width; meta.h = turned ? v.width : v.height
        if (it.k === 'video') {
          meta.d = +pr.format?.duration || 0
          const h = 180, w = Math.max(2, Math.round(h * (meta.w / meta.h || 1.78) / 2) * 2), args = [], f = []
          for (let n = 0; n < FRAMES; n++) { args.push('-threads', '1', '-skip_frame', 'nokey', '-noaccurate_seek', '-ss', String(Math.max(0, meta.d * (n + .5) / FRAMES)), '-i', src); f.push(`[${n}:v:0]trim=end_frame=1,scale=${w}:${h},setsar=1,format=yuv420p[v${n}]`) }
          // Long videos jump between keyframes, which is quick. Short ones are read straight through.
          try { if (meta.d < 25) throw 0; await ff(...args, '-filter_complex', f.join(';') + ';' + Array.from({ length: FRAMES }, (_, n) => `[v${n}]`).join('') + `hstack=${FRAMES}`, '-frames:v', '1', '-q:v', '4', tmp + ext) }
          catch { await ff('-i', src, '-vf', `fps=${FRAMES / Math.max(.1, meta.d)}:round=up,scale=${w}:${h},setsar=1,tile=${FRAMES}x1`, '-frames:v', '1', '-q:v', '4', tmp + ext) }
          meta.f = FRAMES
        } else if (it.k === 'frames') {
          const m = SEQ.exec(it.a), dir = path.dirname(it.p), all = fs.readdirSync(dir).filter(f => { const x = SEQ.exec(f); return x && x[1] === m[1] && x[3].toLowerCase() === m[3].toLowerCase() }).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
          const h = 180, w = Math.max(2, Math.round(h * (meta.w / meta.h || 1.78) / 2) * 2), args = [], f = []
          for (let n = 0; n < FRAMES; n++) { args.push('-i', path.join(dir, all[Math.min(all.length - 1, Math.floor((n + .5) / FRAMES * all.length))])); f.push(`[${n}:v:0]scale=${w}:${h},setsar=1,format=yuv420p[v${n}]`) }
          await ff(...args, '-filter_complex', f.join(';') + ';' + Array.from({ length: FRAMES }, (_, n) => `[v${n}]`).join('') + `hstack=${FRAMES}`, '-frames:v', '1', '-q:v', '4', tmp + ext); meta.f = FRAMES
        } else if (/\.svg$/i.test(src)) return src
        else if (/\.heic$/i.test(src) && process.platform === 'darwin') await run('sips', ['-s', 'format', 'jpeg', '-Z', '640', src, '--out', tmp + ext])
        else { if (/a|pal8/.test((v.pix_fmt ?? '').replace('gray', 'gry'))) ext = '.png'; await ff('-i', src, '-frames:v', '1', '-vf', "scale='min(640,iw)':'min(640,ih)':force_original_aspect_ratio=decrease", '-q:v', '4', tmp + ext) }
      }
      fs.renameSync(tmp + ext, base + ext)
    } finally { fs.rmSync(tmp + ext, { force: true }) }
    if (Object.keys(meta).length) this.save([{ i, ...meta }])
    return base + ext
  }

  // Browsers can't play ProRes and a few other formats. Those get a smaller copy they can play, made when first opened.
  playable(i, retry) {
    const it = this.items.get(i), src = it && this.source(it), out = path.join(this.dir, 'thumbs', i.slice(0, 2), i + '.play.mp4'); if (!src || !/^(video|audio)$/.test(it.k)) return Promise.reject(new Error('The original is gone.'))
    if (fs.existsSync(out)) return Promise.resolve(out); const old = this.jobs.get(out); if (old) return old
    const make = async () => {
      const codec = it.k === 'video' && /\.(mov|mp4|m4v|webm)$/i.test(src) ? await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', src]) : ''; if (!retry && /^(h264|vp8|vp9|av1)/.test(codec)) return src
    const tmp = out.replace(/mp4$/, process.pid + '.mp4'); fs.mkdirSync(path.dirname(out), { recursive: true })
    await run('ffmpeg', ['-v', 'error', '-y', '-nostdin', '-i', src, '-map', '0:v:0?', '-map', '0:a:0?', '-vf', "scale=-2:'min(720,ih)'", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-g', '12', '-c:a', 'aac', '-movflags', '+faststart', tmp], { timeout: 600_000 })
      .then(() => fs.renameSync(tmp, out)).finally(() => fs.rmSync(tmp, { force: true })); return out
    }
    const job = make().finally(() => this.jobs.delete(out)); this.jobs.set(out, job); return job
  }

  // --- judging -------------------------------------------------------------

  // Keep copies the file into the library. On the same APFS or Btrfs drive the copy shares space with the original.
  mark(i, { m, note } = {}) {
    const it = this.items.get(i); if (!it) throw new Error('No such item.')
    const x = { i, t: Date.now() }
    if (m !== undefined) x.m = ['keep', 'pass'].includes(m) ? m : ''
    if (note !== undefined) x.note = String(note).slice(0, 4000)
    if (x.m === 'keep' && it.k !== 'frames' && !this.marks.get(i)?.copy) {
      const src = this.source(it)
      if (src) { const f = i + path.extname(it.p).toLowerCase(), out = path.join(this.dir, 'kept', f); fs.copyFileSync(src, out + '.new', fs.constants.COPYFILE_FICLONE); fs.renameSync(out + '.new', out); x.copy = f }
    }
    this.#write('marks.jsonl', [x]); const full = this.#mark(x); this.emit('marks', [full]); return full
  }

  list({ since = 0, until = Infinity } = {}) { const l = []; for (const x of this.items.values()) if (x.t >= since && x.t <= until) l.push(x); return l.sort((a, b) => a.t - b.t || (a.p < b.p ? -1 : 1)) }

  find(words, limit = 50) {
    const w = words.toLowerCase().split(/\s+/).filter(Boolean)
    return [...this.items.values()].filter(x => { const s = `${x.p} ${x.k} ${x.who?.agent ?? ''} ${x.who?.session ?? ''} ${this.marks.get(x.i)?.note ?? ''}`.toLowerCase(); return w.every(q => s.includes(q)) }).sort((a, b) => b.t - a.t).slice(0, limit)
  }

  // Which chat made this? See chats.mjs for how it decides.
  async chat(i, logs) {
    const it = this.items.get(i); if (!it) throw new Error('No such item.')
    if (it.who?.session) return it.who
    const who = await side('chat', { p: it.p, k: it.k, t: it.t }, logs); if (who) this.save([{ i, who }]); return who
  }
}

export const tilde = p => p === HOME || p.startsWith(HOME + path.sep) ? '~' + p.slice(HOME.length) : p
