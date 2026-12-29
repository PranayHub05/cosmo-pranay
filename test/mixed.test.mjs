import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer } from '../server/timer.mjs'
import { createPractice } from '../server/practice.mjs'
import { createMixed } from '../server/mixed.mjs'

const MIN = 60_000, START = new Date(2026, 11, 28, 10).getTime()
/** 40 questions on Deadlock (OS), 40 on Trees (PDS), 6 on Sorting (Algo). B is right, every tenth is a number (5) and every ninth a written one. The papers ask twice as much about Deadlock as about Trees. */
const make = (from, n, topic) => Array.from({ length: n }, (_, i) => ({ id: from + i, topic, exam: 'GATE CSE', year: 2024, paper: '', number: `${i + 1}`, type: i % 10 === 9 ? 'number' : i % 9 === 8 ? 'written' : 'one', answer: i % 10 === 9 ? '5' : i % 9 === 8 ? '' : 'B', level: 2, marks: 2, options: i % 10 === 9 ? '' : 'ABCD', solution: 'https://solution.example' }))
const ALL = [...make(100, 40, 'Deadlock'), ...make(200, 40, 'Trees'), ...make(300, 6, 'Sorting')], byId = new Map(ALL.map(q => [q.id, q]))
const bank = { size: ALL.length, years: [2024, 2024], papers: [[...Array(20).fill({ topic: 'Deadlock' }), ...Array(10).fill({ topic: 'Trees' }), ...Array(2).fill({ topic: 'Sorting' })]], about: name => ALL.filter(q => q.topic === name), question: id => byId.get(id) ?? null, words: id => `words ${id}`, pictures: () => ({ q: { width: 10, height: 10 } }) }

function open(db = openDb(':memory:'), t = START) {
  const c = { t }, store = createStore(db, { clock: () => c.t }), timer = createTimer(store), practice = createPractice({ store, bank, timer }), mixed = createMixed({ store, practice, timer })
  const subject = short => store.subjects().find(s => s.short === short).id, OS = subject('OS'), PDS = subject('PDS'), ALGO = subject('Algo'), topics = id => mixed.test(id).questions.map(q => byId.get(q.id).topic)
  const say = (id, position, answer, seconds = 60) => mixed.answer(id, { position, answer, seconds }), right = q => byId.get(q.id).answer
  return { c, store, timer, practice, mixed, OS, PDS, ALGO, topics, say, right, sessions: () => store.sessions({ from: '2026-12-01', to: '2027-12-31' }), begin: (subjects = [OS, PDS], count = 12, minutes = 30) => mixed.begin({ subjects, count, minutes }).id }
}
const refuses = (work, why) => assert.throws(work, e => why.test(e.message), String(why))

test('only what was ticked, as many as asked for, each once, and about as the exam mixes it', () => {
  const { begin, topics, mixed, OS, ALGO } = open(), id = begin(), n = Object.groupBy(topics(id), t => t); assert.deepEqual([n.Deadlock.length, n.Trees.length, n.Sorting], [8, 4, undefined])
  assert.equal(new Set(mixed.test(id).questions.map(q => q.id)).size, 12); assert.ok(mixed.test(id).questions.every(q => q.type !== 'written')); mixed.end(id)
  const one = begin([ALGO], 20); assert.equal(topics(one).length, 6, 'no more than there are'); mixed.end(one)
  const os = begin([OS], 5); assert.deepEqual(topics(os), Array(5).fill('Deadlock'))
})

test('new questions come first, and the last days’ only when nothing else is left', () => {
  const { begin, mixed, OS, ALGO, practice, c } = open(), ids = id => mixed.test(id).questions.map(q => q.id)
  for (const id of [300, 301, 302]) practice.attempt(id, { answer: 'B', seconds: 30 }); assert.deepEqual(ids(begin([ALGO], 3)).toSorted(), [303, 304, 305]); mixed.end(mixed.running().id)
  c.t += 5 * MIN; const id = begin([ALGO], 6); assert.equal(ids(id).length, 6); assert.ok(OS)
})

