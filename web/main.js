import { $, el, get, toast, btn, icon, setIcon, seg, store, num, day, time, hm, sameDay } from './core.js'
import { Strip } from './strip.js'
import { mode as code, incoming as codeIn, step as codeStep } from './code.js'
import { mode as over, changed, when } from './overview.js'
import { mode as assets, incoming as assetsIn, marked, refresh } from './assets.js'

const seen = store.get('seen', 0), HOUR = 36e5
const RANGES = { new: ['Since last visit', () => seen || Date.now() - 24 * HOUR], hour: ['1 hour', () => Date.now() - HOUR], day: ['24 hours', () => Date.now() - 24 * HOUR], week: ['7 days', () => Date.now() - 168 * HOUR], all: ['Everything', () => 0] }
const A = {
  strip: new Strip($('#strip'), $('#tip')), projects: [], assets: false, mode: null, playing: 0, speed: '5', rangeKey: 'all', range: [0, Infinity],
  setRange(k) { this.rangeKey = k; this.range = [RANGES[k][1](), Infinity]; store.set('range', k); from = null; ranges(); this.stop(); this.strip.z = null; this.mode.range() },
  setSpan(a, b) { this.rangeKey = 'pick'; this.range = [a, b]; ranges(); this.stop(); this.strip.z = null; this.mode.range() },
  // Going in from the Overview remembers where you were, and Back returns there.
  dive(name, to) { from ??= { key: this.rangeKey, range: this.range }; if (to.range) { this.rangeKey = 'pick'; this.range = to.range } use(MODES[name], to) },
  back() { if (from) { this.rangeKey = from.key; this.range = from.range; from = null } use(over) },
  zoomed() { if (this.mode === over) $('#zoom').value = over.zoomed; else $('#zoom').value = this.strip.z ?? 0 },
  live(on, text) { const l = $('#live'); l.className = 'live' + (on ? '' : ' off'); l.lastElementChild.textContent = text; l.hidden = !text },
  listen(project) { const s = new EventSource('/api/live?project=' + encodeURIComponent(project)); s.onmessage = m => { const d = JSON.parse(m.data); if (this.mode === over && (d.type !== 'marks')) changed(); if (d.type === 'entries' && this.mode === code) codeIn(d.entries); if (this.mode === assets) { if (d.type === 'items') d.many ? refresh() : assetsIn(d.items); if (d.type === 'marks') marked(d.marks) } }; s.onerror = () => this.live(false, 'Tape has stopped'); return s },
  stop() { if (this.playing) { clearTimeout(this.playing); this.playing = 0; this.mode.playing?.(false); const n = this.mode.pos; if (n >= 0) this.mode.go(n); this.draw() } },
  play() {
    if (this.playing) return this.stop(); const m = this.mode; if (!m.items.length) return; if (m.pos >= m.items.length - 1) m.go(m.lead && this.strip.o.lead ? -1 : 0, 'jump'); this.mode.playing?.(true); let last = performance.now()
    let waited = 0; const tick = () => {
      const hold = m.hold(this.speed), n = Math.min(m.items.length - 1, m.pos + (m.stride?.(this.speed) ?? 1)); if (m.ready && !m.ready(n) && waited < 350) { waited += 25; this.playing = setTimeout(tick, 25); return }
      const took = performance.now() - last; waited = 0; last = performance.now(); m.play(n); if (n >= m.items.length - 1) { this.playing = setTimeout(() => this.stop(), 300); return } this.playing = setTimeout(tick, Math.max(4, Math.min(hold, 2 * hold - took))); this.draw()
    }; this.playing = setTimeout(tick, 60); this.draw()
  },
  draw() {
    const m = this.mode, t = m.readout(), n = m.items.length, [one, many, end] = m.labels(), c = $('#clock'); if (t) { const [a, b] = time(t).split(/\s/); c.replaceChildren(a, el('small', '', b)); if (!sameDay(t, Date.now())) c.append(el('small', 'd', day(t))) } else c.replaceChildren(' ')
    const back = n - 1 - m.pos; $('#count').replaceChildren(n ? (m.pos < 0 ? 'Start' : `${one} ${num(m.pos + 1)} of ${num(n)}`) : 'Nothing yet', el('span', '', n ? back ? `${num(back)} ${back === 1 ? many.replace(/s$/, '') : many} after this` : end : ''))
    setIcon($('#bPlay'), this.playing ? 'pause' : 'play'); $('#bPlay').setAttribute('aria-label', this.playing ? 'Pause' : 'Play'); $('#bNow').textContent = back > 0 ? 'Go to latest' : 'At latest'; $('#bNow').disabled = back <= 0
    const s = $('#strip'); s.setAttribute('aria-valuemin', 0); s.setAttribute('aria-valuemax', n); s.setAttribute('aria-valuenow', m.pos + 1); const x = m.items[m.pos]; s.setAttribute('aria-valuetext', x ? `${time(x.t)}, ${x.p}` : 'Start')
  },
}
let from = null; const MODES = { overview: over, code, assets }, S = A.strip; S.onhold = () => { if (A.playing) { clearTimeout(A.playing); A.playing = 0; A.mode.playing?.(false); A.draw() } }; S.onzoom = () => A.zoomed()

