// What happened in a stretch of time, across every project: the changes, how big they were,
// what is worth a second look, and what has been reviewed. The viewer, `tape recap`, and the
// chat tools all tell the same story from here.
import path from 'node:path'
import { Store, projects } from './store.mjs'
import { compare, flags, lines } from './web/diff.js'
import { storeHome, HOME } from './config.mjs'

const tilde = p => p === HOME || p.startsWith(HOME + path.sep) ? '~' + p.slice(HOME.length) : p
const stores = new Map(), sizes = new Map(), nets = new Map()
export function storeOf(p) { let s = stores.get(p.id); if (!s) stores.set(p.id, s = new Store(p.root)); s.sync(); return s }
const read = (s, e) => !e || e.op === 'delete' ? '' : s.get(e.h).toString()

// A quick count of lines added and removed, without working out where.
function size(s, before, e) {
  const k = s.dir + e.i; let d = sizes.get(k); if (d) return d
  const m = new Map(); let add = 0, del = 0
  try { for (const l of lines(read(s, before))) m.set(l, (m.get(l) ?? 0) + 1); for (const l of lines(read(s, e))) { const n = m.get(l); n ? m.set(l, n - 1) : add++ } for (const n of m.values()) del += n } catch {}
  sizes.set(k, d = [add, del]); return d
}

export function changes({ since = 0, until = Infinity, project } = {}) {
  const out = []
  for (const p of projects(storeHome())) {
    if (project && p.id !== project) continue
    let s; try { s = storeOf(p) } catch { continue }
    const last = new Map(), first = new Map(), saves = []
    for (const e of s.entries) {
      const b = last.get(e.p) ?? null; last.set(e.p, e); if (e.src === 'start' || e.t < since || e.t > until) continue
      if (!first.has(e.p)) first.set(e.p, { p: e.p, b, n: 0 }); const f = first.get(e.p); f.n++; f.a = e
      const [add, del] = size(s, b, e); saves.push({ i: e.i, b: b?.i, t: e.t, p: e.p, op: e.op, add, del, who: e.who, src: e.src })
    }
    if (!saves.length) continue
    const files = [...first.values()].map(f => {
      const k = `${s.dir}${f.b?.i ?? ''}>${f.a.i}`; let n = nets.get(k)
      if (!n) { n = { add: 0, del: 0, flags: [], line: 0 }; try { const d = compare(read(s, f.b), read(s, f.a)); if (!d.bin) n = { add: d.add, del: d.del, flags: flags({ p: f.p, gone: f.a.op === 'delete', saves: f.n }, d), line: d.hunks[0] ? d.rows[d.hunks[0][0]].n : 0 } } catch {} nets.set(k, n) }
      const r = s.reviews.get(f.p), mark = !r?.m ? '' : r.v === f.a.i ? r.m : 'changed since'
      return { p: f.p, i: f.a.i, b: f.b?.i, t: f.a.t, saves: f.n, op: f.a.op, ...n, mark, note: r?.v === f.a.i ? r.note || '' : '' }
    })
    out.push({ id: p.id, name: p.name, root: tilde(p.root), recording: p.recording, saves, files })
  }
  return out
}

export function chats(list) {
  const m = new Map(); for (const p of list) for (const s of p.saves) { const w = s.who; if (!w || w.unsure) continue; const k = w.agent + '\0' + w.session, c = m.get(k) ?? { agent: w.agent, session: w.session, sure: false, files: new Set(), from: s.t, to: s.t }; c.sure ||= w.sure; c.files.add(p.name + '/' + s.p); c.from = Math.min(c.from, s.t); c.to = Math.max(c.to, s.t); m.set(k, c) }
  return [...m.values()].map(c => ({ ...c, files: c.files.size })).sort((a, b) => b.to - a.to)
}
