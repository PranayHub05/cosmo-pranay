import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer } from '../server/timer.mjs'
import { createForest } from '../server/forest/forest.mjs'
import { createWeather } from '../server/forest/weather.mjs'
import { createWeb } from '../server/api.mjs'

const servers = []
after(() => servers.forEach(s => s.close()))
async function serve(parts = {}) {
  const store = createStore(openDb(':memory:')), weather = createWeather(store)
  const web = createWeb({ store, weather, forest: createForest(store, weather), timer: createTimer(store), ...parts }).listen(0, '127.0.0.1')
  servers.push(web)
  await new Promise(done => web.once('listening', done))
  const { port } = web.address(), at = `http://localhost:${port}`
  const send = async (method, path, body) => { const r = await fetch(`${at}/api${path}`, { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json() } }
  /** With headers a browser would set itself. */
  const raw = (method, path, headers = {}, body) => new Promise((done, fail) => { const r = request({ host: '127.0.0.1', port, method, path, headers: { host: `localhost:${port}`, ...headers } }, res => { let text = ''; res.on('data', d => { text += d }).on('end', () => done({ status: res.statusCode, headers: res.headers, text })) }); r.on('error', fail).end(body) })
  return { store, at, port, send, raw }
}

test('a file that is too large, and settings with odd names, get an answer in words', async () => {
  const { send, at } = await serve(), r = await fetch(`${at}/api/import`, { method: 'POST', headers: { 'content-type': 'application/vnd.sqlite3' }, body: Buffer.alloc(65 * 1024 * 1024) })
  assert.deepEqual([r.status, /too large/.test((await r.json()).error)], [413, true])
  for (const path of ['/settings', '/forest/config']) for (const key of ['constructor', 'toString']) assert.equal((await send('PATCH', path, { [key]: 1 })).status, 400)
  assert.deepEqual(await send('PATCH', '/settings', { examDay: '2999-01-01' }), { status: 400, body: { error: 'Choose an exam day in the next ten years.' } }); assert.equal((await send('PATCH', '/forest/config', { startOn: '2999-01-01' })).status, 400)
})

test('the whole loop through the API: add, pick, start, stop, rate', async () => {
  const { send } = await serve(), today = async () => (await send('GET', '/today')).body
  const goal = (await send('POST', '/goals', { kind: 'book', title: 'Galvin', total: 100, items: [{ title: 'Deadlocks', page_from: 1 }] })).body
  assert.deepEqual([(await today()).scheduled.books[0].next, (await today()).exam.day, (await today()).topics.started], ['Deadlocks', '2028-02-06', []])
  const pick = (await send('POST', '/todos', { kind: 'study', goal_id: goal.id })).body
  const deadlock = (await send('GET', '/subjects')).body.flatMap(s => s.topics).find(t => t.title === 'Deadlock').id
  const { state } = (await send('POST', '/timer', { action: 'start', todo_id: pick.id, topic_id: deadlock })).body
  assert.deepEqual([(await today()).timer.id, (await today()).list[0].topic, state.topic_id], [state.id, null, deadlock])
  assert.equal((await send('POST', '/timer', { action: 'stop', id: state.id })).body.short, true)

  const { body: read } = await send('POST', '/sessions', { goal_id: goal.id, topic_id: state.topic_id, todo_id: pick.id, started_at: Date.now() - 3_600_000, focus_s: 3600, from_at: 1, to_at: 20 })
  assert.deepEqual([read.finished, read.topic.title], [false, 'Deadlock'])
  assert.deepEqual([(await today()).done, (await today()).list[0].done], [3600, true])
  const { body: review } = await send('POST', '/sessions', { topic_id: state.topic_id, kind: 'review', rating: 8, started_at: Date.now() - 1000, focus_s: 300 })
  assert.ok(review.topic.due > (await today()).today)
  assert.ok((await send('GET', '/forest')).body.visitors.some(v => /review/.test(v.came)), 'the last review due was done')
  assert.equal((await send('GET', `/topics/${state.topic_id}`)).body.lastRating, 8)
  assert.equal((await send('PATCH', `/sessions/${review.id}`, { rating: 3 })).body.topic.title, 'Deadlock')
  assert.equal((await send('GET', '/stats')).status, 200)
  assert.equal((await send('GET', `/forest?goal=${goal.id}`)).body.deckName, 'Galvin')
  await send('DELETE', `/todos/${pick.id}`); await send('DELETE', `/goals/${goal.id}?sessions=1`)
  assert.deepEqual([(await today()).done, (await today()).list], [300, []])
})

test('mistakes get a plain answer', async () => {
  const { send, raw } = await serve(), json = { 'content-type': 'application/json' }
  for (const [method, path, body, status] of [['GET', '/nothing', undefined, 404], ['GET', '/stats?days=31', undefined, 400], ['GET', '/stats?subject=999', undefined, 404], ['DELETE', '/today', undefined, 405], ['GET', '/goals/999', undefined, 404], ['POST', '/goals', { kind: 'book' }, 400], ['POST', '/sessions', { topic_id: 1, rating: 11, started_at: 1, focus_s: 60 }, 400], ['POST', '/timer', { action: 'constructor' }, 400], ['POST', '/timer', { action: 'pause' }, 409], ['PATCH', '/settings', { retention: 5 }, 400], ['POST', '/import', { app: 'other' }, 400]]) {
    const r = await send(method, path, body)
    assert.equal(r.status, status, `${method} ${path}: ${r.status} ${r.body.error}`)
    assert.ok(typeof r.body.error === 'string' && !/at \w+ \(/.test(r.body.error))
  }
  assert.equal((await raw('POST', '/api/goals', json, '{"kind":')).status, 400)
  assert.equal((await raw('POST', '/api/goals', { 'content-type': 'text/plain' }, '{}')).status, 415, 'a form on another site could send this')
})

test('only this computer’s own page is answered', async () => {
  const { raw, port } = await serve(), json = { 'content-type': 'application/json' }
  assert.equal((await raw('GET', '/api/today', { host: `evil.example:${port}` })).status, 403)
  assert.equal((await raw('GET', '/', { host: 'evil.example' })).status, 403)
  assert.equal((await raw('POST', '/api/goals', { ...json, origin: 'https://evil.example' }, '{}')).status, 403)
  assert.equal((await raw('GET', '/api/export', { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await raw('GET', '/api/today', { origin: `http://localhost:${port}`, 'sec-fetch-site': 'same-origin' })).status, 200)
})

test('the app’s files are served, and nothing beside them', async () => {
  const { raw } = await serve(), page = await raw('GET', '/')
  assert.match(page.headers['content-security-policy'], /default-src 'none'.*script-src 'self' https:\/\/www\.youtube\.com 'sha256-[^;]*; frame-src https:\/\/www\.youtube\.com;/)
  assert.equal(page.headers['referrer-policy'], 'strict-origin-when-cross-origin', 'YouTube plays only for pages that say where they are')
  const linked = [...page.text.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(m => m[1]), mapped = Object.values(JSON.parse(page.text.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports)
  for (const path of [...linked, ...mapped, '/lib/next.woff2', '/lib/mono.woff2', '/forest/LICENSE']) assert.equal((await raw('GET', path)).status, 200, path)
  for (const path of ['/../package.json', '/..%2fpackage.json', '/app/../../data/cosmo.db', '/lib/../package.json', '/lib/constructor', '/data/cosmo.db', '/server/api.mjs', '//etc/passwd', '/app/']) assert.ok((await raw('GET', path)).status >= 400, path)
  const { headers } = await raw('GET', '/app/main.js')
  assert.equal((await raw('GET', '/app/main.js', { 'if-none-match': headers.etag })).status, 304)
  assert.match((await raw('GET', '/forest/LICENSE')).headers['content-type'], /text\/plain/, 'opens instead of downloading')
})

test('an API key goes in and never comes out', async () => {
  const { send } = await serve(), youtubeKey = `AIzaSy${'TEST'.repeat(8)}0` // put together here, so that nobody takes it for a real one
  const { status, body } = await send('PATCH', '/settings', { youtubeKey })
  assert.deepEqual([status, body.youtubeKeySet, 'youtubeKey' in body], [200, true, false])
  for (const path of ['/settings', '/today', '/export']) assert.doesNotMatch(JSON.stringify((await send('GET', path)).body), /AIzaSy/, path)
})

test('everything exported comes back the same, revision days included', async () => {
  let copies = 0
  const one = await serve(), two = await serve({ copies: { before: () => { copies++ }, after() {} } }), topics = one.store.subjects()[0].topics
  const goal = one.store.addGoal({ kind: 'questions', title: 'PYQ', total: 300 })
  for (let day = 90; day > 0; day--) {
    const t = topics[day % topics.length]
    one.store.saveSession({ goal_id: goal.id, started_at: Date.now() - day * 86_400_000, focus_s: 3000, amount: 10, correct: day % 11, topic_id: t.id, rating: 3 + day % 8 })
    if (day < 3) one.store.addTodo({ kind: 'review', topic_id: t.id })
  }
  one.store.mark(one.store.today(), 'star', 'Mock test')
  await one.send('PATCH', '/settings', { targetMinutes: 300 }); await one.send('PATCH', '/forest/config', { environment: 'aurora' })
  await one.store.refit(true)
  const { body } = await one.send('GET', '/export')
  assert.equal((await two.send('POST', '/import', body)).status, 200)
  assert.equal(copies, 1, 'what was there is copied first')
  const seen = async ({ send }) => { const [day, subjects, stats, forest] = await Promise.all(['/today', '/subjects', '/stats', '/forest'].map(async p => (await send('GET', p)).body)); return { goals: [...day.scheduled.lectures, ...day.scheduled.books].map(g => [g.title, g.remaining, g.seconds, g.to]), list: day.list.map(t => t.topic.title), notes: day.scheduled.notes.map(t => [t.title, t.due]), target: day.target, topics: subjects.flatMap(s => s.topics.map(t => [t.title, t.due, t.recall?.toFixed(4)])), now: stats.now, trees: forest.trees.length, environment: forest.mood.environment } }
  assert.deepEqual(await seen(two), await seen(one))
})