test('nothing is given away before the end', () => {
  const { begin, mixed, say, right } = open(), id = begin(), q = mixed.test(id).questions
  say(id, 1, 'A'); say(id, 2, right(q[1])); const now = mixed.test(id)
  assert.deepEqual([now.over, now.right, now.questions[0].said, now.questions[1].said], [false, undefined, 'A', right(q[1])])
  for (const x of now.questions) assert.deepEqual(['answer', 'solution', 'state', 'year', 'number', 'topic'].filter(k => x[k] !== undefined), [], 'not even where a question is from'); assert.ok(!JSON.stringify(now).includes('solution.example'))
})

test('you may change your mind until the end, and then it counts', () => {
  const { c, begin, mixed, say, right, sessions, practice, store } = open(), id = begin([1, 2].length ? undefined : null, 12, 30), q = mixed.test(id).questions, wrong = x => (right(x) === 'B' ? 'C' : '7')
  say(id, 1, wrong(q[0])); say(id, 1, right(q[0]), 90); say(id, 2, wrong(q[1]), 200); say(id, 3, right(q[2]), 45); say(id, 4, 'A'); say(id, 4, '', 70); c.t += 20 * MIN; const over = mixed.end(id)
  assert.deepEqual([over.over, over.count, over.answered, over.right, over.took, over.questions.slice(0, 4).map(x => x.state), over.questions[1].answer, over.questions[0].solution], [true, 12, 3, 2, 1200, ['solved', 'failed', 'solved', 'open'], right(q[1]), 'https://solution.example'])
  assert.deepEqual(sessions().map(s => [s.kind, s.note, s.amount, s.correct, s.focus_s, s.topics.length]), [['questions', 'Mixed test', 3, 2, 1200, 0]], 'one entry in the log')
  assert.deepEqual(store.db.prepare('select question, correct, seconds from attempts order by id').all().map(r => [r.question, r.correct, r.seconds]), [[q[0].id, 1, 90], [q[1].id, 0, 200], [q[2].id, 1, 45]])
  c.t += 86_400_000; assert.deepEqual(practice.again().questions.map(x => x.id), [q[1].id], 'what was wrong comes back the next day')
  refuses(() => say(id, 1, 'A'), /time is up/); assert.deepEqual(mixed.end(id).right, 2, 'handing it in twice changes nothing'); assert.equal(sessions().length, 1)
})

test('it ends when the time is up, whether anybody looks or not', () => {
  const { c, begin, mixed, say, right, sessions } = open(), id = begin(undefined, 5, 10), q = mixed.test(id).questions; say(id, 1, right(q[0])); assert.deepEqual(mixed.running(), { id, ends: START + 10 * MIN })
  c.t = START + 10 * MIN + 1000; say(id, 2, right(q[1])); assert.ok(mixed.running(), 'an answer on its way still counts'); c.t += 5 * 3_600_000; refuses(() => say(id, 3, 'A'), /time is up/)
  assert.equal(mixed.running(), null); const t = mixed.test(id); assert.deepEqual([t.over, t.right, t.took], [true, 2, 600]); assert.deepEqual(sessions().map(s => [s.focus_s, s.ended_at]), [[600, START + 10 * MIN]], 'and lasted no longer than it was meant to')
})

test('closed and opened again, a test goes on where it was, with less time', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cosmo-')), file = join(dir, 'cosmo.db'); let db = openDb(file)
  try {
    const a = open(db), id = a.begin(undefined, 8, 30), first = a.mixed.test(id).questions.map(q => q.id); a.say(id, 3, 'C', 33); db.close()
    db = openDb(file); const b = open(db, START + 12 * MIN), t = b.mixed.test(id); assert.deepEqual([t.over, t.questions.map(q => q.id), t.questions[2].said, t.questions[2].seconds, (t.ends - t.now) / MIN], [false, first, 'C', 33, 18]); db.close()
    db = openDb(file); const d = open(db, START + 9 * 3_600_000); assert.deepEqual([d.mixed.running(), d.mixed.test(id).took, d.sessions().length], [null, 1800, 1], 'and is over if you stayed away')
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }) }
})

