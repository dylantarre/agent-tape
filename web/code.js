// Code: every save on the tape, or everything that changed in one pass, file by file.
import { flags, $, el, get, post, icon, btn, seg, who, swatch, hue, lru, compare, thumb, paint, SLOTS, time, clock, plural, num, bytes, dirOf, baseOf, store, toast, copy } from './core.js'

const texts = lru(300), diffs = lru(120), thumbs = lru(6000)
let A, S, tape = null, project = null
let saves = [], versions = new Map(), byId = new Map(), files = [], reviews = new Map(), base = 0
let view = store.get('view', 'review'), pos = -1, pinned = null, scope = 'all', query = '', closed = new Set(), active = null, rows = [], hunk = 0, D = null, shown = null, done = null, token = 0, live = null

export const mode = {
  name: 'code', lead: true,
  init(app) { A = app; S = app.strip },
  async enter(to) { if (to?.project && to.project !== project) { project = to.project; tape = null } if (to) { view = to.save ? 'saves' : 'review'; pinned = null; scope = 'all' } shell(); if (!project && A.projects.length) project = (A.projects.find(p => p.id === store.get('project')) ?? A.projects.find(p => p.recording) ?? A.projects[0]).id; if (project && !tape) await load(); else if (tape) { live ??= A.listen(project); index() } if (!project) nothing(); header(); if (to && tape) { const n = to.save ? saves.findIndex(e => e.i === to.save) : to.file ? files.findIndex(f => f.p === to.file) : -1; if (n >= 0) go(n, 'jump') } },
  leave() { live?.close(); live = null; $('#proj').replaceChildren() }, busy: () => !!pinned,
  range() { if (tape) index(true) },
  now: () => { const n = S.items.length - 1; go(n) }, go, key,
  get items() { return S.items }, get pos() { return pos },
  play(n) { go(n, 'play') }, hold: () => 420,
  labels() { return view === 'saves' ? ['Save', 'saves', 'Latest save'] : ['File', 'files', 'Last file'] },
  readout: () => S.items[pos]?.t ?? (tape ? A.range[0] || tape.entries[0]?.t : null),
  span: () => tape ? [Math.max(A.range[0], tape.entries[0]?.t ?? 0), Math.min(A.range[1], Date.now())] : null,
  resize() { paintTree(); paintCode(); pump() }, legend,
  sharing: async () => { const { arrange, tally } = await import('./overview.js'), [from, to] = A.range, d = await get(`/api/changes?since=${Math.max(0, from)}${to < Infinity ? '&until=' + to : ''}`), code = d.projects.filter(p => p.id === project), { lanes, items } = arrange(code, []); return { code, all: [], lanes, items, a: items[0]?.t, b: items.at(-1)?.t, r: tally(-Infinity, Infinity, { code, all: [] }) } },
}

async function load() {
  live?.close(); store.set('project', project); texts.clear(); diffs.clear(); thumbs.clear(); shown = null; pinned = null; done = null
  const id = project; $('#view').replaceChildren(el('div', 'blank', 'Opening the recording')); const t = await get('/api/tape?project=' + encodeURIComponent(id)); if (id !== project) return
  tape = t; reviews = new Map(t.reviews.map(r => [r.p, r])); index()
  live = A.listen(id)
}
export function incoming(list) {
  if (!tape) return; const atEnd = pos === S.items.length - 1; let fresh = false
  for (const e of list) { if (e.ref) { const x = byId.get(e.ref); if (x) x.who = e.who } else if (e.op === 'save' || e.op === 'delete') { if (!byId.has(e.i)) { tape.entries.push(e); fresh = true } } else { tape.notes.push(e); if (e.op === 'on') tape.recording = true; if (e.op === 'off') tape.recording = false; header() } }
  if (fresh || list.some(e => e.ref)) index(true, atEnd)
}

function index(keepPlace, follow) {
  const [from, to] = A.range, held = S.items[pos]; saves = []; versions = new Map(); byId = new Map(); base = -1
  tape.entries.forEach((e, k) => { e.k = k; byId.set(e.i, e); let v = versions.get(e.p); if (!v) versions.set(e.p, v = []); e.v = v.length; v.push(e); if (e.src !== 'start' && e.t >= from && e.t <= to) saves.push(e); else if (e.t < from || e.src === 'start') base = k })
  files = []
  for (const [p, v] of versions) {
    const inside = v.filter(e => e.src !== 'start' && e.t >= from && e.t <= to); if (!inside.length) continue
    const after = inside.at(-1), before = v[inside[0].v - 1] ?? null
    files.push({ i: 'net' + (before?.i ?? '') + after.i, p, before, after, t: after.t, saves: inside })
  }
  files.sort((a, b) => a.t - b.t)
  const list = view === 'saves' ? saves : files
  S.use({ draw, run, mark, tip, go: (n, how) => go(n, how), width: () => 1, lead: view === 'saves', base: view === 'saves' ? 26 : 64 })
  let n = follow || !keepPlace ? list.length - 1 : list.findIndex(x => held && (x.i === held.i || (view === 'review' && x.p === held.p)))
  if (!keepPlace && view === 'review') { n = list.findIndex(f => !status(f)); if (n < 0) n = list.length - 1 }
  if (n < 0) n = list.length - 1
  S.set(list, n, mode.span()); shown = keepPlace ? shown : null; legend(); go(n, 'jump')
}

