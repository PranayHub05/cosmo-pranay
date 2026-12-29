import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer } from '../server/timer.mjs'
import { createPractice, isRight, marksOf, openBank } from '../server/practice.mjs'
import { SYLLABUS } from '../server/syllabus.mjs'
import { createWeb } from '../server/api.mjs'

const MIN = 60_000, START = new Date(2026, 11, 27, 10).getTime(), dir = mkdtempSync(join(tmpdir(), 'cosmo-bank-')), file = join(dir, 'questions.db'), opened = []
{
  const db = new DatabaseSync(file)
  db.exec(`create table questions(id integer primary key, topic text, exam text, year integer, paper text, number text, type text, answer text, level integer, marks integer, options text, section text, words text, solution text);
    create table pictures(question integer, part text, width integer, height integer, png blob, primary key (question, part)) without rowid`)
  const add = db.prepare("insert into questions values (?, ?, 'GATE CSE', ?, '', ?, ?, ?, ?, ?, ?, '', 'words', 'https://gateoverflow.in/1')")
  add.run(1, 'Deadlock', 2020, '5', 'one', 'B', 1, 1, 'ABCD'); add.run(2, 'Deadlock', 2024, '6', 'many', 'A;C', 2, 2, 'ABCD'); add.run(3, 'Deadlock', 2010, '7', 'number', '10:12', 3, null, ''); add.run(4, 'Trees', 2022, '8', 'truth', 'True', 1, null, ''); add.run(5, 'Trees', 1991, '9', 'written', '', 2, null, ''); add.run(6, 'Trees', 2012, '10', 'void', '', 2, null, '')
  db.prepare('insert into pictures values (1, ?, 10, 20, ?)').run('q', Buffer.from('png')); db.close()
}
after(() => { opened.forEach(b => b.close()); rmSync(dir, { recursive: true, force: true }) })
function open() {
  const c = { t: START }, store = createStore(openDb(':memory:'), { clock: () => c.t }), timer = createTimer(store), bank = openBank(file); opened.push(bank)
  const practice = createPractice({ store, bank, timer }), id = name => store.topics().find(t => t.title === name).id, sessions = () => store.sessions({ from: '2026-12-01', to: '2026-12-31' })
  return { c, store, timer, practice, id, sessions, pass: minutes => { c.t += minutes * MIN }, solve: (q, answer, seconds = 60) => { c.t += seconds * 1000; return practice.attempt(q, { answer, seconds }) } }
}

test('an answer is right or it is not', () => {
  const ok = (type, answer, said) => isRight({ type, answer }, said)
  assert.deepEqual([ok('one', 'B', 'B'), ok('one', 'B', 'C'), ok('many', 'A;C', 'C;A'), ok('many', 'A;C', 'A'), ok('many', 'A;C', 'A;B;C'), ok('truth', 'True', 'True')], [true, false, true, false, false, true], 'part of several is not enough')
  assert.deepEqual(['10', '11.5', '12', '9.99', '12.1'].map(x => ok('number', '10:12', x)), [true, true, true, false, false])
  assert.deepEqual([ok('number', '5040', '5040'), ok('number', '5040', '5041'), ok('number', '-2', '-2.0'), ok('number', '819:820;205:205', '205'), ok('number', '12', 'x')], [true, false, true, true, false])
  assert.deepEqual([ok('number', '33.33', '33.3'), ok('number', '33.33', '33'), ok('number', '0.25', '0.2')], [true, false, false], 'a rounded key forgives rounding')
  assert.deepEqual([ok('number', '5', '5,0'), ok('number', '1000', '1,000'), ok('number', '0.125', '0,125'), ok('number', '50', '5,0'), ok('number', '5', '5.000000001'), ok('number', '5', '')], [true, true, true, false, false, false], 'a comma is read as it was meant, and a whole number is that number')
})

test('a try and its time are written together, or neither', () => {
  const { practice, solve, sessions, store } = open(), { prepare } = store.db
  solve(1, 'B'); store.db.prepare = function (sql) { if (/^insert into attempts/.test(sql)) throw new Error('the power went'); return prepare.call(this, sql) }
  assert.throws(() => solve(2, 'A;C'), /power/); store.db.prepare = prepare; assert.deepEqual(sessions().map(s => [s.amount, s.focus_s]), [[1, 60]]); assert.equal(practice.question(2).state, null)
})

