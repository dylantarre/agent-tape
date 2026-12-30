// Share a stretch of work: one picture, a short clip, or a page. It is drawn in this window and
// saved on this computer. File names, chat names, and code stay out unless you turn them on.
import { $, el, get, post, btn, icon, seg, hue, time, hm, day, longDay, sameDay, plural, num, nice, store, toast, copy } from './core.js'
import { drawAsset, want, picOf, onPic, markOf, isFilm, cellOf } from './assets.js'
import { headline, codeTile, diffOf, best } from './overview.js'
import { pageOf } from './page.js'

const SHAPES = { tall: [1080, 1920, 'Tall'], post: [1080, 1350, 'Post'], wide: [1920, 1080, 'Wide'] }, FPS = 30, END = 2.6
let A, src, o, picks = [], rects = [], skip = new Set(), cv, cx, C, raf = 0, clip = null, done = null, busy = null, over = -1, t0 = 0
const big = new Map()

export async function openShare(app) {
  A = app; A.stop(); const s = await A.mode.sharing(); if (!s?.items.length) return toast('There is nothing in this stretch to share yet.')
  src = s; skip = new Set(); done = null; C = A.strip.colors(); o = { kind: store.get('share-kind', 'picture'), shape: store.get('share-shape', 'wide'), names: false, code: false, tag: store.get('share-tag', true), kept: false, secs: store.get('share-secs', 12), title: headline(src.r).text }
  let d = $('#share'); if (!d) { d = el('dialog'); d.id = 'share'; document.body.append(d); d.addEventListener('close', stop); d.addEventListener('keydown', e => e.stopPropagation()) }
  onPic.also = () => { if (d.open && o.kind !== 'clip') soon() }; build(d); d.showModal(); reset()
}
function stop() { cancelAnimationFrame(raf); raf = 0; clip = null; if (busy) { busy.off = true; busy = null } for (const b of big.values()) b.close?.(); big.clear(); onPic.also = null }

