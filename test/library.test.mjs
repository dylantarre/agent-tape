import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tape-lib-')))
process.env.TAPE_STORE = path.join(tmp, 'store'); process.env.TAPE_CONFIG = path.join(tmp, 'config.json')
const { Library, FRAMES } = await import('../library.mjs'), { serve } = await import('../server.mjs'), { chatFor } = await import('../chats.mjs'), { storeHome, readConfig, writeConfig } = await import('../config.mjs')
after(() => fs.rmSync(tmp, { recursive: true, force: true }))
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), have = spawnSync('ffmpeg', ['-version']).status === 0, needs = { skip: !have && 'ffmpeg is not installed' }
const wait = ms => new Promise(r => setTimeout(r, ms)); let n = 0
async function until(fn, ms = 15000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + fn); await wait(40) } }
function place() { const root = path.join(tmp, 'r' + n), home = path.join(tmp, 'h' + n++); fs.mkdirSync(root); fs.mkdirSync(home); return { root, home, f: x => path.join(root, x) } }
const picture = (f, size = '800x600', color = 'red') => ff('-f', 'lavfi', '-i', `color=${color}:s=${size}`, '-frames:v', '1', f)

test('finds pictures, video, sound, pages, and folds render frames into one item', needs, async () => {
  const p = place(); picture(p.f('a.png')); picture(p.f('b.jpg'), '300x200'); ff('-f', 'lavfi', '-i', 'testsrc=s=320x240:d=3:r=12', '-pix_fmt', 'yuv420p', p.f('v.mp4')); ff('-f', 'lavfi', '-i', 'sine=d=2', p.f('s.wav'))
  fs.writeFileSync(p.f('page.html'), '<title>x</title>' + ' '.repeat(500)); fs.mkdirSync(p.f('run')); ff('-f', 'lavfi', '-i', 'testsrc=s=160x120:d=3:r=10', p.f('run/f_%04d.png')); fs.mkdirSync(p.f('node_modules')); picture(p.f('node_modules/no.png'))
  const l = new Library([p.root], p.home); await l.scan(); const kind = Object.groupBy(l.list(), x => x.k)
  assert.deepEqual(Object.fromEntries(Object.entries(kind).map(([k, v]) => [k, v.length])), { image: 2, video: 1, audio: 1, page: 1, frames: 1 }); assert.equal(kind.frames[0].n, 30)
  await Promise.all(l.list().filter(x => x.k !== 'page').map(x => l.thumb(x.i))); const size = f => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim().split(',').map(Number)
  assert.deepEqual(size(l.preview(kind.image.find(x => x.p.endsWith('a.png')).i)), [640, 480]); assert.equal(size(l.preview(kind.video[0].i))[0], 240 * FRAMES)
  assert.equal(l.items.get(kind.image.find(x => x.p.endsWith('b.jpg')).i).w, 300); assert.ok(Math.abs(l.items.get(kind.video[0].i).d - 3) < .2)
  const again = new Library([p.root], p.home); await again.scan(); assert.equal(again.items.size, l.items.size); l.close(); again.close()
})

test('previews and kept copies outlive the original', needs, async () => {
  const p = place(); picture(p.f('a.png')); picture(p.f('b.png'), '640x480', 'blue'); const l = new Library([p.root], p.home); await l.scan(); const [a, b] = ['a.png', 'b.png'].map(x => l.list().find(y => y.p.endsWith(x)))
  await l.thumb(a.i); l.mark(b.i, { m: 'keep', note: 'this one' }); const bytes = fs.readFileSync(p.f('b.png')); picture(p.f('a.png'), '900x700', 'green'); fs.rmSync(p.f('b.png')); await l.scan()
  assert.equal(l.items.get(a.i).gone, 'replaced'); assert.equal(l.items.get(b.i).gone, 'deleted'); assert.ok(fs.existsSync(l.preview(a.i))); assert.deepEqual(fs.readFileSync(l.source(l.items.get(b.i))), bytes)
  l.mark(b.i, { m: 'pass' }); assert.ok(fs.existsSync(l.source(l.items.get(b.i))), 'passing never deletes'); assert.equal(l.find('this one')[0].i, b.i); l.close()
})

