import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { execFileSync } from 'node:child_process'

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tape-test-')))
process.env.TAPE_STORE = path.join(tmp, 'store')
const { Store } = await import('../store.mjs'), { Recorder } = await import('../recorder.mjs'), { Who } = await import('../who.mjs'), { serve } = await import('../server.mjs')
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(fn, ms = 8000) { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + fn); await wait(15) } }
let n = 0
async function project(files = {}, { git = false } = {}) {
  const root = path.join(tmp, 'p' + n++); fs.mkdirSync(root)
  if (git) execFileSync('git', ['init', '-q', root])
  for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), c) }
  await wait(120)
  const r = await new Recorder(root, { who: false }).start()
  await wait(250)
  return { root, r, s: r.store, w: (f, c) => fs.writeFileSync(path.join(root, f), c), read: f => fs.readFileSync(path.join(root, f), 'utf8') }
}
const text = (s, e) => s.get(e.h).toString()

test('records saves, deletes, and new folders, then rewinds', async () => {
  const p = await project({ 'a.txt': 'one' })
  p.w('a.txt', 'two'); await until(() => p.s.versions('a.txt').length === 2)
  p.w('a.txt', 'three'); await until(() => p.s.versions('a.txt').length === 3)
  assert.deepEqual(p.s.versions('a.txt').map(e => text(p.s, e)), ['one', 'two', 'three'])
  fs.mkdirSync(path.join(p.root, 'd/e'), { recursive: true }); p.w('d/e/b.txt', 'hi'); await until(() => p.s.now.get('d/e/b.txt'))
  fs.renameSync(path.join(p.root, 'd'), path.join(p.root, 'moved'))
  await until(() => p.s.now.get('moved/e/b.txt') && p.s.now.get('d/e/b.txt').op === 'delete')
  fs.rmSync(path.join(p.root, 'a.txt')); const del = await until(() => p.s.now.get('a.txt').op === 'delete' && p.s.now.get('a.txt'))
  const v = p.s.versionAt('a.txt', del.t - 1); assert.equal(text(p.s, v), 'three')
  p.s.restore(v.i); assert.equal(p.read('a.txt'), 'three')
  await p.r.stop()
})

test('a restore keeps what was there, even unrecorded, and can be undone', async () => {
  const p = await project({ 'a.sh': 'old' }); fs.chmodSync(path.join(p.root, 'a.sh'), 0o755)
  await until(() => p.s.now.get('a.sh').m === 0o755)
  const old = p.s.now.get('a.sh'); await p.r.stop()
  p.w('a.sh', 'unrecorded work')
  const s = new Store(p.root), r = s.restore(old.i)
  assert.equal(p.read('a.sh'), 'old'); assert.equal(fs.statSync(path.join(p.root, 'a.sh')).mode & 0o777, 0o755)
  s.restore(r.undo); assert.equal(p.read('a.sh'), 'unrecorded work')
  assert.deepEqual(fs.readdirSync(p.root), ['a.sh'])
})

test('a restore while recording is not recorded twice', async () => {
  const p = await project({ 'a.txt': 'one' }); p.w('a.txt', 'two'); await until(() => p.s.versions('a.txt').length === 2)
  new Store(p.root).restore(p.s.versions('a.txt')[0].i); await wait(400); p.s.sync()
  assert.deepEqual(p.s.versions('a.txt').map(e => e.src), ['start', 'live', 'restore']); await p.r.stop()
})

test('secrets, ignored files, and generated folders never enter the store', async () => {
  const secret = 'TOPSECRET123', p = await project({ '.gitignore': 'ignored/\n*.log\n', '.env': secret, '.env.local': secret, 'k.pem': secret, 'ignored/x.txt': secret, 'node_modules/m.js': secret, 'notes.txt': '-----BEGIN RSA PRIVATE KEY-----\n' + 'QUJD'.repeat(16) + '\n' + secret, 'about-keys.md': 'Files with -----BEGIN RSA PRIVATE KEY----- are skipped.', 'appsettings.json': '{"Db":"Server=x;User=y;Password=' + secret + ';"}', 'db.yml': 'url: postgres://me:' + secret + '@host/db', '.env.example': 'KEY=', 'form.html': '<input type=password name="password">', 'ok.txt': 'fine' }, { git: true })
  p.w('.env', secret + '2'); p.w('b.log', secret); p.w('ok.txt', 'fine2'); await until(() => p.s.versions('ok.txt').length === 2); await wait(150)
  assert.deepEqual([...p.s.now.keys()].sort(), ['.env.example', '.gitignore', 'about-keys.md', 'form.html', 'ok.txt'])
  for (const e of p.s.entries) assert.ok(!text(p.s, e).includes(secret))
  assert.deepEqual(p.s.notes.filter(n => n.op === 'secret').map(n => n.p).sort(), ['appsettings.json', 'db.yml', 'notes.txt'])
  await p.r.stop()
})