test('what became of each question, and of its topic', () => {
  const { practice, solve, id, store } = open(), list = () => practice.topic(id('Deadlock')).questions.map(q => [q.id, q.state, q.tries])
  assert.deepEqual(list(), [[2, null, 0], [1, null, 0], [3, null, 0]], 'the newest first')
  assert.deepEqual(solve(1, 'C', 90), { correct: false, answer: 'B', solution: 'https://gateoverflow.in/1', seconds: 90 })
  solve(2, 'C;A'); solve(1, 'B', 30)
  assert.deepEqual(list(), [[2, 'solved', 1], [1, 'solved', 2], [3, null, 0]], 'the last try decides')
  assert.deepEqual((({ total, solved, failed, tries, correct, day }) => [total, solved, failed, tries, correct, day])(practice.overview().topics.find(t => t.title === 'Deadlock')), [3, 2, 0, 3, 2, '2026-12-27'])
  assert.deepEqual(practice.overview().topics.map(t => [t.title, t.total]), [['Trees', 2], ['Deadlock', 3]], 'topics without questions, and questions without a right option, are left out')
  const q = practice.question(1)
  assert.deepEqual([q.answer, q.solution, q.pictures.q.width, q.last.seconds, q.topic], [undefined, undefined, 10, 30, 'Deadlock'], 'the answer is not told beforehand')
  assert.deepEqual([practice.picture(1, 'q').length, practice.picture(1, 'A')], [3, null])
  store.editTopic(id('Deadlock'), { name: 'Deadlocks and such' })
  assert.equal(practice.topic(id('Deadlocks and such')).questions.length, 3, 'a topic keeps its questions under another name')
  for (const [a, b, why] of [[99, { answer: 'A', seconds: 1 }, /not in the bank/], [1, { answer: ' ', seconds: 1 }, /Choose an answer/], [1, { answer: 'A', seconds: -1 }, /not a time/], [6, { answer: 'A', seconds: 1 }, /not in the bank/]]) assert.throws(() => practice.attempt(a, b), why)
})

test('a written question is marked by whoever solved it', () => {
  const { practice, solve, id, sessions } = open()
  assert.deepEqual([5, 4].map(q => practice.question(q).solution), ['https://gateoverflow.in/1', undefined], 'only these come with their solution')
  for (const said of ['A', 'solved', 'True']) assert.throws(() => practice.attempt(5, { answer: said, seconds: 5 }), /solved or failed/)
  assert.deepEqual([solve(5, 'Failed', 300).correct, solve(5, 'Solved', 240).correct], [false, true])
  assert.deepEqual(practice.topic(id('Trees')).questions.map(q => [q.id, q.type, q.state, q.tries]), [[4, 'truth', null, 0], [5, 'written', 'solved', 2]])
  assert.deepEqual(sessions().map(s => [s.topics[0].title, s.focus_s, s.amount, s.correct]), [['Trees', 540, 2, 1]], 'and counts like any other')
})

test('a sitting of practice is a session on its topic', () => {
  const { store, solve, sessions, pass, id } = open(), rows = () => sessions().toReversed().map(s => [s.topics[0].title, s.kind, s.focus_s, s.amount, s.correct])
  solve(1, 'B', 60); pass(5); solve(2, 'A', 120); solve(4, 'True', 30); solve(3, '11', 40)
  assert.deepEqual(rows(), [['Deadlock', 'questions', 180, 2, 1], ['Trees', 'questions', 30, 1, 1], ['Deadlock', 'questions', 40, 1, 1]])
  pass(45); solve(1, 'B', 3 * 3600)
  assert.deepEqual(rows().at(-1), ['Deadlock', 'questions', 1800, 1, 1], 'after a while it is a new one, and a question left open is not study')
  const t = store.topic(id('Deadlock')); assert.deepEqual([t.solved, t.marked, t.correct, t.status], [4, 4, 3, 'new'])
  const pick = store.addTodo({ kind: 'solve', topic_id: id('Trees') }); pass(60); solve(4, 'False', 20)
  assert.deepEqual([store.todos().find(x => x.id === pick.id).done, store.todos()[0].seconds], [true, 20], 'what was picked for today is done')
})

