// Overview: every project on one clock. From far out, piles of work. Closer, single saves and
// pictures. Closer still, the code itself. Going in and coming back never loses your place.
import { $, el, get, btn, icon, seg, hue, lru, compare, thumb, SLOTS, time, hm, day, longDay, sameDay, clock, span, num, short, plural, nice, baseOf, dirOf, store, secs, bytes } from './core.js'
import { rank } from './diff.js'
import { drawAsset, want, picOf, onPic, loadAssets, markOf, folderOf } from './assets.js'

const GUT = 212, TOP = 34, GAP = 10, MIN = 78, FULL = 440, MINI = 64, still = matchMedia('(prefers-reduced-motion: reduce)')
let A, C, lanes = [], items = [], pos = -1, stamp = null, all = null, code = [], win = null, home = null, anim = null, top = 0, hover = null, drag = null, queued = false, live = null, key0 = null, tiles = [], names = [], head = null, busy = 0
const texts = lru(200), diffs = lru(600)

export const mode = {
  name: 'overview',
  init(app) { A = app; onPic(() => A.mode === mode && soon()) },
  async enter() { shell(); if (key0 !== A.rangeKey || !home || A.rangeKey === 'pick') await load(); else { measure(); soon(); say() } live = A.listen('*') },
  leave() { live?.close(); live = null; $('#app').classList.remove('wide') }, range: () => load(),
  go, key, look: (a, b) => { look(a, b, true) }, now: () => out(), step: d => go(pos + d), get items() { return items }, get pos() { return pos },
  play: n => go(n, 'play'), hold: () => 50, stride: s => Math.max(1, Math.ceil(items.length / (+s.slice(1) * 20))), speeds: [['s10', 'All in 10 seconds'], ['s30', 'All in 30 seconds'], ['s60', 'All in 1 minute']],
  playing(on) { busy = on ? 1 : 0; if (on && pos < 0) pos = -1; soon() },
  labels: () => ['Moment', 'moments', 'Latest'], readout: () => head ?? items[pos]?.t ?? null, resize() { measure(); soon() }, legend() { $('#key').replaceChildren() },
  zoom: v => { const full = home[1] - home[0], w = full * Math.pow(4000 / full, v), m = anchor(), k = Math.max(0, Math.min(1, (m - win[0]) / (win[1] - win[0]))); look(m - w * k, m + w * (1 - k)) }, zoomBy: d => zoomAt(d > 0 ? .5 : 2, anchor(), true),
  get zoomed() { return win ? Math.log((win[1] - win[0]) / (home[1] - home[0])) / Math.log(4000 / (home[1] - home[0])) : 0 },
  get window() { return win }, get story() { return tally(win[0], win[1]) }, sharing: () => ({ code, all, lanes, items: items.filter(x => x.t >= win[0] && x.t <= win[1]), a: zoomedOut() ? items[0]?.t : win[0], b: zoomedOut() ? items.at(-1)?.t : win[1], r: tally(win[0], win[1]) }),
}

async function load() {
  const k = A.rangeKey, [from, to] = A.range; if (!all) $('#ov p').textContent = 'Gathering everything'
  const [c, a] = await Promise.all([get(`/api/changes?since=${Math.max(0, from)}${to < Infinity ? '&until=' + to : ''}`), A.assets ? loadAssets(from, to) : { items: [] }]); if (k !== A.rangeKey || A.mode !== mode) return
  code = c.projects; all = a.items; key0 = k; build()
  const t = items.map(x => x.t), first = t.length ? t.length > 400 ? Math.max(t[0], t[Math.floor(t.length * .01)] - (t.at(-1) - t[Math.floor(t.length * .01)]) * .04) : t[0] : Date.now() - 36e5, last = to < Infinity ? to : Math.max(t.at(-1) ?? 0, Date.now() - 1)
  const pad = Math.max(3e4, (last - Math.max(from, first)) * .015); home = [Math.max(from, first) - pad, last + Math.max(pad, (last - Math.max(from, first)) * .075)]; win = [...home]; head = null; pos = items.length - 1; top = 0; A.live(A.projects.some(p => p.recording) || a.watching, a.watching || A.projects.some(p => p.recording) ? 'Watching' : 'Not recording'); measure(); lanes.forEach(l => l.h = l.to); soon(); say(); A.draw(); A.zoomed()
}
function build() { ({ lanes, items } = arrange(code, all)) }
export function arrange(code, all) {
  const m = new Map(), put = (id, o) => m.get(id) ?? (m.set(id, o = { id, list: [], h: 0, to: 0, ...o }), o)
  for (const p of code) { const l = put('c' + p.id, { kind: 'code', name: p.name, p }); for (const s of p.saves) l.list.push({ ...s, lane: l, code: true }) }
  for (const x of all) { const l = put('a' + x.fo, { kind: 'assets', name: x.fo }); l.list.push(x) }
  const lanes = [...m.values()]; for (const l of lanes) l.last = l.list.at(-1).t; lanes.sort((a, b) => (b.kind === 'code') - (a.kind === 'code') || b.last - a.last)
  return { lanes, items: merge(lanes.flatMap(l => l.kind === 'code' ? l.list : []).sort((a, b) => a.t - b.t), all) }
}
function merge(a, b) { const o = []; let i = 0, j = 0; while (i < a.length || j < b.length) o.push(j >= b.length || (i < a.length && a[i].t <= b[j].t) ? a[i++] : b[j++]); return o }
export function changed() { clearTimeout(changed.t); changed.t = setTimeout(async () => { if (A.mode !== mode || A.playing || drag) return changed(); const [w, h, p, follow, s, d] = [win, home, items[pos], pos >= items.length - 1, top, head], full = w && w[0] === h[0] && w[1] === h[1]; await load(); if (!full) { win = w; top = s; head = d; if (!follow) pos = items.findIndex(x => x.i === p?.i); measure(); lanes.forEach(l => l.h = l.to) } soon(); say(); A.draw(); A.zoomed() }, 1500) }

