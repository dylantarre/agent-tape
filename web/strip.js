// The tape: every item is a frame, evenly easy to hit, with long quiet stretches cut short.
// Zoom from a sweep of thousands down to a few large frames. The rail below shows true time.
import { $, el, span, hm, day, sameDay } from './core.js'

const PAD = 14, LEAD = 26, TOP = 20, RAIL = 44, RUN = 20, MAX = 260
const still = matchMedia('(prefers-reduced-motion: reduce)')

export class Strip {
  constructor(host, tip) {
    this.host = host; this.tip = tip; this.cv = host.querySelector('canvas'); this.cx = this.cv.getContext('2d')
    this.items = []; this.X = new Float64Array(0); this.Q = new Float64Array(0); this.pos = -1; this.head = 0; this.sx = 0; this.z = 0; this.hover = -2; this.o = null
    this.#events(); new ResizeObserver(() => this.layout()).observe(host)
  }

  // o: { draw, width, run, mark, tip, go, scrub, lead, base } describes how one mode's frames look and behave.
  use(o) { this.o = o; this.pos = -1; this.items = []; this.head = 0; this.sx = 0 }
  set(items, pos, range) { this.items = items; this.range = range; this.pos = Math.min(pos, items.length - 1); this.layout() }

  gap(i) { const d = this.items[i].t - this.items[i - 1].t; return d < 3e4 ? 1 : d < 6e5 ? 3 + 2 * Math.log2(d / 3e4) : 58 }
  layout() {
    const W = this.W = this.host.clientWidth, H = this.H = this.host.clientHeight, n = this.items.length, dpr = devicePixelRatio || 1
    if (!W || !this.o) return
    this.cv.width = W * dpr; this.cv.height = H * dpr
    let quiet = 0, units = 0; this.Z = []
    for (let i = 0; i < n; i++) { if (i && this.gap(i) === 58) { quiet++; this.Z.push(i) } units += this.o.width(this.items[i]) }
    const lead = this.lead = this.o.lead ? LEAD : 0, room = W - PAD * 2 - lead
    this.fit = Math.min(this.o.base, Math.max(.02, (room * .94 - Math.min(quiet * 40, room * .3)) / Math.max(1, units)))
    if (this.z == null) this.z = this.fit < this.o.base ? Math.log(this.o.base / this.fit) / Math.log(MAX / this.fit) : 0
    const fw = this.fw = this.fit * Math.pow(MAX / this.fit, this.z)
    this.X = new Float64Array(n); this.Q = new Float64Array(n)
    const qs = this.z < .02 && quiet ? Math.min(40, room * .3 / quiet) : fw < 8 ? 34 : 58, g = Math.min(1, fw / 9)
    let x = PAD + lead
    for (let i = 0; i < n; i++) { if (i) { const q = this.gap(i); x += q === 58 ? qs : q * g } this.X[i] = x; this.Q[i] = fw * this.o.width(this.items[i], fw); x += this.Q[i] }
    this.bins = null; this.total = Math.max(W, x + PAD); this.head = this.centre(this.pos); this.anim = null; this.keep(); this.soon(); this.onzoom?.()
  }
  quiet(a, b) { let lo = 0, hi = this.Z.length; while (lo < hi) { const m = lo + hi >> 1; this.Z[m] < a ? lo = m + 1 : hi = m } return this.Z[lo] <= b ? this.Z[lo] : 0 }
  setZoom(z) { const held = this.pos; this.z = Math.max(0, Math.min(1, z)); this.layout(); this.head = this.centre(held); this.sx = this.head - this.W / 2; this.keep(); this.soon() }

  centre(i) { return i < 0 || !this.items.length ? PAD + this.lead / 2 : this.X[i] + this.Q[i] / 2 }
  at(x) { let lo = 0, hi = this.items.length; while (lo < hi) { const m = lo + hi >> 1; this.X[m] <= x ? lo = m + 1 : hi = m } const i = lo - 1; if (i < 0) return this.o.lead ? -1 : 0; return i + 1 < this.items.length && x - (this.X[i] + this.Q[i]) > this.X[i + 1] - x ? i + 1 : i }
  frac(i, x) { return i < 0 ? 0 : Math.max(0, Math.min(.999, (x - this.X[i]) / this.Q[i])) }
  get visible() { return [Math.max(0, this.at(this.sx)), Math.min(this.items.length - 1, this.at(this.sx + this.W))] }

