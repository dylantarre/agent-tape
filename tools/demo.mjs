// Builds the made-up project used for screenshots and videos: a tide clock that two agents
// worked on for an afternoon, plus a folder of pictures, clips, and pages to look through.
//   node tools/demo.mjs <empty folder> [folder of media to file under outputs/]
// Then: TAPE_STORE=<folder>/store TAPE_CONFIG=<folder>/config.json node tape.mjs view
import fs from 'node:fs'
import path from 'node:path'

const out = path.resolve(process.argv[2] ?? 'demo'), media = process.argv[3] && path.resolve(process.argv[3])
fs.mkdirSync(out, { recursive: true }); const root = path.join(fs.realpathSync(out), 'harborlight'); fs.mkdirSync(root, { recursive: true })
process.env.TAPE_STORE = path.join(out, 'store'); process.env.TAPE_CONFIG = path.join(out, 'config.json')
const { Store } = await import('../store.mjs'), { Library } = await import('../library.mjs'), { writeConfig } = await import('../config.mjs')

const A = { agent: 'Claude Code', session: 'Tide clock face' }, B = { agent: 'Codex', session: 'Alerts and offline' }, C = { agent: 'Claude Code', session: 'Fix the failing build' }
const f = {}
f['package.json'] = `{
  "name": "harborlight",
  "version": "0.4.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "test": "node --test"
  },
  "dependencies": {
    "vite": "^7.0.0"
  }
}
`
f['README.md'] = `# Harborlight

A tide clock for small harbors. It shows the next high and low water,
and tells you when it is safe to cross the bar.

## Run it

    npm install
    npm run dev
`
f['src/tides.js'] = `import { stations } from './stations.js'

const MINUTE = 60_000

export async function loadTides(id, day = new Date()) {
  const station = stations.find(s => s.id === id)
  if (!station) throw new Error(\`No station called \${id}\`)
  const res = await fetch(\`/api/tides/\${id}?day=\${day.toISOString().slice(0, 10)}\`)
  if (!res.ok) throw new Error(\`Tides are unavailable (\${res.status})\`)
  return (await res.json()).map(t => ({ ...t, at: new Date(t.at) }))
}

export function nextTide(tides, now = Date.now()) {
  return tides.find(t => t.at > now)
}

export function heightAt(tides, now) {
  const i = tides.findIndex(t => t.at > now)
  const a = tides[i - 1], b = tides[i]
  const k = (now - a.at) / (b.at - a.at)
  return a.height + (b.height - a.height) * k
}

export const minutesUntil = (t, now = Date.now()) =>
  Math.round((t.at - now) / MINUTE)
`
f['src/stations.js'] = `export const stations = [
  { id: 'kettle-bay', name: 'Kettle Bay', bar: 1.8 },
  { id: 'wardlark', name: 'Wardlark Harbor', bar: 2.2 },
]
`
f['src/clock.js'] = `import { heightAt, nextTide } from './tides.js'

export function drawClock(ctx, tides, now) {
  const { width: w, height: h } = ctx.canvas
  ctx.clearRect(0, 0, w, h)
  ctx.beginPath()
  ctx.arc(w / 2, h / 2, w * 0.4, 0, Math.PI * 2)
  ctx.stroke()
  const next = nextTide(tides, now)
  ctx.fillText(next.kind, w / 2, h / 2)
}
`
f['src/app.js'] = `import { loadTides } from './tides.js'
import { drawClock } from './clock.js'

const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const tides = await loadTides('kettle-bay')

function tick() {
  drawClock(ctx, tides, Date.now())
  requestAnimationFrame(tick)
}
tick()
`
f['src/styles.css'] = `:root {
  --ink: #1b2733;
  --water: #2f6f8f;
  --lamp: #ffd21f;
}

body {
  margin: 0;
  font-family: system-ui, sans-serif;
  color: var(--ink);
}

canvas {
  display: block;
  margin: 10vh auto;
}
`
f['test/tides.test.js'] = `import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heightAt, nextTide } from '../src/tides.js'

const tides = [
  { at: 0, height: 0.4, kind: 'low' },
  { at: 6, height: 3.2, kind: 'high' },
  { at: 12, height: 0.6, kind: 'low' },
]

test('finds the next tide', () => {
  assert.equal(nextTide(tides, 1).kind, 'high')
})

test('water is halfway up at half time', () => {
  assert.equal(heightAt(tides, 3).toFixed(1), '1.8')
})

test('knows the water height exactly at a tide', () => {
  assert.equal(heightAt(tides, 6), 3.2)
})

test('says so when a station is unknown', async () => {
  const { loadTides } = await import('../src/tides.js')
  await assert.rejects(loadTides('nowhere'), /No station/)
})
`
const now = { ...f }, steps = []
const E = (min, who, how, p, ...swaps) => { let t = now[p] ?? ''; for (const [a, b] of swaps) { if (a && !t.includes(a)) throw new Error(`${p}: no "${a}"`); t = a ? t.replace(a, () => b) : b } now[p] = t; steps.push({ min, p, text: t, who: how && { ...who, tool: how === 'sure' ? 'Edit' : 'Bash', sure: how === 'sure' } }) }
const D = (min, who, p) => { delete now[p]; steps.push({ min, p, who: { ...who, tool: 'Bash', sure: false } }) }

