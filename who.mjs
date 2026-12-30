// Works out which agent made a save, by matching it to the tool call that was running
// at that moment in Claude Code's and Codex's own logs. Keeps the agent, session name,
// and tool. Never copies prompts or commands into the recording.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const HOME = os.homedir()
export const LOGS = [
  { agent: 'Claude Code', dir: path.join(HOME, '.claude/projects') },
  { agent: 'Codex', dir: path.join(HOME, '.codex/sessions') },
]
// Codex keeps chat names in one index. A chat with no name is called after its folder.
let index = { at: 0, names: new Map() }
export function nameOf(file, cwd = '') {
  const f = path.join(HOME, '.codex/session_index.jsonl'), id = /([0-9a-f]{8}-[0-9a-f-]{27})\.jsonl$/.exec(file)?.[1]
  try { const m = fs.statSync(f).mtimeMs; if (m !== index.at) { index = { at: m, names: new Map() }; for (const l of fs.readFileSync(f, 'utf8').split('\n')) { try { const d = JSON.parse(l); index.names.set(d.id, d.thread_name) } catch {} } } } catch {}
  const s = path.basename(cwd); return index.names.get(id) || (s.length > 14 ? s.replace(/^\d{4}-?\d\d-?\d\d-/, '').replace(/-[0-9a-f]{8}$/, '').replace(/-/g, ' ') : '')
}
const TAIL = 4 * 1024 * 1024
const EDIT = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const WAITS = new Set(['wait', 'request_user_input_async', 'send_message_to_user_async', 'write_stdin'])

export class Who {
  constructor(root, logs = LOGS) { this.root = root; this.logs = logs; this.files = new Map(); this.calls = new Map(); this.since = Date.now() - 6 * 3600e3 }

  watch() {
    this.watchers = this.logs.filter(l => fs.existsSync(l.dir)).map(l =>
      fs.watch(l.dir, { recursive: true }, (_, f) => { if (f?.endsWith('.jsonl')) this.touch(l.agent, path.join(l.dir, f)) }))
    for (const l of this.logs) this.#recent(l.agent, l.dir)
  }
  close() { this.watchers?.forEach(w => w.close()) }

  #recent(agent, dir) {
    const cut = Date.now() - 3600e3
    let list; try { list = fs.readdirSync(dir, { recursive: true, withFileTypes: true }) } catch { return }
    for (const e of list) if (e.isFile() && e.name.endsWith('.jsonl')) {
      const p = path.join(e.parentPath, e.name)
      try { if (fs.statSync(p).mtimeMs > cut) this.touch(agent, p) } catch {}
    }
  }

  touch(agent, p) { const f = this.files.get(p); if (f) f.dirty = true; else this.files.set(p, { agent, p, at: -1, dirty: true, cwd: '', title: '' }) }

  read() {
    for (const [p, f] of this.files) {
      if (!f.dirty) continue
      f.dirty = false
      let fd; try { fd = fs.openSync(p, 'r') } catch { continue }
      try {
        const size = fs.fstatSync(fd).size
        if (f.at < 0) {
          f.at = Math.max(0, size - TAIL)
          if (f.at) this.#head(fd, f)
        }
        while (f.at < size) {
          const buf = Buffer.alloc(Math.min(TAIL, size - f.at)), n = fs.readSync(fd, buf, 0, buf.length, f.at)
          const end = buf.subarray(0, n).lastIndexOf(10) + 1
          if (!end) { if (n === TAIL) f.at += n; break }     // one giant line: step over it
          for (const line of buf.toString('utf8', 0, end).split('\n')) this.#line(p, f, line)
          f.at += end
        }
      } finally { fs.closeSync(fd) }
    }
    const old = Date.now() - 2 * 3600e3
    for (const [k, c] of this.calls) if (c.end && c.end < old) this.calls.delete(k)
  }

  #head(fd, f) {
    const b = Buffer.alloc(65536), n = fs.readSync(fd, b, 0, b.length, 0)
    const m = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(b.toString('utf8', 0, n)); if (m) f.cwd = JSON.parse(`"${m[1]}"`)
  }

  #line(file, f, line) {
    if (!line || !/tool_use|tool_result|_call|title|agent-name|cwd/i.test(line)) return
    let d; try { d = JSON.parse(line) } catch { return }
    const t = Date.parse(d.timestamp), p = d.payload ?? {}
    if (d.customTitle || d.aiTitle) f.title = d.customTitle || d.aiTitle
    if (d.cwd || p.cwd) f.cwd = d.cwd || p.cwd
    // Logs also hold undated copies of earlier messages. Only a dated row says when something ran.
    if (Number.isNaN(t)) return
    const open = (id, tool, input) => {
      if (WAITS.has(tool) || this.calls.has(file + id)) return
      this.calls.set(file + id, { f, tool, start: t, end: 0, cwd: f.cwd, target: EDIT.has(tool) ? input?.file_path ?? input?.notebook_path : null, text: typeof input === 'string' ? input : JSON.stringify(input ?? '') })
    }
    const close = id => { const c = this.calls.get(file + id); if (c) c.end = t }
    if (Array.isArray(d.message?.content)) for (const b of d.message.content) {
      if (b.type === 'tool_use') open(b.id, b.name, b.input)
      else if (b.type === 'tool_result') close(b.tool_use_id)
    }
    if (/^(custom_tool|function)_call$/.test(p.type)) open(p.call_id, p.name, p.input ?? p.arguments)
    else if (/^(custom_tool|function)_call_output$/.test(p.type)) close(p.call_id)
  }

  // sure: an edit tool named this exact file. likely: a command was running here at the time.
  // Two different sessions fitting equally well gets no name rather than a guess.
  match(rel, t) {
    const abs = path.join(this.root, rel), name = path.basename(rel), rootName = path.basename(this.root)
    let best = 0, hits = []
    for (const c of this.calls.values()) {
      if (c.start - 300 > t || (c.end ? c.end + 800 < t : t - c.start > 6 * 3600e3)) continue
      const inside = c.cwd === this.root || c.cwd.startsWith(this.root + path.sep)
      let s = 0
      if (c.target) s = c.target === abs ? 4 : 0
      else if (c.text.includes(abs) || (c.text.includes(rel) && (inside || c.text.includes(rootName)))) s = 3
      else if (c.text.includes(name) && (inside || c.text.includes(rootName))) s = 2
      else if (!['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch', 'ToolSearch', 'Agent', 'Task'].includes(c.tool) && (inside || c.text.includes(this.root) || c.text.includes('dev/' + rootName))) s = 1
      if (!s || s < best) continue
      if (s > best) { best = s; hits = [] }
      hits.push(c)
    }
    if (!hits.length) return null
    if (new Set(hits.map(c => c.f)).size > 1) return { unsure: true, n: new Set(hits.map(c => c.f)).size }
    const c = hits[0]
    return { agent: c.f.agent, session: c.f.title || nameOf(c.f.p, c.f.cwd), tool: c.tool, sure: best === 4 }
  }
}