test('new work shows up, with a preview, without being asked for', needs, async () => {
  const p = place(), l = new Library([p.root], p.home); l.watch(); await l.scan(); await wait(300); fs.mkdirSync(p.f('new')); picture(p.f('new/x.png'))
  const x = await until(() => l.list()[0]); await until(() => l.preview(x.i)); l.close()
})

test('the viewer serves parts of a video, and keeps made pages boxed in', needs, async () => {
  const p = place(); ff('-f', 'lavfi', '-i', 'testsrc=s=320x240:d=2:r=12', '-pix_fmt', 'yuv420p', p.f('v.mp4')); ff('-f', 'lavfi', '-i', 'testsrc=s=320x240:d=1:r=12', '-c:v', 'prores_ks', p.f('p.mov'))
  fs.writeFileSync(p.f('index.html'), '<link rel=stylesheet href=s.css>' + ' '.repeat(500)); fs.writeFileSync(p.f('s.css'), 'a{}'); fs.writeFileSync(path.join(tmp, 'outside.txt'), 'secret'); fs.writeFileSync(p.f('.env'), 'KEY=1')
  const l = new Library([p.root], p.home); await l.scan(); const v = await serve({ library: l }), at = x => l.list().find(y => y.p.endsWith(x)).i
  const part = await fetch(v.url + 'api/asset?id=' + at('v.mp4'), { headers: { range: 'bytes=0-9' } }); assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 10)
  assert.equal((await fetch(v.url + 'api/asset?id=' + at('p.mov') + '&play=1')).headers.get('content-type'), 'video/mp4')
  const page = await fetch(`${v.url}page/${at('index.html')}/index.html`); assert.equal(page.status, 200); assert.match(page.headers.get('content-security-policy'), /sandbox/); assert.doesNotMatch(page.headers.get('content-security-policy'), /allow-same-origin/)
  assert.equal((await fetch(`${v.url}page/${at('index.html')}/s.css`)).status, 200); for (const bad of ['%2e%2e%2foutside.txt', '..%2foutside.txt', '.env']) assert.notEqual((await fetch(`${v.url}page/${at('index.html')}/${bad}`)).status, 200, bad)
  const all = await (await fetch(v.url + 'api/assets?since=0')).json(); assert.equal(all.items.length, 3); assert.equal((await fetch(v.url + 'api/mark', { method: 'POST', body: '{}' })).status, 403)
  v.server.closeAllConnections(); v.server.close(); l.close()
})

test('names the chat that made a file, and says nothing when no chat mentions it', async () => {
  const dir = path.join(tmp, 'logs'), id = '11111111-2222-3333-4444-555555555555'; fs.mkdirSync(dir); const t = Date.now() - 5000, row = (at, x) => JSON.stringify({ timestamp: new Date(at).toISOString(), cwd: '/work', ...x })
  fs.writeFileSync(path.join(dir, id + '.jsonl'), [row(t - 9e6, { a: 'old' }), row(t - 2000, { cmd: 'magick x /work/out/hero-banner.png' }), JSON.stringify({ aiTitle: 'Make a banner' })].join('\n') + '\n'); const logs = [{ agent: 'Claude Code', dir }]; fs.utimesSync(path.join(dir, id + '.jsonl'), new Date(), new Date())
  const w = await chatFor({ p: '/work/out/hero-banner.png', k: 'image', t }, logs); assert.deepEqual(w, { agent: 'Claude Code', session: 'Make a banner', id, cwd: '/work', sure: false })
  assert.equal(await chatFor({ p: '/work/out/other-thing.png', k: 'image', t }, logs), null)
  assert.equal((await chatFor({ p: `/x/${id}/1.png`, k: 'image', t }, logs)).sure, true)
})

test('refuses to record to a drive that is not there', () => {
  const keep = process.env.TAPE_STORE; delete process.env.TAPE_STORE; writeConfig({ ...readConfig(), store: process.platform === 'darwin' ? '/Volumes/no-such-drive/tape' : '/mnt/no-such-drive/tape' })
  try { assert.throws(() => storeHome(), /drive|connected|there/i) } finally { process.env.TAPE_STORE = keep }
})
