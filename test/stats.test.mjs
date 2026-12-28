import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { shareOf, spreadOf, stats } from '../server/stats.mjs'

const DAY = 86_400_000, START = new Date(2026, 11, 1, 10).getTime(), NAMES = ['Deadlock', 'Trees', 'Arrays', 'Virtual memory']
/** Four papers that ask each of four topics as much: 25 marks for each. Every topic has 40 questions to solve, the even ones MCQs. */
const QUESTIONS = NAMES.flatMap((topic, i) => Array.from({ length: 40 }, (_, k) => ({ id: i * 100 + k, topic, type: k === 39 ? 'written' : k % 2 ? 'number' : 'one', level: 2 })))
const bank = { papers: Array.from({ length: 4 }, () => NAMES.map(topic => ({ topic, level: 2, marks: 1 }))), about: name => QUESTIONS.filter(q => q.topic === name), question: id => QUESTIONS.find(q => q.id === id) ?? null }
function open() {
  const c = { t: START }, store = createStore(openDb(':memory:'), { clock: () => c.t }), id = name => store.topics().find(t => t.title === name).id
  const put = store.db.prepare('insert into attempts(question, topic_id, session_id, at, day, seconds, answer, correct) values (?, ?, ?, ?, ?, ?, ?, ?)')
  const log = (name, minutes, over) => store.saveSession({ topic_id: id(name), started_at: c.t - minutes * 60e3, ended_at: c.t, focus_s: minutes * 60, source: 'timer', ...over })
  return {
    c, store, id, pass: days => { c.t += days * DAY }, look: options => stats(store, bank, options),
    learn: (name, hours, over) => log(name, hours * 60, { fresh: true, ...over }), review: (name, rating = 8) => log(name, 20, { kind: 'review', rating }),
    solve(name, from, results, seconds = 120) { const s = log(name, 30, { kind: 'questions', amount: results.length, correct: results.filter(Boolean).length }), first = NAMES.indexOf(name) * 100 + from; results.forEach((right, i) => put.run(first + i, id(name), s.id, c.t - (results.length - i) * 1000, store.today(), seconds, 'x', Number(right))) },
  }
}
const right = n => Array(n).fill(true), total = o => Object.values(o).reduce((a, b) => a + b, 0)

