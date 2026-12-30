// Assets: every picture, video, sound, and page your agents made, on one tape.
import { nice, short, $, el, get, post, icon, setIcon, btn, seg, time, clock, hm, longDay, sameDay, plural, num, bytes, secs, dirOf, baseOf, store, toast, copy, hue, swatch } from './core.js'

const KINDS = [['image', 'Pictures'], ['video', 'Video'], ['audio', 'Sound'], ['frames', 'Frames'], ['page', 'Pages']], CELLS = 24
const BOXES = /^(outputs?|out|renders?|exports?|dist|build|media|assets|generated|dev|tmp)$/i, UUID = /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i
let A, S, all = new Map(), marks = new Map(), items = [], roots = [], loaded = null, pos = -1, frac = 0
let kinds = new Set(store.get('kinds', [])), only = 'all', folder = null, query = '', found = null, wall = store.get('wall', false), sound = false, full = false
let media = null, shown = null, settle = 0, chatT = 0, live = null, total = 0

export const mode = {
  name: 'assets', busy: () => full,
  init(app) { A = app; S = app.strip },
  async enter(to) { if (to) { folder = to.folder ?? null; only = to.only ?? 'all'; query = ''; found = null; if (to.id) { kinds.clear(); wall = false } } shell(); $('#unprot').hidden = true; await load(); if (to?.id) { const n = items.findIndex(x => x.i === to.id); if (n >= 0) go(n, 'jump') } },
  leave() { stopMedia(); $('#app').classList.remove('full'); full = false }, range: () => load(),
  go, key, now: () => go(items.length - 1), step: d => go(pos + d), get items() { return items }, get pos() { return pos },
  play(n) { go(n, 'play') }, speeds: [['2', '2 a second'], ['5', '5 a second'], ['10', '10 a second'], ['20', '20 a second'], ['m1', 'All in 1 minute'], ['m3', 'All in 3 minutes']],
  // Playing: how long to hold each one, and how many to move on by.
  hold: s => s[0] === 'm' ? 1000 / 12 : 1000 / s, stride: s => s[0] === 'm' ? Math.max(1, Math.ceil(items.length / (s.slice(1) * 60 * 12))) : 1,
  ready(n) { const x = items[n], p = x && pics.get(x.i); return !x || x.k === 'page' || !!p && (p.ok || p.bad) },
  sharing: async () => { const { arrange, tally } = await import('./overview.js'), src = { code: [], all: items }, { lanes } = arrange([], items); return { ...src, lanes, items, a: items[0]?.t, b: items.at(-1)?.t, r: tally(-Infinity, Infinity, src) } },
  labels: () => ['Item', 'items', 'Latest'], readout: () => items[pos]?.t ?? null,
  span: () => found ? [items[0]?.t ?? 0, items.at(-1)?.t ?? 0] : [Math.max(A.range[0], early()), Math.min(A.range[1], Date.now())],
  resize() { if (wall) grid(); else fitStage() }, legend, playing(on) { if (on) stopMedia() },
}

// A handful of very old files should not squeeze everything recent into one edge of the ruler.
function early() { const n = items.length; if (!n) return 0; const a = items[0].t, b = items[Math.floor(n * .01)].t, end = items[n - 1].t; return n > 200 && end - a > 4 * (end - b) ? b - (end - b) * .03 : a }
export async function loadAssets(from, to) {
  const d = await get('/api/assets?since=' + Math.max(0, from) + (to < Infinity ? '&until=' + to : '')); roots = d.roots.sort((a, b) => b.length - a.length); homes.clear(); total = d.total; for (const m of d.marks) marks.set(m.i, m)
  const list = d.items.map(([i, o, b, k, t, s, w, h, l, n, gone, who]) => ({ i, p: d.dirs[o] + '/' + b, k: d.kinds[k], t, s, w: w || undefined, h: h || undefined, d: l || undefined, n: n || undefined, gone: gone || undefined, who })); for (const x of list) x.fo = folderOf(x); return { items: list, watching: !!roots.length, scanning: d.scanning }
}
async function load(again) {
  if (!A.assets) return none(); const key = A.rangeKey; if (loaded !== key || key === 'pick') $('#view').replaceChildren(el('div', 'blank', 'Gathering what your agents made'))
const d = await loadAssets(...A.range); if (key !== A.rangeKey || A.mode !== mode) return
  loaded = key; all = new Map(d.items.map(x => [x.i, x])); live?.close(); live = A.listen(''); A.live(!!roots.length, d.scanning ? 'Looking through your folders' : roots.length ? 'Watching' : 'Not watching'); if (!again) shown = null; filter(!!again, again && pos >= items.length - 1)
  if (d.scanning) { clearTimeout(load.t); load.t = setTimeout(() => A.mode === mode && load(true), 4000) }
}
export function refresh() { clearTimeout(load.t); load.t = setTimeout(() => A.mode === mode && load(true), 1500) }
export function incoming(list) { const end = pos >= items.length - 1, from = A.range[0]; let fresh = false; for (const x of list) { const o = all.get(x.i); if (o) { const g = o.gone; Object.assign(o, x); if (g !== o.gone) fresh = true } else if (x.p && x.t >= from && x.t <= A.range[1]) { x.fo = folderOf(x); all.set(x.i, x); fresh = true } } if (fresh) { clearTimeout(incoming.t); incoming.t = setTimeout(() => filter(true, end), 250) } }
export function marked(list) { for (const m of list) marks.set(m.i, m); S.marked(); foot() }