test('while the clock runs on questions, the time is the clock’s and the results are its block’s', () => {
  const { store, timer, solve, sessions, pass, id, practice } = open()
  timer.act('start', { todo_id: store.addTodo({ kind: 'solve', topic_id: id('Deadlock') }).id })
  pass(10); solve(1, 'B', 300); solve(2, 'B', 120); solve(4, 'True', 60)
  assert.deepEqual(sessions().map(s => s.focus_s), [0, 0])
  pass(5); const { saved } = timer.act('stop')
  assert.deepEqual(sessions().map(s => [s.topics[0].title, s.focus_s, s.amount, s.correct]).sort(), [['Deadlock', 23 * 60, 3, 2]])
  assert.deepEqual(sessions()[0].shares.map(s => [s.title, s.seconds, s.amount, s.correct]), [['Trees', 60, 1, 1]], 'another topic has its part of it'); assert.deepEqual(['Deadlock', 'Trees'].map(n => store.topic(id(n)).time.pyqs), [22 * 60, 60])
  store.removeSession(saved.id)
  assert.equal(practice.question(1).state, 'solved', 'deleting the time leaves what was solved')
})

test('time counts once, whatever the clock does meanwhile', () => {
  const { timer, solve, sessions, pass, id } = open(), minutes = () => sessions().map(s => [s.topics[0].title, s.focus_s / 60, s.amount]).sort()
  timer.act('start', { kind: 'solve', topic_id: id('Deadlock') })
  pass(20); solve(1, 'B', 120); pass(3); timer.act('pause'); solve(2, 'A;C', 4 * 60 + 180)
  assert.deepEqual(minutes(), [['Deadlock', 0, 1], ['Deadlock', 7, 1]], 'solved in a pause: from the pause on, or all of it')
  timer.act('resume'); pass(10); timer.act('finish')
  assert.deepEqual(minutes(), [['Deadlock', 35, 1], ['Deadlock', 7, 1]])
})

test('a question opened in a block and answered in its break', () => {
  const { timer, solve, sessions, pass, id } = open(), minutes = () => sessions().map(s => [s.topics[0].title, s.focus_s / 60, s.amount]).sort()
  timer.act('start', { kind: 'solve', topic_id: id('Deadlock') })
  pass(20); solve(1, 'B', 60); pass(9); timer.act('finish'); solve(2, 'A;C', 120)
  assert.deepEqual(minutes(), [['Deadlock', 32, 2]], 'goes to the block, with the two minutes after its end')
  timer.act('back'); pass(8); solve(3, '11', 60); pass(1); timer.act('stop')
  assert.deepEqual(minutes(), [['Deadlock', 42, 3]], 'a block that goes on as if the break never began counts the break itself, once')
})

test('everything goes with an export', async () => {
  const one = open(); one.solve(1, 'C'); one.solve(2, 'A;C')
  const two = open(); await two.store.importAll(JSON.parse(JSON.stringify(one.store.exportAll())))
  assert.deepEqual(two.practice.topic(two.id('Deadlock')).questions.map(q => [q.id, q.state]), [[2, 'solved'], [1, 'failed'], [3, null]])
})

test('the page gets its questions and their pictures, but never an answer before it has given one', async () => {
  const { store, timer, practice, id } = open(), web = createWeb({ store, timer, practice, weather: {}, forest: {} }).listen(0, '127.0.0.1')
  await new Promise(done => web.once('listening', done))
  try {
    const at = `http://localhost:${web.address().port}`, get = async path => { const r = await fetch(at + path); return { status: r.status, type: r.headers.get('content-type'), text: await r.text() } }, topic = `/api/practice/topics/${id('Deadlock')}`
    for (const path of ['/api/practice', topic, '/api/practice/questions/2']) { const { status, text } = await get(path); assert.equal(status, 200); assert.ok(!/"(answer|solution)"|A;C/.test(text), `${path} tells too much`) }
    assert.deepEqual([(await get('/pyq/1-q.png')).type, (await get('/pyq/1-A.png')).status, (await get('/pyq/1-Z.png')).status, (await get('/api/practice/questions/99')).status], ['image/png', 404, 404, 404])
    assert.equal(JSON.parse((await get(`/api/topics/${id('Deadlock')}`)).text).questions, 3)
    const r = await fetch(`${at}/api/practice/questions/2`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"answer":"A;C","seconds":5}' })
    assert.deepEqual((({ correct, answer }) => [correct, answer])(await r.json()), [true, 'A;C'])
  } finally { web.close() }
})

