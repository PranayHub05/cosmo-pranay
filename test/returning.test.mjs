// PYQs come back like the notes: the wrong ones soon, the easy ones after months, and a day without them piles nothing up.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer } from '../server/timer.mjs'
import { createPractice } from '../server/practice.mjs'
import { agenda } from '../server/today.mjs'
import { addDays, daysBetween } from '../server/days.mjs'

const DAY = 86_400_000, START = new Date(2026, 11, 28, 18).getTime(), TODAY = '2026-12-28'
/** Questions 1 to 300, taking turns between two topics. Each is worth two marks, for which the exam gives 216 seconds, and B is right. */
const QUESTIONS = Array.from({ length: 300 }, (_, i) => ({ id: i + 1, topic: i % 2 ? 'Deadlock' : 'Trees', exam: 'GATE CSE', year: 2024, paper: '', number: '40', type: 'one', answer: 'B', level: 2, marks: 2, options: 'ABCD', solution: '' }))
const bank = { size: 300, years: [2024, 2024], papers: [], about: name => QUESTIONS.filter(q => q.topic === name), question: id => QUESTIONS[id - 1] ?? null, words: () => '', pictures: () => ({}) }
function open(settings = {}) {
  const c = { t: START }, store = createStore(openDb(':memory:'), { clock: () => c.t }), timer = createTimer(store), practice = createPractice({ store, bank, timer }); store.saveSettings(settings)
  const solve = (id, right = true, seconds = 60) => { c.t += 1000; practice.attempt(id, { answer: right ? 'B' : 'A', seconds }) }, today = () => practice.again().questions.map(q => q.id)
  return { c, store, timer, practice, solve, today, to: n => { c.t = START + n * DAY }, id: name => store.topics().find(t => t.title === name).id, back: id => practice.topic(id % 2 ? store.topics().find(t => t.title === 'Trees').id : store.topics().find(t => t.title === 'Deadlock').id).questions.find(q => q.id === id).back }
}

test('wrong comes back before slow, and slow before quick', () => {
  const { solve, back } = open(); solve(1, false); solve(2, true, 400); solve(3, true, 90)
  const [wrong, slow, quick] = [1, 2, 3].map(id => daysBetween(TODAY, back(id))); assert.equal(wrong, 1); assert.ok(slow >= 3 && slow <= 10, `${slow}`); assert.ok(quick >= 30 && quick <= 90, `${quick}`)
})

test('each time it is solved it stays away longer, and a wrong answer brings it back the next day', () => {
  const { solve, back, to } = open(), gaps = []; let day = 0; solve(1, false)
  for (let n = 0; n < 5; n++) { const gap = daysBetween(addDays(TODAY, day), back(1)); gaps.push(gap); day += gap; to(day); solve(1, true, 60) }
  assert.deepEqual(gaps.toSorted((a, b) => a - b), gaps); assert.deepEqual([gaps[0], gaps[1] <= 3, gaps[2] >= 4 && gaps[2] <= 14, gaps[4] > 100], [1, true, true, true], gaps.join())
  solve(1, false); assert.equal(daysBetween(addDays(TODAY, day), back(1)), 1)
})

test('skipping days piles nothing up: there is never more than one day’s worth', () => {
  const { solve, today, to } = open({ targetMinutes: 240 }); for (let id = 1; id <= 100; id++) solve(id, false)
  assert.deepEqual(today(), [], 'not on the same day'); to(1); const worth = today().length; assert.equal(worth, 24, 'a fifth of four hours, at two minutes each')
  for (const day of [2, 3, 6, 30]) { to(day); assert.equal(today().length, worth, `after ${day} days`) }
  for (const id of today().slice(0, 10)) solve(id, true, 120); assert.equal(today().length, worth - 10, 'and what you do of it is done')
  to(31); assert.equal(today().length, worth)
})

test('those that don’t fit move on a day, one day’s worth after the other', () => {
  const { solve, to, practice, id } = open({ targetMinutes: 240 }); for (let id = 1; id <= 60; id++) solve(id, false); to(1)
  const days = Object.values(Object.groupBy([...practice.topic(id('Trees')).questions, ...practice.topic(id('Deadlock')).questions].filter(q => q.state), q => q.back)).map(l => l.length); assert.deepEqual(days, [24, 24, 12])
})

test('the wrong ones come first', () => {
  const { solve, today, to, practice } = open({ targetMinutes: 60 }); for (let id = 1; id <= 20; id++) solve(id, true, 500); to(20); for (let id = 21; id <= 24; id++) solve(id, false); to(21)
  assert.deepEqual([today().length, today().slice(0, 4).toSorted(), practice.again().wrong], [6, [21, 22, 23, 24], 4])
})

test('one that is wrong again waits until tomorrow, and a new one is no repeat', () => {
  const { solve, today, to } = open(); solve(1, false); solve(2, false); to(1); assert.deepEqual(today().toSorted(), [1, 2]); solve(1, false); solve(50); assert.deepEqual(today(), [2]); to(2); assert.deepEqual(today().toSorted(), [1, 2])
})

test('they keep to the days you study', () => {
  const { solve, to, today, back } = open({ studyDays: [false, true, true, true, true, true, false] }); to(4); solve(1, false); to(5); assert.deepEqual([today(), back(1)], [[], '2027-01-04'], 'Friday’s come on Monday')
})

test('Today says how many there are, and leaves them their time', () => {
  const { store, practice, solve, to } = open({ targetMinutes: 240 }); for (let id = 1; id <= 30; id++) solve(id, id > 5)
  assert.deepEqual(agenda(store, practice.again()).scheduled.again, { count: 0, wrong: 0, seconds: 0 }); to(1); assert.deepEqual(agenda(store, practice.again()).scheduled.again, { count: 5, wrong: 5, seconds: 600 })
  assert.equal(agenda(store).scheduled.again, null, 'without questions there is nothing to say')
})

test('a block on mixed questions is one block, whatever they are about', () => {
  const { store, timer, practice, solve, to, c } = open(); solve(1, false); solve(2, false); to(1); const before = store.sessions({ from: TODAY, to: '2027-01-31' }).length
  timer.act('start', { kind: 'solve' }); solve(1); solve(2, false); c.t += 10 * 60_000; timer.act('stop')
  const all = store.sessions({ from: TODAY, to: '2027-01-31' }), [s] = all; assert.deepEqual([all.length - before, s.kind, s.amount, s.correct, s.topics.length, s.focus_s], [1, 'questions', 2, 1, 0, 602])
  assert.deepEqual(practice.overview().topics.map(t => [t.title, t.tries, t.correct]), [['Trees', 2, 1], ['Deadlock', 2, 0]], 'each try still counts for its topic')
})

test('data that is brought in counts at once', async () => {
  const here = open(), there = open(); here.solve(1, false); there.solve(2, false); assert.equal(here.back(1), '2026-12-29')
  await here.store.importAll(there.store.exportAll()); assert.deepEqual([here.back(1), here.back(2)], [null, '2026-12-29'])
})
