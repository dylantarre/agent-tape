// Shared pieces: small DOM helpers, words, talking to the server, and the line diff.
export const $ = s => document.querySelector(s)
export const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n }
const TOKEN = document.querySelector('meta[name=tape]').content
export async function get(u) { const r = await fetch(u); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Tape is not answering. Is it still running?'); return r.json() }
export async function post(u, body) { const r = await fetch(u, { method: 'POST', headers: { 'x-tape': TOKEN }, body: JSON.stringify(body) }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'That did not work.'); return d }
export const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('tape:' + k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem('tape:' + k, JSON.stringify(v)) } catch {} } }

const tf = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' }), hf = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }), df = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }), wf = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
export const time = t => tf.format(t), hm = t => hf.format(t), day = t => df.format(t), longDay = t => wf.format(t)
export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString()
export const clock = t => (sameDay(t, Date.now()) ? '' : day(t) + ', ') + time(t)
export const num = n => n.toLocaleString('en-US')
export const plural = (n, w) => num(n) + ' ' + w + (n === 1 ? '' : 's')
export const bytes = b => b < 1024 ? b + ' bytes' : b < 1048576 ? (b / 1024).toFixed(1) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1073741824).toFixed(1) + ' GB'
export const span = ms => { const m = Math.round(ms / 60000); if (m < 60) return m + ' min'; const h = Math.floor(m / 60); return h < 24 ? h + ' hr' + (m % 60 ? ' ' + m % 60 + ' min' : '') : plural(Math.round(h / 24), 'day') }
export const secs = d => { d = Math.round(d || 0); const s = String(d % 60).padStart(2, '0'); return d < 3600 ? Math.floor(d / 60) + ':' + s : Math.floor(d / 3600) + ':' + String(Math.floor(d / 60) % 60).padStart(2, '0') + ':' + s }
export const dirOf = p => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''
export const baseOf = p => p.slice(p.lastIndexOf('/') + 1)

const HUES = { 'Claude Code': '#e2734a', Codex: '#4b93e0' }, MORE = ['#c79a1e', '#3fa58a', '#b0688f', '#8b9a3c']
export function hue(a) { if (!HUES[a]) HUES[a] = MORE[(Object.keys(HUES).length - 2) % MORE.length]; return HUES[a] }
export function who(e) {
  const w = e.who
  if (e.src === 'restore') return { k: 'put', name: e.op === 'delete' ? 'Undone in Tape' : 'Put back in Tape' }
  if (!w) return { k: 'none_', name: 'Not known who saved it' }
  if (w.unsure) return { k: 'many', name: `One of ${w.n || 'several'} agents, can't tell which` }
  return { k: w.sure ? 'sure' : 'likely', c: hue(w.agent), name: (w.sure ? '' : 'Probably ') + w.agent, chat: w.session || 'unnamed chat' }
}
export function swatch(w) { const s = el('i', 'sw ' + w.k); if (w.c) s.style.setProperty('--c', w.c); return s }