const homes = new Map(); export const folderOf = x => { const d = dirOf(x.p); let f = homes.get(d); if (!f) homes.set(d, f = homeOf(x)); return f }
function homeOf(x) {
  const r = roots.find(r => x.p.startsWith(r + '/')); if (!r) return baseOf(dirOf(x.p)); const s = dirOf(x.p).slice(r.length + 1).split('/').filter(Boolean); while (s.length > 1 && BOXES.test(s[0])) s.shift()
  return !s.length || UUID.test(s[0]) || BOXES.test(s[0]) ? baseOf(r).replace(/[_-]/g, ' ') : s[0]
}
const M = x => marks.get(x.i)?.m ?? ''
function filter(keepPlace, follow) {
  const held = items[pos], list = found ?? [...all.values()], c = { image: 0, video: 0, audio: 0, frames: 0, page: 0 }, dirs = new Map(), n = { all: 0, open: 0, keep: 0, pass: 0 }; items = []
  for (const x of list) {
    const k = !kinds.size || kinds.has(x.k), f = !folder || x.fo === folder; if (f) c[x.k]++; if (k) { const d = dirs.get(x.fo) ?? { n: 0, t: 0, keep: 0 }; d.n++; d.t = Math.max(d.t, x.t); if (M(x) === 'keep') d.keep++; dirs.set(x.fo, d) }
    if (!k || !f) continue; n.all++; n[M(x) || 'open']++; if (only === 'all' || only === (M(x) || 'open')) items.push(x)
  }
  for (let i = 1; i < items.length; i++) if (items[i].t < items[i - 1].t) { items.sort((a, b) => a.t - b.t || (a.p < b.p ? -1 : 1)); break }
  side(c, dirs, n)
  let p = follow || !keepPlace ? items.length - 1 : items.indexOf(held); if (p < 0 && held) p = items.findIndex(x => x.t >= held.t); if (p < 0) p = items.length - 1
  S.use({ draw, run, mark: x => M(x) === 'keep' ? '#3fbf74' : null, tip, go, scrub, moves: x => x.k === 'video' || x.k === 'frames' || x.k === 'audio', width: (x, fw) => (fw ?? 100) >= 34 ? (x.k === 'video' || x.k === 'frames' ? 2.6 : x.k === 'audio' ? 2 : 1) : 1, base: 92 })
  if (!keepPlace) S.z = null; S.set(items, p, items.length ? mode.span() : null); rows = null; if (!items.length) return empty(); go(p, 'jump'); if (wall) grid(true)
}

// --- left side --------------------------------------------------------------
function shell() {
  const f = el('div', 'find'), q = el('input'); q.id = 'q'; q.type = 'text'; q.placeholder = 'Find anything, from any time'; q.setAttribute('aria-label', 'Find anything'); q.autocomplete = 'off'; q.spellcheck = false; q.value = query; let t
  q.oninput = () => { query = q.value.trim(); clearTimeout(t); t = setTimeout(async () => { const mine = query; if (!mine) found = null; else { const d = await get('/api/find?q=' + encodeURIComponent(mine)); if (mine !== query) return; found = d.items; for (const x of found) { x.fo = folderOf(x); if (all.has(x.i)) Object.assign(x, all.get(x.i)) } } folder = null; filter(false) }, 180) }; f.append(q, el('kbd', '', '/'))
  const k = el('div', 'kinds'), o = el('div'), l = el('div'), b = el('div', 'foot'); k.id = 'kinds'; o.id = 'scope'; l.id = 'tree'; l.tabIndex = -1; b.id = 'foot'; $('aside').replaceChildren(f, k, o, l, b)
}
function side(c, dirs, n) {
  $('#kinds').replaceChildren(...KINDS.filter(([k]) => c[k] || kinds.has(k)).map(([k, name]) => { const b = el('button', 'kind'); b.type = 'button'; b.append(icon(k), el('span', '', short(c[k]))); b.title = name; b.setAttribute('aria-label', `${name}, ${num(c[k])}`); b.setAttribute('aria-pressed', kinds.has(k)); b.onclick = () => { kinds.has(k) ? kinds.delete(k) : kinds.add(k); store.set('kinds', [...kinds]); filter(true) }; return b }))
  $('#scope').replaceChildren(seg([['all', 'All'], ['open', 'New', n.open], ['keep', 'Kept', n.keep || null], ['pass', 'Passed', n.pass || null]], only, v => { only = v; filter(true) }, 'Which to show'))
  const top = $('#tree').scrollTop, row = (name, d, on, fn) => { const r = el('button', 'frow' + (on ? ' on' : '')); r.type = 'button'; r.append(el('span', 'n', nice(name))); if (d.keep) { const s = el('i', 'st good'); s.title = plural(d.keep, 'item') + ' kept'; r.append(s) } r.append(el('span', 'm', num(d.n))); r.title = name + (d.t ? ', last at ' + clock(d.t) : ''); r.setAttribute('aria-pressed', on); r.onclick = fn; return r }
  const every = [...dirs].sort((a, b) => b[1].t - a[1].t), list = every.slice(0, 400); $('#tree').replaceChildren(row(found ? 'All matches' : 'Everything', { n: every.reduce((s, x) => s + x[1].n, 0) }, !folder, () => { folder = null; filter(true) }), ...list.map(([f, d]) => row(f, d, folder === f, () => { folder = folder === f ? null : f; filter(false) }))); $('#tree').scrollTop = top; foot()
}
function foot() {
  const F = $('#foot'); if (!F || A.mode !== mode) return; if (!items.length) return F.replaceChildren(); let k = 0, x = 0, notes = 0; for (const i of items) { const m = marks.get(i.i); if (m?.m === 'keep') k++; if (m?.m === 'pass') x++; if (m?.note) notes++ }
  const left = items.length - k - x, bar = el('div', 'meter'); bar.style.setProperty('--a', k / items.length * 100 + '%'); bar.style.setProperty('--b', (k + x) / items.length * 100 + '%'); bar.classList.add('two')
  const kids = [bar, el('p', '', left ? `${num(k)} kept, ${num(left)} still to look at` : `All ${num(items.length)} looked at, ${num(k)} kept`)]
  if (k && left) kids.push(btn(`Pass the other ${num(left)}`, 'wide', passRest)); if (k) kids.push(btn(`Copy ${plural(k, 'kept path')}`, 'wide', () => copy(items.filter(i => M(i) === 'keep').map(i => i.p).join('\n') + '\n', 'Copied.'), 'copy')); if (notes) kids.push(btn(`Copy ${plural(notes, 'note')} for your agent`, 'wide', () => copy('Notes on what you made:\n\n' + items.filter(i => marks.get(i.i)?.note).map(i => `- ${i.p}: ${marks.get(i.i).note}`).join('\n') + '\n', 'Copied. Paste it into the chat.'), 'copy')); F.replaceChildren(...kids)
}
async function passRest() { const ids = items.filter(i => !M(i)).map(i => i.i); try { await post('/api/mark', { ids, m: 'pass' }); for (const i of ids) marks.set(i, { ...marks.get(i), i, m: 'pass' }); filter(true); toast(`Passed ${plural(ids.length, 'item')}. No files were touched.`, btn('Undo', '', async () => { await post('/api/mark', { ids, m: '' }); for (const i of ids) marks.set(i, { ...marks.get(i), m: '' }); filter(true); $('#toast').hidden = true })) } catch (e) { toast(e.message) } }

