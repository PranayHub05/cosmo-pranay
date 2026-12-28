// Makes the bank in a thread of its own, so that Cosmo goes on meanwhile. It says now and then how far it is; its last word is the result.
import { parentPort, workerData } from 'node:worker_threads'
import { build } from './build.mjs'

let done = 0, questions = 0
const { size } = await build(workerData.files, workerData.out, { step: question => { if (question) questions++; if (++done % 10 === 0) parentPort.postMessage({ done, questions }) } })
parentPort.postMessage({ size })