test('changes made while Tape was off are caught on the next start', async () => {
  const p = await project({ 'a.txt': 'one', 'b.txt': 'bye' }); await p.r.stop()
  p.w('a.txt', 'offline'); fs.rmSync(path.join(p.root, 'b.txt'))
  const r = await new Recorder(p.root, { who: false }).start()
  assert.equal(text(r.store, r.store.now.get('a.txt')), 'offline'); assert.equal(r.store.now.get('a.txt').src, 'while-off'); assert.equal(r.store.now.get('b.txt').op, 'delete')
  await assert.rejects(new Recorder(p.root, { who: false }).start(), /Already recording/)
  assert.throws(() => execFileSync(process.execPath, [path.join(import.meta.dirname, '../tape.mjs'), 'record', p.root], { stdio: 'pipe', timeout: 5000 }), e => /Already recording/.test(e.stderr))
  await r.stop()
})

test('a journal line cut short by a crash loses only itself', async () => {
  const p = await project({ 'a.txt': 'one' }); await p.r.stop()
  fs.appendFileSync(p.s.journal, '{"i":"torn","op":"sa')
  const s = new Store(p.root); s.append({ op: 'save', p: 'z', h: s.put(Buffer.from('z')), s: 1, src: 'live' })
  const again = new Store(p.root); assert.ok(again.now.get('z')); assert.ok(again.now.get('a.txt'))
})

test('a damaged version is refused, and restores cannot leave the project', async () => {
  const p = await project({ 'a.txt': 'one' }); await p.r.stop()
  const s = new Store(p.root), v = s.now.get('a.txt'), other = s.put(Buffer.from('other'))
  fs.copyFileSync(s.blobPath(other), s.blobPath(v.h)); p.w('a.txt', 'current')
  assert.throws(() => s.restore(v.i), /damaged/); assert.equal(p.read('a.txt'), 'current')
  const [bad] = s.append({ op: 'save', p: '../escape.txt', h: other, s: 5, src: 'live' }); assert.throws(() => s.restore(bad.i), /outside/)
  fs.symlinkSync(tmp, path.join(p.root, 'link')); const [ln] = s.append({ op: 'save', p: 'link/escape.txt', h: other, s: 5, src: 'live' })
  assert.throws(() => s.restore(ln.i), /link/); assert.ok(!fs.existsSync(path.join(tmp, 'escape.txt')))
})

test('the whole project can be copied out as it was, never over an existing folder', async () => {
  const p = await project({ 'a.txt': 'one', 'd/b.txt': 'b' }); await wait(20); const t = Date.now(); await wait(20)
  p.w('a.txt', 'two'); fs.rmSync(path.join(p.root, 'd/b.txt')); await until(() => p.s.now.get('d/b.txt').op === 'delete' && p.s.versions('a.txt').length === 2)
  const out = path.join(tmp, 'copy'); assert.equal(p.s.copyTo(out, t), 2)
  assert.equal(fs.readFileSync(path.join(out, 'a.txt'), 'utf8') + fs.readFileSync(path.join(out, 'd/b.txt'), 'utf8'), 'oneb')
  assert.throws(() => p.s.copyTo(out, t), /EEXIST/); await p.r.stop()
})