function shell() {
  $('#app').classList.add('wide'); $('aside').replaceChildren(); $('#unprot').hidden = true; $('#proj').replaceChildren()
  const o = el('div'), band = el('div', 'band'), l = el('div', 'l'), m = el('canvas'), cv = el('canvas'), mini = el('canvas'); o.id = 'ov'; m.id = 'mon'; m.setAttribute('aria-hidden', 'true'); cv.id = 'lanes'; cv.tabIndex = 0; cv.setAttribute('role', 'application'); cv.setAttribute('aria-label', 'Everything made in this stretch. Arrow keys move, plus and minus zoom, Enter opens.'); mini.id = 'mini'; mini.setAttribute('aria-hidden', 'true')
  l.append(el('h1'), el('p'), el('div', 'chips')); band.append(l, m); o.append(band, cv, mini); $('#view').replaceChildren(o); events(cv, mini)
}

// --- the words at the top ---------------------------------------------------
export function tally(a, b, src) {
  const code_ = src?.code ?? code, all_ = src?.all ?? all ?? []
  const r = { files: 0, add: 0, del: 0, saves: 0, chats: new Set(), kinds: {}, open: 0, fix: 0, good: 0, flags: [], keep: 0, left: 0, made: 0, a, b, code: [] }, inside = x => x.t >= a && x.t <= b, whole = src || home && a <= home[0] && b >= home[1]
  for (const p of code_) { const s = p.saves.filter(inside); if (!s.length) continue; const ps = new Set(s.map(x => x.p)); r.saves += s.length; if (!whole) for (const x of s) { r.add += x.add; r.del += x.del } for (const x of s) if (x.who && !x.who.unsure) r.chats.add(x.who.agent + x.who.session); for (const f of p.files) if (ps.has(f.p)) { r.files++; if (whole) { r.add += f.add; r.del += f.del } if (f.mark === 'good') r.good++; else if (f.mark === 'fix') r.fix++; else r.open++; for (const g of f.flags) r.flags.push({ p, f, g }) } r.code.push(p.id) }
  for (const x of all_) if (inside(x)) { r.kinds[x.k] = (r.kinds[x.k] ?? 0) + 1; r.made++; const m = markOf(x); if (m === 'keep') r.keep++; if (!m) r.left++; if (x.who?.session) r.chats.add(x.who.agent + x.who.session) }
  return r
}
const NAME = { image: 'picture', video: 'video', audio: 'sound', frames: 'frame run', page: 'page' }
export const when = (a, b) => { const n = Date.now(); if (Math.abs(b - n) < 12e4 * 5 && n - a < 26 * 36e5) return 'In the last ' + words(b - a); return sameDay(a, b) ? `${sameDay(a, n) ? 'Today' : longDay(a)}, ${hm(a)} to ${hm(b)}` : `${day(a)} to ${day(b)}` }
const words = ms => { const m = Math.round(ms / 6e4), h = Math.round(m / 60); return m < 2 ? 'minute' : m < 100 ? m + ' minutes' : h < 36 ? h + ' hours' : Math.round(h / 24) + ' days' }
export function headline(r) {
  const bits = []; if (r.files) bits.push(plural(r.files, 'file') + ' changed'); for (const k of ['image', 'video', 'audio', 'page', 'frames']) if (r.kinds[k]) bits.push(plural(r.kinds[k], NAME[k])); const two = bits.slice(0, 3), rest = bits.slice(3)
  return { two, rest, text: two.length ? two.join(two.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ', and $1') : 'Nothing in this stretch' }
}
function say() {
  if (!win || !$('#ov')) return; const r = tally(win[0], win[1]), { two, rest, text } = headline(r); $('#ov h1').textContent = text
  const p = [when(win[0], win[1])]; if (r.files) p.push(`+${num(r.add)} −${num(r.del)} lines`); if (r.chats.size) p.push(plural(r.chats.size, 'chat')); p.push(...rest); $('#ov p').textContent = p.join('   ')
  const c = []; if (r.open) c.push(btn(`${plural(r.open, 'file')} to check`, '', () => toCode(), 'check')); if (r.flags.length) { r.flags.sort((a, b) => rank(a.g) - rank(b.g)); const n = new Set(r.flags.map(x => x.p.id + x.f.p)).size, b = btn(`${plural(n, 'file')} flagged`, 'warn', () => { const x = r.flags[0]; toCode(x.p.id, x.f) }, 'flag'); b.title = [...new Set(r.flags.map(x => baseOf(x.f.p) + ': ' + x.g))].slice(0, 12).join('\n'); c.push(b) } if (r.left) c.push(btn(`${num(r.left)} new to look at`, '', () => toAssets(), 'image')); if (r.keep) c.push(btn(`${num(r.keep)} kept`, 'quiet', () => toAssets(null, 'keep'))); if (r.fix) c.push(el('span', 'note', `${plural(r.fix, 'file')} waiting on a fix`)); if (!two.length) { const i = lo(items, win[1]), near = [items[lo(items, win[0]) - 1], items[i]], R = win[1] - win[0]; near.forEach((x, k) => x && c.push(btn(k ? 'Next work' : 'Work before this', '', () => { pos = items.indexOf(x); head = null; look(x.t - R / 2, x.t + R / 2); A.draw() }, k ? 'right' : 'back'))) } $('#ov .chips').replaceChildren(...c)
}

