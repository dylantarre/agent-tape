// Finding the Tape that is already running, starting one if asked, and making links into it.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { storeHome } from './config.mjs'

const file = () => path.join(storeHome(), 'viewer.json')
export function announce(v) { const f = file(); fs.writeFileSync(f, JSON.stringify(v), { mode: 0o600 }); return () => { try { if (JSON.parse(fs.readFileSync(f, 'utf8')).pid === process.pid) fs.rmSync(f) } catch {} } }
export function running() { try { const v = JSON.parse(fs.readFileSync(file(), 'utf8')); process.kill(v.pid, 0); return v } catch { return null } }
export async function start() {
  const v = running(); if (v) return { ...v, already: true }
  spawn(process.execPath, [path.join(import.meta.dirname, 'tape.mjs'), '--no-open'], { detached: true, stdio: 'ignore', env: process.env }).unref()
  for (let i = 0; i < 100; i++) { await new Promise(r => setTimeout(r, 150)); const n = running(); if (n) return n } throw new Error('Tape did not start. Run tape in a terminal to see why.')
}
export function link(base, { project, file, version, asset, since, until } = {}) {
  const q = new URLSearchParams(); if (since) q.set('since', Math.floor(since)); if (until && until < Infinity) q.set('until', Math.ceil(until)); const e = encodeURIComponent
  const h = asset ? `assets/${e(asset)}` : project && version ? `code/${e(project)}/v/${e(version)}` : project && file ? `code/${e(project)}/f/${e(file)}` : project ? `code/${e(project)}` : 'overview'; return `${base}${[...q].length ? '?' + q : ''}#${h}`
}
export const show = u => spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [u], { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