// --- previews ---------------------------------------------------------------
const pics = new Map(); let flying = 0
function pic(x) { const p = pics.get(x.i); if (p) { pics.delete(x.i); pics.set(x.i, p); return p.ok ? p : null } return null }
export function want(list) { want.q = list.filter(x => !pics.has(x.i) && !(x.k === 'page' && !/\.pdf$/i.test(x.p))); if (want.q.length > 6) { clearTimeout(want.t); const now = Date.now(), send = () => { want.at = Date.now(); if (want.q.length) post('/api/warm', { ids: want.q.slice(0, 400).map(x => x.i) }).catch(() => { }) }; now - (want.at ?? 0) > 200 ? send() : want.t = setTimeout(send, 200) } next() }
function next() {
  while (flying < 5 && want.q?.length) { const x = want.q.shift(); if (pics.has(x.i)) continue; const p = { img: new Image(), ok: false }; pics.set(x.i, p); flying++; p.img.onload = () => { p.ok = true; flying--; S.soon(); fresh(x); next() }; p.img.onerror = () => { p.bad = true; flying--; next() }; p.img.decoding = 'async'; p.img.src = '/api/thumb?id=' + x.i }
  if (pics.size > 2500) for (const k of pics.keys()) { if (pics.size <= 2200) break; pics.delete(k) }
}
let told = null; export const onPic = f => { told = f }, picOf = x => pic(x), markOf = x => M(x)
function fresh(x) { told?.(); onPic.also?.(); if (A.mode !== mode) return; if (items[pos]?.i === x.i && !wall) under(x); if (wall) { const c = document.querySelector(`.cell[data-i="${x.i}"]`); if (c) dress(c, x) } }
function around(n) { if (A.playing) { const k = mode.stride(A.speed), l = []; for (let d = 0; d < 40; d++) if (items[n + d * k]) l.push(items[n + d * k]); return l } const [a, b] = S.visible, l = []; for (let d = 0; d < 90; d++) { if (items[n + d]) l.push(items[n + d]); if (d && items[n - d]) l.push(items[n - d]) } if (b - a < 1500) l.push(...items.slice(a, b + 1)); else for (let i = 0; i < 220; i++) l.push(items[Math.round(a + (b - a) * i / 220)]); return l }
const film = x => x.k === 'video' || x.k === 'frames', cellOf = (p, f) => { const w = p.img.naturalWidth / CELLS; return [Math.min(CELLS - 1, Math.floor(f * CELLS)) * w, w, p.img.naturalHeight] }