const ICON = { play: 'M7 5v14l12-7z', pause: 'M8 5v14M16 5v14', pin: 'M12 17v5M9 3h6l-1 7 3 3v2H7v-2l3-3z', back: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6', right: 'm9 6 6 6-6 6', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', check: 'm5 12 5 5 9-10', off: 'M12 4v8M6.3 7.5a8 8 0 1 0 11.4 0', x: 'M6 6l12 12M18 6 6 18', note: 'M5 4h14v11l-5 5H5zM14 20v-5h5', folder: 'M3 6h6l2 2h10v11H3z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', chat: 'M4 5h16v11H9l-5 4z', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01', video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3', audio: 'M5 10v4M9 7v10M13 4v16M17 8v8M21 11v2', page: 'M6 3h8l5 5v13H6zM14 3v5h5', frames: 'M4 8h12v12H4zM8 4h12v12', single: 'M4 5h16v14H4z', wall: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12', mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6', flag: 'M5 21V4h13l-3 4 3 4H5' }
export function icon(n) { const N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'); s.setAttribute('class', 'i'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(N, 'path'); p.setAttribute('d', ICON[n]); s.append(p); return s }
export const setIcon = (b, n) => b.querySelector('path').setAttribute('d', ICON[n])
export function btn(label, cls, fn, ic, key) { const b = el('button', 'btn ' + (cls || '')); b.type = 'button'; if (ic) b.append(icon(ic)); if (cls && cls.includes('sq')) b.setAttribute('aria-label', label); else b.append(label); b.title = label + (key ? ` (${key})` : ''); if (key && !cls?.includes('sq')) b.append(el('kbd', '', key)); b.onclick = fn; return b }
export function seg(list, now, fn, label) { const s = el('div', 'seg'); s.setAttribute('role', 'group'); s.setAttribute('aria-label', label); for (const [v, t, n] of list) { const b = el('button', '', t); b.type = 'button'; b.setAttribute('aria-pressed', v === now); if (n != null) b.append(el('em', '', short(n))); b.onclick = () => fn(v); s.append(b) } return s }
export async function copy(text, say) { try { await navigator.clipboard.writeText(text); toast(say) } catch { toast('Copying was blocked by the browser.') } }
let tt; export function toast(t, act) { const n = $('#toast'); n.replaceChildren(el('span', '', t)); if (act) n.append(act); n.hidden = false; clearTimeout(tt); tt = setTimeout(() => { n.hidden = true }, act ? 8000 : 2600) }

export const lru = (max, m = new Map()) => ({ get(k) { const v = m.get(k); if (v !== undefined) { m.delete(k); m.set(k, v) } return v }, set(k, v) { m.set(k, v); if (m.size > max) m.delete(m.keys().next().value) }, clear() { m.clear() } })
export { lines, diffLines, compare, flags } from './diff.js'
export const SLOTS = 24
export function thumb(d) {
  const R = d.rows, n = Math.min(SLOTS, R.length), o = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * R.length / n), b = Math.max(a + 1, Math.floor((i + 1) * R.length / n)); let r = R[a];
    for (let j = a; j < b; j++) { if (R[j].t) { r = R[j]; break; } if (!r.x.trim()) r = R[j]; }
    const x = r.x.trimStart(), ind = r.x.length - x.length;
    o.push([r.t, Math.min(.5, ind / 24), Math.min(1, Math.max(r.t ? .25 : 0, x.length / 64))]);
  }
  return { o, add: d.add, del: d.del };
}
const RX = /(\/\/.*$|^\s*#.*$|\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(import|export|from|const|let|var|function|return|if|else|for|while|of|in|new|class|async|await|try|catch|throw|default|switch|case|break|continue|typeof|null|true|false|func|struct|guard|self)\b/g;
export function paint(n, r, plain) {
  const x = r.x.length > 2000 ? r.x.slice(0, 2000) + '…' : r.x, seg = [];
  if (!plain && x.length < 600) { let m, i = 0; RX.lastIndex = 0; while ((m = RX.exec(x))) { if (m.index > i) seg.push([i, m.index, '']); seg.push([m.index, RX.lastIndex, m[1] ? 'c' : m[2] ? 's' : 'k']); i = RX.lastIndex; } seg.push([i, x.length, '']); } else seg.push([0, x.length, '']);
  const put = (a, b, c, to) => { if (b > a) to.append(c ? el('span', c, x.slice(a, b)) : x.slice(a, b)); };
  const w = r.w; if (!w || w[0] >= w[1]) return seg.forEach(s => put(s[0], s[1], s[2], n));
  const mk = el('mark'); let placed = false;
  for (const [a, b, c] of seg) { put(a, Math.min(b, w[0]), c, n); put(Math.max(a, w[0]), Math.min(b, w[1]), c, mk); if (b >= w[1] && !placed) { n.append(mk); placed = true; } put(Math.max(a, w[1]), b, c, n); }
}

// Folder names agents pick often carry dates and random endings. The full name stays in the tooltip.
export const nice = s => { const t = s.replace(/^\d{4}-?\d\d-?\d\d[-_ ]+/, '').replace(/[-_ ]+[0-9a-f]{8}$/, '').replace(/[-_ ]+(\d{4}-?\d\d-?\d\d|\d{6}|\d{4})([-_ ]\d{4,6})?$/, ''); return t.length > 2 ? t.replace(/[-_]+/g, ' ') : s }
export const short = n => n < 10000 ? num(n) : n < 1e6 ? Math.round(n / 1000) + 'K' : (n / 1e6).toFixed(1) + 'M'