  t0() { return this.range?.[0] ?? this.items[0]?.t ?? Date.now() - 6e4 }
  t1() { return Math.max(this.range?.[1] ?? 0, this.items.at(-1)?.t ?? 0, this.t0() + 6e4) }
  timeX(t) { return PAD + Math.max(0, t - this.t0()) / (this.t1() - this.t0()) * (this.W - PAD * 2) }
  atTime(x) { const t = this.t0() + (x - PAD) / (this.W - PAD * 2) * (this.t1() - this.t0()), l = this.items; let lo = 0, hi = l.length; while (lo < hi) { const m = lo + hi >> 1; l[m].t < t ? lo = m + 1 : hi = m } if (!lo) return 0; return lo < l.length && l[lo].t - t < t - l[lo - 1].t ? lo : lo - 1 }

  keep() { const max = this.total - this.W; if (max <= 0) { this.sx = 0; return } const l = this.sx + this.W * .34, r = this.sx + this.W * .66; if (this.head < l) this.sx = this.head - this.W * .34; if (this.head > r) this.sx = this.head - this.W * .66; this.sx = Math.max(0, Math.min(max, this.sx)) }
  select(n, how = 'step') {
    this.pos = Math.max(this.o.lead ? -1 : 0, Math.min(this.items.length - 1, n))
    if (how !== 'drag') { const b = this.centre(this.pos); if (still.matches || document.hidden || how === 'jump') { this.head = b; this.anim = null } else this.anim = { a: this.head, b, t: performance.now(), ms: how === 'play' ? 90 : 170 } }
    this.soon()
  }
  marked() { this.bins = null; this.soon() }
  soon() { if (!this.queued) { this.queued = true; requestAnimationFrame(t => this.paint(t)) } }

  colors() { const c = getComputedStyle(document.documentElement), v = n => c.getPropertyValue('--' + n).trim(); return this.c = { groove: v('groove'), edge: v('edge'), ink: v('ink'), ink2: v('ink2'), ink3: v('ink3'), mark: v('mark'), film: v('film'), lead: v('lead'), rail: v('line2'), font: v('sans'), bench: v('bench') } }

