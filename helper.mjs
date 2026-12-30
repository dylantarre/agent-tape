// The second thread: runs ffmpeg and friends, and looks through agent logs.
import { parentPort } from 'node:worker_threads'
import { execFile } from 'node:child_process'
import { chatFor } from './chats.mjs'

const run = (cmd, args, timeout) => new Promise((ok, no) => execFile(cmd, args, { timeout, maxBuffer: 1 << 24 }, (e, out, err) => e ? no(new Error(e.code === 'ENOENT' ? `${cmd} is not installed.` : (err || e.message).trim().slice(0, 300))) : ok(out)))
let last = Promise.resolve()
const jobs = { run, chat: (item, logs) => last = last.catch(() => {}).then(() => chatFor(item, logs)) }
parentPort.on('message', async ([n, job, ...a]) => { try { parentPort.postMessage([n, null, await jobs[job](...a)]) } catch (e) { parentPort.postMessage([n, e.message || 'That did not work.']) } })