test('what the exam asks of a topic', () => {
  const { practice, id } = open(), bank = opened.at(-1)
  assert.deepEqual(bank.papers, [[{ topic: 'Deadlock', level: 1, marks: 1, of: '2020' }], [{ topic: 'Trees', level: 1, marks: 1, of: '2022' }], [{ topic: 'Deadlock', level: 2, marks: 2, of: '2024' }]], 'only of the papers that are alike')
  assert.deepEqual([practice.worth(id('Deadlock')), practice.worth(id('Arrays'))], [{ marks: 200 / 3, in: 2, of: 3 }, null])
  assert.deepEqual(['GA 05', 'GA 6', '25', '26', '7'].map(number => marksOf({ marks: null, number })), [1, 2, 1, 2, 1]); assert.equal(marksOf({ marks: 2, number: '3' }), 2)
})

test('a damaged bank is as good as none, and doesn’t stand in the way of a new one', () => {
  const damaged = join(dir, 'damaged.db'), { error } = console; let said = ''
  console.error = (...a) => { said += a.join(' ') }
  try { for (const bytes of ['nonsense', readFileSync(file).subarray(0, 6000)]) { writeFileSync(damaged, bytes); assert.equal(openBank(damaged), null); renameSync(damaged, `${damaged}.moved`) } } finally { console.error = error }
  assert.match(said, /can't be read/)
})

test('without a bank there is simply nothing to practise', () => {
  assert.equal(openBank(join(dir, 'none.db')), null)
  const { size, topics } = createPractice({ store: createStore(openDb(':memory:')), bank: null }).overview()
  assert.deepEqual([size, topics], [0, []])
})

const REAL = new URL('../pyq/questions.db', import.meta.url)
/** Answers that stand on two lines in the books. */
const WRAPPED = { 1953: '11.85:11.95', 39691: '33.0:34.0', 204089: '0.0230:0.0232', 357398: '17160:17160', 523032: '4.24:4.26' }
test('the bank made from the books is whole', { skip: !existsSync(REAL) && 'pyq/questions.db has not been made' }, () => {
  const db = new DatabaseSync(REAL, { readOnly: true }), known = new Set(SYLLABUS.flatMap(s => Object.values(s[3]).flat())), all = db.prepare('select * from questions').all(), parts = Map.groupBy(db.prepare('select question, part, width, height, substr(png, 2, 3) sign from pictures').all(), p => p.question), bad = []
  for (const q of all) {
    const has = (parts.get(q.id) ?? []).map(p => p.part).sort().join(''), want = has === 'whole' ? 'whole' : [...q.options, 'q'].sort().join('')
    if (!known.has(q.topic)) bad.push(`${q.id}: ${q.topic}?`)
    if (has !== want) bad.push(`${q.id}: pictures ${has}, options ${q.options}`)
    if (['one', 'many'].includes(q.type) && !q.answer.split(';').every(l => q.options.includes(l))) bad.push(`${q.id}: ${q.answer} is not in ${q.options}`)
    if (q.type === 'number' && !(/^-?[\d.]+(:-?[\d.]+)?(;-?[\d.]+(:-?[\d.]+)?)*$/.test(q.answer) && q.answer.split(/[:;]/).every(x => isRight(q, x)))) bad.push(`${q.id}: ${q.answer}`)
    if (!/^((GA )?\d[\w.()-]*)?$/.test(q.number)) bad.push(`${q.id}: number ${q.number}`)
    if (WRAPPED[q.id] && q.answer !== WRAPPED[q.id]) bad.push(`${q.id}: ${q.answer}, not ${WRAPPED[q.id]}`)
    if (!(q.year >= 1987 && q.level >= 1 && q.level <= 3 && /^https:\/\/gateoverflow\.in\/\d+/.test(q.solution))) bad.push(`${q.id}: ${q.year} ${q.level} ${q.solution}`)
  }
  assert.deepEqual(bad, []); assert.ok(all.length > 3000 && all.filter(q => ['written', 'void'].includes(q.type)).length < all.length / 8, 'most have an answer to check')
  assert.ok([...parts.values()].flat().every(p => p.width > 4 && p.height > 4 && Buffer.from(p.sign).toString() === 'PNG'))
  // Where the marks are printed, the number of the question tells the same; and every paper since 2014 is there, all but a few of its questions.
  const printed = all.filter(q => q.marks != null && q.exam === 'GATE CSE'); assert.ok(printed.length > 800 && printed.every(q => marksOf({ ...q, marks: null }) === q.marks))
  const real = openBank(new URL('../pyq/questions.db', import.meta.url)); assert.equal(real.papers.length, 23); assert.ok(real.papers.every(p => p.length >= 59 && p.length <= 65 && p.reduce((n, q) => n + q.marks, 0) >= 92 && p.reduce((n, q) => n + q.marks, 0) <= 100)); real.close()
  db.close()
})
