// Cosmo's program beside the window of the Android app: see server/program.mjs. Each message is a line of JSON, to it on its input and from it on its output.
import { rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { createProgram } from '../server/program.mjs'
import { createUpdates } from './update.mjs'

const say = m => process.stdout.write(`${JSON.stringify(m)}\n`)
console.log = console.info = (...what) => console.error(...what) // the output is for messages only

const hear = createProgram(say, ({ ask, update }) => {
  const updates = createUpdates({ folder: tmpdir(), free: () => ask({ metered: true }).then(metered => !metered), tell: update, log: text => console.warn(text) })
  return {
    clock: face => say({ clock: face }), paper: paper => say({ paper }), updates: on => updates.want(on), look: () => updates.look(true), restart: () => { if (updates.ready) say({ install: updates.file }) },
    /** Android asks where it should go, and only the window may write there. */
    async save(name, what) { const path = join(tmpdir(), name); writeFileSync(path, what); try { return await ask({ save: { path, name } }) } finally { rmSync(path, { force: true }) } },
  }
})
createInterface({ input: process.stdin }).on('line', line => {
  const m = JSON.parse(line)
  if (m.zone) process.env.TZ = m.zone // you travelled
  else hear(m)
}).on('close', () => hear({ close: true })) // without its window there is nobody to serve
