// Tape inside a chat. `tape mcp` speaks the Model Context Protocol over stdin and stdout, so
// Claude Code, Codex, and other apps can ask what happened, read what you marked, and open a moment.
// It can look and it can open the viewer. It can't change, restore, or delete any of your files.
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { gather, recap, worry, fixes, changed, fileAt, findProject, plural } from './talk.mjs'
import { Library, tilde } from './library.mjs'
import { when, hm } from './when.mjs'
import { storeHome } from './config.mjs'
import { running, start, link, show } from './viewer.mjs'

const VERSION = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'package.json'), 'utf8')).version, CARD = 'ui://tape/recap.html'
const S = (description, more) => ({ type: 'string', description, ...more }), SINCE = S('Start of the stretch: "2h", "today", "yesterday", "14:32", or "2026-12-29 14:32". Default: 24 hours ago.'), UNTIL = S('End of the stretch, in the same forms. Default: now.'), PROJECT = S('Project name or folder. Default: every project.'), ONE = S('Project name or folder. Default: the project this chat is in.')
const look = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
const TOOLS = [
  { name: 'tape_recap', title: 'Recap a stretch of work', description: 'What was made and changed in any stretch of time, across every project and chat on this computer: files changed, what is worth a second look, what the person has checked, and new pictures, video, sound, and pages. Use it when someone asks what happened, what changed today, or what other agents have been doing.', inputSchema: { type: 'object', properties: { since: SINCE, until: UNTIL, project: PROJECT } }, annotations: look, _meta: { ui: { resourceUri: CARD } } },
  { name: 'tape_review_notes', title: 'Read what the person marked to fix', description: "The person's own review notes from Tape: which files they marked to fix, on which line, and what they wrote. Call this when they say they reviewed your work, ask you to fix what they marked, or say \"check my notes\".", inputSchema: { type: 'object', properties: { project: ONE, all: { type: 'boolean', description: 'Notes from every project.' } } }, annotations: look },
  { name: 'tape_changes', title: 'See how a file changed', description: 'How one file changed over a stretch of time, as added and removed lines, with who saved it and a version id for each save. Works without git and without commits.', inputSchema: { type: 'object', required: ['file'], properties: { file: S('Path inside the project, or a full path.'), project: ONE, since: SINCE, until: UNTIL } }, annotations: look },
  { name: 'tape_file', title: 'Read a file as it was', description: 'The full text of a file at an earlier moment. Useful for finding something that was deleted or overwritten. To put it back, tell the person to use Put back in Tape, or offer to write it yourself.', inputSchema: { type: 'object', required: ['file', 'at'], properties: { file: S('Path inside the project, or a full path.'), at: S('A time such as "20m" or "14:32", or a version id from tape_changes.'), project: ONE } }, annotations: look },
  { name: 'tape_find', title: 'Find something that was made', description: 'Find a picture, video, sound, or page that any agent made in any project, by words in its name, folder, chat, or note. Returns full paths.', inputSchema: { type: 'object', required: ['words'], properties: { words: S('Words to look for. All of them must match.'), limit: { type: 'number', description: 'How many to return. Default 20.' } } }, annotations: look },
  { name: 'tape_open', title: 'Open Tape', description: 'Open the Tape viewer in the browser at a stretch of time, a project, a file, or one picture or video. Starts Tape if it is not running. Use it only when the person asks to see something.', inputSchema: { type: 'object', properties: { since: SINCE, until: UNTIL, project: S('Project name or folder to open.'), file: S('A file in that project to open.'), asset: S('An id from tape_find to open.') } }, annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
]

// Reading a big library takes a moment, so it is kept until something new is written to it.
let lib = null, libAt = ''
function library() { const d = path.join(storeHome(), 'library'); if (!fs.existsSync(d)) return null; const at = ['index.jsonl', 'marks.jsonl'].map(f => { try { return fs.statSync(path.join(d, f)).size } catch { return 0 } }).join(); if (at !== libAt) { lib = new Library([]); libAt = at } return lib }

const text = t => ({ content: [{ type: 'text', text: t.length > 60000 ? t.slice(0, 60000) + '\n\nThe rest was left out. Ask for a shorter stretch.' : t }] })
const RUN = {
  tape_recap(a) {
    const l = library(), g = gather({ ...a, library: l }), v = running(), r = text(recap(g) + (v ? `\n\nSee it in Tape: ${link(v.url, { since: g.a, until: a.until ? g.b : 0 })}` : '\n\nTape is not running, so nothing new is being recorded. The person can start it with: tape'))
    const n = 48, R = Math.max(1, g.to - g.from), bars = { code: Array(n).fill(0), made: Array(n).fill(0) }, at = t => Math.max(0, Math.min(n - 1, Math.floor((t - g.from) / R * n))); for (const p of g.code) for (const s of p.saves) bars.code[at(s.t)]++; for (const x of g.assets) bars.made[at(x.t)]++
    r.structuredContent = { headline: g.short, from: g.from, to: g.to, bars, url: v ? link(v.url, { since: g.a, until: a.until ? g.b : 0 }) : null, check: g.files.filter(f => !f.mark || f.mark === 'changed since').length, fix: g.files.filter(f => f.mark === 'fix').length, projects: g.code.map(p => ({ name: p.name, files: p.files.length, add: p.files.reduce((s, f) => s + f.add, 0), del: p.files.reduce((s, f) => s + f.del, 0), flags: worry(p.files).slice(0, 4).map(f => ({ p: f.p, why: f.flags[0] })) })) }
    // Small previews for the card. They ride along outside what the model reads.
    const pics = [], pool = g.assets.filter(x => x.k === 'image' || x.k === 'video'), step = Math.max(1, pool.length / 12); let room = 500000; for (let i = pool.length - 1; i >= 0 && pics.length < 10; i -= step) { const x = pool[Math.floor(i)]; if (!x) break; const f = l.preview(x.i), s = f && fs.statSync(f).size < 160000 && fs.readFileSync(f); if (s && room > s.length) { room -= s.length; pics.unshift({ s: `data:image/${s[0] === 0x89 ? 'png' : 'jpeg'};base64,${s.toString('base64')}`, k: x.k }) } } r._meta = { 'tape/pictures': pics }
    return r
  },
  tape_review_notes(a) { const p = a.all ? null : a.project ? findProject(a.project) : findProject(); return text(fixes({ project: p?.id })) },
  tape_changes(a) { return text(changed(a)) },
  tape_file(a) { const r = fileAt(a); return { content: [{ type: 'text', text: r.about }, ...(r.text ? [{ type: 'text', text: r.text.slice(0, 200000) }] : [])] } },
  tape_find(a) { const l = library(); if (!l) return text('Tape is not looking after any pictures or video yet. Add a folder with: tape add <folder> --assets'); const h = l.find(String(a.words ?? ''), Math.max(1, Math.min(200, a.limit ?? 20))); return text(h.length ? `${plural(h.length, 'match')}`.replace('matchs', 'matches') + ', newest first\n' + h.map(x => `${x.i}  ${hm(x.t)}  ${x.k}${x.w ? ` ${x.w}x${x.h}` : ''}  ${x.p}${x.gone ? ` (${x.gone})` : ''}${l.marks.get(x.i)?.m === 'keep' ? '  kept' : ''}${x.who?.session ? `  from ${x.who.sure ? '' : 'probably '}${x.who.agent}, ${x.who.session}` : ''}`).join('\n') : `Nothing matches "${a.words}". Try fewer words, or part of a folder name.`) },
  async tape_open(a) {
    const v = await start(), p = a.project || a.file ? findProject(a.project) : null; if (a.file && !p) throw new Error('Which project is that file in?'); const f = a.file && path.isAbsolute(a.file) ? path.relative(p.root, a.file) : a.file
    const u = link(v.url, { project: p?.id, file: f, asset: a.asset, since: a.since && when(a.since), until: a.until && when(a.until, true) }); if (!process.env.TAPE_NO_OPEN) show(u); return text(`Opened ${u}${v.already ? '' : '\nTape was not running, so it was started and is recording. Stop it with: tape stop'}`)
  },
}

const HELP = 'Tape records every save your coding agents make and every picture and video they produce on this computer. Use tape_recap to catch someone up, tape_review_notes to pick up what they marked to fix, tape_changes and tape_file to look back in time, tape_find to locate something that was made, and tape_open when they want to look for themselves. Names marked "probably" are a best guess, so say so.'
export async function answer(m) {
  const p = m.params ?? {}
  if (m.method === 'initialize') return { protocolVersion: ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'].includes(p.protocolVersion) ? p.protocolVersion : '2025-06-18', capabilities: { tools: {}, resources: {} }, serverInfo: { name: 'tape', title: 'Tape', version: VERSION }, instructions: HELP }
  if (m.method === 'ping') return {}
  if (m.method === 'tools/list') return { tools: TOOLS }
  if (m.method === 'resources/list') return { resources: [{ uri: CARD, name: 'Tape recap', description: 'A card with the timeline and what needs checking', mimeType: 'text/html;profile=mcp-app' }] }
  if (m.method === 'resources/templates/list') return { resourceTemplates: [] }
  if (m.method === 'resources/read') { if (p.uri !== CARD) throw Object.assign(new Error('No such resource'), { code: -32002 }); return { contents: [{ uri: CARD, mimeType: 'text/html;profile=mcp-app', text: fs.readFileSync(path.join(import.meta.dirname, 'web/card.html'), 'utf8'), _meta: { ui: { prefersBorder: true } } }] } }
  if (m.method === 'tools/call') { if (!Object.hasOwn(RUN, p.name)) throw Object.assign(new Error(`No tool called ${p.name}`), { code: -32602 }); try { return await RUN[p.name](p.arguments ?? {}) } catch (e) { return { ...text(e.message), isError: true } } }
  throw Object.assign(new Error('Method not found'), { code: -32601 })
}
export function speak(input = process.stdin, output = process.stdout) {
  const say = o => output.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
  readline.createInterface({ input }).on('line', async l => {
    if (!l.trim()) return; let m; try { m = JSON.parse(l) } catch { return say({ id: null, error: { code: -32700, message: 'Not JSON' } }) }
    if (m.id === undefined || !m.method) return; try { say({ id: m.id, result: await answer(m) }) } catch (e) { say({ id: m.id, error: { code: e.code ?? -32603, message: e.message } }) }
  }).on('close', () => process.exit(0))
}
