// Where Tape keeps things, and what it looks after. One small JSON file, nothing else outside the store.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const HOME = os.homedir()
export const CONFIG = () => process.env.TAPE_CONFIG ?? path.join(HOME, '.config/tape/config.json')
const blank = { store: '', code: [], assets: [] }

export function readConfig() {
  try { return { ...blank, ...JSON.parse(fs.readFileSync(CONFIG(), 'utf8')) } }
  catch (e) { if (e.code === 'ENOENT') return { ...blank }; throw new Error(`Tape couldn't read ${CONFIG()}: ${e.message}`) }
}
export function writeConfig(c) {
  fs.mkdirSync(path.dirname(CONFIG()), { recursive: true })
  const tmp = CONFIG() + '.new'
  fs.writeFileSync(tmp, JSON.stringify(c, null, 2) + '\n'); fs.renameSync(tmp, CONFIG())
}

// The external drive a path lives on, or null if it is on the main disk.
const driveOf = p => /^(\/Volumes\/[^/]+|\/mnt\/[^/]+|\/media\/[^/]+\/[^/]+)/.exec(p)?.[1] ?? null

// If the store is on an external drive that isn't connected, stop. Never quietly
// create a new, empty store on the main disk in its place.
export function storeHome() {
  const at = process.env.TAPE_STORE || readConfig().store || path.join(HOME, '.tape')
  let real = at
  try { if (fs.lstatSync(at).isSymbolicLink()) real = path.resolve(path.dirname(at), fs.readlinkSync(at)) } catch (e) { if (e.code !== 'ENOENT') throw e }
  const drive = driveOf(real)
  if (drive) {
    let mounted = false
    try { mounted = fs.statSync(drive).dev !== fs.statSync(path.dirname(drive)).dev } catch {}
    if (!mounted) throw new Error(`The drive that holds your recordings isn't connected (${drive}). Plug it in and try again.`)
  }
  fs.mkdirSync(real, { recursive: true })
  return fs.realpathSync(real)
}
