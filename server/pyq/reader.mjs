// One of the books, read in a thread of its own: see build.mjs.
import { parentPort, workerData } from 'node:worker_threads'
import { read } from './read.mjs'

read(workerData, q => parentPort.postMessage(q), { turned: () => parentPort.postMessage(null) })
