#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { execFileSync, spawn } from 'node:child_process'

const HELP = `tape: see everything your agents made, and rewind any of it

  tape                                 record your added folders and open the viewer
  tape add <folder>                    record a code project
  tape add <folder> --assets           watch a folder for pictures, video, sound, and pages
  tape remove <folder>                 stop looking after a folder (what was recorded stays)
  tape folders                         list what Tape looks after
  tape store <folder>                  choose where recordings are kept

  tape log [file]                      list saves, newest last
  tape show <file> --at <when>         print a file as it was
  tape restore <file> --at <when>      put a file back (what is there now is kept too)
  tape copy <new folder> --at <when>   write the whole project as it was into a new folder
  tape find <words>                    find a picture, video, sound, or page from any project
  tape recap [--since <when>]          what was made and changed, in words (default: 24 hours)
  tape fixes                           what you marked to fix, ready for an agent
  tape open [--since <when>]           open the viewer, starting Tape if needed
  tape status [folder]                 what is recorded and how much space it uses

  tape record [folder]                 record one project without the viewer
  tape view                            open the viewer without recording
  tape stop                            stop a Tape that is running in the background
  tape mcp                             let Claude Code, Codex, and other apps use Tape in a chat
                                       claude mcp add tape -- tape mcp
                                       codex mcp add tape -- tape mcp

  <when>: 10m, 2h, yesterday, 14:32, 14:32:05, "2026-12-29 14:32", or a version id from tape log
  Use --in <folder> to name the project. Otherwise it is the recorded folder you are in.`

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { at: { type: 'string' }, since: { type: 'string' }, until: { type: 'string' }, in: { type: 'string' }, port: { type: 'string' }, 'no-open': { type: 'boolean' }, assets: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, n: { type: 'string' } } })
const [cmd, arg] = positionals
const { Store, storeHome, projectId } = await import('./store.mjs')
const { recording } = await import('./server.mjs')
const { readConfig, writeConfig, CONFIG } = await import('./config.mjs')
const { Library, tilde } = await import('./library.mjs')
const { when, clock } = await import('./when.mjs')
const viewer = await import('./viewer.mjs')

const size = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`
const whoText = w => !w ? '' : w.unsure ? `one of ${w.n} agents` : `${w.sure ? '' : 'likely '}${w.agent}${w.session ? ` (${w.session})` : ''}`

function project(folder) {
  let d = fs.realpathSync(folder ?? o.in ?? process.cwd()); const home = storeHome(), from = d
  for (;; d = path.dirname(d)) { if (fs.existsSync(path.join(home, projectId(d), 'journal.jsonl'))) return new Store(d); if (d === path.dirname(d)) throw new Error(`Nothing recorded for ${from}. Start with: tape record`) }
}
const inProject = (s, f) => { if (!f) throw new Error('Which file?'); const real = path.resolve(fs.realpathSync(process.cwd()), f); return path.relative(s.root, s.resolve(!o.in && real.startsWith(s.root + path.sep) ? real : f)) }
function pick(s, f) {
  const byId = s.byId.get(o.at); if (byId) { if (byId.p !== f) throw new Error(`Version ${o.at} belongs to ${byId.p}.`); return byId }
  const v = s.versionAt(f, when(o.at)); if (!v) throw new Error(`${f} was not recorded yet at that time.`); return v
}

const describe = x => {
  if (x.entry) console.log(`${clock(x.entry.t)}  ${x.entry.op === 'delete' ? 'deleted ' : x.entry.src === 'restore' ? 'restored' : 'saved   '}  ${x.entry.p}`)
  if (x.left) console.log(`  not recorded, ${x.why === 'secret' ? 'has a password or key inside' : 'over 10 MB'}: ${x.left}`)
}

// Everything at once: record the code folders, watch the asset folders, and serve the viewer.
async function open({ record }) {
  const { serve } = await import('./server.mjs'), { Recorder } = await import('./recorder.mjs')
  const c = readConfig(), recs = [], home = storeHome(), live = viewer.running()
  if (live && !o.port) { console.log(`Tape is already running at ${live.url}`); if (!o['no-open']) viewer.show(live.url); return }
  if (record && !c.code.length && !c.assets.length) { console.log(`Tape isn't looking after anything yet. Start with:\n\n  tape add .                    record the code in this folder\n  tape add ~/Pictures --assets  watch a folder for pictures and video\n\nThen run tape.`); return }
  if (record) for (const dir of c.code) {
    try { const r = new Recorder(dir); r.onfail = e => console.error(`Tape stopped recording ${tilde(dir)}: ${e.message}`); await r.start(); recs.push(r); console.log(`Recording ${tilde(r.root)} (${r.store.now.size} files)`) }
    catch (e) { console.error(`Not recording ${tilde(dir)}: ${e.message}`) }
  }
  const library = c.assets.length || fs.existsSync(path.join(home, 'library')) ? new Library(c.assets) : null
  for (const d of c.assets) if (!fs.existsSync(d)) console.error(`Tape can't see ${tilde(d)} right now. If it is on a drive, plug it in and start Tape again. Nothing about it was forgotten.`)
  if (library?.roots.length && record) { library.watch(); console.log(`Watching ${library.roots.map(tilde).join(', ')}`); library.scan().then(() => console.log(`${library.items.size.toLocaleString('en-US')} pictures, videos, sounds, and pages in the library`)) }
  let v; try { v = await serve({ library, port: Number(o.port ?? 7373) }) } catch (e) { if (e.code !== 'EADDRINUSE' || o.port) throw e; v = await serve({ library }) }
  console.log(`\nOpen ${v.url}\nCtrl-C to stop.`)
  const quiet = viewer.announce({ url: v.url, pid: process.pid, recording: !!record }); if (!o['no-open']) viewer.show(v.url)
  const bye = async () => { quiet(); for (const r of recs) await r.stop(); library?.close(); process.exit(0) }
  process.on('SIGINT', bye); process.on('SIGTERM', bye)
}

