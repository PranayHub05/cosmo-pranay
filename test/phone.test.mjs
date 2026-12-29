// What only a phone needs of the program: a key, the clock while nobody looks, updates, and files that go through Android.
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer } from '../server/timer.mjs'
import { createUpdates } from '../android/update.mjs'

const MIN = 60_000, START = new Date(2026, 11, 27, 10).getTime(), root = mkdtempSync(join(tmpdir(), 'cosmo phone ')), closing = []
after(async () => { for (const f of closing) await f(); rmSync(root, { recursive: true, force: true }) })
function open(settings = {}, alive = START) {
  const c = { t: START }, store = createStore(openDb(':memory:'), { clock: () => c.t }), timer = createTimer(store, { alive }); store.saveSettings(settings)
  return { store, timer, c, pass: m => { c.t += m * MIN }, log: () => store.sessions({ from: '2026-12-01', to: '2026-12-31' }), act: timer.act }
}

test('with the screen off a block runs on, and nobody is asked whether they studied', () => {
  const { act, pass, timer } = open(); act('start'); pass(60); assert.equal(act('seen').state.away, undefined)
  const other = open(); other.act('start'); other.pass(60); const again = createTimer(other.store, { alive: other.c.t - MIN }) // the phone was started anew meanwhile
  assert.ok(again.act('seen').state.away, 'then it does ask'); assert.equal(timer.current().phase, 'focus')
})

test('when the time is up the break begins by itself, to the second, and after it the next block if you have it so', () => {
  const { timer, act, pass, log } = open({ focusMinutes: 50, breakMinutes: 5 }); act('start'); pass(49); timer.due(); assert.equal(timer.current().phase, 'focus', 'not before')
  pass(3); timer.due(); assert.deepEqual([timer.current().phase, log().map(s => s.focus_s)], ['break', [3000]], 'Android may ring a little late')
  pass(10); timer.due(); assert.equal(timer.current().phase, 'break', 'nothing begins that you didn’t ask for')
  const auto = open({ focusMinutes: 50, breakMinutes: 5, autoFocus: true }); auto.act('start'); auto.pass(50); auto.timer.due(); auto.pass(5); auto.timer.due(); assert.equal(auto.timer.current().phase, 'focus')
  const over = open({ focusMinutes: 50, atZero: 'overtime' }); over.act('start'); over.pass(70); over.timer.due(); assert.equal(over.timer.current().phase, 'focus'); assert.equal(over.timer.face().goesOn, true)
  const paused = open({ focusMinutes: 50 }); paused.act('start'); paused.pass(10); paused.act('pause'); paused.pass(20); paused.timer.due(); assert.equal(paused.timer.current().phase, 'focus')
})

test('what is shown beside the page', () => {
  const { store, timer, act, pass, c } = open({ focusMinutes: 50 }), [t] = store.topics(); assert.equal(timer.face(), null)
  act('start', { topic_id: t.id }); pass(10); assert.deepEqual((({ about, phase, paused, ends, awake }) => [about, phase, paused, ends, awake])(timer.face()), [t.title, 'focus', false, START + 50 * MIN, true])
  const { rev } = timer.current(), first = JSON.stringify(timer.face()); act('seen'); assert.ok(timer.current().rev > rev); assert.equal(JSON.stringify(timer.face()), first, 'it only changes when there is something new to show')
  act('pause'); pass(5); assert.deepEqual([timer.face().left, timer.face().ends, timer.face().awake], [40 * MIN, null, false]); act('resume'); assert.equal(timer.face().ends, START + 55 * MIN)
  act('finish'); assert.deepEqual([timer.face().phase, timer.face().ends > c.t], ['break', true])
})