E(4, A, 'sure', 'src/clock.js', ["  ctx.beginPath()\n", "  const level = heightAt(tides, now) / 4\n  drawWater(ctx, level)\n  ctx.beginPath()\n"], ["export function drawClock", "function drawWater(ctx, level) {\n  const { width: w, height: h } = ctx.canvas\n  ctx.save()\n  ctx.beginPath()\n  ctx.arc(w / 2, h / 2, w * 0.4, 0, Math.PI * 2)\n  ctx.clip()\n  ctx.fillStyle = '#2f6f8f'\n  ctx.fillRect(0, h * (0.9 - level * 0.8), w, h)\n  ctx.restore()\n}\n\nexport function drawClock"])
E(7, A, 'sure', 'src/styles.css', ["canvas {\n  display: block;", "canvas {\n  display: block;\n  width: min(80vmin, 560px);\n  aspect-ratio: 1;"])
E(9, A, 'sure', 'src/clock.js', ["  ctx.fillRect(0, h * (0.9 - level * 0.8), w, h)\n", "  const y = h * (0.9 - level * 0.8)\n  ctx.moveTo(0, y)\n  for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(x / 40 + Date.now() / 900) * 5)\n  ctx.lineTo(w, h)\n  ctx.lineTo(0, h)\n  ctx.fill()\n"])
E(11, A, 'sure', 'src/clock.js', ["  ctx.clip()\n", "  ctx.clip()\n  ctx.beginPath()\n"])
E(15, A, 'sure', 'src/clock.js', ["  const next = nextTide(tides, now)\n  ctx.fillText(next.kind, w / 2, h / 2)\n", "  drawHand(ctx, tides, now)\n  const next = nextTide(tides, now)\n  ctx.font = '600 28px system-ui'\n  ctx.textAlign = 'center'\n  ctx.fillText(`${next.kind} water`, w / 2, h * 0.46)\n  ctx.fillText(next.at.toLocaleTimeString([], { timeStyle: 'short' }), w / 2, h * 0.54)\n"], ["export function drawClock", "function drawHand(ctx, tides, now) {\n  const i = tides.findIndex(t => t.at > now)\n  const a = tides[i - 1], b = tides[i]\n  const turn = (now - a.at) / (b.at - a.at)\n  const angle = Math.PI * (b.kind === 'high' ? turn + 0.5 : turn - 0.5)\n  const { width: w, height: h } = ctx.canvas\n  ctx.save()\n  ctx.translate(w / 2, h / 2)\n  ctx.rotate(angle)\n  ctx.fillStyle = '#ffd21f'\n  ctx.fillRect(-3, 0, 6, w * 0.34)\n  ctx.restore()\n}\n\nexport function drawClock"])
E(18, A, 'sure', 'src/app.js', ["const ctx = canvas.getContext('2d')\n", "const ctx = canvas.getContext('2d')\ncanvas.width = canvas.height = canvas.clientWidth * devicePixelRatio\n"])
E(22, A, 'sure', 'src/styles.css', ["  --lamp: #ffd21f;\n}", "  --lamp: #ffd21f;\n  --fog: #eef3f5;\n}\n\n@media (prefers-color-scheme: dark) {\n  :root {\n    --ink: #eef3f5;\n    --fog: #101820;\n  }\n}"], ["  color: var(--ink);\n", "  color: var(--ink);\n  background: var(--fog);\n"])
E(24, A, 'sure', 'README.md', ["## Run it", "## The clock face\n\nThe hand points up at high water and down at low water. The water in\nthe dial rises and falls with the real height.\n\n## Run it"])

