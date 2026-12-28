// Cosmo's program (server/), in a process beside the window: nothing it works out ever holds the window up. The two talk in small
// messages: the window says where the files are and when to close, the program asks for what only the window can do.
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { format } from 'node:util'
import { start } from '../server/main.mjs'

const window = process.parentPort, waiting = new Map(), LONG = 1_000_000
let cosmo = null, asked = 0, logged = false

/** What goes wrong is written to cosmo.log beside the data: an app has no console to say it in. */
function keepLog(data) {
  const file = join(data, 'cosmo.log'), write = text => { try { appendFileSync(file, `${new Date().toISOString()} ${text}\n`) } catch { /* no room, no log */ } }
  mkdirSync(data, { recursive: true })
  try { if (statSync(file).size > LONG) renameSync(file, join(data, 'cosmo.old.log')) } catch { /* the first time */ }
  for (const kind of ['warn', 'error']) { const say = console[kind].bind(console); console[kind] = (...what) => { say(...what); write(format(...what)) } }
  process.on('uncaughtException', e => { console.error('Stopped:', e); process.exit(1) }) // the window starts it again
}

const ask = what => new Promise(done => { waiting.set(++asked, done); window.postMessage({ ...what, n: asked }) })
const desk = {
  open: path => window.postMessage({ open: path }), link: url => window.postMessage({ link: url }), theme: theme => window.postMessage({ theme }), front: () => window.postMessage({ front: true }),
  updates: on => window.postMessage({ updates: on }), look: () => window.postMessage({ look: true }), restart: () => window.postMessage({ restart: true }),
  choose: from => ask({ choose: from }), pick: () => ask({ pick: true }),
}

window.on('message', async ({ data: m }) => {
  if (m.start) {
    try { if (!logged) { keepLog(m.start.data); logged = true } } catch { /* start says what is wrong */ }
    try { cosmo = await start({ ...m.start, desk }); window.postMessage({ ready: cosmo.url }) } catch (e) { console.error('Could not start:', e); window.postMessage(e.lost ? { missing: e.message, lost: e.lost } : { failed: e.message }) }
  } else if (m.log) console.warn(m.log)
  else if (m.update !== undefined) cosmo?.update(m.update)
  else if (m.n) { waiting.get(m.n)?.(m.answer); waiting.delete(m.n) } else if (m.close) { window.postMessage({ busy: cosmo?.busy ?? false }); await cosmo?.close(); process.exit(0) }
})