  paint(now) {
    this.queued = false; const { cx, W, H, o, items } = this, c = this.c ?? this.colors(); if (!W || !o) return
    if (this.anim) { const a = this.anim, k = Math.min(1, Math.max(0, now - a.t) / a.ms); this.head = a.a + (a.b - a.a) * (1 - Math.pow(1 - k, 3)); if (k >= 1) this.anim = null; else this.soon() }
    if (this.drag?.zone === 'tape' && this.total > W) { const e = 70, x = this.drag.x, v = x < e ? (x - e) / 3 : x > W - e ? (x - W + e) / 3 : 0; if (v) { const s = Math.max(0, Math.min(this.total - W, this.sx + v)); if (s !== this.sx) { this.sx = s; this.#drag(); this.soon() } } } else if (!this.drag) this.keep()
    const dpr = devicePixelRatio || 1, sx = this.sx, y0 = TOP, h0 = H - TOP - RAIL, fy = y0 + 12, fh = h0 - 12 - RUN - 4, rail = y0 + h0 + 14, rr = (x, y, w, h, r) => { cx.beginPath(); cx.roundRect(x, y, w, h, r) }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H)
    // the channel the tape runs in
    rr(0, y0, W, h0, 10); cx.fillStyle = c.groove; cx.fill(); cx.save(); cx.clip()
    const sh = cx.createLinearGradient(0, y0, 0, y0 + 9); sh.addColorStop(0, c.edge); sh.addColorStop(1, 'transparent'); cx.fillStyle = sh; cx.fillRect(0, y0, W, 9)
    if (this.lead && PAD + LEAD > sx) { rr(PAD - sx, fy, LEAD - 4, fh, 4); cx.fillStyle = c.lead; cx.fill() }
    let i = Math.max(0, this.at(sx) - 1), last = -1e9, runKey = null, runX = 0, runO = null
    const dense = this.fw < 5, endRun = x => { if (!runO) return; const a = Math.max(runX, 4), w = x - runX; cx.fillStyle = runO.color; cx.globalAlpha = .9; cx.fillRect(runX, fy + fh + 5, Math.max(1, w - 2), 2); cx.globalAlpha = 1; if (x - a > 54) { cx.font = `400 11px ${c.font}`; cx.fillStyle = c.ink2; cx.textAlign = 'left'; cx.textBaseline = 'alphabetic'; let s = runO.label; const max = Math.min(x, W) - a - 8; if (cx.measureText(s).width > max) { while (s.length > 3 && cx.measureText(s + '…').width > max) s = s.slice(0, -2); s += '…' } if (s.length > 3) cx.fillText(s, a, fy + fh + 19) } runO = null }
    cx.save()
    for (; i < items.length; i++) {
      const e = items[i], x = this.X[i] - sx, w = this.Q[i]; if (x > W + 30) break
      if (i && this.gap(i) === 58 && this.fw >= 1.2) { endRun(this.X[i - 1] + this.Q[i - 1] - sx); runKey = null; const room = this.X[i] - this.X[i - 1] - this.Q[i - 1]; if (room > 38) { cx.fillStyle = c.ink2; cx.font = `500 11px ${c.font}`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; const s = span(e.t - items[i - 1].t).split(' '); const mx = (this.X[i - 1] + this.Q[i - 1] + this.X[i]) / 2 - sx; if (s.length > 2) { cx.fillText(s.slice(0, 2).join(' '), mx, fy + fh / 2 - 7); cx.fillText(s.slice(2).join(' '), mx, fy + fh / 2 + 7) } else cx.fillText(s.join(' '), mx, fy + fh / 2) } }
      const r = o.run?.(e); if (r && r.key !== runKey) { endRun(x); runKey = r.key; runX = x; runO = r }
      if (dense) { o.draw(cx, e, x, fy, 4.4, fh, { dense, n: i, on: i === this.pos, ahead: i > this.pos }); let j = this.at(x + sx + 5); if (this.X[j] < x + sx + 5) j++; if (j > i + 1) { const q = this.quiet(i + 1, j); if (q > 0) j = q } i = Math.max(i, j - 1); continue }
      const d = Math.abs(this.X[i] + w / 2 - this.head) / (w + 4), lift = w < 60 && d < 2.2 ? 8 * Math.pow(Math.cos(d / 2.2 * Math.PI / 2), 2) : 0
      const near = (a, b) => items[b] && items[b].t - items[a].t < 3e4 && lift < 1, L = i && near(i - 1, i) && w < 40 ? 0 : 4, R = near(i, i + 1) && w < 40 ? 0 : 4, gx = w > 40 ? 2 : 0
      cx.save(); rr(x, fy - lift, w - gx, fh, [L, R, R, L]); cx.clip(); cx.fillStyle = c.film; cx.fillRect(x, fy - lift, w, fh)
      o.draw(cx, e, x, fy - lift, w - gx, fh, { n: i, on: i === this.pos, ahead: i > this.pos }); cx.restore()
      if (i === this.hover && !this.drag && i !== this.pos) { cx.strokeStyle = c.ink; cx.lineWidth = 1.5; rr(x - 1, fy - lift - 1, w - gx + 2, fh + 2, 5); cx.stroke() }
    }
    endRun(Math.min(W + 40, (i ? this.X[i - 1] + this.Q[i - 1] : 0) - sx))
    // the frame you are on
    if (this.pos >= 0 && items.length) { const x = this.X[this.pos] - sx, w = Math.max(dense ? 4 : this.Q[this.pos] - (this.Q[this.pos] > 40 ? 2 : 0), 4), lift = this.Q[this.pos] < 60 && !dense ? 8 : 0; cx.strokeStyle = c.mark; cx.lineWidth = 3; rr(x - 1.5, fy - lift - 1.5, w + 3, fh + 3, 5); cx.stroke() }
    else if (this.lead) { cx.strokeStyle = c.mark; cx.lineWidth = 3; rr(PAD - sx, fy, LEAD - 4, fh, 4); cx.stroke() }
    cx.restore()
    if (sx > 1) { const g = cx.createLinearGradient(0, 0, 26, 0); g.addColorStop(0, c.groove); g.addColorStop(1, 'transparent'); cx.fillStyle = g; cx.fillRect(0, y0, 26, h0) }
    if (sx < this.total - W - 1) { const g = cx.createLinearGradient(W, 0, W - 26, 0); g.addColorStop(0, c.groove); g.addColorStop(1, 'transparent'); cx.fillStyle = g; cx.fillRect(W - 26, y0, 26, h0) }
    cx.restore()
    // true time
    cx.fillStyle = c.rail; cx.fillRect(PAD, rail + 8, W - PAD * 2, 1)
    if (items.length) {
      const { bins, hot, top } = this.bins ??= this.count()
      for (let b = 0; b < bins.length; b++) if (bins[b]) { const h = 3 + 5 * Math.log2(1 + bins[b]) / Math.log2(1 + top); cx.fillStyle = hot.get(b) ?? c.ink3; cx.fillRect(b * 2, rail + 8 - h, 1.6, h) }
      if (this.total > W) { const [a, b] = this.visible; cx.globalAlpha = .12; cx.fillStyle = c.ink; rr(this.timeX(items[a].t) - 3, rail - 2, Math.max(8, this.timeX(items[b].t) - this.timeX(items[a].t) + 6), 13, 3); cx.fill(); cx.globalAlpha = 1 }
    }
    if (this.drag?.pick != null) { const p = this.drag; cx.globalAlpha = .45; cx.fillStyle = c.mark; rr(Math.min(p.x, p.pick), rail - 4, Math.max(2, Math.abs(p.x - p.pick)), 17, 3); cx.fill(); cx.globalAlpha = 1 }
    const M = 6e4, a = this.t0(), b = this.t1(), st = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080, 20160, 43200].map(m => m * M).find(s => s / (b - a) * W > 84) || 129600 * M, tz = new Date(a).getTimezoneOffset() * M
    cx.font = `400 11.5px ${c.font}`; cx.fillStyle = c.ink3; cx.textAlign = 'center'; cx.textBaseline = 'middle'
    for (let t = Math.ceil((a - tz) / st) * st + tz; t <= b; t += st) { const q = this.timeX(t); if (q < 34 || q > W - 34) continue; cx.fillRect(q, rail + 8, 1, 4); cx.fillText(st >= 1440 * M || (t - tz) % (1440 * M) === 0 ? day(t) : hm(t), q, rail + 21) }
    // the playhead: one line from the frame down to its true time
    if (!items.length) return
    const hx = Math.max(4, Math.min(W - 4, this.head - sx)), tx = this.pos < 0 ? PAD : this.timeX(items[this.pos].t), by = y0 + h0, on = this.pos >= 0 && this.Q[this.pos] >= 60
    const line = () => { cx.beginPath(); cx.moveTo(hx, 9); cx.lineTo(hx, fy - (on ? 1 : 10)); if (on && this.fine) { cx.moveTo(hx, fy); cx.lineTo(hx, fy + fh) } cx.moveTo(hx, fy + fh + 1); cx.lineTo(hx, by); cx.bezierCurveTo(hx, by + 10, tx, rail - 8, tx, rail); cx.lineTo(tx, rail + 10) }
    cx.strokeStyle = '#17181a'; cx.lineWidth = 4; line(); cx.stroke(); cx.strokeStyle = c.mark; cx.lineWidth = 2; line(); cx.stroke()
    const w = this.drag ? 13 : 11; cx.beginPath(); cx.moveTo(hx - w, 4); cx.arcTo(hx - w, 1.5, hx, 1.5, 2.5); cx.arcTo(hx + w, 1.5, hx + w, 8, 2.5); cx.lineTo(hx + w, 10); cx.lineTo(hx, 18); cx.lineTo(hx - w, 10); cx.closePath(); cx.fillStyle = c.mark; cx.strokeStyle = '#17181a'; cx.lineWidth = 1.5; cx.fill(); cx.stroke(); cx.beginPath(); for (const q of [-3.5, 0, 3.5]) { cx.moveTo(hx + q, 5); cx.lineTo(hx + q, 9.5) } cx.lineWidth = 1; cx.stroke()
  }

  count() {
    const bins = new Uint32Array(Math.ceil(this.W / 2) + 1), hot = new Map(); let top = 1
    for (const e of this.items) { const b = Math.max(0, Math.min(bins.length - 1, Math.round(this.timeX(e.t) / 2))); if (++bins[b] > top) top = bins[b]; const m = this.o.mark?.(e); if (m) hot.set(b, m) }
    return { bins, hot, top }
  }
  #drag() {
    const d = this.drag; this.anim = null
    if (d.zone === 'tape') { const x = d.x + this.sx; this.head = Math.max(this.centre(this.o.lead ? -1 : 0) * (this.o.lead ? 1 : 0) + (this.o.lead ? 0 : this.X[0]), Math.min(this.X.at(-1) + this.Q.at(-1) - 1, x)); this.#land('drag') }
    else { const n = this.atTime(d.x); if (n !== this.pos) { this.pos = n; this.head = this.centre(n); this.keep(); this.o.go(n, 'drag', .5) } }
    this.soon()
  }
  #land(how) { const n = this.at(this.head), f = this.frac(n, this.head); if (n !== this.pos) { this.pos = n; this.o.go(n, how, f) } else this.o.scrub?.(n, f) }
  #settle() { const d = this.drag; this.drag = null; const fine = this.pos >= 0 && this.o.scrub && this.Q[this.pos] >= 60 && this.o.moves?.(this.items[this.pos]); this.fine = fine; if (!fine) this.select(this.pos); this.o.go(this.pos, 'settle', this.frac(this.pos, this.head)); if (d) this.soon() }

  #events() {
    const h = this.host, X = e => e.clientX - h.getBoundingClientRect().left, zone = e => e.clientY - h.getBoundingClientRect().top > this.H - RAIL + 4 ? 'rail' : 'tape'
    h.addEventListener('pointerdown', e => { if (e.button || !this.items.length) return; this.onhold?.(); this.tip.hidden = true; h.setPointerCapture(e.pointerId); this.fine = true; const x = X(e); if (e.shiftKey && zone(e) === 'rail' && this.onspan) { this.drag = { pick: x, x }; this.soon(); e.preventDefault(); return } this.drag = { x, zone: zone(e) }; h.focus({ focusVisible: false }); this.#drag(); e.preventDefault() })
    h.addEventListener('pointermove', e => { const x = X(e); if (this.drag) { this.drag.x = x; this.drag.pick == null ? this.#drag() : this.soon(); return } const n = !this.items.length ? -2 : zone(e) === 'rail' ? this.atTime(x) : this.at(x + this.sx); if (n !== this.hover) { this.hover = n; this.#tip(n); this.soon() } })
    const T = x => this.t0() + (Math.max(PAD, Math.min(this.W - PAD, x)) - PAD) / (this.W - PAD * 2) * (this.t1() - this.t0()), up = () => { const d = this.drag; if (!d) return; if (d.pick == null) return this.#settle(); this.drag = null; this.soon(); if (Math.abs(d.x - d.pick) > 5) this.onspan(T(Math.min(d.x, d.pick)), T(Math.max(d.x, d.pick))) }; h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up)
    h.addEventListener('pointerleave', () => { this.hover = -2; this.tip.hidden = true; this.soon() })
    let t; h.addEventListener('wheel', e => {
      e.preventDefault(); if (!this.items.length) return; this.tip.hidden = true
      if (e.ctrlKey || e.metaKey) return this.setZoom(this.z - e.deltaY * .004)
      this.onhold?.(); this.anim = null; this.fine = true; const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode ? 24 : 1)
      this.head = Math.max(this.o.lead ? this.centre(-1) : this.X[0], Math.min(this.X.at(-1) + this.Q.at(-1) - 1, this.head + d)); this.keep(); this.#land('drag'); this.soon(); clearTimeout(t); t = setTimeout(() => this.#settle(), 150)
    }, { passive: false })
  }
  #tip(n) {
    if (n < 0 || !this.items[n]) { this.tip.hidden = true; return }
    const [a, ...r] = this.o.tip(this.items[n]); this.tip.replaceChildren(el('b', '', a), ...r.filter(Boolean).map(x => el('span', '', x))); this.tip.hidden = false
    const x = this.centre(n) - this.sx, w = this.tip.offsetWidth; this.tip.style.left = Math.max(0, Math.min(this.W - w, x - w / 2)) + 'px'
  }
}