function header() {
  const bad = new Map(); for (const n of tape?.notes ?? []) if (n.op === 'too-big' || n.op === 'secret') bad.set(n.p, n)
  const u = $('#unprot'); u.hidden = !bad.size; u.textContent = plural(bad.size, 'file') + ' not protected'
  $('#pop ul').replaceChildren(...[...bad.values()].map(n => { const li = el('li'); li.append(el('b', '', n.p), el('span', '', n.op === 'secret' ? 'Skipped because it holds a password or key' : 'Too big to record, ' + bytes(n.s))); return li }))
  A.live(!!tape?.recording, tape ? (tape.recording ? 'Recording' : 'Not recording') : '')
  const pick = el('select', 'pick'); pick.setAttribute('aria-label', 'Project'); for (const p of A.projects) { const o = el('option', '', p.name); o.value = p.id; o.selected = p.id === project; pick.append(o) }
  pick.onchange = async () => { project = pick.value; tape = null; A.stop(); await load(); header() }; $('#proj').replaceChildren(...(A.projects.length ? [pick] : []))
}
function shell() {
  const a = $('aside'), f = el('div', 'find'), q = el('input'); q.id = 'q'; q.type = 'text'; q.placeholder = 'Find a file'; q.setAttribute('aria-label', 'Find a file'); q.autocomplete = 'off'; q.spellcheck = false; q.value = query
  q.oninput = () => { query = q.value.trim(); $('#tree').scrollTop = 0; tree(false) }; f.append(q, el('kbd', '', '/'))
  const sw = el('div'); sw.id = 'viewsw'; const sc = el('div'); sc.id = 'scope'; const t = el('div'), i = el('div'); t.id = 'tree'; i.id = 'treeIn'; t.tabIndex = 0; t.setAttribute('role', 'tree'); t.setAttribute('aria-label', 'Files'); t.append(i); t.onscroll = paintTree
  const foot = el('div', 'foot'); foot.id = 'foot'; a.replaceChildren(sw, f, sc, t, foot); switcher()
}
function switcher() { $('#viewsw').replaceChildren(seg([['review', 'By file'], ['saves', 'By save']], view, v => { if (v === view) return; const p = S.items[pos]?.p; view = v; store.set('view', v); A.stop(); shown = null; pinned = null; S.z = null; switcher(); if (tape) { index(); const n = S.items.findLastIndex(x => x.p === p); if (n >= 0) go(n, 'jump') } }, 'How to go through the changes')) }
function nothing() { S.use({ draw() { }, width: () => 1, base: 26, tip: () => [], go() { } }); S.set([], -1); const b = el('div', 'blank'); b.append(el('h1', '', 'No code recorded yet'), el('p', '', 'Add a project, then start Tape again:'), el('pre', '', 'tape add ~/path/to/project\ntape')); $('#view').replaceChildren(b); $('aside').replaceChildren(); A.draw() }

// --- text and changes -------------------------------------------------------
async function text(e) { if (!e || e.op === 'delete') return ''; const k = e.h ?? e.i; let t = texts.get(k); if (t === undefined) { const r = await fetch(`/api/file?project=${encodeURIComponent(project)}&id=${e.i}`); if (!r.ok) throw new Error('This version could not be read.'); t = await r.text(); texts.set(k, t) } return t }
const prevOf = e => versions.get(e.p)[e.v - 1] ?? null, lastOf = p => versions.get(p).at(-1)
const pair = x => x.after ? [x.before?.op === 'delete' ? null : x.before, x.after] : [x.src === 'start' ? null : prevOf(x), x]
async function getDiff(x) { let d = diffs.get(x.i); if (d) return d; const [a, b] = pair(x), [ta, tb] = await Promise.all([text(a), text(b)]); d = compare(ta, tb, x.src === 'start'); if (x.after) d.flags = flags({ p: x.p, gone: x.after.op === 'delete', saves: x.saves.length }, d); diffs.set(x.i, d); thumbs.set(x.i, thumb(d)); return d }