const run = {
  async record() {
    const { Recorder } = await import('./recorder.mjs')
    const r = new Recorder(arg ?? o.in ?? '.', { log(x) { describe(x); if (x.named && !x.who.unsure) console.log(`${' '.repeat(24)}${path.basename(x.named.p)}: ${whoText(x.who)}`) } })
    r.onfail = e => { console.error(`\nTape stopped recording: ${e.message}`); process.exit(1) }
    await r.start()
    console.log(`Recording ${r.root}  (${r.store.now.size} files). Ctrl-C to stop.`)
    const bye = async () => { await r.stop(); process.exit(0) }
    process.on('SIGINT', bye); process.on('SIGTERM', bye)
  },
  view: () => open({ record: false }),
  async open() { const v = await viewer.start(), u = viewer.link(v.url, { since: o.since && when(o.since), until: o.until && when(o.until, true) }); console.log(v.already ? `Opened ${u}` : `Started Tape and opened ${u}\nStop it with: tape stop`); if (!o['no-open']) viewer.show(u) },
  stop() { const v = viewer.running(); if (!v) return console.log('Tape is not running.'); process.kill(v.pid, 'SIGTERM'); console.log('Stopped Tape. Nothing is being recorded now.') },
  async mcp() { (await import('./mcp.mjs')).speak() },
  async recap() { const t = await import('./talk.mjs'), l = fs.existsSync(path.join(storeHome(), 'library')) ? new Library([]) : null, g = t.gather({ since: o.since, until: o.until, project: o.in ?? arg, library: l }); console.log(t.recap(g)); if (g.files.length || g.assets.length) console.log(`\nLook closer: tape open${o.since ? ` --since ${JSON.stringify(o.since)}` : ''}`) },
  async fixes() { const t = await import('./talk.mjs'); console.log(t.fixes({ project: o.in ?? arg })) },
  add() {
    if (!arg) throw new Error('Which folder?')
    const dir = path.resolve(arg); if (!fs.statSync(dir).isDirectory()) throw new Error(`${arg} isn't a folder.`)
    const c = readConfig(), k = o.assets ? 'assets' : 'code'
    if (!c[k].includes(dir)) c[k].push(dir); writeConfig(c)
    console.log(`Added ${tilde(dir)} (${k === 'assets' ? 'pictures, video, sound, and pages' : 'code'}). Run tape to start.`)
  },
  remove() {
    if (!arg) throw new Error('Which folder?')
    const c = readConfig(), dir = path.resolve(arg), had = c.code.includes(dir) || c.assets.includes(dir)
    c.code = c.code.filter(x => x !== dir); c.assets = c.assets.filter(x => x !== dir); writeConfig(c)
    console.log(had ? `Tape no longer looks after ${tilde(dir)}. What it already recorded is still there.` : `Tape wasn't looking after ${tilde(dir)}.`)
  },
  folders() { const c = readConfig(); console.log(`Code\n  ${c.code.map(tilde).join('\n  ') || 'none yet'}\nPictures, video, sound, and pages\n  ${c.assets.map(tilde).join('\n  ') || 'none yet'}\nRecordings are kept in\n  ${tilde(storeHome())}`) },
  store() { if (!arg) return console.log(storeHome()); const dir = path.resolve(arg); fs.mkdirSync(dir, { recursive: true }); writeConfig({ ...readConfig(), store: dir }); console.log(`Recordings will be kept in ${tilde(dir)}. Existing ones were not moved.`) },
  find() {
    const words = positionals.slice(1).join(' '); if (!words) throw new Error('What are you looking for?')
    const l = new Library([]), hits = l.find(words, Number(o.n ?? 25)); if (!hits.length) return console.log('Nothing matches.')
    for (const x of hits.reverse()) console.log(`${clock(x.t)}  ${x.k.padEnd(6)}  ${tilde(x.p)}${x.n ? ` (${x.n} frames)` : ''}${x.gone ? ` (${x.gone})` : ''}${l.marks.get(x.i)?.m === 'keep' ? '  kept' : ''}`)
  },
  log() {
    const s = project(), f = arg && inProject(s, arg)
    const list = f ? s.versions(f) : s.entries.filter(e => e.src !== 'start')
    for (const e of list.slice(-Number(o.n ?? 40))) console.log(`${e.i}  ${clock(e.t)}  ${(e.op === 'delete' ? 'deleted' : size(e.s)).padStart(9)}  ${e.p}  ${whoText(e.who)}${e.src === 'while-off' ? ' (changed while Tape was off)' : e.src === 'restore' ? ' (restored)' : ''}`)
    if (!list.length) console.log('No saves recorded yet.')
  },
  show() { const s = project(), v = pick(s, inProject(s, arg)); if (v.op === 'delete') throw new Error('The file was deleted at that time.'); process.stdout.write(s.get(v.h)) },
  restore() {
    const s = project(), v = pick(s, inProject(s, arg)), r = s.restore(v.i)
    console.log(r.unchanged ? `${r.path} already matches that version.` : `Put back ${r.path} from ${clock(v.t)}.${r.undo ? `\nTo undo: tape restore ${JSON.stringify(arg)} --at ${r.undo}${o.in ? ` --in ${JSON.stringify(o.in)}` : ''}` : ''}`)
  },
  copy() { const s = project(), t = s.byId.get(o.at)?.t ?? when(o.at); if (!arg) throw new Error('Name a new folder to write into.'); console.log(`Wrote ${s.copyTo(path.resolve(arg), t)} files as they were at ${clock(t)} to ${path.resolve(arg)}`) },
  status() {
    const s = project(arg), du = execFileSync('du', ['-sk', fs.realpathSync(s.dir)], { encoding: 'utf8' }).split('\t')[0] * 1024
    const left = op => { const l = [...new Set(s.notes.filter(n => n.op === op).map(n => n.p))]; return l.length ? l.slice(0, 8).join(', ') + (l.length > 8 ? `, and ${l.length - 8} more` : '') : '' }
    console.log(`${s.root}\n  ${recording(s) ? 'Recording now' : 'Not recording'}\n  ${s.now.size} files, ${s.entries.filter(e => e.src !== 'start').length} changes since ${clock(s.entries[0]?.t)}\n  ${size(du)} in ${s.dir}${left('too-big') && `\n  Not recorded, over 10 MB: ${left('too-big')}`}${left('secret') && `\n  Not recorded, password or key inside: ${left('secret')}`}`)
  },
}
try { if (!cmd && !o.help) await open({ record: true })
  else if (o.help || !Object.hasOwn(run, cmd)) { console.log(HELP); process.exit(o.help || cmd === 'help' ? 0 : 1) } else await run[cmd]() }
catch (e) { console.error(e.message); process.exit(1) }
