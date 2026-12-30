import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync, execFileSync } from 'node:child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tape-talk-')))
process.env.TAPE_STORE = path.join(tmp, 'store'); process.env.TAPE_CONFIG = path.join(tmp, 'config.json'); process.env.TAPE_NO_OPEN = '1'; fs.mkdirSync(process.env.TAPE_STORE)
const { Recorder } = await import('../recorder.mjs'), { serve } = await import('../server.mjs'), { gather, recap, fixes, changed, fileAt } = await import('../talk.mjs'), { when } = await import('../when.mjs'), { answer } = await import('../mcp.mjs'), viewer = await import('../viewer.mjs')
const wait = ms => new Promise(r => setTimeout(r, ms)), have = spawnSync('ffmpeg', ['-version']).status === 0
async function until(fn, ms = 15000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + fn); await wait(30) } }

const root = path.join(tmp, 'boat'); fs.mkdirSync(root); const w = (f, t) => fs.writeFileSync(path.join(root, f), t)
w('a.js', 'one\ntwo\n'); w('a.test.js', "test('x', () => {})\ntest('y', () => {})\n"); w('old.js', 'gone soon\n'); await wait(120)
const r = await new Recorder(root, { who: false }).start(); await wait(250); w('a.js', 'one\nTWO\nthree\n'); w('a.test.js', "test('x', () => {})\n"); fs.rmSync(path.join(root, 'old.js')); await until(() => r.store.now.get('old.js')?.op === 'delete' && r.store.versions('a.js').length === 2 && r.store.versions('a.test.js').length === 2)
const at = f => r.store.now.get(f).i; after(async () => { await r.stop(); fs.rmSync(tmp, { recursive: true, force: true }) })

test('understands plain times', () => {
  const now = Date.now(), near = (a, b) => assert.ok(Math.abs(a - b) < 2000, `${a} ${b}`); near(when('2h'), now - 72e5); near(when('10m ago'), now - 6e5); near(when('3 days'), now - 2592e5); const d = new Date(); d.setHours(0, 0, 0, 0); assert.equal(when('today'), +d); assert.ok(when('yesterday') < +d && when('yesterday', true) === +d - 1); assert.equal(new Date(when('2026-03-04')).getDate(), 4); assert.equal(new Date(when('2026-03-04', true)).getDate(), 4); const t = new Date(when('11:15 pm')); assert.equal(t.getHours() * 60 + t.getMinutes(), 23 * 60 + 15); assert.throws(() => when('soonish'), /understand/)
})

test('a recap counts files once and puts the serious things first', () => {
  const g = gather({ since: '1h' }), t = recap(g); assert.equal(g.headline, '3 files changed'); assert.match(t, /boat: 3 files, 3 saves, \+2 -3/); assert.ok(t.indexOf('1 test removed') < t.indexOf('File deleted') && t.includes('1 test removed')); assert.match(gather({ since: '2020-01-01', until: '2020-01-02' }).headline, /Nothing/)
})

test('a deleted or overwritten file can be read back, and only from its own project', () => {
  assert.equal(fileAt({ project: 'boat', file: 'a.js', at: r.store.versions('a.js')[0].i }).text, 'one\ntwo\n'); assert.match(fileAt({ project: 'boat', file: 'old.js', at: 'now' }).about, /deleted/)
  const c = changed({ project: 'boat', file: 'a.js', since: '1h' }); assert.match(c, /^-two$/m); assert.match(c, /^\+TWO$/m); assert.throws(() => changed({ project: 'boat', file: '../../etc/passwd' }), /no saves/); assert.throws(() => changed({ project: 'nope', file: 'a.js' }), /no project/)
})

test('notes left while reviewing reach the agent, and go quiet once the file changes', async () => {
  assert.match(fixes(), /No fixes/); r.store.review({ p: 'a.js', v: at('a.js'), m: 'fix', note: 'Use a constant.', t: Date.now() }); r.store.review({ p: 'a.test.js', v: at('a.test.js'), m: 'good', note: '', t: Date.now() })
  assert.match(fixes({ project: 'boat' }), /- a\.js:2: Use a constant\./); assert.doesNotMatch(fixes(), /a\.test\.js/)
  w('a.js', 'const TWO = 2\n'); await until(() => r.store.versions('a.js').length === 3); const f = fixes(); assert.doesNotMatch(f, /Use a constant/); assert.match(f, /Changed since they were marked.*a\.js/)
})