// --- where things go --------------------------------------------------------
const X = t => GUT + (t - win[0]) / (win[1] - win[0]) * (W() - GUT - 14), T = x => win[0] + (x - GUT) / (W() - GUT - 14) * (win[1] - win[0]), W = () => $('#lanes')?.clientWidth || 0, H = () => $('#lanes')?.clientHeight || 0
const lo = (l, t) => { let a = 0, b = l.length; while (a < b) { const m = a + b >> 1; l[m].t < t ? a = m + 1 : b = m } return a }
function measure() {
  if (!win || !$('#lanes')) return; const pad = (win[1] - win[0]) * .02, on = lanes.filter(l => { const i = lo(l.list, win[0] - pad); l.a = i; l.b = lo(l.list, win[1] + pad); return l.b > i }), room = H() - TOP - 10, each = on.length ? Math.max(MIN, Math.min(FULL, room / on.length - GAP)) : 0
  for (const l of lanes) l.to = 0; for (const l of on) l.to = each; const sum = on.length * (each + GAP); measure.max = Math.max(0, sum - room); top = Math.max(0, Math.min(measure.max, top))
}
function look(a, b, quick) {
  const full = home[1] - home[0], w = Math.max(2500, Math.min(full, b - a)); let m = (a + b) / 2; a = Math.max(home[0], m - w / 2); b = a + w; const end = Math.max(home[1], (items.at(-1)?.t ?? 0) + w * .6); if (w >= full - 1) { a = home[0]; b = home[1] } else if (b > end) { b = end; a = b - w }
  if (quick || still.matches) { win = [a, b]; anim = null; measure(); soon(); after() } else { anim = { from: [...win], to: [a, b], t: performance.now(), ms: 420 }; soon() }
}
const after = () => { after.t ??= setTimeout(() => { after.t = null; if (A.mode === mode && win) { say(); A.zoomed() } }, 60) }
// Zooming with a button or key holds on to the playhead if it is in view, or else the nearest thing to the middle.
function anchor() { const [a, b] = anim?.to ?? win, h = head ?? items[pos]?.t; if (h != null && h >= a && h <= b) return h; const m = (a + b) / 2, i = lo(items, m), x = items[i], y = items[i - 1]; const n = !x || (y && m - y.t < x.t - m) ? y : x; return n && n.t >= a && n.t <= b ? n.t : m }
function zoomAt(k, t, smooth) { const [a, b] = anim?.to ?? win; if (k < 1 && b - a <= 2600) return; const w = (b - a) * k; let at = (t - a) / (b - a); if (smooth && k < 1) at += (.4 - at) * .4; look(t - w * at, t + w * (1 - at), !smooth) }
function out() { if (!home) return; if (anim ? false : win[0] === home[0] && win[1] === home[1]) { go(items.length - 1); return } head = null; look(home[0], home[1]); pos = items.length - 1; A.draw() }
export const zoomedOut = () => !!home && win[0] === home[0] && win[1] === home[1]

