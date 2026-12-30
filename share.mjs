// Pictures, clips, and pages you make to show other people. They are made here and saved here.
// Nothing is sent anywhere: you decide what leaves this computer.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { storeHome } from './config.mjs'

const KINDS = new Set(['png', 'jpg', 'html', 'mp4']), MOST = 80e6, clips = new Map()
export const sharedDir = () => { const d = path.join(storeHome(), 'shared'); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d }
export function sharedFile(name) { if (!/^[\w .,-]+\.(png|jpg|html|mp4)$/.test(name) || name.includes('..')) return null; const f = path.join(sharedDir(), name); return fs.existsSync(f) ? f : null }

function fresh(kind) {
  const d = new Date(), two = n => String(n).padStart(2, '0'), base = `Tape ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`
  for (let n = 1; ; n++) { const name = `${base}${n > 1 ? ' ' + n : ''}.${kind}`; if (!fs.existsSync(path.join(sharedDir(), name))) return name }
}
async function read(req) { const l = []; let n = 0; for await (const b of req) { n += b.length; if (n > MOST) throw new Error('That is too big to save.'); l.push(b) } return Buffer.concat(l) }

// at: 'save', 'start', 'frames', or 'end'
export async function share(at, q, req) {
  if (at === 'save') {
    const kind = q.get('kind'); if (!KINDS.has(kind) || kind === 'mp4') throw new Error('Tape can save a picture or a page.')
    const name = fresh(kind), body = await read(req); if (!body.length) throw new Error('There was nothing to save.'); fs.writeFileSync(path.join(sharedDir(), name), body, { flag: 'wx', mode: 0o600 }); return { name, path: path.join(sharedDir(), name), size: body.length }
  }
  if (at === 'start') {
    const fps = Math.max(1, Math.min(60, +q.get('fps') || 30)), id = crypto.randomBytes(8).toString('hex'), name = fresh('mp4'), file = path.join(sharedDir(), name); if (clips.size > 2) throw new Error('Another clip is still being made.')
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', file], { stdio: ['pipe', 'ignore', 'pipe'] })
    const c = { p, name, file, err: '' }; c.done = new Promise((ok, no) => { p.on('error', e => no(new Error(e.code === 'ENOENT' ? 'Making a clip needs ffmpeg. Install it with: brew install ffmpeg' : e.message))); p.on('close', n => n ? no(new Error(c.err.trim().split('\n').at(-1) || 'The clip could not be made.')) : ok()) }); c.done.catch(() => {})
    p.stderr.on('data', d => { c.err = (c.err + d).slice(-4000) }); p.stdin.on('error', () => {}); clips.set(id, c); c.t = setTimeout(() => drop(id), 9e5); c.t.unref?.()
    await new Promise((ok, no) => { p.on('spawn', ok); c.done.catch(no) }).catch(e => { drop(id); throw e }); return { id }
  }
  const id = q.get('id'), c = clips.get(id); if (!c) throw new Error('That clip has stopped. Try again.')
  if (at === 'frames') { const b = await read(req); if (c.p.exitCode != null) { drop(id); throw new Error(c.err || 'The clip stopped early.') } if (!c.p.stdin.write(b)) await Promise.race([new Promise(r => c.p.stdin.once('drain', r)), c.done.catch(() => {})]); return { ok: true } }
  if (at === 'end') { c.p.stdin.end(); await c.done.finally(() => { clearTimeout(c.t); clips.delete(id) }); return { name: c.name, path: c.file, size: fs.statSync(c.file).size } }
  if (at === 'stop') { drop(id); return { ok: true } }
  throw new Error('no')
}
function drop(id) { const c = clips.get(id); if (!c) return; clips.delete(id); clearTimeout(c.t); c.p.kill('SIGKILL'); fs.rmSync(c.file, { force: true }) }