test('the chat tools speak MCP, only look, and explain what went wrong', async () => {
  const c = spawn(process.execPath, [path.join(import.meta.dirname, '../tape.mjs'), 'mcp'], { cwd: root, env: process.env }); let out = '', bad = ''; c.stdout.on('data', d => out += d); c.stderr.on('data', d => bad += d); const send = o => c.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n'), got = id => until(() => out.split('\n').filter(Boolean).map(l => JSON.parse(l)).find(m => m.id === id))
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }); send({ method: 'notifications/initialized' }); send({ id: 2, method: 'tools/list' }); send({ id: 3, method: 'tools/call', params: { name: 'tape_changes', arguments: { file: 'a.js' } } }); send({ id: 4, method: 'tools/call', params: { name: 'tape_file', arguments: { file: 'a.js', at: 'whenever' } } }); send({ id: 5, method: 'nope' }); send({ id: 6, method: 'tools/call', params: { name: 'constructor' } }); c.stdin.write('not json\n')
  assert.equal((await got(1)).result.serverInfo.name, 'tape'); const tools = (await got(2)).result.tools; assert.deepEqual(tools.filter(t => !t.annotations.readOnlyHint).map(t => t.name), ['tape_open']); assert.ok(tools.every(t => !t.annotations.destructiveHint)); assert.match((await got(3)).result.content[0].text, /a\.js: 2 saves/); const e = (await got(4)).result; assert.ok(e.isError); assert.match(e.content[0].text, /understand/); assert.equal((await got(5)).error.code, -32601); assert.equal((await got(6)).error.code, -32602); assert.equal((await got(null)).error.code, -32700); assert.equal(bad, ''); c.stdin.end(); await until(() => c.exitCode === 0)
  const card = await answer({ method: 'resources/read', params: { uri: 'ui://tape/recap.html' } }); assert.equal(card.contents[0].mimeType, 'text/html;profile=mcp-app'); assert.doesNotMatch(card.contents[0].text, /src="http|href="http/); const recapd = await answer({ method: 'tools/call', params: { name: 'tape_recap', arguments: {} } }); assert.equal(recapd.structuredContent.projects[0].name, 'boat')
})

test('links open the right moment in the Tape that is running', async () => {
  assert.equal(viewer.running(), null); const quiet = viewer.announce({ url: 'http://127.0.0.1:9/', pid: process.pid }); assert.equal(viewer.running().pid, process.pid); quiet(); assert.equal(viewer.running(), null)
  assert.equal(viewer.link('http://h/', { project: 'p 1', file: 'a/b.js', since: 5, until: 9 }), 'http://h/?since=5&until=9#code/p%201/f/a%2Fb.js'); assert.equal(viewer.link('http://h/', { asset: 'x' }), 'http://h/#assets/x')
})

test('shared pictures and clips are saved here, need the key, and cannot reach other files', { skip: !have && 'ffmpeg is not installed' }, async () => {
  const v = await serve({ port: 0 }), post = (u, body, key = v.token) => fetch(v.url + u, { method: 'POST', headers: { 'x-tape': key }, body })
  assert.equal((await post('api/share/save?kind=png', 'x', 'wrong')).status, 403); const s = await (await post('api/share/save?kind=png', 'picture')).json(); assert.match(s.name, /^Tape .*\.png$/); assert.equal(await (await fetch(v.url + 'shared/' + encodeURIComponent(s.name))).text(), 'picture'); assert.equal((await post('api/share/save?kind=sh', 'x')).status, 400); assert.equal((await fetch(v.url + 'shared/..%2Fviewer.json')).status, 404)
  const page = await (await post('api/share/save?kind=html', '<b>hi</b>')).json(), h = (await fetch(v.url + 'shared/' + encodeURIComponent(page.name))).headers.get('content-security-policy'); assert.match(h, /sandbox/); assert.doesNotMatch(h, /connect-src|https?:/)
  const jpg = path.join(tmp, 'f.jpg'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', jpg]); const one = fs.readFileSync(jpg), { id } = await (await post('api/share/start?fps=10', '')).json(); assert.equal((await post('api/share/frames?id=' + id, Buffer.concat(Array(10).fill(one)))).status, 200); const m = await (await post('api/share/end?id=' + id, '')).json(); assert.ok(m.size > 200); assert.equal(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=nb_frames', '-of', 'csv=p=0', path.join(process.env.TAPE_STORE, 'shared', m.name)]).toString().trim(), '10'); assert.equal((await post('api/share/frames?id=' + id, 'x')).status, 400); v.server.closeAllConnections(); v.server.close()
})