export { draw as drawAsset, film as isFilm, cellOf }
function draw(cx, x, X, y, w, h, o) {
  const p = pic(x), m = M(x), c = S.c ?? S.colors(); cx.fillStyle = c.film; cx.fillRect(X, y, w, h); if (m === 'pass') cx.globalAlpha = .28
  if (p && o.whole) { let sx = 0, sw = p.img.naturalWidth, sh = p.img.naturalHeight; if (film(x)) [sx, sw, sh] = cellOf(p, .4); const r = Math.min(w / sw, h / sh); cx.drawImage(p.img, sx, 0, sw, sh, X + (w - sw * r) / 2, y + (h - sh * r) / 2, sw * r, sh * r); return }
  if (p) {
    if (film(x)) { const [, cw, ch] = cellOf(p, 0), n = o.dense ? 1 : Math.max(1, Math.round(w / Math.max(26, h * cw / ch))), each = w / n; for (let i = 0; i < n; i++) { const [sx] = cellOf(p, (i + .5) / n); cover(cx, p.img, sx, cw, ch, X + i * each, y, each + .5, h) } }
    else if (x.k === 'audio') { cx.drawImage(p.img, X, y + h * .2, w, h * .6) } else cover(cx, p.img, 0, p.img.naturalWidth, p.img.naturalHeight, X, y, w, h)
  } else if (x.k === 'page' && w > 60) {
    cx.fillStyle = '#f1f2f4'; cx.fillRect(X, y, w, h); cx.fillStyle = '#d5d7db'; cx.fillRect(X, y, w, 9); cx.fillStyle = '#17181a'; cx.font = `500 12px ${c.font}`; cx.textAlign = 'left'; cx.textBaseline = 'alphabetic'; let s = baseOf(x.p).replace(/\.\w+$/, '').replace(/[-_]+/g, ' ') || 'page'; if (/^index$/i.test(s)) s = nice(baseOf(dirOf(x.p)))
    const l = ['']; for (const q of s.split(' ')) { const t = (l.at(-1) + ' ' + q).trim(); if (l.at(-1) && cx.measureText(t).width > w - 16) l.push(q); else l[l.length - 1] = t } l.slice(0, 4).forEach((t, i) => cx.fillText(t, X + 8, y + 27 + i * 15)); cx.fillStyle = '#5f6268'; cx.font = `400 11px ${c.font}`; cx.fillText(/pdf$/i.test(x.p) ? 'PDF' : 'Page', X + 8, y + h - 9)
  } else if (!o.dense && w > 30) { cx.strokeStyle = '#6b6e75'; cx.lineWidth = 1.4; cx.save(); cx.translate(X + w / 2 - 9, y + h / 2 - 9); cx.scale(.75, .75); cx.stroke(PATHS[x.k] ??= new Path2D(icon(x.k).firstChild.getAttribute('d'))); cx.restore() }
  cx.globalAlpha = 1; if (o.dense) { if (m === 'keep') { cx.fillStyle = '#3fbf74'; cx.fillRect(X, y + h - 6, w, 6) } return }
  if (w > 40 && (x.k === 'video' || x.k === 'audio' || x.k === 'frames')) { const s = x.k === 'frames' ? num(x.n) + ' frames' : x.d ? secs(x.d) : x.k === 'video' ? 'video' : 'sound'; cx.font = `500 11px ${c.font}`; cx.textAlign = 'left'; cx.textBaseline = 'middle'; const q = cx.measureText(s).width; cx.fillStyle = 'rgba(16,17,19,.82)'; cx.beginPath(); cx.roundRect(X + 5, y + h - 22, q + 12, 17, 4); cx.fill(); cx.fillStyle = '#fff'; cx.fillText(s, X + 11, y + h - 13) }
  if (m === 'keep') { cx.fillStyle = '#3fbf74'; if (w > 26) { cx.beginPath(); cx.arc(X + w - 12, y + 12, 8, 0, 7); cx.fill(); cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X + w - 15.5, y + 12); cx.lineTo(X + w - 13, y + 14.8); cx.lineTo(X + w - 8.5, y + 9.2); cx.stroke() } else cx.fillRect(X, y + h - 7, w, 7) }
}
const PATHS = {}
function cover(cx, img, sx, sw, sh, x, y, w, h) { const r = Math.max(w / sw, h / sh), cw = w / r, ch = h / r; cx.drawImage(img, sx + (sw - cw) / 2, (sh - ch) / 2, cw, ch, x, y, w, h) }
const run = x => ({ key: x.fo, label: nice(x.fo), color: S.c.ink3 })
const tip = x => [baseOf(x.p), nice(x.fo) + ', ' + clock(x.t), x.k === 'video' && x.d ? secs(x.d) : bytes(x.s) + (x.n ? `, ${num(x.n)} frames` : '')]
function legend() { $('#key').replaceChildren(seg([['one', 'One at a time'], ['wall', 'Wall']], wall ? 'wall' : 'one', v => toggleWall(v === 'wall'), 'How to look')) }

// --- moving -----------------------------------------------------------------
function go(n, how, f) {
  pos = Math.max(0, Math.min(items.length - 1, n)); if (!items.length) { pos = -1; return A.draw() } frac = how === 'drag' || how === 'settle' ? f ?? 0 : 0
  if (how !== 'drag' && how !== 'settle') { S.fine = false; S.select(pos, how) } A.draw(); want(around(pos)); if (wall) { point(how !== 'wall'); return }
  show(how)
}
function scrub(n, f) { frac = f; if (!wall) { const x = items[pos]; if (film(x)) under(x); seek(f) } }
function step(d) { go(pos + d) }