// --- reviewing --------------------------------------------------------------
const status = f => { const r = reviews.get(f.p); return !r?.m ? '' : r.v === f.after.i ? r.m : 'stale' }
async function judge(m, note) {
  const f = S.items[pos]; if (view !== 'review' || !f) return; const cur = status(f), r = { project, p: f.p, v: f.after.i, m: m ?? (cur === 'stale' ? '' : cur), note: note ?? (reviews.get(f.p)?.v === f.after.i ? reviews.get(f.p).note : '') }
  try { reviews.set(f.p, await post('/api/review', r)) } catch (e) { return toast(e.message) }
  S.marked(); foot(); if (m === 'fix' && note == null) { shown = null; await render(); tree(true); return askNote() } if (m) { let n = S.items.findIndex((x, i) => i > pos && !['good', 'fix'].includes(status(x))); if (n < 0) n = S.items.findIndex(x => !['good', 'fix'].includes(status(x))); if (n >= 0) return go(n) ; toast('Every file is checked.') } shown = null; render(); tree(true)
}
function askNote() {
  const f = S.items[pos]; if (view !== 'review' || !f) return; let n = $('#note'); if (n) return n.querySelector('textarea').focus(); A.stop()
  n = el('form', 'say'); n.id = 'note'; const t = el('textarea'); t.rows = 2; t.placeholder = 'What should the agent change? Enter saves and moves on.'; t.value = reviews.get(f.p)?.v === f.after.i ? reviews.get(f.p).note : ''; t.setAttribute('aria-label', 'Note for the agent')
  const save = () => { S.host.focus({ focusVisible: false }); judge('fix', t.value.trim()) }; t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save() } if (e.key === 'Escape') { n.remove(); S.host.focus() } }
  n.append(icon('note'), t, btn('Save note', 'main', save)); n.onsubmit = e => e.preventDefault(); $('#view .vh').after(n); t.focus()
}
function brief() {
  const l = files.filter(f => status(f) === 'fix'); if (!l.length) return ''
  return `I reviewed your changes${project ? ' in ' + baseOf(tape.root) : ''}. Please fix these, and leave the other files alone:\n\n` + l.map(f => { const d = diffs.get(f.i), at = d?.hunks[0] && d.rows[d.hunks[0][0]].n, n = reviews.get(f.p).note; return `- ${f.p}${at ? ':' + at : ''}: ${n || (d?.flags?.length ? 'Please check this: ' + d.flags.join('; ').toLowerCase() + '.' : 'This change needs another look.')}` }).join('\n') + '\n'
}
function foot() {
  const F = $('#foot'); if (!F) return; if (view !== 'review' || !files.length) return F.replaceChildren(); let ok = 0, fix = 0; for (const f of files) { const s = status(f); if (s === 'good') ok++; if (s === 'fix') fix++ }
  const bar = el('div', 'meter'); bar.style.setProperty('--a', ok / files.length * 100 + '%'); bar.style.setProperty('--b', (ok + fix) / files.length * 100 + '%'); const kids = [bar, el('p', '', ok + fix === files.length ? `All ${num(files.length)} checked` + (fix ? `, ${num(fix)} to fix` : '') : `${num(ok + fix)} of ${num(files.length)} checked` + (fix ? `, ${num(fix)} to fix` : ''))]
  if (fix) kids.push(btn(`Copy ${plural(fix, 'fix').replace('fixs', 'fixes')} for your agent`, 'wide', () => copy(brief(), 'Copied. Paste it into the chat.'), 'copy')); F.replaceChildren(...kids)
}

