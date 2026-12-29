// Cosmo's program beside the window of the Windows app: see server/program.mjs.
import { createProgram } from '../server/program.mjs'

const window = process.parentPort, hear = createProgram(m => window.postMessage(m))
window.on('message', ({ data }) => hear(data))