// The big view. A small preview appears at once, and the real file follows when you pause.
function show(how) {
  const x = items[pos], hurry = how === 'drag' || how === 'play'; clearTimeout(settle); clearTimeout(chatT)
  if (shown !== x.i) { stopMedia(); shown = x.i; frame(x) } under(x)
  if (hurry) { if (how === 'drag') settle = setTimeout(() => real(x, false), 220); return } settle = setTimeout(() => real(x, how !== 'settle'), how === 'settle' ? 0 : 70); chatT = setTimeout(() => chat(x), 900)
}
function frame(x) {
  const vh = el('div', 'vh'), l = el('div', 'l'), nm = el('div', 'name'), h = el('h1'); h.append(el('span', '', nice(x.fo) + ' / '), x.k === 'frames' ? baseOf(dirOf(x.p)) : baseOf(x.p)); h.title = x.p; nm.append(h); const by = el('div', 'by'); by.id = 'by'; l.append(nm, by); vh.append(l)
  const act = el('div', 'act'); act.append(btn('Note', 'quiet', askNote, 'note', 'M'), btn('Pass', 'judge pass', () => judge('pass'), 'x', 'X'), btn('Keep', 'judge good', () => judge('keep'), 'check', 'K')); act.children[1].id = 'bx'; act.children[2].id = 'bk'; vh.append(act)
  const st = el('div', 'stage'), cv = el('canvas'); st.id = 'stage'; cv.id = 'under'; st.append(cv); const bar = el('div', 'bar'); bar.id = 'mbar'; $('#view').replaceChildren(vh); if (x.gone) { const s = el('div', 'say'); s.append(icon('off'), el('p', '', x.gone === 'replaced' ? 'A newer file has taken this one’s place' + (marks.get(x.i)?.copy ? '. This is the copy you kept.' : '. This is the preview Tape saved.') : 'The original was deleted' + (marks.get(x.i)?.copy ? '. This is the copy you kept.' : '. This is the preview Tape saved.'))); $('#view').append(s) }
  const n = marks.get(x.i)?.note; if (n) { const s = el('div', 'say warn'); s.id = 'saynote'; s.append(icon('note'), el('p', '', n), btn('Edit', '', askNote)); $('#view').append(s) } $('#view').append(st, bar); facts(x); tools(x); press()
}
function facts(x) {
  const b = $('#by'); if (!b) return; const w = x.who, kids = []; if (w) { const s = swatch({ k: w.sure ? 'sure' : 'likely', c: hue(w.agent) }); kids.push(s, el('b', '', (w.sure ? '' : 'Probably ') + w.agent)); if (w.session) { const c = el('span', 'chat', w.session); c.title = w.session; kids.push(c) } if (w.id) kids.push(btn('Copy command to reopen the chat', 'quiet sq tiny', () => copy(`cd ${JSON.stringify(w.cwd || '~')} && ${w.agent === 'Codex' ? 'codex resume' : 'claude --resume'} ${w.id}`, 'Copied. Paste it into a terminal to reopen the chat.'), 'chat')) }
  else if (x.asked) kids.push(el('span', '', x.asked === 2 ? 'No chat mentions this file' : 'Looking for the chat')); kids.push(el('time', '', clock(x.t)), el('span', 'dim', [x.w && `${x.w} × ${x.h}`, x.d && secs(x.d), x.n && num(x.n) + ' frames', bytes(x.s)].filter(Boolean).join(', '))); b.replaceChildren(...kids)
}
function tools(x) {
  const b = $('#mbar'), k = []; if (x.k === 'video' || x.k === 'audio' || x.k === 'frames') { const p = btn('Play', 'quiet sq', toggle, 'play', 'Enter'); p.id = 'mplay'; const tr = el('div', 'track'), f = el('i'), t = el('span', 'mt', '0:00'); tr.id = 'track'; t.id = 'mt'; tr.append(f); const to = e => { const r = tr.getBoundingClientRect(); media?.pause?.(); scrub(pos, Math.max(0, Math.min(.999, (e.clientX - r.left) / r.width))) }; tr.onpointerdown = e => { real(x, false); tr.setPointerCapture(e.pointerId); to(e) }; tr.onpointermove = e => e.buttons && to(e); k.push(p, tr, t); if (x.k !== 'frames') { const s = btn(sound || x.k === 'audio' ? 'Mute' : 'Sound on', 'quiet sq', () => setSound(!sound), sound || x.k === 'audio' ? 'sound' : 'mute', 'S'); s.id = 'msound'; k.push(s) } } else k.push(el('span', 'sp'))
  k.push(btn('Copy path', 'quiet', () => copy(x.p, 'Path copied.'), 'copy', 'C'), btn('Show in folder', 'quiet', () => reveal(x), 'folder', 'O')); b.replaceChildren(...k)
}
function press() { const x = items[pos]; if (!x || !$('#bk')) return; $('#bk').setAttribute('aria-pressed', M(x) === 'keep'); $('#bx').setAttribute('aria-pressed', M(x) === 'pass') }
function fitStage() { const x = items[pos]; if (x && $('#under')) under(x) }
function under(x) {
  const c = $('#under'), s = $('#stage'); if (!c || !s) return; const W = s.clientWidth, H = s.clientHeight, dpr = devicePixelRatio || 1; if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) } const g = c.getContext('2d'), p = pic(x); if (!p && A.playing) return; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H)
  if (!p) { if (pics.get(x.i)?.bad && !media) { g.fillStyle = '#9a9da4'; g.font = `400 14px ${S.c?.font}`; g.textAlign = 'center'; g.fillText('No preview was saved before the original went away', W / 2, H / 2) } return } let sx = 0, sw = p.img.naturalWidth, sh = p.img.naturalHeight; if (film(x)) [sx, sw, sh] = cellOf(p, frac)
  const P = x.k === 'audio' ? 40 : 20, up = film(x) || (x.w ?? 1e4) > sw ? 1e4 : 1, r = Math.min((W - P * 2) / sw, (H - P * 2) / sh, up), w = sw * r, h = sh * r; g.imageSmoothingQuality = 'high'; g.drawImage(p.img, sx, 0, sw, sh, (W - w) / 2, (H - h) / 2, w, h); if (x.k === 'audio') { g.fillStyle = '#ffd21f'; g.fillRect((W - w) / 2 + w * frac, (H - h) / 2 - 10, 2, h + 20) }
}
function real(x, auto) {
  const s = $('#stage'); if (!s || items[pos]?.i !== x.i) return; if (media) { if (!film(x)) return; seek(frac); return } const src = '/api/asset?id=' + x.i
  if (x.gone && !marks.get(x.i)?.copy && x.k !== 'frames') return
  if (x.k === 'image') { const i = el('img', 'real'); i.alt = baseOf(x.p); i.onload = () => { if (items[pos]?.i !== x.i) return; if (!x.w) { x.w = i.naturalWidth; x.h = i.naturalHeight; facts(x) } s.classList.add('ready') }; i.src = src; s.classList.remove('ready'); s.append(i); media = i; ahead() }
  else if (x.k === 'video') {
    const v = el('video', 'real'); v.muted = !sound; v.playsInline = true; v.loop = true; v.preload = 'auto'; v.src = src + (x.copy ? '&play=2' : /\.(mp4|webm|m4v)$/i.test(x.p) ? '' : '&play=1'); media = v; s.classList.remove('ready'); v.onseeked = () => { if (!S.drag) s.classList.add('ready') }; v.onloadeddata = () => { if (!x.d) { x.d = v.duration; facts(x) } if (frac) seek(frac); if (auto && !matchMedia('(prefers-reduced-motion: reduce)').matches && !A.playing) v.play().catch(() => { }); if (!frac) s.classList.add('ready') }
    if (!/\.(mp4|webm|m4v)$/i.test(x.p) && !x.d) $('#mt').textContent = ''
    v.onplay = v.onpause = () => { s.classList.add('ready'); if ($('#mplay')) setIcon($('#mplay'), v.paused ? 'play' : 'pause') }; v.onerror = () => { if (media !== v) return; if (x.copy) { v.remove(); media = null; $('#mt').textContent = 'This one can only be previewed' } else { x.copy = true; $('#mt').textContent = 'Making a copy your browser can play'; v.src = src + '&play=2' } }; v.onclick = toggle; s.append(v); tick(v, x)
  } else if (x.k === 'audio') { const a = el('audio'); a.src = src; media = a; a.onplay = a.onpause = () => { if ($('#mplay')) setIcon($('#mplay'), a.paused ? 'play' : 'pause') }; a.onloadedmetadata = () => { if (frac) seek(frac) }; s.onclick = e => { const p = pic(x); if (!p) return toggle(); const r = s.getBoundingClientRect(), w = r.width - 80; frac = Math.max(0, Math.min(.999, (e.clientX - r.left - 40) / w)); seek(frac); a.play().catch(() => { }) }; s.append(a); tick(a, x) }
  else if (x.k === 'frames') { const i = el('img', 'real'); i.alt = baseOf(dirOf(x.p)); media = { img: i, x, paused: true, pause() { this.paused = true; clearInterval(this.t); $('#mplay') && setIcon($('#mplay'), 'play') }, play() { this.paused = false; setIcon($('#mplay'), 'pause'); let t = performance.now(); this.t = setInterval(() => { const q = performance.now(); frac = (frac + (q - t) / 1000 * 24 / x.n) % 1; t = q; under(x); line(x) }, 60) } }; i.onload = () => { if (media?.paused) s.classList.add('ready') }; s.append(i); seek(frac); if (auto) media.play() }
  else if (x.k === 'page') { const f = el('iframe', 'real page'); f.title = baseOf(x.p); if (!/\.pdf$/i.test(x.p)) f.setAttribute('sandbox', 'allow-scripts'); f.src = /\.pdf$/i.test(x.p) ? src : `/page/${x.i}/${encodeURIComponent(baseOf(x.p))}`; s.append(f); s.classList.add('ready'); media = f }
  if (x.k !== 'image') line(x)
}
function ahead() { for (const d of [1, 2, -1]) { const x = items[pos + d]; if (x?.k === 'image' && !x.gone && x.s < 3e7) { const i = new Image(); i.src = '/api/asset?id=' + x.i } } }
function seek(f) { const x = items[pos], s = $('#stage'); if (x) line(x); if (!media || !x) return; if (x.k === 'frames') { under(x); s.classList.remove('ready'); clearTimeout(seek.t); seek.t = setTimeout(() => { if (media?.paused) media.img.src = `/api/frame?id=${x.i}&n=${Math.floor(f * x.n)}` }, 60); return } if (!(media.duration > 0)) return; if (S.drag || media.seeking) { s.classList.remove('ready'); if (x.k === 'audio') under(x); if (media.seeking) { clearTimeout(seek.t); seek.t = setTimeout(() => seek(frac), 60); return } } media.currentTime = f * media.duration; if (S.drag) media.pause() }
function tick(m, x) { const f = () => { if (media !== m) return; if (!m.paused && m.duration) { frac = m.currentTime / m.duration; if (x.k === 'audio') under(x); line(x); if (S.Q[pos] >= 60) { S.head = S.X[pos] + S.Q[pos] * frac; S.fine = true; S.soon() } } requestAnimationFrame(f) }; f() }
function line(x) { const t = $('#track i'), m = $('#mt'); if (!t) return; t.style.width = frac * 100 + '%'; const d = media?.duration || x.d; m.textContent = x.k === 'frames' ? `${num(Math.floor(frac * x.n) + 1)} of ${num(x.n)}` : d ? `${secs(frac * d)} of ${secs(d)}` : '' }
function stopMedia() { if (!media) return; media.pause?.(); if (media.tagName === 'VIDEO' || media.tagName === 'AUDIO') { media.removeAttribute('src'); media.load() } media.remove?.(); media.img?.remove(); media = null; const s = $('#stage'); if (s) { s.classList.remove('ready'); s.onclick = null } }
function toggle() { const x = items[pos]; if (!x || wall) return; A.stop(); if (!media) real(x, false); if (media?.paused) media.play?.()?.catch?.(() => { }); else media?.pause?.() }
function setSound(v) { sound = v; if (media && 'muted' in media) media.muted = !v; const b = $('#msound'); if (b) { setIcon(b, v ? 'sound' : 'mute'); b.setAttribute('aria-label', v ? 'Mute' : 'Sound on') } }
async function chat(x) { if (x.who || x.asked || A.playing) return; x.asked = 1; facts(x); try { x.who = (await get('/api/chat?id=' + x.i)).who ?? undefined } catch { } x.asked = 2; if (items[pos]?.i === x.i && !wall) facts(x) }