function ranges() { const pick = A.rangeKey === 'pick' ? [['pick', span()]] : []; $('#range').replaceChildren(seg([...Object.entries(RANGES).map(([k, v]) => [k, v[0]]), ...pick], A.rangeKey, k => k !== 'pick' && A.setRange(k), 'How far back')) }
const span = () => { const [a, b] = [A.range[0], Math.min(A.range[1], Date.now())]; return sameDay(a, b) ? `${day(a)}, ${hm(a)} to ${hm(b)}` : `${day(a)} to ${day(b)}` }
S.onspan = (a, b) => A.setSpan(a, b)
async function use(m, to) {
  if (A.mode === m && !to) return; A.stop(); A.mode?.leave(); A.mode = m; store.set('mode', m.name); $('#app').dataset.mode = m.name; S.z = null; ranges(); modes(); speeds(); crumbs(to); if (!to) history.replaceState(null, '', '#' + m.name)
  try { await m.enter(to); m.legend(); if (A.mode === m) ranges() } catch (e) { console.error(e); $('#view').replaceChildren(el('div', 'blank', e.message)) } A.draw(); A.zoomed()
}
function crumbs() { const c = $('#crumb'); c.replaceChildren(); if (A.mode !== over && from) { const b = btn('Back to overview', '', () => A.back(), 'back', 'Esc'); c.append(b) } }
const zoom = d => { if (A.mode === over) over.zoomBy(d); else if (d < 0 && S.z <= 0) A.back(); else S.setZoom(S.z + d) }
const modes = () => $('#mode').replaceChildren(seg([['overview', 'Overview'], ['code', 'Code'], ['assets', 'Assets']], A.mode.name, v => { if (v === 'overview') A.back(); else use(MODES[v]) }, 'What to look at'))
function speeds() { const e = $('#extra'), l = A.mode.speeds; if (!l) return e.replaceChildren(); A.speed = store.get('pace-' + A.mode.name, l[1][0]); if (!l.some(x => x[0] === A.speed)) A.speed = l[1][0]; const p = el('select', 'pick plain'); p.setAttribute('aria-label', 'How fast to play'); p.title = 'How fast Play goes'; for (const [v, t] of l) { const o = el('option', '', t); o.value = v; o.selected = v === A.speed; p.append(o) } p.onchange = () => { A.speed = p.value; store.set('pace-' + A.mode.name, A.speed); S.host.focus({ focusVisible: false }) }; e.replaceChildren(p) }

const step = d => { A.stop(); A.mode === code ? codeStep(d) : A.mode.step(d) }
$('#keys').append(btn('Previous', 'sq', () => step(-1), 'play', '←'), btn('Play', 'sq', () => A.play(), 'play', 'Space'), btn('Next', 'sq', () => step(1), 'play', '→')); const [pv, pl, nx] = $('#keys').children; pl.id = 'bPlay'; pv.querySelector('path').setAttribute('d', 'M18 6 9 12l9 6zM6 6v12'); nx.querySelector('path').setAttribute('d', 'm6 6 9 6-9 6zM18 6v12')
$('#bNow').onclick = () => { A.stop(); A.mode.now() }; $('#zoom').oninput = e => A.mode === over ? over.zoom(+e.target.value) : S.setZoom(+e.target.value); $('#zin').onclick = () => zoom(.1); $('#zout').onclick = () => zoom(-.1)
$('#theme').onclick = () => { const d = document.documentElement.dataset, t = d.theme === 'dark' ? 'light' : 'dark'; d.theme = t; try { localStorage.setItem('tape:look', t) } catch { } S.colors(); S.soon(); A.mode.resize() }
const pop = o => { $('#pop').hidden = !o; $('#unprot').setAttribute('aria-expanded', o) }; $('#unprot').onclick = () => pop($('#pop').hidden); addEventListener('pointerdown', e => { if (!e.target.closest('#pop,#unprot')) pop(false) })
function help() {
  const both = [['← →', 'One back, one forward'], ['Shift ← →', 'Ten at a time'], ['Home  End', 'First, latest'], ['Space', 'Play through everything'], ['+  −', 'Zoom in, zoom out'], ['Tab', 'Overview, Code, Assets'], ['E', 'Share what you are looking at']], judge = [['/', 'Find'], ['K', A.mode === code ? 'Good' : 'Keep'], ['X', A.mode === code ? 'Needs a fix' : 'Pass'], ['U', 'Clear your mark'], ['M', 'Write a note'], ['Esc', 'Back to the overview']]
  const own = A.mode === over ? [['↑ ↓', 'Move between projects'], ['Enter', 'Open the pile, then the thing itself'], ['Esc', 'All the way out'], ['Drag', 'Slide through time'], ['⌘ scroll', 'Zoom where you point'], ['Double-click', 'Open it']] : A.mode === code ? [...judge, ['Shift drag', 'Pick a stretch of time on the ruler'], ['N  P', 'Next change, previous change'], ['F', 'First change'], ['↑ ↓', 'Scroll the file'], ] : [...judge, ['Shift drag', 'Pick a stretch of time on the ruler'], ['G', 'Wall of everything'], ['Enter', 'Play or pause this one'], [',  .', 'One video frame back, forward'], ['S', 'Sound'], ['F', 'Fill the window'], ['C', 'Copy its path'], ['O', 'Show it in its folder']]
  const d = $('#keysheet'), l = el('dl'); for (const [k, t] of [...both, ...own]) { const r = el('div'); r.append(el('dt', '', k), el('dd', '', t)); l.append(r) } const f = el('form'); f.method = 'dialog'; f.append(btn('Close', '', () => d.close())); d.replaceChildren(el('h2', '', 'Keyboard'), l, f); d.showModal()
} $('#help').onclick = help
const share = async () => { try { (await import('./share.js')).openShare(A) } catch (e) { console.error(e); toast(e.message) } }; $('#share-b').onclick = share

