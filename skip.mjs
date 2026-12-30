// What Tape never records: secrets, generated folders, and whatever the repo's .gitignore skips.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const DIRS = new Set(['.git', '.hg', '.svn', 'node_modules', '.next', '.turbo', '.cache', '.venv', 'venv', '__pycache__', '.toolchain', '.DS_Store', '.Trash'])
const SECRET = [
  /^\.env($|\.(?!example$|sample$|template$))/i, /\.(pem|p12|pfx|jks|keystore|ppk|p8)$/i, /^id_(rsa|dsa|ecdsa|ed25519)/i,
  /^\.(npmrc|netrc|pypirc|pgpass|dev\.vars)/i, /^(credentials|secrets?|service[-_]?account.*|client_secret.*|auth)\.(json|ya?ml|toml|txt|env)$/i, /\.env$/i, /\.keychain(-db)?$/i,
]
const NOISE = [/\.tape-[a-z0-9]+\.tmp$/, /\.(swp|swx|tmp)$/, /~$/, /\.tmp\.\d+/]

export const isSecret = name => SECRET.some(r => r.test(name))
const INSIDE = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]{0,200}?[A-Za-z0-9+\/]{40}|\bsk-(?:proj|ant|or|live)-[\w-]{20,}|\bsk_live_\w{16,}|\bgh[pousr]_\w{30,}|\bgithub_pat_\w{40,}|\bAKIA[0-9A-Z]{16}\b|\bxox[abprs]-[\w-]{20,}|\bAIza[\w-]{35}|\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp)s?:\/\/[^\s:@/'"]+:[^\s@'"${}<]{4,}@|\b(?:password|pwd)\s*=\s*[^;\s'"${}<]{4,};/i
// Does the file's own text hold a password or key? Text only: pictures and binaries are not searched.
export const holdsKey = buf => !buf.subarray(0, 8000).includes(0) && INSIDE.test(buf.toString('latin1'))
export function skipByName(rel) {
  const parts = rel.split(path.sep), name = parts.at(-1)
  return parts.some(p => DIRS.has(p)) || isSecret(name) || NOISE.some(r => r.test(name))
}

const repoCache = new Map()
function repoOf(dir) {
  if (repoCache.has(dir)) return repoCache.get(dir)
  const up = path.dirname(dir)
  const r = fs.existsSync(path.join(dir, '.git')) ? dir : up === dir ? null : repoOf(up)
  repoCache.set(dir, r)
  return r
}

function askGit(repo, list) {
  return new Promise((resolve, reject) => {
    const g = spawn('git', ['-C', repo, 'check-ignore', '-z', '--stdin'], { stdio: ['pipe', 'pipe', 'pipe'] })
    const out = []; let err = ''
    g.stdout.on('data', d => out.push(d)); g.stderr.on('data', d => { err += d })
    g.on('error', reject); g.stdin.on('error', () => {})
    g.on('close', c => c === 0 || c === 1 ? resolve(new Set(Buffer.concat(out).toString().split('\0').filter(Boolean))) : reject(new Error(err.trim())))
    g.stdin.end(list.map(p => path.relative(repo, p)).join('\0') + '\0')
  })
}

// Given absolute paths, return the ones worth recording.
export async function keep(root, paths) {
  repoCache.clear()
  const groups = new Map(), kept = []
  for (const p of paths) {
    if (skipByName(path.relative(root, p))) continue
    const r = repoOf(path.dirname(p))
    if (r) groups.has(r) ? groups.get(r).push(p) : groups.set(r, [p]); else kept.push(p)
  }
  await Promise.all([...groups].map(async ([repo, list]) => {
    const ignored = await askGit(repo, list)
    for (const p of list) if (!ignored.has(path.relative(repo, p))) kept.push(p)
  }))
  return kept
}

// Every recordable file under a folder, one level at a time so ignored folders are never entered.
export async function walk(root, from = root) {
  const files = []; let level = [from]
  while (level.length) {
    const seen = [], kinds = new Map()
    for (const d of level) {
      let list; try { list = fs.readdirSync(d, { withFileTypes: true }) } catch { continue }
      for (const e of list) if (e.isDirectory() || e.isFile()) { const p = path.join(d, e.name); kinds.set(p, e.isDirectory()); seen.push(p) }
    }
    level = []
    for (const p of await keep(root, seen)) kinds.get(p) ? level.push(p) : files.push(p)
  }
  return files
}