// --- judging ----------------------------------------------------------------
async function judge(m) {
  const x = items[pos]; if (!x) return; const same = M(x) === m, v = same ? '' : m
  try { marks.set(x.i, await post('/api/mark', { id: x.i, m: v })) } catch (e) { return toast(e.message) } S.marked(); foot(); if (wall) { const c = document.querySelector(`.cell[data-i="${x.i}"]`); if (c) dress(c, x) } press(); if (!same && pos < items.length - 1) go(pos + 1)
}
function askNote() {
  const x = items[pos]; if (!x) return; if (wall) toggleWall(false); let n = $('#note'); if (n) return n.querySelector('textarea').focus(); A.stop(); n = el('form', 'say'); n.id = 'note'; const t = el('textarea'); t.rows = 2; t.placeholder = 'What would make it better?'; t.setAttribute('aria-label', 'Note'); t.value = marks.get(x.i)?.note ?? ''
  const save = async () => { try { marks.set(x.i, await post('/api/mark', { id: x.i, note: t.value.trim() })); shown = null; show(); foot(); S.host.focus() } catch (e) { toast(e.message) } }; t.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save() } if (e.key === 'Escape') { n.remove(); S.host.focus() } }; n.onsubmit = e => e.preventDefault(); n.append(icon('note'), t, btn('Save note', 'main', save)); $('#saynote')?.remove(); $('#view .vh').after(n); t.focus()
}
async function reveal(x) { try { await post('/api/reveal', { id: x.i }) } catch (e) { toast(e.message) } }