// --- drawing ----------------------------------------------------------------
function soon() { if (!queued) { queued = true; requestAnimationFrame(paint) } }
function fit(cv) { const w = cv.clientWidth, h = cv.clientHeight, d = devicePixelRatio || 1; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d) } const cx = cv.getContext('2d'); cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, w, h); return cx }
function paint(now) {
  queued = false; const cv = $('#lanes'); if (!cv || !win || A.mode !== mode || !cv.clientWidth) return; C = A.strip.c ?? A.strip.colors()
  if (anim) { const k = Math.min(1, (now - anim.t) / anim.ms), e = 1 - Math.pow(1 - k, 3), L = (i, j) => anim.from[i] + (anim.to[i] - anim.from[i]) * j, wa = anim.from[1] - anim.from[0], wb = anim.to[1] - anim.to[0], w = wa * Math.pow(wb / wa, e), f = Math.abs(wb - wa) < 1 ? e : (w - wa) / (wb - wa), a = L(0, f); win = [a, a + w]; if (k >= 1) { win = anim.to; anim = null; after() } measure(); soon() }
  let moving = false; for (const l of lanes) { const d = l.to - l.h; if (Math.abs(d) > .6 && !still.matches) { l.h += d * .28; moving = true } else l.h = l.to } if (moving) soon()
  draw(fit(cv), cv.clientWidth, cv.clientHeight); minimap(); monitor(); const see = tiles.filter(t => t.x.k).map(t => t.x); if (see.length) want(see, true)
}
function draw(cx, w, h) {
  cx.textBaseline = 'middle'; tiles = []; names = []
  // days and hours
  const R = win[1] - win[0], st = [1 / 60, 1 / 12, 1 / 4, 1 / 2, 1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080, 43200].map(m => m * 6e4).find(s => s / R * (w - GUT) > 92) ?? 7776e6, tz = new Date(win[0]).getTimezoneOffset() * 6e4; cx.font = `400 12px ${C.font}`; cx.textAlign = 'center'
  for (let t = Math.ceil((win[0] - tz) / st) * st + tz; t <= win[1]; t += st) { const x = X(t), mid = (t - tz) % 864e5 === 0; if (x < GUT) continue; cx.fillStyle = C.rail; cx.globalAlpha = mid ? 1 : .45; cx.fillRect(x, TOP - 6, 1, h); cx.globalAlpha = 1; cx.fillStyle = mid ? C.ink : C.ink3; if (x > GUT + 20 && x < w - 24) cx.fillText(st >= 864e5 || mid ? day(t) : st < 6e4 ? time(t).replace(/\s.M/, '') : hm(t), x, 14) }
  cx.save(); cx.beginPath(); cx.rect(0, TOP - 4, w, h - TOP + 4); cx.clip(); let y = TOP - top
  for (const l of lanes) { if (l.h < 1) continue; if (y + l.h > TOP - 20 && y < h) lane(cx, l, y, w); y += l.h + GAP * Math.min(1, l.h / MIN) }
  cx.restore(); if (measure.max > 0) { const k = (h - TOP) / (h - TOP + measure.max); cx.fillStyle = C.rail; cx.beginPath(); cx.roundRect(w - 6, TOP + top * k, 4, (h - TOP) * k, 2); cx.fill() }
  const t = head ?? items[pos]?.t; if (t != null && t >= win[0] && t <= win[1]) { const x = X(t); cx.strokeStyle = '#17181a'; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(x, 26); cx.lineTo(x, h); cx.stroke(); cx.strokeStyle = C.mark; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x, 26); cx.lineTo(x, h); cx.stroke(); cx.beginPath(); cx.moveTo(x - 8, 20); cx.lineTo(x + 8, 20); cx.lineTo(x + 8, 25); cx.lineTo(x, 32); cx.lineTo(x - 8, 25); cx.closePath(); cx.fillStyle = C.mark; cx.strokeStyle = '#17181a'; cx.lineWidth = 1.5; cx.fill(); cx.stroke() }
}
function lane(cx, l, y, w) {
  const h = l.h; cx.globalAlpha = Math.min(1, h / 40); cx.fillStyle = C.groove; cx.beginPath(); cx.roundRect(GUT - 6, y, w - GUT + 6, h, 8); cx.fill()
  if (h > 30) {
    const mine = l.list.slice(l.a, l.b), top = y + Math.min(24, h / 2 - 8); cx.textAlign = 'left'; cx.fillStyle = hover?.lane === l ? C.ink : C.ink; cx.font = `500 14px ${C.font}`; cx.fillText(cut(cx, l.kind === 'code' ? l.name : nice(l.name), GUT - 46), 32, top); cx.save(); cx.translate(8, top - 8); cx.scale(.68, .68); cx.strokeStyle = C.ink3; cx.lineWidth = 2; cx.lineJoin = cx.lineCap = 'round'; cx.stroke(l.kind === 'code' ? CODE : PIC); cx.restore()
    cx.font = `400 12px ${C.font}`; cx.fillStyle = C.ink3; let sub; if (l.kind === 'code') sub = `${plural(new Set(mine.map(s => s.p)).size, 'file')}, ${plural(mine.length, 'save')}`; else { const n = {}; for (const x of mine) n[x.k] = (n[x.k] ?? 0) + 1; sub = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => plural(v, NAME[k])).join(', ') }; cx.fillText(sub, 32, top + 18)
    if (h > 74) { const seen = new Map(); for (const s of mine) if (s.who?.agent && !s.who.unsure) seen.set(s.who.agent + s.who.session, s.who); let q = top + 38; for (const v of [...seen.values()].reverse().slice(0, Math.max(1, Math.floor((h - 66) / 17)))) { if (q > y + h - 8) break; cx.fillStyle = hue(v.agent); cx.beginPath(); cx.roundRect(12, q - 5, 13, 9, 2); cx.fill(); cx.fillStyle = C.ink2; cx.fillText(cut(cx, v.session || v.agent, GUT - 46), 32, q); q += 17 } } names.push({ l, y, h })
  }
  // One tile per item when there is room. Otherwise neighbours share a tile, which shows the biggest of them.
  const th = h - 14, base = Math.max(44, Math.min(150, th * (l.kind === 'code' ? .82 : 1.12))), list = l.list; let last = null; const mine = []
  for (let i = l.a; i < l.b;) { const x = X(list[i].t); if (last && x < last.X + last.w + 3) { const end = Math.max(i + 1, Math.min(l.b, lo(list, T(last.X + last.w + 3)))); last.n += end - i; const step = Math.max(1, Math.floor((end - i) / 12)); for (let j = i; j < end; j += step) last.x = best(last.x, list[j]); last.b = end; i = end; continue } mine.push(last = { X: x, w: base, x: list[i], n: 1, l, a: i, b: i + 1, y: y + 7, h: th }); i++ }
  mine.forEach((t, i) => { const room = (mine[i + 1]?.X ?? w + 400) - t.X - 4, x = t.x, most = t.n > 1 && l.kind === 'code' ? base * 1.25 : l.kind === 'code' ? 560 : x.k === 'video' || x.k === 'frames' ? th * 5 : x.w && x.h ? Math.max(base, Math.min(th * 2.2, th * x.w / x.h)) : base * 1.3; t.w = Math.max(base, Math.min(room, most)) })
  cx.save(); cx.beginPath(); cx.rect(GUT - 6, y, w - GUT + 6, h); cx.clip(); for (const t of mine) if (t.X + t.w > GUT - 6 && t.X < w) { tile(cx, t); tiles.push(t) } cx.restore(); cx.globalAlpha = 1
}
const PIC = new Path2D('M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4'), CODE = new Path2D('m8 7-5 5 5 5M16 7l5 5-5 5'), best = (a, b) => a.code ? (b.add + b.del > a.add + a.del ? b : a) : markOf(b) === 'keep' && markOf(a) !== 'keep' ? b : markOf(a) === 'keep' ? a : b.k === 'video' && a.k !== 'video' ? b : a
const cut = (cx, s, w) => { if (cx.measureText(s).width <= w) return s; while (s.length > 2 && cx.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…' }
function tile(cx, t) {
  const { X: x, y, w, h, n } = t, a = cx.globalAlpha, at = head ?? items[pos]?.t, late = busy && t.l.list[t.a].t > at; if (late) cx.globalAlpha = a * .16
  if (n > 1) for (const k of n > 8 ? [2, 1] : [1]) { cx.fillStyle = C.film; cx.globalAlpha = (late ? .1 : .4) * a; cx.beginPath(); cx.roundRect(x + k * 3, y - k * 3 + 2, w, h, 5); cx.fill() } cx.globalAlpha = late ? a * .16 : a
  cx.save(); cx.beginPath(); cx.roundRect(x, y + (n > 1 ? 2 : 0), w, h - (n > 1 ? 2 : 0), 5); cx.clip(); cx.fillStyle = C.film; cx.fillRect(x, y, w, h); if (t.x.code) codeTile(cx, t); else drawAsset(cx, t.x, x, y, w, h, {})
  if (n > 1) { const s = '+' + short(n - 1); cx.font = `600 11.5px ${C.font}`; const q = cx.measureText(s).width; cx.fillStyle = 'rgba(16,17,19,.86)'; cx.beginPath(); cx.roundRect(x + w - q - 15, y + 7, q + 10, 18, 4); cx.fill(); cx.fillStyle = '#fff'; cx.textAlign = 'left'; cx.fillText(s, x + w - q - 10, y + 16.5) } cx.restore()
  const cur = items[pos], on = cur && !busy && (t.x === cur || (t.n > 1 && t.l.list[t.a].t <= cur.t && t.l.list[t.b - 1].t >= cur.t && t.l === laneOf(cur))); if (on || hover?.tile && hover.tile.l === t.l && hover.tile.a === t.a) { cx.strokeStyle = on ? C.mark : C.ink; cx.lineWidth = on ? 3 : 1.5; cx.beginPath(); cx.roundRect(x - 1, y - 1, w + 2, h + 2, 6); cx.stroke() } cx.globalAlpha = a
}
const laneOf = x => x.lane ?? lanes.find(l => l.kind === 'assets' && l.name === x.fo)
export { codeTile, diff as diffOf, best, laneOf }
function codeTile(cx, { x, X: q, y, w, h, n, anon, bars }) {
  const gone = x.op === 'delete', e = diff(x), foot = h > 60 && !anon ? 22 : 0; const text = !bars && w > 170 && h > 90; if (gone && !text) { cx.fillStyle = '#a5261c'; cx.fillRect(q, y, w, h) }
  cx.textAlign = 'left'
  if (e && text) { const rows = e.d.rows, i = Math.max(0, (e.d.hunks[0]?.[0] ?? 0) - (h > 160 ? 2 : 1)), size = Math.min(12.5, 9.5 + h / 90), lh = size * 1.45; cx.font = `400 ${size}px "IBM Plex Mono", ui-monospace, monospace`; for (let k = 0; k * lh < h - foot - 8 && rows[i + k]; k++) { const r = rows[i + k], yy = y + 6 + k * lh; if (r.t) { cx.fillStyle = r.t === 1 ? 'rgba(79,213,131,.17)' : 'rgba(255,122,109,.2)'; cx.fillRect(q, yy, w, lh) } cx.fillStyle = r.t === 1 ? '#8ff0b4' : r.t === 2 ? '#ffb1a8' : '#a4a8b0'; cx.fillText(r.x.slice(0, 130).replace(/\t/g, '  '), q + 10, yy + lh / 2 + .5) } }
  else if (e) { const o = e.o, pitch = Math.min(6, (h - foot - 10) / SLOTS); for (let r = 0; r < o.length; r++) { const [t, ind, len] = o[r]; if (!len) continue; cx.fillStyle = gone ? '#ffd9d4' : t === 1 ? '#4fd583' : t === 2 ? '#ff7a6d' : '#74777e'; const x0 = ind * (w - 12) * .7; cx.fillRect(q + 6 + x0, y + 6 + r * pitch, Math.max(2, Math.min(w - 12 - x0, len * (w - 12))), Math.max(1.4, pitch * .6)) } }
  if (foot) { cx.fillStyle = 'rgba(12,13,15,.92)'; cx.fillRect(q, y + h - foot, w, foot); if (x.who?.agent && !x.who.unsure) { cx.fillStyle = hue(x.who.agent); cx.fillRect(q, y + h - foot, w, 2) } cx.font = `500 11.5px ${C.font}`; cx.fillStyle = '#fff'; const s = w > 130 ? (x.add ? '+' + x.add : '') + (x.del ? ' −' + x.del : '') : ''; cx.fillText(cut(cx, baseOf(x.p), w - 14 - (s ? cx.measureText(s).width + 10 : 0)), q + 7, y + h - foot / 2 + 1); if (s) { cx.textAlign = 'right'; cx.fillStyle = '#b9bcc3'; cx.fillText(s, q + w - 7, y + h - foot / 2 + 1); cx.textAlign = 'left' } }
}
const asking = new Set()
function diff(x) {
  const k = x.lane.p.id + x.i, d = diffs.get(k); if (d || asking.has(k) || asking.size > 12) return d; asking.add(k); const t = async i => { if (!i) return ''; const u = `/api/file?project=${encodeURIComponent(x.lane.p.id)}&id=${i}`; let s = texts.get(u); if (s === undefined) { const r = await fetch(u); s = r.ok ? await r.text() : ''; texts.set(u, s) } return s }
  Promise.all([t(x.b), x.op === 'delete' ? '' : t(x.i)]).then(([a, b]) => { const d = compare(a, b); diffs.set(k, { d, ...thumb(d) }) }, () => diffs.set(k, { d: { rows: [], hunks: [] }, o: [] })).finally(() => { asking.delete(k); soon() })
}
function minimap() {
  const cv = $('#mini'), cx = fit(cv), w = cv.clientWidth, h = cv.clientHeight, m = x => GUT + (x - home[0]) / (home[1] - home[0]) * (w - GUT - 14)
  if (!stamp || stamp.w !== w || stamp.all !== items) { const n = Math.ceil((w - GUT) / 3), a = new Uint32Array(n), b = new Uint32Array(n); let top = 1; for (const x of items) { const i = Math.max(0, Math.min(n - 1, Math.floor((m(x.t) - GUT) / 3))), q = x.code ? a : b; q[i]++; top = Math.max(top, q[i]) } stamp = { w, all: items, a, b, top } }
  cx.fillStyle = C.groove; cx.beginPath(); cx.roundRect(GUT - 6, 4, w - GUT + 6, h - 8, 7); cx.fill(); const mid = h / 2, s = v => v ? 2 + (mid - 10) * Math.log2(1 + v) / Math.log2(1 + stamp.top) : 0
  for (let i = 0; i < stamp.a.length; i++) { cx.fillStyle = C.ink2; let v = s(stamp.a[i]); cx.fillRect(GUT + i * 3, mid - v, 2.2, v); cx.fillStyle = C.ink3; v = s(stamp.b[i]); cx.fillRect(GUT + i * 3, mid + 1, 2.2, v) }
  const a = m(win[0]), b = Math.max(m(win[1]), a + 8); cx.fillStyle = C.bench; cx.globalAlpha = .62; cx.fillRect(GUT - 6, 3, a - GUT + 6, h - 6); cx.fillRect(b, 3, w - b, h - 6); cx.globalAlpha = 1; cx.strokeStyle = C.ink; cx.lineWidth = 2; cx.beginPath(); cx.roundRect(a, 3, b - a, h - 6, 6); cx.stroke(); cx.fillStyle = C.ink; for (const x of [a, b]) { cx.beginPath(); cx.roundRect(x - 3, mid - 10, 6, 20, 3); cx.fill() }
  cx.textAlign = 'left'; cx.font = `400 12px ${C.font}`; cx.fillStyle = C.ink3; cx.fillText('Code', 32, mid - 9); cx.fillText('Everything else', 32, mid + 10); const t = head ?? items[pos]?.t; if (t != null) { cx.fillStyle = C.mark; cx.fillRect(m(t) - 1, 3, 2.5, h - 6) }
}
function monitor() {
  const cv = $('#mon'), cx = fit(cv), w = cv.clientWidth, h = cv.clientHeight, x = hover?.tile?.x ?? items[Math.max(0, pos)]; cx.fillStyle = C.film; cx.fillRect(0, 0, w, h); if (!x) return; if (x.code) return codeTile(cx, { x, X: 0, y: 0, w, h, n: 1 }); const p = picOf(x); if (p) drawAsset(cx, x, 0, 0, w, h, { whole: true }); else drawAsset(cx, x, 0, 0, w, h, {})
}

// --- moving -----------------------------------------------------------------
function go(n, how) {
  if (!items.length) return A.draw(); pos = Math.max(0, Math.min(items.length - 1, n)); head = null; const x = items[pos], R = win[1] - win[0]
  if (how !== 'play') { if (x.t < win[0] || x.t > win[1]) look(x.t - R / 2, x.t + R / 2, true); const l = laneOf(x); if (l && measure.max > 0) { let y = 0; for (const q of lanes) { if (q === l) break; if (q.to) y += q.to + GAP } if (y < top) top = y; if (y + l.to > top + H() - TOP) top = Math.min(measure.max, y + l.to - H() + TOP + 10) } }
  else { const k = []; for (let i = 0; i < 30; i++) { const q = items[pos + i * mode.stride(A.speed)]; if (q?.k) k.push(q) } want(k, true) } soon(); A.draw()
}
// One step further in: a pile opens up, a single thing opens in full.
function into(t) {
  if (t.n > 1 && win[1] - win[0] > 3000) { const l = t.l.list, a = l[t.a].t, b = l[t.b - 1].t, m = Math.max(1200, (b - a) * .12); pos = items.indexOf(t.x); head = null; look(a - m, b + m + (b - a) * .08); A.draw(); return }
  open(t.x)
}
function open(x) { if (!x) return; pos = items.indexOf(x); if (x.code) A.dive('code', { project: x.lane.p.id, save: x.i, range: null }); else A.dive('assets', { id: x.i, folder: null }) }
function toCode(id, f) { const r = tally(win[0], win[1]); A.dive('code', { project: id ?? r.code[0], file: f?.p, range: zoomedOut() ? null : [...win] }) }
function toAssets(folder, only) { A.dive('assets', { folder, only: only ?? 'all', range: zoomedOut() ? null : [...win] }) }
function events(cv, mini) {
  const at = (e, c = cv) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }, hit = (x, y) => x > GUT - 6 && y > TOP ? tiles.find(t => x >= t.X && x <= t.X + t.w && y >= t.y && y <= t.y + t.h) : null
  cv.onpointermove = e => { const [x, y] = at(e); if (drag) { const d = x - drag.x; if (Math.abs(d) > 3) drag.moved = true; if (drag.moved && x !== drag.last) { const s = (drag.last - x) / (W() - GUT - 14) * (win[1] - win[0]); drag.last = x; look(win[0] + s, win[1] + s, true) } return } const tile = hit(x, y), l = x < GUT ? names.find(n => y >= n.y && y <= n.y + n.h)?.l : null; if (tile?.x !== hover?.tile?.x || l !== hover?.lane) { hover = { tile, lane: l }; cv.style.cursor = tile || l ? 'pointer' : 'grab'; cv.title = l ? `Open ${l.kind === 'code' ? l.name : nice(l.name)}` : ''; tip(tile); soon() } }
  cv.onpointerleave = () => { hover = null; tip(); soon() }
  cv.onpointerdown = e => { if (e.button) return; A.stop(); const [x, y] = at(e); drag = { x, last: x, y }; cv.setPointerCapture(e.pointerId) }
  cv.onpointerup = e => { const d = drag; drag = null; if (!d || d.moved) return; const [x, y] = at(e), t = hit(x, y), l = x < GUT && names.find(n => y >= n.y && y <= n.y + n.h)?.l; if (l) return l.kind === 'code' ? toCode(l.p.id) : toAssets(l.name); if (t) { const same = items[pos] === t.x && head == null; if (same || t.n > 1) return into(t); pos = items.indexOf(t.x); head = null } else if (x > GUT) { head = T(x); pos = Math.max(0, lo(items, head) - 1) } soon(); A.draw() }
  cv.ondblclick = e => { const [x, y] = at(e), t = hit(x, y); if (t && t.n === 1) open(t.x); else if (!t && x > GUT) zoomAt(.35, T(x), true) }
  cv.addEventListener('wheel', e => { e.preventDefault(); if (!win) return; const [x] = at(e), k = e.deltaMode ? 24 : 1; if (e.ctrlKey || e.metaKey || (Math.abs(e.deltaY) > Math.abs(e.deltaX) && !measure.max && !e.shiftKey)) return zoomAt(Math.exp(e.deltaY * k * (e.ctrlKey ? .012 : .0035)), T(Math.max(GUT, x))); if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) { const s = (e.deltaX || e.deltaY) * k / (W() - GUT) * (win[1] - win[0]); return look(win[0] + s, win[1] + s, true) } top = Math.max(0, Math.min(measure.max, top + e.deltaY * k)); soon() }, { passive: false })
  const mt = x => home[0] + (x - GUT) / (mini.clientWidth - GUT - 14) * (home[1] - home[0]); let md = null
  mini.onpointerdown = e => { A.stop(); const [x] = at(e, mini), t = mt(x), px = (home[1] - home[0]) / (mini.clientWidth - GUT); md = Math.abs(t - win[0]) < px * 9 ? 'a' : Math.abs(t - win[1]) < px * 9 ? 'b' : t > win[0] && t < win[1] && !zoomedOut() ? { t, w: [...win] } : { new: t }; mini.setPointerCapture(e.pointerId) }
  mini.onpointermove = e => { if (!md) return; const t = mt(at(e, mini)[0]); if (md === 'a') look(Math.min(t, win[1] - 2500), win[1], true); else if (md === 'b') look(win[0], Math.max(t, win[0] + 2500), true); else if (md.new != null) { if (Math.abs(t - md.new) > (home[1] - home[0]) * .004) look(Math.min(t, md.new), Math.max(t, md.new), true) } else look(md.w[0] + t - md.t, md.w[1] + t - md.t, true) }
  mini.onpointerup = () => { md = null }
}
function tip(t) { const n = $('#lanetip') ?? $('#ov').appendChild(Object.assign(el('div'), { id: 'lanetip' })); if (!t) { n.hidden = true; return } const x = t.x, w = x.who, rows = t.n > 1 ? [plural(t.n, t.l.kind === 'code' ? 'save' : 'item'), `${clock(t.l.list[t.a].t)} to ${time(t.l.list[t.b - 1].t)}`, 'Click to open the pile'] : [x.code ? x.p : baseOf(x.p), clock(x.t) + (x.code ? `, +${x.add} −${x.del}` : x.d ? ', ' + secs(x.d) : ', ' + bytes(x.s)), w && !w.unsure ? (w.sure ? '' : 'Probably ') + w.agent + (w.session ? ', ' + w.session : '') : '']; n.replaceChildren(el('b', '', rows[0]), ...rows.slice(1).filter(Boolean).map(s => el('span', '', s))); n.hidden = false; const c = $('#lanes'); n.style.left = Math.max(8, Math.min(W() - n.offsetWidth - 8, t.X)) + 'px'; const y = c.offsetTop + t.y - n.offsetHeight - 6; n.style.top = (y < c.offsetTop - 60 ? c.offsetTop + t.y + t.h + 6 : y) + 'px' }

function key(e) {
  const k = e.key.toLowerCase(); if (k === 'enter') { e.preventDefault(); const cur = items[pos], t = tiles.find(t => t.x === cur) ?? tiles.find(t => t.l === laneOf(cur) && t.l.list[t.a].t <= cur.t && t.l.list[t.b - 1].t >= cur.t); t ? into(t) : open(cur) }
  else if (k === 'escape' || k === 'backspace') { e.preventDefault(); out() } else if (k === 'arrowdown' || k === 'arrowup') { e.preventDefault(); const cur = laneOf(items[pos]), on = lanes.filter(l => l.to), i = on.indexOf(cur) + (k === 'arrowdown' ? 1 : -1), l = on[i]; if (!l) return; const t = items[pos].t, j = Math.max(l.a, Math.min(l.b - 1, lo(l.list, t))); go(items.indexOf(l.list[j])) }
}