// --- the tape ---------------------------------------------------------------
function draw(cx, x, X, y, w, h, o) {
  const c = S.c, rev = !!x.after, e = x.after ?? x, gone = e.op === 'delete', other = pinned && x.p !== pinned, st = rev && status(x)
  cx.globalAlpha = other ? .25 : 1; cx.fillStyle = gone ? '#a5261c' : e.src === 'while-off' ? '#5f626a' : c.film; cx.fillRect(X, y, w, h)
  const th = thumbs.get(x.i), bar = o.dense ? 5 : 11
  if (th && !other) {
    if (o.dense) { const a = Math.min(1, th.add / 60), b = Math.min(1, th.del / 60), H = h - bar - 4; cx.fillStyle = '#4fd583'; cx.fillRect(X + .6, y + H * (1 - a) + 2, w - 1.4, H * a); cx.fillStyle = '#ff7a6d'; cx.fillRect(X + .6, y + 2, w - 1.4, H * b * .6) }
    else { const pitch = Math.min(5.2, (h - bar - 9) / SLOTS), hh = Math.max(1.2, pitch * .62), iw = w - 6, pad = w > 50 ? 6 : 2.5; for (let r = 0; r < th.o.length; r++) { const [t, ind, len] = th.o[r]; if (!len) continue; if (t && w > 50) { cx.fillStyle = t === 1 ? 'rgba(79,213,131,.16)' : 'rgba(255,122,109,.18)'; cx.fillRect(X, y + 5 + r * pitch - 1, w, pitch) } cx.fillStyle = gone ? '#ffd9d4' : t === 1 ? '#4fd583' : t === 2 ? '#ff7a6d' : '#74777e'; const x0 = ind * iw * .7; cx.fillRect(X + pad + x0, y + 5 + r * pitch, Math.max(1.5, Math.min(iw - pad - x0, len * iw)), hh) } }
  }
  if (o.ahead && !gone && !rev) { cx.globalAlpha = .45; cx.fillStyle = c.groove; cx.fillRect(X, y, w, h); cx.globalAlpha = 1 }
  if (rev) { const col = st === 'good' ? '#3fbf74' : st === 'fix' ? '#ffb020' : null; cx.fillStyle = '#101113'; cx.fillRect(X, y + h - bar, w, bar); if (col) { cx.fillStyle = col; cx.fillRect(X + (o.dense ? 0 : 3), y + h - bar + (o.dense ? 0 : 3), w - (o.dense ? 0 : 6), bar - (o.dense ? 0 : 5)) } }
  else if (!o.dense && !other) { if (e.src === 'restore') { const mx = X + w / 2, my = y + h - 6; cx.strokeStyle = '#fff'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(mx + 5, my); cx.lineTo(mx - 4, my); cx.moveTo(mx - 1, my - 3.5); cx.lineTo(mx - 4.5, my); cx.lineTo(mx - 1, my + 3.5); cx.stroke() } else { cx.fillStyle = '#101113'; cx.fillRect(X, y + h - bar, w, bar); pattern(cx, who(e), X + 2, y + h - 9, w - 4, 7) } }
  cx.globalAlpha = 1
}
function pattern(cx, w, x, y, bw, bh) {
  if (w.k === 'sure') { cx.fillStyle = w.c; cx.fillRect(x, y, bw, bh) }
  else if (w.k === 'likely') { cx.save(); cx.beginPath(); cx.rect(x, y, bw, bh); cx.clip(); cx.strokeStyle = w.c; cx.lineWidth = 2.2; cx.beginPath(); for (let i = -bh; i < bw + bh; i += 5) { cx.moveTo(x + i, y + bh + 1); cx.lineTo(x + i + 5, y - 1) } cx.stroke(); cx.restore() }
  else if (w.k === 'many') { cx.fillStyle = '#8b8f96'; cx.fillRect(x, y, bw / 2, bh); cx.fillStyle = '#fff'; cx.fillRect(x + bw / 2, y, bw / 2, bh) }
  else if (w.k === 'none_') { cx.strokeStyle = '#a0a3a9'; cx.lineWidth = 1; cx.setLineDash([2, 2]); cx.strokeRect(x + .5, y + .5, bw - 1, bh - 1); cx.setLineDash([]) }
}
function run(x) { if (x.after) { const d = dirOf(x.p) || 'top folder'; return { key: d, label: d, color: S.c.ink3 } } const w = x.who; if (!w || w.unsure) return { key: 'none', label: '', color: 'transparent' }; return { key: w.agent + w.session, label: w.session || w.agent, color: hue(w.agent) } }
const mark = x => (x.after ?? x).op === 'delete' ? '#d6453a' : x.after ? { good: '#3fbf74', fix: '#e59a10' }[status(x)] : null
function tip(x) { const e = x.after ?? x, th = thumbs.get(x.i), w = who(e); return [x.p + (e.op === 'delete' ? ' deleted' : ''), clock(e.t) + (th ? `, +${th.add} −${th.del}` : '') + (x.saves ? `, ${plural(x.saves.length, 'save')}` : ''), e.src === 'while-off' ? 'Changed while Tape was off' : w.name + (w.chat ? ', ' + w.chat : '')] }
let pumping = false, again = false
async function pump() {
  if (pumping) { again = true; return } pumping = true; let t = performance.now()
  do { again = false; const l = S.items; if (!l.length) break; const [a, b] = S.visible, ids = l.slice(Math.max(0, a - 3), b + 4).filter(x => !thumbs.get(x.i)).sort((x, y) => Math.abs(l.indexOf(x) - pos) - Math.abs(l.indexOf(y) - pos)).slice(0, 400)
    for (const x of ids) { try { await getDiff(x) } catch { thumbs.set(x.i, { o: [], add: 0, del: 0 }) } if (performance.now() - t > 9) { S.soon(); await new Promise(r => setTimeout(r)); t = performance.now(); if (again) break } } } while (again)
  pumping = false; S.soon(); if (view === 'review') paintTree()
}
function legend() {
  const k = [], item = (w, x) => { const s = el('span'); s.append(swatch(w), x); k.push(s) }
  if (view === 'review') { item({ k: 'sure', c: '#3fbf74' }, 'Good'); item({ k: 'sure', c: '#ffb020' }, 'To fix') }
  else { for (const a of new Set(saves.map(e => e.who?.agent).filter(Boolean))) item({ k: 'sure', c: hue(a) }, a); if (saves.length) { item({ k: 'likely', c: '#7b7f86' }, 'Probably'); item({ k: 'many' }, "Can't tell"); item({ k: 'none_' }, 'Unknown') } }
  $('#key').replaceChildren(...k)
}