// --- the wall ---------------------------------------------------------------
let rows = null, cellW = store.get('cell', 190), wallH = 0
function toggleWall(v) { wall = v; store.set('wall', v); legend(); stopMedia(); shown = null; clearTimeout(settle); if (!items.length) return; if (v) { grid(true) } else show() }
function grid(reset) {
  let g = $('#grid'); if (!g || reset) { g = el('div'); g.id = 'grid'; g.tabIndex = -1; g.append(el('div')); g.onscroll = cells; const top = el('div', 'bar walltop'), r = el('input'); r.type = 'range'; r.min = 90; r.max = 420; r.value = cellW; r.setAttribute('aria-label', 'Picture size'); r.oninput = () => { cellW = +r.value; store.set('cell', cellW); rows = null; grid(); point(true) }; top.append(el('b', '', folder ? nice(folder) : (found ? 'Matches' : 'Everything')), el('span', '', plural(items.length, 'item')), el('span', 'sp'), icon('image'), r); $('#view').replaceChildren(top, g); rows = null }
  const W = g.clientWidth - 32; if (!rows || rows.W !== W) { const n = Math.max(1, Math.floor((W + 8) / (cellW + 8))), w = (W - (n - 1) * 8) / n, h = w * .72; rows = []; rows.W = W; rows.w = w; rows.h = h; let y = 0, i = 0; while (i < items.length) { const d = new Date(items[i].t); d.setMinutes(0, 0, 0); let j = i; const end = +d + 36e5; while (j < items.length && items[j].t < end) j++; rows.push({ y, t: +d, c: j - i }); y += 40; for (; i < j; i += n) { rows.push({ y, a: i, b: Math.min(j, i + n) }); y += h + 8 } i = j; y += 8 } wallH = y; g.firstChild.style.height = y + 16 + 'px' } cells(); point(true)
}
function cells() {
  const g = $('#grid'); if (!g || !rows) return; const a = g.scrollTop - 400, b = g.scrollTop + g.clientHeight + 400, out = [], see = [], old = new Map([...g.firstChild.children].map(c => [c.dataset.i ?? c.dataset.t, c])); let lo = 0; for (const r of rows) { if (r.y > b) break; if (r.y + rows.h < a) continue
    if (r.t != null) { let h = old.get(String(r.t)); if (!h) { h = el('div', 'hour'); h.dataset.t = r.t; h.append(el('b', '', hm(r.t)), el('span', '', `${sameDay(r.t, Date.now()) ? 'Today' : longDay(r.t)}, ${plural(r.c, 'item')}`)) } h.style.top = r.y + 'px'; out.push(h); continue }
    for (let i = r.a; i < r.b; i++) { const x = items[i]; let c = old.get(x.i); if (!c) { c = el('div', 'cell'); c.dataset.i = x.i; c.append(el('div', 'pix')); c.title = x.p; dress(c, x); c.onclick = () => go(items.indexOf(x), 'wall'); c.ondblclick = () => { go(items.indexOf(x), 'wall'); toggleWall(false) }; if (film(x)) { c.onpointermove = e => { const q = c.getBoundingClientRect(); dress(c, x, Math.max(0, Math.min(.999, (e.clientX - q.left) / q.width))) }; c.onpointerleave = () => dress(c, x) } } c.classList.toggle('on', i === pos); c.style.cssText = `left:${16 + (i - r.a) * (rows.w + 8)}px;top:${r.y}px;width:${rows.w}px;height:${rows.h}px`; dress(c, x); out.push(c); see.push(x) } }
  g.firstChild.replaceChildren(...out); want(see)
}
function dress(c, x, f = .3) {
  const p = pic(x), d = c.firstChild, m = M(x); c.classList.toggle('keep', m === 'keep'); c.classList.toggle('pass', m === 'pass'); c.dataset.k = x.k; let s = c.children[1]; const t = x.k === 'video' || x.k === 'audio' ? x.d ? secs(x.d) : x.k : x.k === 'frames' ? num(x.n) + ' frames' : x.k === 'page' ? baseOf(x.p) : ''; if (t) { if (!s) c.append(s = el('span', 'tag')); s.textContent = t }
  if (!p) { if (!d.firstChild && x.k === 'page') d.append(icon('page')); return } const n = film(x) ? CELLS : 1, w = p.img.naturalWidth / n, h = p.img.naturalHeight, r = Math.min(rows.w / w, rows.h / h, n > 1 ? 9 : 3), W = w * r, H = h * r
  d.style.cssText = `width:${W}px;height:${H}px;background-image:url("${p.img.src}");background-size:${W * n}px ${H}px;background-position:${-Math.floor(f * n) * W * (n > 1)}px 0`
}
function point(scroll) { const g = $('#grid'); if (!g || !rows) return; if (scroll) { const r = rows.find(r => r.a <= pos && r.b > pos); if (r && (r.y < g.scrollTop + 8 || r.y + rows.h > g.scrollTop + g.clientHeight - 8)) g.scrollTop = r.y - (g.clientHeight - rows.h) / 2 } cells() }

