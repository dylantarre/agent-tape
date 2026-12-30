// The viewer's server. Only this computer can reach it, and only the page it serves can change anything.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { Store, projects, recorderPid, storeHome } from './store.mjs'
import { tilde } from './library.mjs'
import { changes } from './story.mjs'
import { skipByName } from './skip.mjs'
import { share, sharedFile } from './share.mjs'

const TYPE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.heic': 'image/heic', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac', '.aif': 'audio/aiff', '.aiff': 'audio/aiff', '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' }
const IMG = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg'])
const WEB = path.join(import.meta.dirname, 'web')
const ext = p => path.extname(p).toLowerCase()
export const recording = store => recorderPid(store.dir) > 0

const KINDS = ['image', 'video', 'audio', 'frames', 'page']
const show = f => { if (process.platform === 'darwin') spawn('open', ['-R', f], { stdio: 'ignore' }); else spawn('xdg-open', [path.dirname(f)], { stdio: 'ignore' }).on('error', () => {}) }
export function serve({ library = null, port = 0, project = null } = {}) {
  const home = storeHome(), token = crypto.randomBytes(24).toString('hex'), stores = new Map(), clients = new Set()
  const open = id => {
    if (stores.has(id)) return stores.get(id)
    const p = projects(home).find(x => x.id === id); if (!p) throw new Error('No such project.')
    const s = new Store(p.root)
    stores.set(id, s); return s
  }
  const tell = (type, data, only) => { for (const c of clients) if (!only || c.project === only) c.res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`) }
  let beat = 0
  const tick = setInterval(() => {
    const every = [...clients].some(c => c.project === '*'); if (every && beat % 5 === 0) for (const p of projects(home)) { try { open(p.id) } catch {} }
    for (const [id, s] of stores) if (every || [...clients].some(c => c.project === id)) { const e = s.sync(); if (e.length) { tell('entries', { entries: e }, id); if (every) tell('changed', {}, '*') } }
    if (++beat % 40 === 0) for (const c of clients) c.res.write(': \n\n')
  }, 400)
  const onItems = l => tell('items', l.length > 400 ? { many: true } : { items: l.map(slim) }), onMarks = l => tell('marks', { marks: l })
  library?.on('items', onItems); library?.on('marks', onMarks)
  // Hundreds of thousands of items have to open quickly, so folders are sent once and each item is a short row.
  const packed = (since, until) => {
    const dirs = [], at = new Map(), items = [], marks = []
    for (const x of library.list({ since, until })) {
      const d = path.dirname(x.p); let n = at.get(d); if (n === undefined) { at.set(d, n = dirs.length); dirs.push(tilde(d)) }
      items.push([x.i, n, path.basename(x.p), KINDS.indexOf(x.k), x.t, x.s, x.w ?? 0, x.h ?? 0, x.d ?? 0, x.n ?? 0, x.gone ?? 0, ...(x.who ? [x.who] : [])]); const m = library.marks.get(x.i); if (m) marks.push(m)
    }
    return { dirs, items, kinds: KINDS, marks, roots: library.roots.map(tilde), total: library.items.size, scanning: !!library.scanning }
  }
  const runs = new Map(), slim = x => ({ ...x, p: tilde(x.p) })

  // Files are sent in ranges so a video can be scrubbed without loading all of it.
  function sendFile(req, res, file, headers = {}) {
    let st; try { st = fs.statSync(file) } catch { res.writeHead(404); return res.end() }
    if (!st.isFile()) { res.writeHead(404); return res.end() }
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? ''), h = { 'content-type': TYPE[ext(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600', 'referrer-policy': 'no-referrer', ...headers }
    let a = 0, b = st.size - 1
    if (m && (m[1] || m[2])) { if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]) } else a = Math.max(0, st.size - +m[2]); if (a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end() } res.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 }) }
    else res.writeHead(200, { ...h, 'content-length': st.size })
    if (!st.size) return res.end()
    const s = fs.createReadStream(file, { start: a, end: b }); s.on('error', () => res.destroy()); res.on('close', () => s.destroy()); s.pipe(res)
  }
  // Anything recorded or generated is shown in a box that can't reach Tape or act as you.
  const BOX = { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox" }
  const PAGE = { 'content-security-policy': 'sandbox allow-scripts' }

  const server = http.createServer(async (req, res) => {
    const send = (code, type, body, extra = {}) => { res.writeHead(code, { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...extra }); res.end(body) }
    const json = (o, code = 200) => send(code, 'application/json', JSON.stringify(o))
    const { port } = server.address()
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return send(403, 'text/plain', 'no')
    const url = new URL(req.url, 'http://x'), q = url.searchParams, at = url.pathname
    try {
      if (req.method === 'GET') {
        if (at === '/') return send(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(WEB, 'index.html'), 'utf8').replace('__TOKEN__', token),
          { 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src 'self'; frame-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" })
        if (/^\/web\/[\w-]+\.(js|css|woff2|svg)$/.test(at)) return sendFile(req, res, path.join(WEB, at.slice(5)), { 'cache-control': 'no-store' })
        if (at.startsWith('/shared/')) { const f = sharedFile(decodeURIComponent(at.slice(8))); return f ? sendFile(req, res, f, ext(f) === '.html' ? { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox allow-scripts" } : BOX) : send(404, 'text/plain', 'not found') }
        if (at === '/api/projects') return json({ projects: projects(home).map(p => ({ ...p, root: tilde(p.root) })), start: project, assets: !!library, scanning: !!library?.scanning })
        if (at === '/api/changes') return json({ projects: changes({ since: +q.get('since') || 0, until: +q.get('until') || Infinity }) })
        if (at === '/api/tape') { const s = open(q.get('project')); s.sync(); return json({ root: tilde(s.root), recording: recording(s), entries: s.entries, notes: s.notes, reviews: [...s.reviews.values()] }) }
        if (at === '/api/file') {
          const s = open(q.get('project')), e = s.byId.get(q.get('id')); if (!e?.h) return json({ error: 'No such version.' }, 404)
          return send(200, IMG.has(ext(e.p)) ? TYPE[ext(e.p)] : 'text/plain; charset=utf-8', s.get(e.h), { ...BOX, 'cache-control': 'private, max-age=86400' })
        }
        if (at === '/api/live') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(': \n\n')
          const c = { res, project: q.get('project') }; clients.add(c); req.on('close', () => clients.delete(c)); return
        }
        if (library) {
          if (at === '/api/assets') return json(packed(+q.get('since') || 0, +q.get('until') || Infinity))
          if (at === '/api/find') return json({ items: library.find(q.get('q') ?? '', 400).map(slim) })
          if (at === '/api/thumb') { try { return sendFile(req, res, await library.thumb(q.get('id'), q.get('later') !== '1'), { ...BOX, 'cache-control': 'private, max-age=604800' }) } catch (e) { return send(404, 'text/plain', e.message) } }
          if (at === '/api/chat') return json({ who: await library.chat(q.get('id')) })
          if (at === '/api/asset') { const it = library.items.get(q.get('id')), f = it && (q.get('play') ? await library.playable(it.i, q.get('play') === '2').catch(() => null) : library.source(it)); if (!f) return send(404, 'text/plain', 'The original is gone.'); return sendFile(req, res, f, ext(f) === '.pdf' ? {} : BOX) }
          if (at === '/api/frame') {   // one picture from a run of render frames
            const it = library.items.get(q.get('id')); if (it?.k !== 'frames') return send(404, 'text/plain', '')
            const d = path.dirname(it.p); if (!runs.has(it.i)) runs.set(it.i, fs.readdirSync(d).filter(f => f.startsWith(path.basename(it.p).split('#')[0]) && ext(f) === ext(it.a)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))); const l = runs.get(it.i)
            return sendFile(req, res, path.join(d, l[Math.max(0, Math.min(l.length - 1, +q.get('n') || 0))]), BOX)
          }
          const pg = /^\/page\/([0-9a-f]{16})\/(.*)$/.exec(at)   // a generated page, with the files that sit beside it
          if (pg) {
            const it = library.items.get(pg[1]); if (it?.k !== 'page') return send(404, 'text/plain', '')
            const dir = path.dirname(it.p), f = path.resolve(dir, decodeURIComponent(pg[2]) || path.basename(it.p)), real = fs.realpathSync(f)
            if (!real.startsWith(fs.realpathSync(dir) + path.sep) || skipByName(path.relative(dir, f))) return send(403, 'text/plain', 'no')
            return sendFile(req, res, real, { ...PAGE, 'access-control-allow-origin': 'null' })
          }
        }
        return send(404, 'text/plain', 'not found')
      }
      if (req.method !== 'POST') return send(405, 'text/plain', 'no')
      if (req.headers['x-tape'] !== token) return json({ error: 'Reload the page and try again.' }, 403)
      if (at.startsWith('/api/share/') && at !== '/api/share/show') { const r = await share(at.slice(11), q, req); return json(r.path ? { ...r, path: tilde(r.path) } : r) }
      let body = ''; for await (const d of req) { body += d; if (body.length > 4e6) return json({ error: 'Too long.' }, 413) }
      const b = body ? JSON.parse(body) : {}
      if (at === '/api/share/show') { const f = sharedFile(String(b.name)); if (!f) return json({ error: 'That file has moved.' }, 404); show(f); return json({ ok: true }) }
      if (at === '/api/restore') return json(open(b.project).restore(b.id))
      if (at === '/api/remove') return json(open(b.project).remove(b.path))
      if (at === '/api/review') {
        const s = open(b.project), r = { p: String(b.p), v: String(b.v), m: ['good', 'fix'].includes(b.m) ? b.m : '', note: String(b.note ?? '').slice(0, 4000), t: Date.now() }
        return json(s.review(r))
      }
      if (library && at === '/api/warm') { library.warm(Array.isArray(b.ids) ? b.ids : []); return json({ ok: true }) }
          if (library && at === '/api/mark') { if (!Array.isArray(b.ids)) return json(library.mark(b.id, b)); for (const i of b.ids) library.mark(i, { m: b.m }); return json({ ok: true }) }
      if (library && at === '/api/reveal') {
        const it = library.items.get(b.id), f = it && library.source(it); if (!f) return json({ error: 'The original is gone.' }, 404)
        show(f)
        return json({ ok: true })
      }
      send(404, 'text/plain', 'not found')
    } catch (e) { if (!res.headersSent) json({ error: e.message }, 400); else res.destroy() }
  })
  server.on('close', () => { clearInterval(tick); library?.off('items', onItems); library?.off('marks', onMarks) })
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => ok({ server, token, home, open, url: `http://127.0.0.1:${server.address().port}/` })) })
}