// --- moving -----------------------------------------------------------------
function go(n, how) {
  pos = Math.max(view === 'saves' && saves.length ? -1 : 0, Math.min(S.items.length - 1, n)); if (!S.items.length) pos = -1
  if (how !== 'drag' && how !== 'settle') S.select(pos, how); A.draw(); tree(true); render(); pump()
}
export function step(d) {
  if (view === 'saves' && pinned) { const v = versions.get(pinned).filter(e => saves.includes(e)); const i = d > 0 ? v.findIndex(e => e.k > (saves[pos]?.k ?? -1)) : v.findLastIndex(e => e.k < (saves[pos]?.k ?? 1e9)); if (i >= 0) go(saves.indexOf(v[Math.max(0, Math.min(v.length - 1, i + d - Math.sign(d)))])); return }
  go(pos + d)
}
const limit = () => view === 'review' ? Infinity : pos >= 0 ? saves[pos].k : saves.length ? saves[0].k - 1 : tape.entries.length - 1
function at(p, k) { const v = versions.get(p); let lo = 0, hi = v?.length ?? 0; while (lo < hi) { const m = lo + hi >> 1; v[m].k <= k ? lo = m + 1 : hi = m } return v?.[lo - 1] ?? null }

// --- file list --------------------------------------------------------------
const RH = 30
function tree(reveal) {
  if (!$('#tree') || !tape) return; const cur = S.items[pos], q = query.toLowerCase(), focus = pinned ?? cur?.p, groups = new Map(), n = { all: 0, changed: 0, deleted: 0 }
  const put = r => { const d = dirOf(r.p); groups.has(d) ? groups.get(d).push(r) : groups.set(d, [r]) }
  if (view === 'review') { const c = { all: files.length, open: 0, fix: 0, flag: 0 }; files.forEach((f, i) => { const s = status(f), fl = diffs.get(f.i)?.flags?.length; if (!['good', 'fix'].includes(s)) c.open++; if (s === 'fix') c.fix++; if (fl) c.flag++; if (q && !f.p.toLowerCase().includes(q)) return; if ((scope === 'open' && ['good', 'fix'].includes(s)) || (scope === 'flag' && !fl)) return; put({ p: f.p, f, i, s, fl }) }); $('#scope').replaceChildren(seg([['all', 'All', c.all], ['open', 'To check', c.open], ['flag', 'Flagged', c.flag]], scope, v => { scope = v; tree(true) }, 'Which files to list')); foot() }
  else { const k = limit(); for (const p of versions.keys()) { const e = at(p, k); if (!e) continue; const gone = e.op === 'delete', ch = e.k > base && e.src !== 'start'; if (!gone) n.all++; if (ch) n.changed++; if (gone) n.deleted++; if ((scope === 'changed' && !ch) || (scope === 'deleted' && !gone) || (q && !p.toLowerCase().includes(q))) continue; put({ p, e, gone, ch }) } $('#scope').replaceChildren(seg([['all', 'All', n.all], ['changed', 'Changed', n.changed], ['deleted', 'Deleted', n.deleted]], scope, v => { scope = v; $('#tree').scrollTop = 0; tree(true) }, 'Which files to list')) }
  if (reveal && focus) closed.delete(dirOf(focus)); rows = []
  for (const d of [...groups.keys()].sort((a, b) => a === '' ? -1 : b === '' ? 1 : a.localeCompare(b))) { const open = q || !closed.has(d); if (d) rows.push({ d, open, n: groups.get(d).length }); if (!d || open) rows.push(...groups.get(d).sort((a, b) => a.p.localeCompare(b.p))) }
  const box = $('#tree'); $('#treeIn').style.height = rows.length * RH + 'px'
  if (reveal && focus) { const i = rows.findIndex(r => r.p === focus); if (i >= 0) { active = focus; const y = i * RH, h = box.clientHeight; if (y < box.scrollTop + RH || y + 2 * RH > box.scrollTop + h) box.scrollTop = y - h * .4 } }
  paintTree()
}
function paintTree() {
  const box = $('#tree'); if (!box) return; const a = Math.max(0, Math.floor(box.scrollTop / RH) - 4), b = Math.min(rows.length, a + Math.ceil(box.clientHeight / RH) + 8), cur = S.items[pos], out = []
  for (let i = a; i < b; i++) {
    const r = rows[i], x = el('div', 'row'); x.style.top = i * RH + 'px'; x.id = 'row' + i; x.setAttribute('role', 'treeitem')
    if (r.d) { x.classList.add('dir'); x.setAttribute('aria-expanded', !!r.open); x.append(icon('right'), el('span', 'n', r.d)); if (!r.open) x.append(el('span', 'm', num(r.n))); x.onclick = () => { closed.has(r.d) ? closed.delete(r.d) : closed.add(r.d); active = '/' + r.d; tree(false) }; if (active === '/' + r.d) x.classList.add('foc') }
    else {
      const now = cur?.p === r.p, sel = pinned === r.p; x.title = r.p; x.setAttribute('aria-selected', now); if (!dirOf(r.p)) x.style.paddingLeft = '10px'
      x.classList.toggle('now', now); x.classList.toggle('sel', sel); if (active === r.p) x.classList.add('foc')
      if (r.f) { const gone = r.f.after.op === 'delete', th = thumbs.get(r.f.i); x.classList.add('touched'); x.classList.toggle('gone', gone); const s = el('i', 'st ' + (r.s || 'open')); s.title = { good: 'Good', fix: 'To fix', stale: 'Changed since you checked it', '': 'Not checked' }[r.s]; x.append(s, el('span', 'n', baseOf(r.p))); if (r.fl) x.append(icon('flag')); x.append(el('span', 'm', gone ? 'deleted' : th ? (th.add ? '+' + num(th.add) : '') + (th.add && th.del ? ' ' : '') + (th.del ? '−' + num(th.del) : '') || 'same' : '')); x.onclick = () => { A.stop(); go(S.items.indexOf(r.f)) } }
      else { x.classList.toggle('touched', r.ch); x.classList.toggle('gone', r.gone); x.append(el('span', 'n', baseOf(r.p))); const th = now && thumbs.get(cur.i), v = versions.get(r.p); const m = r.gone ? 'deleted' : th ? [th.add && '+' + th.add, th.del && '−' + th.del].filter(Boolean).join(' ') : r.ch ? plural(v.filter(e => e.k > base && e.k <= r.e.k).length, 'save') : ''; if (m) x.append(el('span', 'm', m)); if (sel) x.append(icon('pin')); x.onclick = () => { active = r.p; A.stop(); pin(sel ? null : r.p) } }
    }
    out.push(x)
  }
  if (!rows.length) out.push(el('div', 'none', query ? 'No file matches' : { open: 'Nothing left to check', flag: 'Nothing flagged', deleted: 'Nothing deleted' }[scope] ?? 'Nothing changed'))
  $('#treeIn').replaceChildren(...out)
}
function pin(p) { pinned = p; shown = null; tree(true); render(); S.soon(); A.draw() }