function build(d) {
  const L = el('div', 'sh-l'), R = el('div', 'sh-r'); cv = el('canvas'); cx = cv.getContext('2d'); cv.id = 'shc'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Preview of what you will share'); L.append(cv)
  cv.onpointermove = e => { if (o.kind !== 'picture' || busy) return; const i = hit(e); if (i !== over) { over = i; cv.style.cursor = i < 0 ? '' : 'pointer'; cv.title = i < 0 ? '' : 'Click to leave this one out'; soon() } }; cv.onpointerleave = () => { over = -1; soon() }
  cv.onclick = e => { if (o.kind !== 'picture' || busy) return; const i = hit(e); if (i >= 0) { skip.add(rects[i].x.i); over = -1; reset() } }
  const f = el('form', 'sh-f'); f.onsubmit = e => e.preventDefault(); const line = (t, ...n) => { const r = el('div', 'sh-g'); if (t) r.append(el('span', 'sh-t', t)); r.append(...n); return r }
  const ti = el('textarea'); ti.rows = 2; ti.value = o.title; ti.maxLength = 120; ti.id = 'sh-title'; ti.setAttribute('aria-label', 'Title'); ti.oninput = () => { o.title = ti.value; soon() }
  const box = (k, t, sub) => { const l = el('label', 'sh-c'), i = el('input'); i.type = 'checkbox'; i.checked = o[k]; i.onchange = () => { o[k] = i.checked; if (k === 'tag') store.set('share-tag', i.checked); reset() }; const s = el('span', '', t); if (sub) s.append(el('small', '', sub)); l.append(i, s); return l }
  const kind = seg([['picture', 'Picture'], ['clip', 'Clip'], ['page', 'Page']], o.kind, v => { o.kind = v; store.set('share-kind', v); build(d); reset() }, 'What to make'), shape = seg(Object.entries(SHAPES).map(([k, v]) => [k, v[2]]), o.shape, v => { o.shape = v; store.set('share-shape', v); build(d); reset() }, 'Shape'), long = seg([[8, '8 s'], [12, '12 s'], [20, '20 s'], [40, '40 s']], o.secs, v => { o.secs = v; store.set('share-secs', v); build(d); reset() }, 'How long')
  f.append(el('h2', '', 'Share this stretch'), kind); if (o.kind !== 'page') f.append(line('Shape', shape)); if (o.kind === 'clip') f.append(line('Length', long)); f.append(line('Title', ti))
  const has = src.items.some(x => x.code), list = el('div', 'sh-g'); list.append(box('names', 'Show names', 'Files, folders, and chats')); if (has) list.append(box('code', 'Show code', 'Lines people can read')); if (src.items.some(x => !x.code && markOf(x) === 'keep')) list.append(box('kept', 'Only what I kept')); list.append(box('tag', 'Say it was made with Tape')); f.append(list)
  const act = el('div', 'sh-a'); act.id = 'sh-a'; f.append(act); R.append(f); d.replaceChildren(L, R); acts()
}
function acts() {
  const a = $('#sh-a'); if (!a) return; const out = [], close = btn('Close', '', () => $('#share').close())
  if (busy) out.push(el('p', 'sh-n', busy.say), Object.assign(el('div', 'meter'), { id: 'sh-m' }), btn('Stop', 'wide', () => { busy.off = true; busy = null; acts(); reset() }))
  else if (done) { out.push(el('p', 'sh-n', `Saved in ${done.path.slice(0, done.path.lastIndexOf('/'))}`)); const r = el('div', 'sh-b'); r.append(btn('Show the file', 'main', () => post('/api/share/show', { name: done.name }).catch(e => toast(e.message)), 'folder')); if (done.blob) r.append(btn('Copy picture', '', async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': done.blob })]); toast('Copied. Paste it anywhere.') } catch { toast('Copying was blocked by the browser.') } }, 'copy')); if (done.kind === 'page') r.append(btn('Open it', '', () => open('/shared/' + encodeURIComponent(done.name)), 'right')); r.append(btn('Change it', '', () => { done = null; build($('#share')); reset() })); out.push(r) }
  else { out.push(btn({ picture: 'Make the picture', clip: 'Make the clip', page: 'Make the page' }[o.kind], 'main wide', make)); const n = skip.size; if (n) out.push(btn(`Bring back ${n}`, 'wide', () => { skip.clear(); reset() })); else out.push(el('p', 'sh-n', o.kind === 'picture' ? 'Click anything in the picture to leave it out. It is made on this computer, and nothing is uploaded.' : 'It is made on this computer, and nothing is uploaded.')) }
  const row = el('div', 'sh-e'); row.append(btn('Copy a link for this computer', 'quiet', () => copy(`${location.origin}/?since=${Math.floor(src.a)}&until=${Math.ceil(src.b)}#overview`, 'Copied. It opens this stretch here.')), close); out.push(row); a.replaceChildren(...out)
}
const hit = e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * cv.width, y = (e.clientY - r.top) / r.height * cv.height; return rects.findIndex(q => x >= q.X && x <= q.X + q.w && y >= q.y && y <= q.y + q.h) }

// --- choosing what to show ----------------------------------------------------
// A few from every project and folder, spread over the time, favouring what you kept.
export function choose(n, opt = o) {
  const by = new Map(), fits = x => !skip.has(x.i) && (x.code ? !opt.kept : (x.k === 'image' || x.k === 'video' || x.k === 'frames') && (!opt.kept || markOf(x) === 'keep'))
  for (const x of src.items) if (fits(x)) { const k = x.code ? 'c' + x.lane.p.id : 'a' + x.fo; (by.get(k) ?? by.set(k, []).get(k)).push(x) }
  const lanes = [...by.values()].sort((a, b) => b.length - a.length), q = lanes.map(() => 0); let left = n; for (let go = true; go && left > 0;) { go = false; for (let i = 0; i < lanes.length && left > 0; i++) if (q[i] < lanes[i].length && q[i] < (lanes[i][0].code ? Math.ceil(n * .4) : n)) { q[i]++; left--; go = true } }
  const out = []; lanes.forEach((l, i) => { for (let k = 0; k < q[i]; k++) { const a = Math.floor(k * l.length / q[i]), b = Math.max(a + 1, Math.floor((k + 1) * l.length / q[i])); let x = l[a]; for (let j = a + 1; j < b; j += Math.max(1, Math.floor((b - a) / 40))) x = best(x, l[j]); out.push(x) } }); return out.sort((a, b) => a.t - b.t)
}
const shape = x => x.code ? 1.05 : x.w && x.h ? Math.max(.5, Math.min(2.4, x.w / x.h)) : isFilm(x) ? 1.78 : 1.3
// Rows that fill the space exactly, with every picture close to its own shape.
export function rowsOf(list, X, Y, W, H, gap) {
  if (!list.length) return []; const all = list.reduce((s, x) => s + shape(x), 0); let pickd = null
  for (let r = 1; r <= list.length; r++) { const rows = [[]]; let s = 0, k = 0; for (const x of list) { if (s >= all * rows.length / r - shape(x) / 2 && rows.at(-1).length && rows.length < r) rows.push([]); rows.at(-1).push(x); s += shape(x) } const hs = rows.map(l => (W - gap * (l.length - 1)) / l.reduce((q, x) => q + shape(x), 0)), sum = hs.reduce((q, h) => q + h, 0), miss = Math.abs(Math.log(sum / (H - gap * (rows.length - 1)))); if (!pickd || miss < pickd.miss) pickd = { rows, hs, sum, miss } }
  const { rows, hs, sum } = pickd, k = (H - gap * (rows.length - 1)) / sum, out = []; let y = Y; rows.forEach((l, i) => { const h = hs[i] * k; let x = X; const f = l.reduce((q, p) => q + shape(p), 0), each = (W - gap * (l.length - 1)) / f; for (const p of l) { const w = shape(p) * each; out.push({ x: p, X: x, y, w, h }); x += w + gap } y += h + gap }); return out
}

// --- getting full-size pictures ------------------------------------------------
async function full(x, frames = 0) {
  const k = x.i + (frames ? '*' : ''); if (x.code || big.has(k)) return big.get(k); let r = null
  try {
    if (x.k === 'image' && x.s < 5e7 && !/\.(svg|heic|tiff?|psd)$/i.test(x.p)) { const q = await fetch('/api/asset?id=' + x.i); if (q.ok) { const b = await q.blob(), m = Math.max(x.w || 1600, x.h || 1600), s = Math.min(1, 1700 / m); r = await createImageBitmap(b, x.w && s < 1 ? { resizeWidth: Math.round(x.w * s), resizeQuality: 'high' } : {}) } }
    else if (x.k === 'frames' && x.n) { const n = Math.max(1, frames), l = []; for (let i = 0; i < n; i++) { const q = await fetch(`/api/frame?id=${x.i}&n=${Math.min(x.n - 1, Math.floor(x.n * .15) + i * 2)}`); if (q.ok) l.push(await createImageBitmap(await q.blob(), x.w > 1700 ? { resizeWidth: 1700, resizeQuality: 'high' } : {})) } if (l.length) r = { l, close() { l.forEach(b => b.close()) } } }
    else if (x.k === 'video') r = await film(x, Math.max(1, frames))
  } catch { r = null }
  big.set(k, r); return r
}
async function film(x, n) {
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; const ev = (t, ms = 6000) => new Promise((ok, no) => { v.addEventListener(t, ok, { once: true }); v.addEventListener('error', no, { once: true }); setTimeout(no, ms) }); v.src = `/api/asset?id=${x.i}&play=1`
  try { await ev('loadeddata'); const d = v.duration || 1, from = n > 1 ? Math.max(0, Math.min(d * .3, d - n / 15)) : d * .4, l = [], w = v.videoWidth, s = Math.min(1, 1700 / Math.max(w, v.videoHeight)); for (let i = 0; i < n; i++) { const at = Math.min(d - .05, from + i / 15), p = ev('seeked', 3000); v.currentTime = at; await p; l.push(await createImageBitmap(v, s < 1 ? { resizeWidth: Math.round(w * s), resizeQuality: 'medium' } : {})) } return { l, close() { l.forEach(b => b.close()) } } } finally { v.removeAttribute('src'); v.load() }
}

// --- drawing ------------------------------------------------------------------
function put(x, X, y, w, h, r = 10, f = .4, whole) {
  cx.save(); cx.beginPath(); cx.roundRect(X, y, w, h, r); cx.clip(); cx.fillStyle = C.film; cx.fillRect(X, y, w, h)
  if (x.code) { const s = Math.max(1, Math.min(w / 520, h / 190, whole ? 2.6 : 2)); cx.translate(X, y); cx.scale(s, s); cx.textBaseline = 'middle'; codeTile(cx, { x, X: 0, y: 0, w: w / s, h: h / s, n: 1, anon: !o.names, bars: !o.code }) }
  else {
    const b = big.get(x.i + '*') ?? big.get(x.i), img = b?.l ? b.l[Math.min(b.l.length - 1, Math.floor(f * b.l.length))] : b
    if (img) { const k = Math.max(w / img.width, h / img.height), cw = w / k, ch = h / k; cx.imageSmoothingQuality = 'high'; cx.drawImage(img, (img.width - cw) / 2, (img.height - ch) / 2, cw, ch, X, y, w, h) }
    else { const p = picOf(x); if (p) { let [sx, sw, sh] = [0, p.img.naturalWidth, p.img.naturalHeight]; if (isFilm(x)) [sx, sw, sh] = cellOf(p, f); const k = Math.max(w / sw, h / sh), cw = w / k, ch = h / k; cx.drawImage(p.img, sx + (sw - cw) / 2, (sh - ch) / 2, cw, ch, X, y, w, h) } }
    if (isFilm(x) && !whole && w > 90) { cx.fillStyle = 'rgba(16,17,19,.8)'; cx.beginPath(); cx.arc(X + 26, y + h - 26, 15, 0, 7); cx.fill(); cx.fillStyle = '#fff'; cx.beginPath(); cx.moveTo(X + 21.5, y + h - 33); cx.lineTo(X + 33, y + h - 26); cx.lineTo(X + 21.5, y + h - 19); cx.fill() }
    if (o.names && w > 170) { const s = x.k === 'page' ? '' : x.p.slice(x.p.lastIndexOf('/') + 1); cx.font = `500 ${whole ? 24 : 17}px ${C.font}`; const t = fit(s, w - 40), q = cx.measureText(t).width, H = whole ? 40 : 28; cx.fillStyle = 'rgba(16,17,19,.82)'; cx.beginPath(); cx.roundRect(X + w - q - 32, y + h - H - 10, q + 22, H, 6); cx.fill(); cx.fillStyle = '#fff'; cx.textAlign = 'left'; cx.textBaseline = 'middle'; cx.fillText(t, X + w - q - 21, y + h - H / 2 - 9) }
  }
  cx.restore()
}
const fit = (s, w) => { if (cx.measureText(s).width <= w) return s; while (s.length > 2 && cx.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…' }
function wrap(s, w, most) { const l = ['']; for (const q of s.trim().split(/\s+/)) { const t = (l.at(-1) + ' ' + q).trim(); if (l.at(-1) && cx.measureText(t).width > w) l.push(q); else l[l.length - 1] = t } if (l.length > most) { l.length = most; l[most - 1] = fit(l[most - 1] + ' …', w) } return l }
const when = () => { const { a, b } = src; return sameDay(a, b) ? `${longDay(a)}, ${hm(a)} to ${hm(b)}` : b - a < 36 * 36e5 ? `${day(a)}, ${hm(a)} to ${day(b)}, ${hm(b)}` : `${day(a)} to ${day(b)}` }
function mark(x, y, h) { cx.fillStyle = C.ink; cx.beginPath(); cx.roundRect(x, y, h * 1.5, h, h * .19); cx.fill(); cx.fillStyle = C.mark; cx.fillRect(x + h * .87, y, h * .25, h) }
function ground(W, H) { const g = cx.createLinearGradient(0, 0, 0, H), s = getComputedStyle(document.documentElement); g.addColorStop(0, s.getPropertyValue('--bench')); g.addColorStop(1, s.getPropertyValue('--bench2')); cx.fillStyle = g; cx.fillRect(0, 0, W, H); cx.textBaseline = 'alphabetic'; cx.textAlign = 'left' }
function head(W, P, size, most) { cx.font = `500 ${size}px ${C.font}`; cx.fillStyle = C.ink; cx.textBaseline = 'alphabetic'; cx.textAlign = 'left'; cx.letterSpacing = '-0.012em'; const l = o.title.trim() ? wrap(o.title, W - P * 2, most) : []; let y = P + size * .82; for (const t of l) { cx.fillText(t, P, y); y += size * 1.12 } cx.letterSpacing = '0px'; const s = Math.round(size * .43); cx.font = `400 ${s}px ${C.font}`; cx.fillStyle = C.ink2; y += l.length ? s * .1 : s * .2; let sub = when(); if (o.names) { const n = [...new Set(src.items.map(x => x.code ? x.lane.name : nice(x.fo)))]; sub += '   ' + n.slice(0, 4).join(', ') + (n.length > 4 ? `, and ${n.length - 4} more` : '') } cx.fillText(fit(sub, W - P * 2), P, y); return y + s * .4 }
function rail(X, y, w, h, t) {
  const { a, b, items } = src, R = Math.max(1, b - a), n = Math.floor(w / 5); let s = rail.s; if (!s || s.src !== src || s.n !== n) { s = rail.s = { src, n, c: new Uint32Array(n), d: new Uint32Array(n), top: 1 }; for (const x of items) { const i = Math.max(0, Math.min(n - 1, Math.floor((x.t - a) / R * n))), q = x.code ? s.c : s.d; s.top = Math.max(s.top, ++q[i]) } }
  cx.fillStyle = C.groove; cx.beginPath(); cx.roundRect(X, y, w, h, 10); cx.fill(); const mid = y + h / 2, v = k => k ? 3 + (h / 2 - 12) * Math.log2(1 + k) / Math.log2(1 + s.top) : 0, now = X + (t - a) / R * w; for (let i = 0; i < n; i++) { const x = X + i * 5 + 1; cx.globalAlpha = x <= now ? 1 : .32; cx.fillStyle = C.ink2; let k = v(s.c[i]); cx.fillRect(x, mid - k - 1, 3.4, k); cx.fillStyle = C.ink3; k = v(s.d[i]); cx.fillRect(x, mid + 1, 3.4, k) } cx.globalAlpha = 1; pin(Math.max(X + 2, Math.min(X + w - 2, now)), y - 8, h + 16, 1)
}
function pin(x, y, h, k = 1.6) { cx.fillStyle = '#17181a'; cx.fillRect(x - 2.5 * k, y, 5 * k, h); cx.fillStyle = C.mark; cx.fillRect(x - 1.4 * k, y, 2.8 * k, h); cx.beginPath(); cx.moveTo(x - 9 * k, y - 9 * k); cx.lineTo(x + 9 * k, y - 9 * k); cx.lineTo(x + 9 * k, y - 2 * k); cx.lineTo(x, y + 6 * k); cx.lineTo(x - 9 * k, y - 2 * k); cx.closePath(); cx.fill(); cx.strokeStyle = '#17181a'; cx.lineWidth = 1.6 * k; cx.stroke() }
function made(W, H, P) { if (!o.tag) return; const s = 24; cx.font = `500 ${s}px ${C.font}`; cx.textAlign = 'right'; cx.textBaseline = 'middle'; cx.fillStyle = C.ink2; cx.fillText('Made with Tape', W - P, H - P * .62); const w = cx.measureText('Made with Tape').width; mark(W - P - w - 48, H - P * .62 - 12, 23); cx.textAlign = 'left' }

function still(W, H, pop = 9) {
  const P = 60, tall = H > W; ground(W, H); const top = head(W, P, tall ? 74 : 66, tall ? 4 : 2) + 26, low = 62, foot = o.tag ? 40 : 0, y1 = H - P * .8 - foot - low - 26
  rects = rowsOf(picks, P, top, W - P * 2, y1 - top, 12); rects.forEach((q, i) => { const k = Math.min(1, Math.max(0, (pop - i * .035) / .28)), e = 1 - Math.pow(1 - k, 3); if (k <= 0) return; cx.save(); cx.globalAlpha = Math.min(1, k * 2); if (e < 1) { cx.translate(q.X + q.w / 2, q.y + q.h / 2); cx.scale(.9 + .1 * e, .9 + .1 * e); cx.translate(-q.X - q.w / 2, -q.y - q.h / 2) } put(q.x, q.X, q.y, q.w, q.h); cx.restore(); if (i === over && o.kind === 'picture') { cx.save(); cx.beginPath(); cx.roundRect(q.X, q.y, q.w, q.h, 10); cx.fillStyle = 'rgba(16,17,19,.62)'; cx.fill(); cx.fillStyle = '#fff'; cx.font = `500 24px ${C.font}`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('Leave out', q.X + q.w / 2, q.y + q.h / 2); cx.restore() } })
  if (!rects.length) { cx.fillStyle = C.ink2; cx.font = `400 32px ${C.font}`; cx.fillText('Nothing left to show. Bring something back.', P, top + 60) }
  rail(P, y1 + 26, W - P * 2, low, src.b); made(W, H, P)
}

// The clip: each piece of work on the big screen while the tape runs under the playhead, then the whole picture.
function plan() {
  const main = o.secs - END; let n = Math.round(main * 4), l, unit; const weigh = x => x.code ? (o.code ? 1.7 : 1) : isFilm(x) ? 3.2 : 1; do { l = choose(n); unit = main / l.reduce((s, x) => s + weigh(x), 0); n = Math.floor(n * .9) } while (unit < .2 && l.length > 6 && n > 5)
  let t = 0; const beats = l.map(x => { const d = Math.min(1.9, weigh(x) * unit), b = { x, a: t, d }; t += d; return b }); const k = main / t; if (k > 1.01) for (const b of beats) { b.a *= k; b.d *= k }
  const files = new Set(), S = [], c = { image: 0, video: 0, files: 0, saves: 0 }; for (const x of src.items) { if (x.code) { c.saves++; files.add(x.lane.p.id + x.p); c.files = files.size } else if (x.k === 'video') c.video++; else if (x.k === 'image') c.image++; S.push({ t: x.t, ...c }) } return { beats, main, S, dur: o.secs }
}
function moment(W, H, s) {
  const { beats, main, S } = clip; if (s >= main) return still(W, H, s - main + .05); let i = beats.findIndex(b => s < b.a + b.d); if (i < 0) i = beats.length - 1; const b = beats[i], f = Math.min(1, (s - b.a) / b.d), P = 60, tall = H > W; ground(W, H); const top = head(W, P, tall ? 60 : 48, tall ? 3 : 1) + 22
  const barH = tall ? 210 : 126, tapeH = tall ? 190 : 150, y2 = H - P * .8 - barH - tapeH - 70, bw = W - P * 2, bh = y2 - top, a = b.x.code ? Math.max(bw / bh, o.code ? .86 : 1.2) : shape(b.x); let w = bw, h = w / a; if (h > bh) { h = bh; w = h * a } const z = 1.025 - .025 * Math.min(1, f * 1.6), X = (W - w) / 2, Y = top + (bh - h) / 2; cx.save(); cx.translate(W / 2, Y + h / 2); cx.scale(z, z); cx.translate(-W / 2, -Y - h / 2); cx.shadowColor = 'rgba(16,17,19,.34)'; cx.shadowBlur = 46; cx.shadowOffsetY = 18; cx.fillStyle = C.film; cx.beginPath(); cx.roundRect(X, Y, w, h, 16); cx.fill(); cx.shadowColor = 'transparent'; put(b.x, X, Y, w, h, 16, f, true); cx.restore()
  // the tape
  const ty = y2 + 48, ch = tapeH - 16, widths = beats.map(q => Math.max(ch * .62, Math.min(ch * 2.1, ch * (q.x.code ? .8 : isFilm(q.x) ? 2 : shape(q.x))))), at = widths.slice(0, i).reduce((q, v) => q + v + 8, 0) + widths[i] * f; cx.fillStyle = C.groove; cx.fillRect(0, ty - 8, W, tapeH); cx.fillStyle = C.edge; cx.fillRect(0, ty - 8, W, 1.5); let x = W / 2 - at; for (let j = 0; j < beats.length; j++) { if (x < W && x + widths[j] > 0) put(beats[j].x, x, ty, widths[j], ch, 7, j === i ? f : .4); x += widths[j] + 8 } pin(W / 2, ty - 20, tapeH + 26, tall ? 2.1 : 1.8)
  // the clock and the running count
  const by = ty + tapeH + (tall ? 26 : 12), t = b.x.t; let lo = 0, hi = S.length; while (lo < hi) { const m = lo + hi >> 1; S[m].t <= t ? lo = m + 1 : hi = m } const c = S[Math.max(0, lo - 1)], big = tall ? 92 : 78; cx.textBaseline = 'alphabetic'; cx.textAlign = 'left'; cx.fillStyle = C.ink; cx.font = `500 ${big}px ${C.font}`; const [T, ap] = hm(t).split(/\s/); cx.fillText(T, P - 3, by + big * .82); const q = cx.measureText(T).width; cx.font = `400 ${big * .4}px ${C.font}`; cx.fillStyle = C.ink2; cx.fillText(ap + (sameDay(src.a, src.b) ? '' : '  ' + day(t)), P + q + 12, by + big * .82)
  const cols = [[c.files, 'files changed', 'file changed'], [c.image, 'pictures', 'picture'], [c.video, 'videos', 'video']].filter((q, k) => [S.at(-1).files, S.at(-1).image, S.at(-1).video][k]); let rx = W - P; const cy = tall ? by + big + 70 : by + big * .82; cx.textAlign = 'right'; if (tall) { cx.textAlign = 'left'; let lx = P; for (const [n, many, one] of cols) { cx.font = `500 44px ${C.font}`; cx.fillStyle = C.ink; cx.fillText(num(n), lx, cy); const v = cx.measureText(num(n)).width; cx.font = `400 30px ${C.font}`; cx.fillStyle = C.ink2; const s = n === 1 ? one : many; cx.fillText(s, lx + v + 12, cy); lx += v + cx.measureText(many).width + 52 } }
  else for (const [n, many, one] of cols.reverse()) { const s = n === 1 ? one : many; cx.font = `400 28px ${C.font}`; cx.fillStyle = C.ink2; cx.fillText(s, rx, cy); rx -= cx.measureText(many).width + 12; cx.font = `500 44px ${C.font}`; cx.fillStyle = C.ink; cx.fillText(num(n), rx, cy); rx -= cx.measureText(num(n)).width + 44 } cx.textAlign = 'left'
}

let queued = false
function soon() { if (!queued && o.kind !== 'clip') { queued = true; requestAnimationFrame(() => { queued = false; if ($('#share')?.open && !busy) show() }) } }
function size() { const [W, H] = o.kind === 'page' ? SHAPES.wide : SHAPES[o.shape]; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H } cv.dataset.shape = o.kind === 'page' ? 'wide' : o.shape; return [W, H] }
function show() { const [W, H] = size(); still(W, H) }
let turn = 0
async function reset() {
  const me = ++turn; cancelAnimationFrame(raf); raf = 0; done = null; const [W, H] = size(), n = o.kind === 'page' ? 24 : W > H ? 15 : o.shape === 'tall' ? 20 : 14; picks = choose(n); clip = o.kind === 'clip' ? plan() : null; acts(); want([...picks, ...(clip?.beats.map(b => b.x) ?? [])].filter(x => !x.code)); 
  if (!clip) { soon(); for (const x of picks) { if (x.code) await diffReady(x); else await full(x); if (me !== turn) return; soon() } return }
  // The clip plays here straight away with small previews, and sharpens as the full-size ones arrive.
  t0 = performance.now(); const loop = now => { if (me !== turn || !$('#share')?.open || busy) return; moment(...size(), (now - t0) / 1000 % clip.dur); raf = requestAnimationFrame(loop) }; raf = requestAnimationFrame(loop); for (const b of clip.beats) { await ready(b); if (me !== turn) return }
}
const ready = b => b.x.code ? diffReady(b.x) : isFilm(b.x) ? full(b.x, Math.min(28, Math.ceil(b.d * 15))) : full(b.x)
async function diffReady(x) { for (let i = 0; i < 100 && !diffOf(x); i++) await new Promise(r => setTimeout(r, 30)) }

// --- making it ----------------------------------------------------------------
const TOKEN = $('meta[name=tape]').content
async function send(u, body) { const r = await fetch(u, { method: 'POST', headers: { 'x-tape': TOKEN }, body }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'That did not work.'); return d }
const blob = (type, q) => new Promise(r => cv.toBlob(r, type, q))
async function make() {
  const me = busy = { say: 'Getting everything ready', off: false }; turn++; cancelAnimationFrame(raf); over = -1; acts(); const at = k => { const m = $('#sh-m'); if (m) m.style.setProperty('--a', k * 100 + '%') }, gone = () => me.off
  let id = null; try {
    const need = o.kind === 'clip' ? clip.beats.map(b => () => ready(b)) : []; for (const x of picks) need.push(() => x.code ? diffReady(x) : full(x)); let n = 0; await Promise.all([0, 1, 2].map(async () => { while (need.length && !gone()) { await need.shift()(); at(++n / (n + need.length) * (o.kind === 'clip' ? .3 : .9)) } })); if (gone()) return
    const [W, H] = size(); let r
    if (o.kind === 'picture') { still(W, H); const b = await blob('image/png'); r = await send('/api/share/save?kind=png', b); r.blob = b }
    else if (o.kind === 'page') { r = await send('/api/share/save?kind=html', await pageOf({ src, o, items: choose(140), codeRows: diffOf, ready: diffReady, when: when(), at: k => at(.3 + k * .7), gone })); still(W, H) }
    else {
      me.say = 'Making the clip'; acts(); id = (await send(`/api/share/start?fps=${FPS}`)).id; const N = Math.round(clip.dur * FPS); let part = []; for (let i = 0; i < N; i++) { if (gone()) return; moment(W, H, i / FPS); part.push(await blob('image/jpeg', .94)); if (part.length === 12 || i === N - 1) { await send('/api/share/frames?id=' + id, new Blob(part)); part = []; at(.3 + (i + 1) / N * .68) } }
      r = await send('/api/share/end?id=' + id); id = null; const v = el('video'); v.src = '/shared/' + encodeURIComponent(r.name); v.controls = v.loop = v.autoplay = v.muted = v.playsInline = true; v.className = 'made'; cv.replaceWith(v)
    }
    done = { ...r, kind: o.kind }
  } catch (e) { if (!gone()) toast(e.message) } finally { if (id) send('/api/share/stop?id=' + id).catch(() => { }); if (busy === me) { busy = null; acts(); if (!done && o.kind === 'clip') reset() } }
}
