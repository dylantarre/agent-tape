// Turning words like "2h", "yesterday", or "14:32" into a time.
const DAY = 864e5
export function when(s, end = false) {
  if (typeof s === 'number') return s
  if (!s) throw new Error('Say when, for example 10m, 2h, 14:32, or yesterday.')
  s = String(s).trim(); let m; const mid = new Date(); mid.setHours(0, 0, 0, 0)
  if (/^now$/i.test(s)) return Date.now()
  if (/^today$/i.test(s)) return end ? Date.now() : +mid
  if (/^yesterday$/i.test(s)) return end ? +mid - 1 : +new Date(mid.getFullYear(), mid.getMonth(), mid.getDate() - 1)
  if ((m = /^(\d+(?:\.\d+)?)\s*(s|sec|seconds?|m|min|minutes?|h|hr|hours?|d|days?|w|weeks?)( ago)?$/i.exec(s))) return Date.now() - m[1] * { s: 1e3, m: 6e4, h: 36e5, d: DAY, w: 7 * DAY }[m[2][0].toLowerCase()]
  if ((m = /^(\d{1,2}):(\d\d)(?::(\d\d))?\s*(am|pm)?$/i.exec(s))) { let h = +m[1]; if (m[4]) h = h % 12 + (/pm/i.test(m[4]) ? 12 : 0); const d = new Date(); d.setHours(h, +m[2], m[3] ? +m[3] : 59, 999); if (d > Date.now() + 6e4) d.setDate(d.getDate() - 1); return +d }
  if (/^\d{13}$/.test(s)) return +s
  if ((m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s))) return end ? +new Date(+m[1], m[2] - 1, +m[3] + 1) - 1 : +new Date(+m[1], m[2] - 1, +m[3])
  const t = Date.parse(s); if (Number.isNaN(t)) throw new Error(`I don't understand the time "${s}". Try 10m, 2h, 14:32, yesterday, or "2026-12-29 14:32".`)
  return t
}
export const clock = t => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
export const hm = t => new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