function empty() { stopMedia(); shown = null; pos = -1; A.draw(); const b = el('div', 'blank'), f = kinds.size || folder || only !== 'all'; b.append(el('h1', '', query ? `Nothing matches “${query}”` : f ? 'Nothing here with these filters' : 'Nothing made in this stretch'), el('p', '', query ? 'Tape looks at file names, folders, chat names, and your notes.' : f ? 'Clear them to see everything again.' : total ? `There are ${plural(total, 'item')} from other times.` : 'The next picture, video, sound, or page will show up here.')); if (f && !query) b.append(btn('Clear filters', '', () => { kinds.clear(); store.set('kinds', []); folder = null; only = 'all'; filter() })); else if (!query && total) b.append(btn('Show everything', '', () => A.setRange('all'))); $('#view').replaceChildren(b) }
function none() { S.use({ draw() { }, width: () => 1, base: 26, tip: () => [], go() { } }); S.set([], -1); const b = el('div', 'blank'); b.append(el('h1', '', 'No folders watched yet'), el('p', '', 'Tell Tape where your agents save pictures, video, sound, and pages, then start it again:'), el('pre', '', 'tape add ~/path/to/outputs --assets\ntape')); $('#view').replaceChildren(b); $('aside').replaceChildren(); A.live(false, ''); A.draw() }

function key(ev) {
  const k = ev.key.toLowerCase(), x = items[pos], cols = rows ? Math.max(1, Math.floor((rows.W + 8) / (rows.w + 8))) : 1
  if (k === 'k') judge('keep'); else if (k === 'x') judge('pass'); else if (k === 'u') { if (x && M(x)) judge(M(x)) } else if (k === 'm') { ev.preventDefault(); askNote() } else if (k === 'g') toggleWall(!wall); else if (k === 's') setSound(!sound)
  else if (k === 'c' && x) copy(x.p, 'Path copied.'); else if (k === 'o' && x) reveal(x); else if (k === 'f' && !wall) { full = !full; $('#app').classList.toggle('full', full); setTimeout(fitStage) } else if (k === 'escape') { if (full) { full = false; $('#app').classList.remove('full'); setTimeout(fitStage) } }
  else if (k === 'enter') { ev.preventDefault(); wall ? toggleWall(false) : toggle() } else if ((k === ',' || k === '.') && film(x)) { media?.pause?.(); const d = k === '.' ? 1 : -1; scrub(pos, Math.max(0, Math.min(.999, frac + d / (x.n || (x.d || 5) * 25)))) }
  else if (k === 'arrowdown' || k === 'arrowup') { ev.preventDefault(); const d = k === 'arrowdown' ? 1 : -1; go(pos + d * (wall ? cols : 1)) }
}
