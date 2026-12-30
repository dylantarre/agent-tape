// The same story the viewer shows, in words: for `tape recap`, and for agents that ask in a chat.
import path from 'node:path'
import { changes, chats, storeOf } from './story.mjs'
import { projects, storeHome } from './store.mjs'
import { compare, rank } from './web/diff.js'
import { hm, when } from './when.mjs'

export const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`
const NAME = { image: 'picture', video: 'video', audio: 'sound', page: 'page', frames: 'frame run' }
const list = l => l.length < 3 ? l.join(' and ') : l.slice(0, -1).join(', ') + ', and ' + l.at(-1)
const more = (l, n, f) => { const o = l.slice(0, n).map(f); if (l.length > n) o.push(`    and ${l.length - n} more`); return o }

export function findProject(name) {
  const all = projects(storeHome()); if (!name) { const cwd = process.cwd(), hit = all.filter(p => cwd === p.root || cwd.startsWith(p.root + path.sep)).sort((a, b) => b.root.length - a.root.length)[0]; return hit ?? null }
  const hit = all.find(p => p.id === name) ?? all.find(p => p.root === path.resolve(name)) ?? all.find(p => p.name.toLowerCase() === String(name).toLowerCase()); if (!hit) throw new Error(all.length ? `Tape has no project called ${name}. It has: ${all.map(p => p.name).join(', ')}.` : 'Tape has not recorded any projects yet. Add one with: tape add <folder>'); return hit
}

export function gather({ since, until, project, library } = {}) {
  const a = since ? when(since) : Date.now() - 864e5, b = until ? when(until, true) : Date.now(), p = project ? findProject(project) : null
  const code = changes({ since: a, until: b, project: p?.id }), assets = library && !p ? library.list({ since: a, until: b }) : []
  const kinds = {}; for (const x of assets) kinds[x.k] = (kinds[x.k] ?? 0) + 1
  const files = code.flatMap(c => c.files.map(f => ({ ...f, project: c.name, id: c.id }))), bits = []; if (files.length) bits.push(plural(files.length, 'file') + ' changed'); for (const k of ['image', 'video', 'audio', 'page', 'frames']) if (kinds[k]) bits.push(plural(kinds[k], NAME[k]))
  const ts = [...code.flatMap(c => c.saves.map(s => s.t)), ...assets.map(x => x.t)]; let first = Infinity, last = 0; for (const t of ts) { if (t < first) first = t; if (t > last) last = t }
  return { a, b, code, assets, kinds, files, short: bits.length ? list(bits.slice(0, 3)) : 'Nothing was recorded in this stretch', headline: bits.length ? list(bits) : 'Nothing was recorded in this stretch', from: ts.length ? first : a, to: ts.length ? last : b, chats: chats(code) }
}

export const worry = files => files.filter(f => f.flags.length && f.mark !== 'good').sort((a, b) => rank(a.flags[0]) - rank(b.flags[0]))
export function recap(g) {
  const o = [`${g.headline[0].toUpperCase() + g.headline.slice(1)}`, `${hm(g.from)} to ${hm(g.to)}`]
  if (g.chats.length) o.push('', 'Chats', ...more(g.chats, 8, c => `  ${c.sure ? '' : 'probably '}${c.agent}${c.session ? `, ${c.session}` : ''}: ${plural(c.files, 'file')}`))
  for (const p of g.code) {
    const add = p.files.reduce((s, f) => s + f.add, 0), del = p.files.reduce((s, f) => s + f.del, 0), fix = p.files.filter(f => f.mark === 'fix'), good = p.files.filter(f => f.mark === 'good').length, flagged = worry(p.files)
    o.push('', `${p.name}: ${plural(p.files.length, 'file')}, ${plural(p.saves.length, 'save')}, +${add} -${del}`, `  Checked by a person: ${good} good, ${fix.length} to fix, ${p.files.length - good - fix.length} not checked yet`)
    if (flagged.length) o.push('  Worth a second look', ...more(flagged, 8, f => `    ${f.p}: ${f.flags.join('; ')}`))
    if (fix.length) o.push('  To fix', ...more(fix, 12, f => `    ${f.p}${f.line ? ':' + f.line : ''}: ${f.note || 'needs another look'}`))
    o.push('  Files', ...more([...p.files].sort((x, y) => y.add + y.del - x.add - x.del), 14, f => `    ${f.p}${f.op === 'delete' ? ' (deleted)' : ''}  +${f.add} -${f.del}`))
  }
  if (g.assets.length) { const m = new Map(); for (const x of g.assets) { const d = path.dirname(x.p), e = m.get(d) ?? { n: {}, t: 0 }; e.n[x.k] = (e.n[x.k] ?? 0) + 1; e.t = Math.max(e.t, x.t); m.set(d, e) } o.push('', 'Pictures, video, sound, and pages', ...more([...m].sort((x, y) => y[1].t - x[1].t), 10, ([d, e]) => `  ${d}: ${list(Object.entries(e.n).map(([k, n]) => plural(n, NAME[k])))}`)) }
  return o.join('\n')
}

// What the person marked to fix and has not been changed since.
export function fixes({ project, since } = {}) {
  const g = gather({ project, since: since ?? '30d' }), l = g.files.filter(f => f.mark === 'fix'), done = g.files.filter(f => f.mark === 'changed since' && f.p)
  if (!l.length && !done.length) return 'No fixes are waiting. Nothing is marked to fix in Tape' + (project ? ` for ${project}` : '') + '.'
  const o = []; for (const p of g.code) { const mine = p.files.filter(f => f.mark === 'fix'); if (mine.length) o.push(`${p.name} (${p.root})`, ...mine.map(f => `- ${f.p}${f.line ? ':' + f.line : ''}: ${f.note || (f.flags.length ? 'please check this: ' + f.flags.join('; ').toLowerCase() : 'this change needs another look')}`), '') }
  if (done.length) o.push(`Changed since they were marked, and waiting to be checked again: ${done.map(f => f.p).join(', ')}`)
  return o.join('\n').trim()
}

// How one file changed over a stretch, as plain + and - lines.
export function changed({ project, file, since, until }) {
  const p = findProject(project); if (!p) throw new Error('Which project? Give its name or folder.'); const s = storeOf(p), f = path.isAbsolute(file) ? path.relative(p.root, file) : file, a = since ? when(since) : Date.now() - 864e5, b = until ? when(until, true) : Infinity
  const all = s.entries.filter(e => e.p === f && (e.op === 'save' || e.op === 'delete')); if (!all.length) throw new Error(`Tape has no saves of ${f} in ${p.name}.`)
  const inside = all.filter(e => e.src !== 'start' && e.t >= a && e.t <= b); if (!inside.length) return `${f} did not change in this stretch. Its last save was ${hm(all.at(-1).t)}.`
  const before = all[all.indexOf(inside[0]) - 1], after = inside.at(-1), read = e => !e || e.op === 'delete' ? '' : s.get(e.h).toString(), d = compare(read(before), read(after)); if (d.bin) return `${f} is not a text file.`
  const o = [`${f}: ${plural(inside.length, 'save')} from ${hm(inside[0].t)} to ${hm(after.t)}, +${d.add} -${d.del}`, ...inside.slice(-12).map(e => `  ${e.i}  ${hm(e.t)}  ${!e.who ? 'not known who' : e.who.unsure ? `one of ${e.who.n} agents` : `${e.who.sure ? '' : 'probably '}${e.who.agent}${e.who.session ? ', ' + e.who.session : ''}`}`), '']
  let last = -9; for (const h of d.hunks) { const i0 = Math.max(0, last + 1, h[0] - 3), i1 = Math.min(d.rows.length - 1, h[1] + 3); if (i0 > last + 1) o.push(`@@ line ${d.rows[i0].n ?? d.rows[i0].o ?? ''}`); for (let i = i0; i <= i1; i++) { const r = d.rows[i]; o.push((r.t === 1 ? '+' : r.t === 2 ? '-' : ' ') + r.x) } last = i1; if (o.length > 500) { o.push('The rest is not shown. Open it in Tape to see everything.'); break } }
  return o.join('\n')
}
export function fileAt({ project, file, at }) {
  const p = findProject(project); if (!p) throw new Error('Which project? Give its name or folder.'); const s = storeOf(p), f = path.isAbsolute(file) ? path.relative(p.root, file) : file, v = s.byId.get(at) ?? s.versionAt(f, when(at)); if (!v || v.p !== f) throw new Error(`${f} was not recorded yet at that time.`); if (v.op === 'delete') return { text: '', about: `${f} was deleted at ${hm(v.t)}.` }; return { text: s.get(v.h).toString(), about: `${f} as saved at ${hm(v.t)} (version ${v.i})` }
}
