// Finds the agent chat that made a file, by looking for the file in agent logs around the moment it was written.
// The logs run to many gigabytes. They are in time order, so only the stretch around that moment is read.
import fs from 'node:fs'
import path from 'node:path'
import { LOGS, nameOf } from './who.mjs'

const BEFORE = 45 * 6e4, AFTER = 3 * 6e4
let listed = 0, all = []
function list(logs) {
  if (Date.now() - listed < 15_000 && all.logs === logs) return all
  all = []; all.logs = logs; listed = Date.now()
  for (const l of logs) {
    let names; try { names = fs.readdirSync(l.dir, { recursive: true, withFileTypes: true }) } catch { continue }
    for (const e of names) if (e.isFile() && e.name.endsWith('.jsonl')) { const p = path.join(e.parentPath, e.name); try { const s = fs.statSync(p); all.push({ agent: l.agent, p, size: s.size, from: s.birthtimeMs, to: s.mtimeMs }) } catch {} }
  }
  return all
}

// A chat's own folder is a strong hint when it has a name of its own, such as one scratch folder per chat.
const heads = new Map()
function headOf(p) { let h = heads.get(p); if (!h) { const b = Buffer.alloc(65536), fd = fs.openSync(p, 'r'); let n; try { n = fs.readSync(fd, b, 0, b.length, 0) } finally { fs.closeSync(fd) } const c = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(b.toString('utf8', 0, n)); heads.set(p, h = { cwd: c ? JSON.parse(`"${c[1]}"`) : '' }) } return h }

export async function chatFor({ p, k, t }, logs = LOGS) {
  const cands = list(logs).filter(l => l.from - 36e5 <= t && l.to >= t - 6e4), parts = p.split(path.sep)
  // Folders of generated images are named after their chat, which settles it.
  const own = cands.find(c => parts.some(s => /^[0-9a-f-]{36}$/.test(s) && c.p.includes(s))); let hit = own && { ...own, sure: true }
  if (!hit) {
    const dir = path.dirname(p), base = path.basename(p), name = k === 'frames' ? path.basename(dir) : base
    const keys = [k === 'frames' ? dir : p, path.join(path.basename(dir), base), ...(name.length > 9 && !/^(index|preview|output|image|video|frame|final|cover|thumb|screenshot|poster)\b/i.test(name) ? [name] : [])]
    const hits = []; for (const c of cands) { let cwd = ''; try { cwd = headOf(c.p).cwd } catch {} const m = mentions(c, keys, t), home = path.basename(cwd), here = home.length > 14 && parts.includes(home); if (here) m.full += 3; if (here && m.gap === Infinity) m.gap = Math.max(0, t - c.to) + 1e9; if (m.full) hits.push({ ...c, ...m }) }
    hits.sort((a, b) => b.full - a.full || a.gap - b.gap); hit = hits[0]
  }
  if (!hit) return null
  const info = describe(hit.p); return { agent: hit.agent, session: info.title, id: info.id, cwd: info.cwd, sure: !!hit.sure }
}

const SIZE = 4 << 20, KEEP = 8192, buf = Buffer.alloc(SIZE + KEEP), small = Buffer.alloc(1 << 16), TS = Buffer.from('"timestamp":"')
function stamp(fd, at, size) {   // the first time written at or after this point
  for (let i = 0; i < 60 && at < size; i++) { const n = fs.readSync(fd, small, 0, small.length, at), k = small.subarray(0, n).indexOf(TS); if (k >= 0 && k + 50 < n) { const t = Date.parse(small.toString('latin1', k + 13, small.indexOf(34, k + 13))); if (!Number.isNaN(t)) return t } at += Math.max(64, n - 64) }
  return Infinity
}
const near = (b, i, back) => { const k = back ? b.lastIndexOf(TS, i) : b.indexOf(TS, i); return k < 0 ? NaN : Date.parse(b.toString('latin1', k + 13, k + 37)) }
// How strongly does this log name the file? 3 full path, 2 folder and name, 1 name. Closest in time breaks a tie.
function mentions({ p, size }, keys, t) {
  const best = { full: 0, gap: Infinity }; let fd; try { fd = fs.openSync(p, 'r') } catch { return best }
  try {
    let lo = 0, hi = size; while (hi - lo > 1 << 20) { const m = Math.floor((lo + hi) / 2); stamp(fd, m, size) < t - BEFORE ? lo = m : hi = m }
    let time = NaN
    for (let at = lo, read = 0; at < size && read < 2e8;) {
      const n = fs.readSync(fd, buf, 0, SIZE, at); if (!n) break; const b = buf.subarray(0, n), first = near(b, 0); if (first > t + AFTER) break
      keys.forEach((key, w) => { const full = 3 - w; if (full < best.full) return; for (let i = -1; (i = b.indexOf(key, i + 1)) >= 0;) { let x = near(b, i, true); if (Number.isNaN(x)) x = Number.isNaN(time) ? first : time; const gap = Math.abs(x - t); if (x > t - BEFORE && x < t + AFTER && (full > best.full || gap < best.gap)) { best.full = full; best.gap = gap } } })
      time = near(b, n, true); read += n; if (at + n >= size) break; at += n - KEEP
    }
  } finally { fs.closeSync(fd) }
  return best
}
function describe(file) {
  const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, tail = Buffer.alloc(Math.min(size, 1 << 20)); try { fs.readSync(fd, tail, 0, tail.length, size - tail.length) } finally { fs.closeSync(fd) }
  const { cwd } = headOf(file), id = /([0-9a-f]{8}-[0-9a-f-]{27})\.jsonl$/.exec(file)?.[1] ?? '', m = [...tail.toString().matchAll(/"(?:customTitle|aiTitle)":"((?:[^"\\]|\\.)*)"/g)].at(-1); let title = ''; try { if (m) title = JSON.parse(`"${m[1]}"`) } catch {}
  return { title: title || nameOf(file, cwd), cwd, id }
}