// --- the file ---------------------------------------------------------------
async function render() {
  const my = ++token, cur = S.items[pos]; if (!tape) return
  if (view === 'review') { if (!cur) return blank() } else if (!pinned && !cur) return blank()
  const p = view === 'review' ? cur.p : pinned ?? cur.p, x = view === 'review' ? cur : at(p, limit()); if (!x) return blank(p)
  const e = x.after ?? x, last = lastOf(p), target = view === 'review' ? x.before : e.op === 'delete' ? prevOf(e) : e
  let d; try { d = await getDiff(x) } catch (err) { if (my === token) $('#view').replaceChildren(el('div', 'blank', err.message)); return }
  const same = target && target.op !== 'delete' && last.op !== 'delete' && (last === target || (last.h && last.h === target.h)); if (my !== token) return
  const fresh = shown !== x.i; shown = x.i; D = d; if (fresh) hunk = 0; const kids = [], w = who(e)
  const vh = el('div', 'vh'), l = el('div', 'l'), nm = el('div', 'name'), h = el('h1'); h.title = p; if (dirOf(p)) h.append(el('span', '', dirOf(p) + '/')); h.append(baseOf(p)); nm.append(h)
  if (view === 'saves') { const b = btn(pinned ? 'Unpin' : 'Pin', 'quiet', () => pin(pinned ? null : p), 'pin'); b.id = 'pinB'; nm.append(b) }
  const by = el('div', 'by')
  if (view === 'review') { const agents = new Map(); for (const s of x.saves) { const q = who(s); if (!agents.has(q.name + q.chat)) agents.set(q.name + q.chat, q) } [...agents.values()].slice(0, 2).forEach(q => { by.append(swatch(q), el('b', '', q.name)); if (q.chat) { const c = el('span', 'chat', q.chat); c.title = q.chat; by.append(c) } }); by.append(el('time', '', plural(x.saves.length, 'save') + ', last at ' + clock(e.t))) }
  else if (e.src === 'start') by.append('As Tape first found it', el('time', '', clock(e.t))); else { by.append(swatch(w), el('b', '', w.name)); if (w.chat) { const c = el('span', 'chat', w.chat); c.title = w.chat; by.append(c) } by.append(el('time', '', clock(e.t))) }
  l.append(nm, by); vh.append(l); const act = el('div', 'act')
  if (view === 'review') { const s = status(x), g = btn('Good', 'judge good', () => judge(s === 'good' ? '' : 'good'), 'check', 'K'), f = btn('Fix', 'judge fix', () => judge(s === 'fix' ? '' : 'fix'), 'flag', 'X'), n = btn('Note', 'quiet', askNote, 'note', 'M'); g.setAttribute('aria-pressed', s === 'good'); f.setAttribute('aria-pressed', s === 'fix'); g.id = 'bg'; f.id = 'bf'; act.append(n, f, g) }
  else if (same) { const s = el('div', 'is'); s.append(icon('check'), last === e ? 'This is the current version' : 'Same as the current version'); act.append(s) }
  else if (target && target.op !== 'delete') { const b = btn(e.op === 'delete' ? 'Put this file back' : 'Put this version back', 'main', () => putBack(target), 'back'); b.id = 'put'; b.title = last.op === 'delete' ? 'The deletion stays on the tape too' : 'The current version stays on the tape'; act.append(b) }
  vh.append(act); kids.push(vh)
  const say = (ic, t, cls, b) => { const s = el('div', 'say ' + (cls || '')); s.append(icon(ic), el('p', '', t)); if (b) s.append(b); kids.push(s) }
  if (done && done.p === p && done.v === last.i) say(done.undone ? 'back' : 'check', done.text, '', done.undo && btn('Undo', '', undo))
  else if (view === 'saves' && e.op === 'delete') say('trash', target ? `Deleted at ${clock(e.t)}. Below is the version just before it, saved ${clock(target.t)}.` : `Deleted at ${clock(e.t)}`, 'bad')
  else if (view === 'saves' && e.src === 'while-off') say('off', `Changed while Tape was off. Found at ${clock(e.t)}.`)
  else if (view === 'saves' && e.src === 'restore' && byId.get(e.from)) say('back', `This save put back the version from ${clock(byId.get(e.from).t)}`)
  if (view === 'review') { const s = status(x), r = reviews.get(p); if (s === 'stale') say('back', `Changed since you marked it ${r.m === 'good' ? 'good' : 'to fix'} at ${clock(r.t)}`, 'warn'); else if (r?.note && s) say('note', r.note, 'warn', btn('Edit', '', askNote)) }
  if (d.bin) { const e2 = e.op === 'delete' ? pair(x)[0] : e, b = el('div', 'stage'); if (/\.(png|jpe?g|gif|webp|avif|svg)$/i.test(p)) { const im = el('img'); im.alt = p; im.src = `/api/file?project=${encodeURIComponent(project)}&id=${e2.i}`; b.append(im) } else b.append(el('p', '', `This file isn't readable text, ${bytes(e.s || 0)}`)); kids.push(b); $('#view').replaceChildren(...kids); return }
  const bar = el('div', 'bar'), H = d.hunks.length; if (d.add) bar.append(el('span', 'p', '+' + num(d.add))); if (d.del) bar.append(el('span', 'd', '−' + num(d.del)))
  if (e.src === 'start') bar.append('No changes up to this point'); else if (!H) bar.append(view === 'review' ? `Changed ${plural(x.saves.length, 'time')}, and ended up exactly as it started` : 'Saved with no changes to the text'); else if (d.whole) bar.append(e.op === 'delete' ? 'Whole file removed' : 'New file')
  else { const ps = el('span', 'pos'); ps.id = 'hp'; bar.append(ps); if (H > 1) bar.append(btn('Previous change', 'quiet sq', () => jump(hunk - 1), 'up', 'P'), btn('Next change', 'quiet sq', () => jump(hunk + 1), 'down', 'N')) }
  for (const f of d.flags ?? []) { const s = el('span', 'flag'); s.append(icon('flag'), f); bar.append(s) }
  bar.append(el('span', 'sp')); if (view === 'review' && target && target.op !== 'delete' && !same) { const b = btn('Undo all of this', 'quiet', () => putBack(target), 'back'); b.title = 'Put the file back as it was before these changes. The current version stays on the tape.'; bar.append(b) }
  bar.append(plural(e.op === 'delete' ? d.del : d.count, 'line')); kids.push(bar)
  const code = el('div', 'code' + (d.whole ? ' whole' : '')), sc = el('div'), inn = el('div'), map = el('canvas'); sc.id = 'sc'; inn.id = 'in'; map.id = 'map'; map.setAttribute('aria-hidden', 'true'); sc.tabIndex = 0; sc.setAttribute('aria-label', 'File contents'); inn.style.height = d.rows.length * 20 + 24 + 'px'; inn.style.width = `calc(${d.wide}ch + 110px)`; sc.append(inn); code.append(sc, map); kids.push(code)
  const top = $('#sc')?.scrollTop, had = document.activeElement?.id; $('#view').replaceChildren(...kids); if (had && ['put', 'pinB', 'bg', 'bf', 'sc'].includes(had)) $('#' + had)?.focus({ preventScroll: true })
  sc.onscroll = paintCode; const mapTo = ev => { const r = map.getBoundingClientRect(); sc.scrollTop = (ev.clientY - r.top) / r.height * sc.scrollHeight - sc.clientHeight / 2 }; map.onpointerdown = ev => { map.setPointerCapture(ev.pointerId); mapTo(ev) }; map.onpointermove = ev => ev.buttons && mapTo(ev)
  if (fresh) jump(0, true); else { sc.scrollTop = top || 0; paintCode(); label() } paintTree()
}
function label() { const n = $('#hp'); if (n) n.textContent = D.hunks.length > 1 ? `Change ${hunk + 1} of ${D.hunks.length}` : 'One change' }
function jump(i, quiet) { const sc = $('#sc'); if (!D || !sc) return; const H = D.hunks; hunk = Math.max(0, Math.min(H.length - 1, i)); sc.scrollTop = H.length && !D.whole ? H[hunk][0] * 20 - Math.min(120, sc.clientHeight * .3) : 0; if (!quiet) sc.scrollLeft = 0; paintCode(); label() }
function paintCode() {
  const sc = $('#sc'); if (!sc || !D) return; const R = D.rows, a = Math.max(0, Math.floor(sc.scrollTop / 20) - 8), b = Math.min(R.length, a + Math.ceil(sc.clientHeight / 20) + 16), out = [], H = D.hunks[hunk], plain = /\.(md|txt|json|gitignore|plist|lock|ya?ml)$/.test(S.items[pos]?.p ?? '')
  for (let i = a; i < b; i++) { const r = R[i], n = el('div', 'ln' + (r.t === 1 ? ' a' : r.t === 2 ? ' r' : '') + (H && !D.whole && i >= H[0] && i <= H[1] ? ' cur' : '')); n.style.top = i * 20 + 8 + 'px'; const g = el('span', 'g', r.n); g.dataset.s = r.t === 1 ? '+' : r.t === 2 ? '−' : ''; const c = el('span'); paint(c, r, plain); n.append(g, c); out.push(n) }
  $('#in').replaceChildren(...out); const m = $('#map'), h = m.clientHeight, dpr = devicePixelRatio || 1; m.width = 16 * dpr; m.height = Math.round(h * dpr); const x = m.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0)
  const full = Math.max(sc.scrollHeight, 1), sy = sc.scrollTop / full * h, sh = sc.clientHeight / full * h; if (sh < h - 1) { x.fillStyle = S.c?.rail ?? '#999'; x.fillRect(0, sy, 16, Math.max(12, sh)) }
  for (const [s, f] of D.hunks) { let q = s; while (q <= f) { let z = q; while (z < f && R[z + 1].t === R[q].t) z++; x.fillStyle = R[q].t === 1 ? '#2f9e5b' : '#d6453a'; x.fillRect(5, q * 20 / full * h, 6, Math.max(2, (z - q + 1) * 20 / full * h)); q = z + 1 } }
}
function blank(p) {
  shown = null; D = null; const b = el('div', 'blank')
  if (p) b.append(el('h1', '', baseOf(p) + " isn't here yet"), el('p', '', `It was first saved at ${clock(versions.get(p)[0].t)}`), btn('Unpin', '', () => pin(null), 'pin'))
  else if (!S.items.length) { const n = [...versions.values()].filter(v => v.at(-1).op !== 'delete').length; b.append(el('h1', '', tape.entries.some(e => e.src !== 'start') ? 'No changes in this stretch' : 'No changes yet'), el('p', '', tape.entries.some(e => e.src !== 'start') ? `Nothing in ${baseOf(tape.root)} changed. Try a longer stretch of time.` : `Tape has a copy of ${plural(n, 'file')} in ${baseOf(tape.root)}. The next save will show up here.`)); if (A.rangeKey !== 'all') b.append(btn('Show everything', '', () => A.setRange('all'))) }
  else b.append(el('h1', '', 'Before the first change'), el('p', '', 'The project as it was when this stretch began'), btn('Go to the first save', '', () => go(0)))
  $('#view').replaceChildren(b)
}
async function putBack(v) {
  A.stop(); const gone = lastOf(v.p).op === 'delete'
  try { const r = await post('/api/restore', { project, id: v.i }); await sync(); done = { p: v.p, v: lastOf(v.p).i, text: `Put back the version from ${clock(v.t)}. ` + (gone ? 'The deletion is still on the tape.' : 'The version it replaced is still on the tape.'), undo: r.undo ? () => post('/api/restore', { project, id: r.undo }) : gone ? () => post('/api/remove', { project, path: v.p }) : null }; land(v.p) } catch (e) { toast(e.message) }
}
async function undo() { const d = done; try { await d.undo(); await sync(); done = { p: d.p, v: lastOf(d.p).i, undone: true, text: lastOf(d.p).op === 'delete' ? 'Undone. The file is deleted again, and every version is still on the tape.' : 'Undone. The file is back to the version you had.' }; land(d.p) } catch (e) { toast(e.message) } }
async function sync() { const t = await get('/api/tape?project=' + encodeURIComponent(project)); incoming(t.entries.slice(tape.entries.length)) }
function land(p) { shown = null; const n = S.items.findLastIndex(x => x.p === p); go(n) }

function key(ev) {
  const k = ev.key.toLowerCase(), t = ev.target
  if (k === 'k') judge('good'); else if (k === 'x') judge('fix'); else if (k === 'u') judge(''); else if (k === 'm') { ev.preventDefault(); askNote() }
  else if (k === 'n') jump(hunk + 1); else if (k === 'p') jump(hunk - 1); else if (k === 'f') jump(0); else if (k === 'escape' && pinned) pin(null)
  else if (k === 'arrowdown' || k === 'arrowup') { if (t.id === 'sc') return; ev.preventDefault(); const sc = $('#sc'); if (sc) sc.scrollTop += k === 'arrowdown' ? 80 : -80 }
}