test('given up at once, it was no test; and one runs at a time', () => {
  const { c, begin, mixed, sessions, PDS, OS, store } = open(), id = begin(); refuses(() => begin(), /running already/); c.t += 20_000; assert.deepEqual([mixed.end(id), sessions().length, mixed.overview().last], [null, 0, null]); refuses(() => mixed.test(id), /no longer exists/)
  const next = begin([PDS], 4, 15); c.t += 15 * MIN; mixed.end(next); assert.deepEqual([sessions().map(s => [s.focus_s, s.amount]), mixed.overview().last.count], [[[900, 0]], 4], 'without an answer it was still a quarter of an hour of study')
  assert.deepEqual(mixed.overview().chosen, { subjects: [PDS], count: 4, minutes: 15 }, 'what you chose is there the next time'); store.editSubject(PDS, { archived: true }); assert.ok(!mixed.overview().subjects.some(s => s.id === PDS)); assert.ok(OS)
})

test('a block that runs is written down when a test begins, and only one of them is timed', () => {
  const { c, timer, begin, mixed, say, right, sessions } = open(); timer.act('start', { kind: 'solve' }); const id = begin(undefined, 4, 20), q = mixed.test(id).questions; say(id, 1, right(q[0])); c.t += 10 * MIN; mixed.end(id)
  assert.equal(timer.current(), null, 'under a minute: a false start'); assert.deepEqual(sessions().map(s => [s.focus_s, s.amount]), [[600, 1]])
  timer.act('start', { kind: 'solve' }); c.t += 20 * MIN; const next = begin(undefined, 4, 20); c.t += 5 * MIN; mixed.end(next); assert.deepEqual(sessions().map(s => s.focus_s), [300, 1200, 600])
})

test('what isn’t possible is said', () => {
  const { mixed, OS, begin, say } = open(), go = over => () => mixed.begin({ subjects: [OS], count: 10, minutes: 30, ...over })
  for (const [over, why] of [[{ subjects: [] }, /Tick at least one/], [{ subjects: [9999] }, /Tick at least one/], [{ subjects: 'all' }, /Tick at least one/], [{ count: 0 }, /1 to 100 questions/], [{ count: 101 }, /1 to 100/], [{ count: 2.5 }, /1 to 100/], [{ minutes: 0 }, /1 to 300 minutes/], [{ minutes: 301 }, /1 to 300/]]) refuses(go(over), why)
  const id = begin(); refuses(() => say(id, 99, 'A'), /not in the test/); refuses(() => say(id, 1, 'A', -1), /not an answer/); refuses(() => say(id, 1, 'A'.repeat(101)), /not an answer/); refuses(() => say(id + 1, 1, 'A'), /no longer exists/)
})

test('the page gets a test, saves answers and hands it in', async () => {
  const { store, practice, mixed, OS } = open(), { createWeb } = await import('../server/api.mjs'), web = createWeb({ store, practice, mixed, timer: createTimer(store), forest: { colour: () => '#888888' }, weather: null }); store.minimum = () => 15
  await new Promise(r => web.listen(0, '127.0.0.1', r)); const at = `http://localhost:${web.address().port}/api`, send = async (method, path, body) => { const r = await fetch(at + path, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json() } }
  try {
    assert.deepEqual((await send('GET', '/practice/tests')).body.subjects.map(s => [s.short, s.total]), [['PDS', 36], ['Algo', 6], ['OS', 36]]); const { id } = (await send('POST', '/practice/tests', { subjects: [OS], count: 3, minutes: 10 })).body
    assert.deepEqual((await send('GET', '/today')).body.test, { id, ends: START + 10 * MIN }); assert.equal((await send('POST', `/practice/tests/${id}`, { position: 1, answer: 'B', seconds: 12 })).status, 200)
    const now = JSON.stringify((await send('GET', `/practice/tests/${id}`)).body); assert.ok(!/"(answer|solution|state)"/.test(now), 'nothing that says what is right'); assert.equal((await send('POST', `/practice/tests/${id}/end`, {})).body.over, true)
    assert.deepEqual([(await send('GET', '/today')).body.test, (await send('POST', `/practice/tests/${id}`, { position: 1, answer: 'A', seconds: 1 })).status], [null, 409])
  } finally { web.close(); web.closeAllConnections() }
})