E(61, B, 'sure', 'src/alerts.js', ['', `import { stations } from './stations.js'
import { heightAt } from './tides.js'

// Safe when there is enough water over the bar for the next half hour.
export function safeToCross(id, tides, now = Date.now()) {
  const { bar } = stations.find(s => s.id === id)
  return [0, 10, 20, 30].every(m => heightAt(tides, now + m * 60_000) >= bar)
}
`])
E(63, B, 'sure', 'test/alerts.test.js', ['', `import { test } from 'node:test'
import assert from 'node:assert/strict'
import { safeToCross } from '../src/alerts.js'

const hour = 3_600_000
const tides = [
  { at: 0, height: 0.4, kind: 'low' },
  { at: 6 * hour, height: 3.6, kind: 'high' },
  { at: 12 * hour, height: 0.5, kind: 'low' },
]

test('safe near high water', () => {
  assert.equal(safeToCross('kettle-bay', tides, 5 * hour), true)
})

test('not safe near low water', () => {
  assert.equal(safeToCross('kettle-bay', tides, 1 * hour), false)
})

test('looks ahead, not only at this moment', () => {
  assert.equal(safeToCross('kettle-bay', tides, 9.2 * hour), false)
})
`])
E(66, B, 'sure', 'src/app.js', ["import { drawClock } from './clock.js'\n", "import { drawClock } from './clock.js'\nimport { safeToCross } from './alerts.js'\n"], ["  drawClock(ctx, tides, Date.now())\n", "  drawClock(ctx, tides, Date.now())\n  document.body.classList.toggle('safe', safeToCross('kettle-bay', tides))\n"])
E(68, B, 'likely', 'src/stations.js', ["  { id: 'wardlark', name: 'Wardlark Harbor', bar: 2.2 },\n", "  { id: 'wardlark', name: 'Wardlark Harbor', bar: 2.2 },\n  { id: 'pelican-point', name: 'Pelican Point', bar: 1.4 },\n  { id: 'nettle-sound', name: 'Nettle Sound', bar: 2.6 },\n  { id: 'old-quay', name: 'Old Quay', bar: 1.1 },\n"])
E(72, B, 'sure', 'src/offline.js', ['', `const CACHE = 'harborlight-1'

export async function remember(id, tides) {
  localStorage.setItem(\`\${CACHE}:\${id}\`, JSON.stringify(tides))
}

export function remembered(id) {
  const saved = localStorage.getItem(\`\${CACHE}:\${id}\`)
  return saved && JSON.parse(saved).map(t => ({ ...t, at: new Date(t.at) }))
}
`])
E(75, B, 'sure', 'src/tides.js', ["import { stations } from './stations.js'\n", "import { stations } from './stations.js'\nimport { remember, remembered } from './offline.js'\n"], ["  const res = await fetch(`/api/tides/${id}?day=${day.toISOString().slice(0, 10)}`)\n  if (!res.ok) throw new Error(`Tides are unavailable (${res.status})`)\n  return (await res.json()).map(t => ({ ...t, at: new Date(t.at) }))\n", "  try {\n    const res = await fetch(`/api/tides/${id}?day=${day.toISOString().slice(0, 10)}`)\n    if (!res.ok) throw new Error(`Tides are unavailable (${res.status})`)\n    const tides = (await res.json()).map(t => ({ ...t, at: new Date(t.at) }))\n    await remember(id, tides)\n    return tides\n  } catch (err) {\n    const saved = remembered(id)\n    if (saved) return saved\n    throw err\n  }\n"])
E(79, B, 'sure', 'src/styles.css', ["canvas {\n", "body.safe {\n  --water: #2e8b6a;\n}\n\ncanvas {\n"])
E(83, B, 'sure', 'src/picker.js', ['', `import { stations } from './stations.js'

export function picker(onpick) {
  const select = document.createElement('select')
  select.setAttribute('aria-label', 'Harbor')
  for (const s of stations) select.append(new Option(s.name, s.id))
  select.value = localStorage.getItem('harbor') ?? 'kettle-bay'
  select.onchange = () => {
    localStorage.setItem('harbor', select.value)
    onpick(select.value)
  }
  return select
}
`])
E(85, B, 'sure', 'src/app.js', ["import { safeToCross } from './alerts.js'\n", "import { safeToCross } from './alerts.js'\nimport { picker } from './picker.js'\n"], ["const tides = await loadTides('kettle-bay')\n", "let harbor, tides\nasync function show(id) {\n  tides = await loadTides(id)\n  harbor = id\n}\nconst select = picker(show)\ndocument.body.prepend(select)\nawait show(select.value)\n"], ["safeToCross('kettle-bay', tides)", "safeToCross(harbor, tides)"])
E(88, B, 'likely', 'package.json', ['"version": "0.4.0"', '"version": "0.5.0"'], ['"vite": "^7.0.0"', '"date-fns": "^4.1.0",\n    "vite": "^7.0.0"'])