const near = (a, b, off = 5e-5) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`)

test('the range of a share, as published', () => {
  // Newcombe (1998), Two-sided confidence intervals for the single proportion, table I, method 3.
  for (const [right, n, low, high] of [[81, 263, 0.2553, 0.3662], [15, 148, 0.0624, 0.1605], [0, 20, 0, 0.1611], [1, 29, 0.0061, 0.1718]]) { const s = shareOf(right, n); near(s.share, right / n); near(s.low, low); near(s.high, high) }
  assert.deepEqual(shareOf(0, 0), { n: 0, share: null, low: null, high: null }); assert.equal(shareOf(5, 5).high, 1)
  assert.deepEqual([spreadOf([4, 1, 3, 2, 5]), spreadOf([])], [{ n: 5, median: 3, low: 2, high: 4 }, { n: 0, median: null, low: null, high: null }])
})

test('everyone gets the same list, whatever is in their record', () => {
  /** What it is made of, without the values. A line has as many points as the period has steps. */
  const shape = x => (Array.isArray(x) ? x.map(shape) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ['name', 'from', 'to', 'short'].includes(k) ? v : shape(v)])) : 0)
  const full = open(); full.learn('Deadlock', 3); full.pass(1); full.review('Deadlock'); full.pass(3); full.review('Deadlock', 1); full.solve('Trees', 0, [true, false, true], 500); full.solve('Deadlock', 0, right(30), 40)
  const empty = open(); empty.pass(4)
  for (const days of [30, 90, 365]) assert.deepEqual(shape(full.look({ days })), shape(empty.look({ days })), `${days} days`)
  assert.deepEqual(shape(full.look().pyqs.minutes.bins), shape(empty.look().pyqs.minutes.bins)); assert.deepEqual(empty.look().pyqs.kinds.map(g => [g.name, ...g.rows.map(r => r.name)]), [['Difficulty', 'Easy', 'Normal', 'Hard'], ['Type', 'MCQ', 'MSQ', 'Numerical'], ['Marks', '1 mark', '2 marks']])
})

test('a period and its steps', () => {
  const { pass, learn, look } = open(); pass(100); learn('Deadlock', 1)
  const steps = days => { const { steps } = look({ days }); return [steps.length, steps[0].from, steps[0].to, steps.at(-1).from, steps.at(-1).to] }
  assert.deepEqual(steps(30), [30, '2027-02-10', '2027-02-10', '2027-03-11', '2027-03-11']); assert.deepEqual(steps(90), [13, '2026-12-12', '2026-12-17', '2027-03-05', '2027-03-11'], 'ninety days, the first week a day short'); assert.deepEqual(steps(365).slice(0, 3), [52, '2026-03-12', '2026-03-19'])
  assert.deepEqual(steps(0), [1, '2027-03-01', '2027-03-11', '2027-03-01', '2027-03-11']); pass(40); assert.deepEqual(look().steps.map(s => s.to), ['2027-03-31', '2027-04-20'], 'everything, from the month it began')
  assert.throws(() => look({ days: 31 }), /period/); assert.throws(() => look({ subject: 999 }), /subject/)
})

test('an empty record has a score of nothing, and without past papers there is none', () => {
  const s = open().look(); assert.deepEqual([s.score.value, s.score.of, s.score.parts.unstudied, s.score.solved, s.hours.total, s.hours.week], [0, 100, 100, 0, 0, 0])
  const none = stats(open().store, null); assert.deepEqual([none.score, none.notes.ripe, none.pyqs.n], [null, null, 0])
})

test('a topic goes from not studied to not tested to yours', () => {
  const { learn, review, solve, pass, look, store, id } = open(), parts = () => look().score.parts
  learn('Deadlock', 1.5); assert.ok(parts().unstudied > 80 && parts().unstudied < 90, 'half of the three hours a topic is taken to need')
  learn('Deadlock', 1.5); assert.equal(parts().unstudied, 75)
  pass(1); review('Deadlock'); const known = parts(); assert.deepEqual([known.unstudied, known.wrong], [75, 0]); assert.ok(known.untested > 15 && known.yours < 8, 'known, but nothing has shown how well')
  solve('Deadlock', 0, right(12)); const shown = parts(); assert.ok(shown.untested === 0 && shown.yours > known.yours + 5); assert.equal(total(shown), 100)
  const os = store.topic(id('Deadlock')).subject_id, one = look({ subject: os }).score; assert.deepEqual([one.of, one.rank, Math.floor(one.value)], [50, null, shown.yours], 'its subject has half of the marks here, and all of those that are yours'); near(total(one.parts), 50, 1e-9)
  pass(200); assert.ok(parts().forgotten > shown.forgotten && parts().yours < shown.yours, 'what is not reviewed is forgotten')
  store.editTopic(id('Deadlock'), { name: 'Deadlocks and such' }); assert.ok(parts().yours > 0, 'another name changes nothing')
})

test('only first tries at questions with an answer show anything', () => {
  const run = after => { const o = open(); o.learn('Trees', 3); o.pass(1); o.review('Trees'); o.solve('Trees', 0, [true, false, true, false, true, false]); o.pass(1); after(o); const s = o.look(); return [s.score.solved, s.pyqs.n, s.pyqs.share, total(s.pyqs.minutes.bins.map(b => b.right + b.wrong))] }
  assert.deepEqual(run(() => {}), [6, 6, 0.5, 6]); assert.deepEqual(run(o => o.solve('Trees', 0, right(6))), [6, 6, 0.5, 6], 'the same six again')
  assert.equal(run(o => o.solve('Trees', 39, right(1)))[0], 6, 'a written one, marked by yourself')
  const book = correct => o => o.store.saveSession({ topic_id: o.id('Trees'), kind: 'questions', started_at: o.c.t, focus_s: 1800, amount: 10, correct })
  assert.deepEqual(run(book(7)), [16, 16, 10 / 16, 6], 'questions from a book count too, though nobody knows how long each took'); assert.equal(run(book(undefined))[0], 6, 'unless nobody knows how they went')
})

test('every number adds up to the record, for all and for each subject', () => {
  const { learn, review, solve, pass, look, store } = open(); for (const [i, t] of NAMES.entries()) { learn(t, 1 + i); pass(1); review(t); pass(9); review(t, i ? 8 : 2); solve(t, 0, [true, i % 2 === 0, false], 60 + 100 * i) }
  const all = look(), each = all.subjects.filter(s => s.begun).map(s => [s, look({ subject: s.id })]), add = f => total(each.map(([, x]) => f(x)))
  assert.deepEqual([all.pyqs.n, all.notes.n, all.pyqs.n], [12, 4, total(all.pyqs.over.map(x => x.n))]); near(all.hours.total, 10 + 8 / 3 + 2, 1e-9)
  for (const f of [x => x.pyqs.n, x => x.notes.n, x => x.hours.total, x => x.hours.practice, x => x.notes.now.n, x => total(x.notes.ripe.line.at(-1)) - x.notes.ripe.line.at(-1).none]) near(add(f), f({ ...all, notes: { ...all.notes, ripe: { line: [all.notes.ripe.line.at(-1)] } } }), 1e-9)
  for (const [s, x] of each) { assert.deepEqual([s.right, s.hours], [(({ n, share, low, high }) => ({ n, share, low, high }))(x.pyqs), x.hours.total]); near(s.marks, x.score.of, 0.05) }
  near(total(all.subjects.map(s => s.share)), 1, 1e-9); near(total(all.subjects.map(s => s.marks)), 100, 1e-9)
  pass(60); const later = look({ days: 30 }); assert.deepEqual([later.pyqs.n, later.notes.n, later.hours.total, later.score.solved, later.notes.now.n], [0, 0, 0, 12, 4], 'a period leaves out what was before it, but not what you know today'); assert.equal(store.db.prepare('select count(*) n from attempts').get().n, 12)
})

test('maturity follows the waits between reviews, and being ready takes questions too', () => {
  const { learn, review, solve, pass, look } = open(), now = () => look().notes.ripe.line.at(-1), only = k => { const r = now(); assert.ok(Math.abs(r[k] - 25) < 1e-6 && Math.abs(r.none - 75) < 1e-6, `${k}: ${JSON.stringify(r)}`) }
  learn('Deadlock', 3); only('learned'); pass(1); review('Deadlock', 6); only('young')
  for (const days of [4, 12, 30, 60]) { pass(days); review('Deadlock', 9) }
  only('mature'); solve('Deadlock', 0, right(39)); only('ready')
  const { notes: { ripe }, score, steps } = look(); assert.deepEqual([ripe.line.length, score.line.length], [steps.length, steps.length]); assert.ok(ripe.line.every(p => Math.abs(total(p) - 100) < 1e-6) && score.line[0] < score.line.at(-1))
})

test('what was remembered at reviews, by month, timing and how settled it was', () => {
  const { learn, review, pass, look } = open()
  for (const t of NAMES) { learn(t, 1); review(t, 8) }
  pass(3); NAMES.forEach(t => review(t, 8)); pass(300); review(NAMES[0], 2); review(NAMES[1], 1); review(NAMES[2], 8)
  const { notes: n, steps, aim } = look(), rows = Object.fromEntries(n.kinds.flatMap(g => g.rows).map(r => [r.name, [r.n, r.share]]))
  assert.deepEqual([n.n, aim, rows['On time'], rows.Late[0], rows.Young[0] + rows.Mature[0]], [7, 0.9, [4, 1], 3, 7]); near(rows.Late[1], 1 / 3)
  assert.deepEqual(n.over.map((x, i) => [steps[i].from.slice(0, 7), x.n]).filter(x => x[1]), [['2026-12', 4], ['2027-09', 3]]); assert.equal(n.now.n, 4); assert.equal(total(n.now.bins.map(b => b.n)), 4)
})

test('a review a day after its date is not late', () => {
  const run = extra => { const { learn, review, pass, look, store, id } = open(); learn('Deadlock', 1); review('Deadlock', 5); const { interval } = store.topic(id('Deadlock')); assert.ok(interval < 5, String(interval)); pass(interval + extra); review('Deadlock', 8); return look().notes.kinds[0].rows.map(r => r.n) }
  assert.deepEqual([run(1), run(3)], [[1, 0], [0, 1]])
})

test('minutes a question fall into the same groups for everyone', () => {
  const { solve, look } = open(); solve('Deadlock', 0, right(20), 60); solve('Trees', 0, [...right(10), ...Array(10).fill(false)], 150); solve('Arrays', 0, Array(20).fill(false), 4000)
  const { minutes: m, kinds } = look().pyqs; assert.deepEqual([m.n, m.median, m.bins.length, m.bins.filter(b => b.right + b.wrong).map(b => [b.from, b.to, b.right, b.wrong])], [60, 2.5, 11, [[1, 2, 20, 0], [2, 3, 10, 10], [10, null, 0, 20]]])
  assert.deepEqual(kinds[1].rows.map(r => [r.name, r.n]), [['MCQ', 30], ['MSQ', 0], ['Numerical', 30]]); near(m.exam, 180 / 65)
})