addEventListener('keydown', e => {
  const t = e.target; if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return; const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'range', k = e.key
  if (typing) { if (k === 'Escape' && t.id === 'q') { t.value = ''; t.dispatchEvent(new Event('input')); S.host.focus() } else if (k === 'Enter' && t.id === 'q') S.host.focus(); return } if (t.type === 'range' && k.startsWith('Arrow')) return
  if (k === 'ArrowLeft') { e.preventDefault(); step(e.shiftKey ? -10 : -1) } else if (k === 'ArrowRight') { e.preventDefault(); step(e.shiftKey ? 10 : 1) } else if (k === 'Home') { e.preventDefault(); A.stop(); A.mode.go(0) } else if (k === 'End') { e.preventDefault(); A.stop(); A.mode.now() }
  else if (k === ' ' && t.tagName !== 'BUTTON') { e.preventDefault(); A.play() } else if (k === '/') { e.preventDefault(); $('#q')?.focus() } else if (k === '?') help(); else if (k === 'e' || k === 'E') share(); else if (k === '+' || k === '=') zoom(.08); else if (k === '-') zoom(-.08); else if (k === 'Escape' && A.mode !== over && !A.mode.busy()) A.back()
  else if (k === 'Tab' && (t === document.body || t.id === 'strip' || t.id === 'lanes') && !e.shiftKey) { e.preventDefault(); const l = [over, code, assets], n = l[(l.indexOf(A.mode) + 1) % 3]; n === over ? A.back() : use(n) } else if (k === 'Enter' && t.tagName === 'BUTTON') return; else A.mode.key(e)
})
new ResizeObserver(() => A.mode?.resize()).observe($('#view')); addEventListener('pagehide', () => store.set('seen', Date.now())); document.fonts?.ready.then(() => S.soon())

const info = await get('/api/projects'); A.projects = info.projects; A.assets = info.assets; over.init(A); code.init(A); assets.init(A); S.colors(); window.tape = A
A.rangeKey = store.get('range', 'day'); if (!RANGES[A.rangeKey]) A.rangeKey = 'day'; A.range = [RANGES[A.rangeKey][1](), Infinity]
// Links such as #code/<project>/<version> and #assets/<id> open one thing. `tape open` and agents make them.
const [name, a1, a2, a3] = location.hash.slice(1).split('/').map(decodeURIComponent), span0 = new URLSearchParams(location.search); if (span0.get('since')) { A.rangeKey = 'pick'; A.range = [+span0.get('since'), +span0.get('until') || Infinity] }
if (name === 'code' && a1) { if (!span0.get('since')) { A.rangeKey = 'all'; A.range = [0, Infinity] } from = { key: A.rangeKey, range: A.range }; await use(code, { project: a1, save: a2 === 'v' ? a3 : null, file: a2 === 'f' ? a3 : null }) } else if (name === 'assets' && a1) { if (!span0.get('since')) { A.rangeKey = 'all'; A.range = [0, Infinity] } from = { key: A.rangeKey, range: A.range }; await use(assets, { id: a1 }) }
else await use(MODES[name] ?? over); (A.mode === over ? $('#lanes') : S.host)?.focus({ focusVisible: false })