/** The program as the Android app runs it, with its lines. */
function run(start = {}) {
  const dir = mkdtempSync(join(root, 'p')), p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL('../android/program.mjs', import.meta.url))], { env: { ...process.env, TEMP: dir, TMP: dir, TMPDIR: dir }, stdio: ['pipe', 'pipe', 'ignore'] })
  const heard = [], waiting = [], ended = new Promise(done => p.on('exit', done)), say = m => p.stdin.write(`${JSON.stringify(m)}\n`)
  createInterface({ input: p.stdout }).on('line', l => { const m = JSON.parse(l); heard.push(m); for (const w of [...waiting]) if (w.what in m) { waiting.splice(waiting.indexOf(w), 1); w.done(m[w.what], m) } })
  const next = what => new Promise(done => waiting.push({ what, done: (v, m) => done(m) }))
  closing.push(() => { p.stdin.end(); return ended }); say({ start: { data: join(dir, 'data'), bank: join(dir, 'none.db'), port: 0, key: 'secret', phone: true, ...start } })
  return { dir, p, say, heard, next, ended }
}

test('the program on a phone: only its own window gets an answer, it shows the clock, and it ends with the window', async () => {
  const one = run(), { ready: url } = await one.next('ready'), send = (method, path, body, cookie = 'a=b; cosmo=secret') => fetch(`${url}api${path}`, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })
  assert.deepEqual([(await send('GET', '/today', null, '')).status, (await send('GET', '/today', null, 'cosmo=guess')).status, (await fetch(url)).status, (await send('GET', '/today')).status], [403, 403, 403, 200])
  assert.equal((await (await send('GET', '/data')).json()).phone, true)
  let clock = one.next('clock'); const { state } = await (await send('POST', '/timer', { action: 'start', kind: 'study' })).json(); assert.equal((await clock).clock.id, state.id)
  clock = one.next('clock'); one.say({ clock: { action: 'pause', id: state.id } }); assert.equal((await clock).clock.paused, true); one.say({ clock: { action: 'pause', id: 5 } }) // an old button does nothing
  clock = one.next('clock'); await send('POST', '/timer', { action: 'discard' }); assert.equal((await clock).clock, null)
  const save = one.next('save'), out = send('POST', '/save', {}), { save: file, n } = await save; assert.equal(JSON.parse(readFileSync(file.path, 'utf8')).app, 'cosmo'); assert.match(file.name, /^cosmo-\d{4}-\d\d-\d\d\.json$/)
  one.say({ n, answer: true }); assert.deepEqual([await (await out).json(), existsSync(file.path)], [{ saved: true }, false]); assert.equal((await send('POST', '/save', { picture: 'aGk=', name: '../x.png' })).status, 400)
  one.say({ zone: 'Asia/Kolkata' }); one.p.stdin.end(); assert.equal(await one.ended, 0)
})

test('a newer version is fetched where it costs nothing, checked, and offered', async () => {
  const folder = join(root, 'updates'); mkdirSync(folder); const apk = Buffer.from('an app'), sha256 = createHash('sha256').update(apk).digest('hex'), told = [], said = []; let sum = sha256, version = '1.3.0', free = false, gets = 0
  const fetch = async url => (url.endsWith('.json') ? Response.json({ version, sha256: sum }) : (gets++, new Response(apk)))
  const u = createUpdates({ folder, version: '1.2.0', from: 'https://x/', fetch, free: async () => free, tell: v => told.push(v), log: t => said.push(t) }); u.want(true)
  await u.look(); assert.deepEqual([gets, u.ready], [0, null], 'not over mobile data'); await u.look(true); assert.deepEqual([gets, u.ready, told], [1, '1.3.0', ['1.3.0']], 'unless somebody asks for it'); assert.deepEqual(readFileSync(u.file), apk)
  free = true; await u.look(); assert.equal(gets, 1, 'what is here isn’t fetched again'); version = '1.4.0'; sum = 'other'; await u.look(); assert.match(said[0], /damaged/); assert.deepEqual(readdirSync(folder), [], 'nothing damaged is kept')
  u.want(false); assert.equal(u.ready, null); const old = createUpdates({ folder, version: '1.4.0', from: 'https://x/', fetch, free: async () => true, tell() {}, log() {} }); old.want(true); await old.look(); assert.equal(old.ready, null); old.want(false)
})