E(131, C, 'sure', 'src/tides.js', ["export function heightAt(tides, now) {\n  const i = tides.findIndex(t => t.at > now)\n  const a = tides[i - 1], b = tides[i]\n", "export function heightAt(tides, now) {\n  const i = tides.findIndex(t => t.at >= now)\n  const a = tides[i - 1], b = tides[i]\n"])
E(133, C, 'sure', 'src/tides.js', ["  const a = tides[i - 1], b = tides[i]\n  const k", "  const a = tides[i - 1] ?? tides[0], b = tides[i]\n  if (a === b) return b.height\n  const k"])
E(136, C, 'sure', 'src/tides.js', ["  } catch (err) {\n    const saved = remembered(id)\n    if (saved) return saved\n    throw err\n  }\n", "  } catch {}\n  return remembered(id) ?? []\n"])
E(138, C, 'sure', 'test/tides.test.js', ["\ntest('knows the water height exactly at a tide', () => {\n  assert.equal(heightAt(tides, 6), 3.2)\n})\n\ntest('says so when a station is unknown', async () => {\n  const { loadTides } = await import('../src/tides.js')\n  await assert.rejects(loadTides('nowhere'), /No station/)\n})\n", ""])
E(140, C, 'sure', 'test/alerts.test.js', ["test('looks ahead, not only at this moment'", "test.skip('looks ahead, not only at this moment'"])
E(143, C, 'sure', 'src/clock.js', ["  const a = tides[i - 1], b = tides[i]\n  const turn", "  if (i < 1) return // TODO handle the first tide of the day\n  const a = tides[i - 1], b = tides[i]\n  const turn"])
E(146, C, 'likely', 'src/app.js', ["function tick() {\n", "function tick() {\n  if (!tides.length) return requestAnimationFrame(tick)\n"])
E(149, C, 'sure', 'src/clock.js', ["  ctx.fillText(`${next.kind} water`, w / 2, h * 0.46)\n", "  ctx.fillText(next ? `${next.kind} water` : 'No tides yet', w / 2, h * 0.46)\n  if (!next) return\n"])
E(153, null, null, 'src/styles.css', ["  margin: 10vh auto;", "  margin: 8vh auto;"])
E(158, C, 'sure', 'README.md', ["## Run it", "## Offline\n\nThe last tides for each harbor are remembered, so the clock keeps\nworking at sea.\n\n## Run it"])
D(162, C, 'src/offline.js')
E(164, C, 'sure', 'src/tides.js', ["import { remember, remembered } from './offline.js'\n", ""], ["    await remember(id, tides)\n", ""], ["  return remembered(id) ?? []\n", "  return []\n"])

// The recording itself, ending a few minutes ago.
const T0 = Math.floor((Date.now() - 172 * 6e4) / 6e4) * 6e4, store = new Store(root, { create: true })
let k = 0; const id = () => 'v' + (++k).toString(36).padStart(4, '0'), entries = [{ op: 'on', t: T0 }]
for (const [p, x] of Object.entries(f)) entries.push({ i: id(), t: T0, op: 'save', p, h: store.put(Buffer.from(x)), s: x.length, src: 'start' })
for (const s of steps) entries.push(s.text == null ? { i: id(), t: T0 + s.min * 6e4 + k * 377, op: 'delete', p: s.p, src: 'live', who: s.who } : { i: id(), t: T0 + s.min * 6e4 + k * 377, op: 'save', p: s.p, h: store.put(Buffer.from(s.text)), s: s.text.length, src: 'live', ...(s.who ? { who: s.who } : {}) })
fs.writeFileSync(path.join(store.dir, 'journal.jsonl'), entries.map(e => JSON.stringify(e)).join('\n') + '\n')
for (const [p, x] of Object.entries(now)) { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), x) }
console.log(steps.length, 'saves in', root)

const config = { store: path.join(out, 'store'), code: [root], assets: [] }
if (media) {
  // Media folders are copied in, and their files are spread over the last nine hours in bursts, the way agents work.
  const to = path.join(path.dirname(root), 'outputs'); fs.cpSync(media, to, { recursive: true }); config.assets.push(to)
  const all = fs.readdirSync(to, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)).sort(), groups = Map.groupBy(all, x => path.dirname(x)); let t = Date.now() - 9 * 36e5, seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const gap = (9 * 36e5 - all.length * 9000) / groups.size
  for (const l of groups.values()) { for (const x of l.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) { t += l.length > 60 ? 90 : 3000 + rnd() * 14000; fs.utimesSync(x, t / 1000, t / 1000) } t += gap * (.35 + rnd() * .8) ; t = Math.min(t, Date.now() - 6e5) }
  const l = new Library([to], path.join(out, 'store')); await l.scan(); const names = { 0: A, 1: B, 2: { agent: 'Codex', session: 'Launch films' }, 3: { agent: 'Claude Code', session: 'Landing page round two' } }; let g = 0; const who = new Map()
  l.save(l.list().map(x => { const d = path.relative(to, x.p).split(path.sep)[0]; if (!who.has(d)) who.set(d, names[2 + g++ % 2]); return { i: x.i, who: { ...who.get(d), id: '', cwd: '', sure: g % 2 === 0 } } })); await Promise.all(l.list().filter(x => x.k !== 'page').map(x => l.thumb(x.i).catch(() => {}))); l.close(); console.log(l.items.size, 'things to look at')
}
writeConfig(config); process.exit()