test('practice right after a test counts for its topic, not for the test', () => {
  const { c, store, mixed, practice, begin, say, right, sessions, OS } = open(), id = begin([OS], 4), { questions } = mixed.test(id); c.t += 5 * MIN
  questions.forEach((q, i) => say(id, i + 1, right(q))); mixed.end(id)
  const others = ALL.filter(q => q.topic === 'Deadlock' && q.type === 'one' && !questions.some(x => x.id === q.id)).slice(0, 3); for (const q of others) { c.t += MIN; practice.attempt(q.id, { answer: 'B', seconds: 60 }) }
  assert.deepEqual(sessions().map(s => [s.note, s.amount, s.focus_s, s.topics[0]?.title]), [['', 3, 180, 'Deadlock'], ['Mixed test', 4, 300, undefined]]); assert.deepEqual((t => [t.solved, t.time.pyqs])(store.topics().find(t => t.title === 'Deadlock')), [3 + 4, 180 + 4 * 60], 'the four of the test, and these')
})

test('a test whose time ran out while the questions were missing waits for them', () => {
  const { c, mixed, practice, begin, say, right, sessions } = open(), id = begin(), { questions } = mixed.test(id); say(id, 1, right(questions[0])); say(id, 2, right(questions[1])); practice.use(null)
  refuses(() => mixed.end(id), /questions are missing/); c.t += 40 * MIN; assert.deepEqual([mixed.running(), sessions().length], [null, 0])
  practice.use({ ...bank, close() {} }); mixed.running(); assert.deepEqual(sessions().map(s => [s.amount, s.correct, s.focus_s]), [[2, 2, 1800]]); assert.equal(mixed.test(id).right, 2)
})

test('a question tried in Practice while the test ran keeps that result', () => {
  const { c, mixed, practice, begin, say, sessions } = open(), id = begin(), q = mixed.test(id).questions.findIndex(q => q.type === 'one'), about = mixed.test(id).questions[q]
  say(id, q + 1, 'A'); c.t += 5 * MIN; practice.attempt(about.id, { answer: 'B', seconds: 30 }); c.t += MIN; mixed.end(id); assert.equal(practice.question(about.id).state, 'solved'); assert.equal(sessions().length, 2)
})

test('a cancelled test leaves nothing behind, and its number is not used again', () => {
  const { c, store, mixed, begin, say, right, sessions } = open(), id = begin(), { questions } = mixed.test(id); questions.forEach((q, i) => say(id, i + 1, right(q))); c.t += 10 * MIN; mixed.cancel(id)
  assert.deepEqual([mixed.running(), sessions().length, ...['tests', 'test_questions', 'attempts'].map(t => store.db.prepare(`select count(*) n from ${t}`).get().n), mixed.overview().last], [null, 0, 0, 0, 0, null])
  refuses(() => mixed.cancel(id), /no longer exists/); refuses(() => say(id, 1, 'A'), /no longer exists/)
  const next = begin(); assert.ok(next > id); refuses(() => mixed.end(id), /no longer exists/); assert.equal(mixed.running().id, next, 'a window that still shows the old one can’t end the new one')
  say(next, 1, 'A'); c.t += 31 * MIN; refuses(() => mixed.cancel(next), /over already/); assert.equal(sessions().length, 1, 'its time was up: it counts')
})