test('names the agent from its log, and stays unsure when two fit', () => {
  const logs = path.join(tmp, 'logs'), root = path.join(tmp, 'proj'), T = Date.now() - 5000, iso = d => new Date(T + d).toISOString()
  fs.mkdirSync(logs)
  const use = (id, name, input, d) => ({ timestamp: iso(d), cwd: root, message: { content: [{ type: 'tool_use', id, name, input }] } }), res = (id, d) => ({ timestamp: iso(d), message: { content: [{ type: 'tool_result', tool_use_id: id }] } })
  const put = (f, ...l) => fs.writeFileSync(path.join(logs, f), l.map(x => JSON.stringify(x) + '\n').join(''))
  put('c.jsonl', { type: 'custom-title', customTitle: 'Fix header' }, use('1', 'Edit', { file_path: root + '/src/a.css' }, 0), res('1', 100), { ...use('1', 'Edit', { file_path: root + '/src/a.css' }, 0), timestamp: undefined }, { ...use('9', 'Edit', { file_path: root + '/old.css' }, 0), timestamp: undefined }, use('2', 'Bash', { command: 'make' }, 2000), res('2', 3000))
  put('x.jsonl', { type: 'session_meta', timestamp: iso(0), payload: { cwd: root } }, { timestamp: iso(2500), payload: { type: 'custom_tool_call', call_id: 'q', name: 'exec', input: 'sed -i b.css' } }, { timestamp: iso(4000), payload: { type: 'custom_tool_call_output', call_id: 'q' } })
  const w = new Who(root, []); w.touch('Claude Code', path.join(logs, 'c.jsonl')); w.touch('Codex', path.join(logs, 'x.jsonl')); w.read()
  assert.deepEqual(w.match('src/a.css', T + 50), { agent: 'Claude Code', session: 'Fix header', tool: 'Edit', sure: true })
  assert.equal(w.match('src/a.css', T + 1500), null); assert.equal(w.match('old.css', T + 1500), null)
  assert.equal(w.match('b.css', T + 2700).agent, 'Codex'); assert.equal(w.match('b.css', T + 2700).sure, false)
  assert.deepEqual(w.match('z.css', T + 2700), { unsure: true, n: 2 }); assert.equal(w.match('z.css', T + 1500), null)
})

test('the viewer refuses other sites and requests without its key', async () => {
  const p = await project({ 'a.html': '<script>bad()</script>' }); p.w('a.html', 'new'); await until(() => p.s.versions('a.html').length === 2)
  const v = await serve(), id = p.s.versions('a.html')[0].i, pj = path.basename(p.s.dir), q = 'project=' + pj, h = { 'x-tape': v.token }
  const post = (at, body, headers = h) => fetch(v.url + 'api/' + at, { method: 'POST', headers, body: JSON.stringify(body) })
  const evil = await new Promise(r => http.get(v.url, { headers: { host: 'evil.test' } }, x => { x.resume(); r(x.statusCode) })); assert.equal(evil, 403)
  assert.equal((await post('restore', { project: pj, id }, {})).status, 403); assert.equal(p.read('a.html'), 'new')
  assert.match((await fetch(v.url + `api/file?${q}&id=${id}`)).headers.get('content-type'), /text\/plain/)
  assert.equal((await post('restore', { project: pj, id })).status, 200); assert.equal(p.read('a.html'), '<script>bad()</script>')
  // a review is kept, and a project id can't be used to walk out of the store
  assert.equal((await post('review', { project: pj, p: 'a.html', v: id, m: 'fix', note: 'too loud' })).status, 200)
  assert.equal((await (await fetch(v.url + 'api/tape?' + q)).json()).reviews[0].note, 'too loud')
  assert.notEqual((await fetch(v.url + 'api/tape?project=../../etc')).status, 200)
  for (const bad of ['web/../server.mjs', 'web/%2e%2e/server.mjs', 'web/..%2fserver.mjs']) assert.notEqual(await new Promise(r => http.get({ host: '127.0.0.1', port: v.port ?? new URL(v.url).port, path: '/' + bad }, x => { x.resume(); r(x.statusCode) })), 200)
  // undoing the restore of a deleted file deletes it again, and the versions stay
  fs.rmSync(path.join(p.root, 'a.html')); await until(() => p.s.now.get('a.html')?.op === 'delete' || !p.s.now.has('a.html'))
  assert.equal((await post('restore', { project: pj, id })).status, 200); assert.equal((await post('remove', { project: pj, path: 'a.html' })).status, 200); assert.ok(!fs.existsSync(path.join(p.root, 'a.html'))); assert.notEqual((await post('remove', { project: pj, path: '../../x' })).status, 200)
  v.server.closeAllConnections(); v.server.close(); await p.r.stop()
})

test('a burst across many files is all recorded', async () => {
  const p = await project(); for (let i = 0; i < 400; i++) p.w(`f${i}.txt`, 'v' + i)
  await until(() => p.s.now.size === 400, 15000); for (let i = 0; i < 400; i++) assert.equal(text(p.s, p.s.now.get(`f${i}.txt`)), 'v' + i); await p.r.stop()
})
