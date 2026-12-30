import fs from 'node:fs'
import path from 'node:path'
import { Store, MAX_FILE, MIN_FREE, recorderPid, held } from './store.mjs'
import { keep, walk, holdsKey } from './skip.mjs'
import { Who } from './who.mjs'

const SETTLE = 20, SWEEP = 60_000

export class Recorder {
  constructor(root, { log = () => {}, who = true } = {}) {
    this.store = new Store(root, { create: true }); this.root = this.store.root; this.log = log
    this.dirty = new Set(); this.pending = []; this.seen = new Map(); this.left = new Set(); this.busy = Promise.resolve()
    this.who = who ? new Who(this.root) : null
  }

  async start() {
    this.#lock()
    const first = !this.store.entries.length
    this.store.append({ op: 'on' })
    this.watcher = fs.watch(this.root, { recursive: true }, (_, f) => f ? this.#mark(path.join(this.root, f)) : this.#queue(() => this.sweep('sweep')))
    this.watcher.on('error', e => this.#fail(e))
    this.who?.watch()
    await this.#queue(() => this.sweep(first ? 'start' : 'while-off'))
    this.timers = [setInterval(() => this.#queue(() => this.sweep('sweep')), SWEEP), setInterval(() => this.name(), 2000)]
    return this
  }

  async stop() {
    this.watcher?.close(); this.timers?.forEach(clearInterval); clearTimeout(this.timer)
    await this.#queue(() => this.flush()); this.name(true)
    this.who?.close()
    if (!this.dead) this.store.append({ op: 'off' })
    fs.rmSync(this.lock, { force: true }); held.delete(this.store.dir)
  }

  // One recorder per project. A lock left by a recorder that died is taken over.
  #lock() {
    const lock = path.join(this.store.dir, 'recorder.pid'), pid = recorderPid(this.store.dir)
    if (pid) throw new Error(`Already recording this project (process ${pid}).`)
    fs.rmSync(lock, { force: true })
    fs.writeFileSync(lock, String(process.pid), { flag: 'wx' })
    held.add(this.store.dir); this.lock = lock
  }

  #fail(e) { if (this.dead) return; this.dead = e; this.watcher?.close(); this.timers?.forEach(clearInterval); this.log({ stopped: e.message }); this.onfail?.(e) }
  // One job at a time. A failed write (drive unplugged, disk full) stops the recorder out loud.
  #queue(fn) { return this.busy = this.busy.then(() => this.dead ? null : fn()).catch(e => this.#fail(e)) }

  #mark(p) {
    this.dirty.add(p)
    this.timer ??= setTimeout(() => { this.timer = null; this.#queue(() => this.flush()) }, SETTLE)
  }

  async flush() {
    const list = [...this.dirty]; this.dirty.clear()
    if (!list.length) return
    this.store.sync()
    for (const p of await keep(this.root, list.filter(p => p !== this.root))) {
      let st = null; try { st = fs.lstatSync(p) } catch {}
      if (st?.isDirectory()) { for (const f of await walk(this.root, p)) this.look(f, 'live') }
      else if (st?.isFile()) this.look(p, 'live')
      else this.gone(path.relative(this.root, p), 'live')
    }
  }

  // Compare everything on disk with the last recorded state. Catches anything the live feed missed.
  async sweep(src) {
    if (!fs.existsSync(this.root)) throw new Error('The project folder is gone.')
    if (this.store.free() < MIN_FREE) throw new Error('The recording drive has under 2 GB free, so Tape stopped.')
    this.store.sync()
    const files = await walk(this.root), have = new Set(files.map(f => path.relative(this.root, f)))
    for (const f of files) this.look(f, src)
    for (const [p, e] of this.store.now) if (e.op === 'save' && !have.has(p) && !fs.existsSync(path.join(this.root, p))) this.gone(p, src)
  }

  look(abs, src, tries = 3) {
    const rel = path.relative(this.root, abs)
    let st, buf
    try {
      st = fs.statSync(abs)
      const sig = `${st.mtimeMs}:${st.size}:${st.mode}:${st.ino}`
      if (this.seen.get(rel) === sig && this.store.now.get(rel)?.op === 'save') return
      if (st.size > MAX_FILE) {
        this.#leftOut('too-big', rel, st.size); return
      }
      buf = fs.readFileSync(abs)
      const after = fs.statSync(abs)
      if ((after.mtimeMs !== st.mtimeMs || after.size !== buf.length) && tries) return this.look(abs, src, tries - 1)
      this.seen.set(rel, sig)
    } catch (e) { if (['ENOENT', 'EACCES', 'EPERM'].includes(e.code)) return; throw e }
    if (holdsKey(buf)) { this.#leftOut('secret', rel, buf.length); return }
    const last = this.store.now.get(rel), h = this.store.put(buf), m = st.mode & 0o777
    if (last?.op === 'save' && last.h === h && last.m === m) return
    this.#add({ op: 'save', p: rel, h, s: buf.length, m, src })
  }

  // Files Tape can't protect are listed, so nobody assumes they are covered.
  #leftOut(op, rel, s) {
    if (this.left.has(rel)) return
    this.left.add(rel)
    if (!this.store.notes.some(n => n.op === op && n.p === rel)) this.store.append({ op, p: rel, s })
    this.log({ left: rel, why: op })
  }

  gone(rel, src) {
    const under = rel + path.sep
    for (const [p, e] of this.store.now) if (e.op === 'save' && (p === rel || p.startsWith(under))) { this.seen.delete(p); this.#add({ op: 'delete', p, src }) }
  }

  #add(e) {
    const [x] = this.store.append(e)
    if (x.src === 'live') this.pending.push(x)
    if (x.src !== 'start') this.log({ entry: x })
  }

  // Agents write their logs a moment after acting, so naming a save happens shortly afterwards.
  name(final = false) {
    if (!this.who || !this.pending.length || this.dead) return
    try {
      this.who.read()
      const now = Date.now(), later = []
      for (const e of this.pending) {
        if (!final && now - e.t < 1500) { later.push(e); continue }
        const w = this.who.match(e.p, e.t)
        if (w && (w.sure || w.tool || now - e.t > 15000 || final)) { this.store.append({ ref: e.i, who: w }); this.log({ named: e, who: w }) }
        else if (now - e.t < 20000 && !final) later.push(e)
      }
      this.pending = later
    } catch (e) { this.#fail(e) }
  }
}
