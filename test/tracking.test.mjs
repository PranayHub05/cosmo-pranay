// The four ways to study, as a student goes through them: a playlist or lecture, notes, a book, and PYQs. Every minute has to land with the right topic and
// the right one of its four times, once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer } from '../server/timer.mjs'
import { createPractice } from '../server/practice.mjs'
import { createMixed } from '../server/mixed.mjs'
import { stats } from '../server/stats.mjs'
import { agenda } from '../server/today.mjs'

const MIN = 60_000
const make = (from, n, topic) => Array.from({ length: n }, (_, i) => ({ id: from + i, topic, exam: 'GATE CSE', year: 2024, paper: '', number: `${i + 1}`, type: 'one', answer: 'B', level: 2, marks: 1, options: 'ABCD', solution: '' }))
const ALL = [...make(100, 40, 'Deadlock'), ...make(200, 40, 'Trees')], byId = new Map(ALL.map(q => [q.id, q]))
const bank = { size: ALL.length, years: [2024, 2024], papers: [ALL.slice(20, 60)], about: name => ALL.filter(q => q.topic === name), question: id => byId.get(id) ?? null, words: () => '', pictures: () => ({}), close() {} }

function open() {
  const c = { t: new Date(2026, 11, 28, 9).getTime() }, store = createStore(openDb(':memory:'), { clock: () => c.t }), timer = createTimer(store), practice = createPractice({ store, bank, timer }), mixed = createMixed({ store, practice, timer })
  const topic = name => store.topics().find(t => t.title === name), id = name => topic(name).id, pass = minutes => { c.t += minutes * MIN }, act = (a, input) => timer.act(a, input)
  /** The four times of a topic, in minutes. */
  const time = name => { const { lecture, book, notes, pyqs } = topic(name).time; return [lecture, book, notes, pyqs].map(s => Math.round(s / 6) / 10) }
  const solve = (q, minutes, answer = 'B') => { pass(minutes); return practice.attempt(q, { answer, seconds: minutes * 60 }) }
  /** A video plays for so long, and the player says every few seconds how far it is. */
  const watch = minutes => { const { state } = act('resume'), { item_id, at } = state.video; for (let s = 0; s < minutes * 60; s += 10) { c.t += 10_000; act('watch', { item_id, from: at + s, to: at + s + 10 }) } }
  const sessions = () => store.sessions({ from: '2026-12-01', to: '2027-12-31' })
  /** Whatever was done: the times of all topics, and what belongs to none, are the hours studied. */
  const adds = why => {
    const all = sessions().filter(s => s.kind !== 'other').reduce((n, s) => n + s.focus_s, 0), topics = store.topics(), of = t => t.time.lecture + t.time.book + t.time.notes + t.time.pyqs, none = store.pieces().filter(p => p.topic == null).reduce((n, p) => n + p.seconds, 0)
    assert.equal(topics.reduce((n, t) => n + of(t), 0) + none, all, why); for (const t of topics) assert.equal(of(t), t.seconds, why)
    assert.equal(store.subjects().reduce((n, s) => n + s.seconds, 0) + store.pieces().filter(p => p.subject == null).reduce((n, p) => n + p.seconds, 0), all, why)
    assert.ok(store.pieces().every(p => p.seconds >= 0 && p.amount >= 0), why)
  }
  return { c, store, timer, practice, mixed, topic, id, pass, act, time, solve, watch, sessions, adds, subject: short => store.subjects().find(s => s.short === short) }
}
const VIDEOS = [['a', 1500], ['b', 3000]].map(([id, seconds]) => ({ id, title: id, seconds }))

test('a playlist: its time is the topic’s lecture time, and next time it goes on at the same second', () => {
  const { store, act, id, time, watch, pass, adds } = open(), list = store.addGoal({ kind: 'playlist', title: 'OS', items: VIDEOS }).id, [first, second] = store.goal(list).items.map(i => i.id)
  const pick = store.addTodo({ kind: 'study', goal_id: list }), sit = topic => { const { video } = act('start', { todo_id: pick.id, topic_id: id(topic) }).state; return [video.item_id, video.at] }
  assert.deepEqual(sit('Deadlock'), [first, 0]); watch(15); act('stop'); assert.deepEqual(time('Deadlock'), [15, 0, 0, 0]); pass(60)
  assert.deepEqual(sit('Deadlock'), [first, 900]); watch(10); act('stop'); pass(600)
  assert.deepEqual(sit('Trees'), [second, 0], 'the first video is over'); watch(5); act('stop')
  assert.deepEqual([time('Deadlock'), time('Trees'), store.goal(list).plan.done], [[25, 0, 0, 0], [5, 0, 0, 0], 1800]); adds()
})

test('a book: its time is the topic’s book time and not lecture time, and next time it goes on at the next page', () => {
  const { store, act, id, time, pass, adds, topic } = open(), book = store.addGoal({ kind: 'book', title: 'Galvin', total: 100 }).id, pick = store.addTodo({ kind: 'study', goal_id: book })
  act('start', { todo_id: pick.id, topic_id: id('Deadlock') }); pass(40); const { saved } = act('stop'); assert.equal(store.goal(book).plan.nextAt, 1); store.saveSession({ from_at: 1, to_at: 12 }, saved.id)
  assert.deepEqual([store.goal(book).plan.nextAt, store.goal(book).last_topic, time('Deadlock')], [13, id('Deadlock'), [0, 40, 0, 0]])
  act('start', { todo_id: pick.id, topic_id: id('Trees') }); pass(20); store.saveSession({ from_at: 13, to_at: 20 }, act('stop').saved.id)
  assert.deepEqual([store.goal(book).plan.nextAt, time('Deadlock'), time('Trees')], [21, [0, 40, 0, 0], [0, 20, 0, 0]]); assert.deepEqual([topic('Trees').startedDay, topic('Trees').lectureDay, topic('Trees').bookDay], ['2026-12-28', null, '2026-12-28']); adds()
})

test('notes: their time is counted, and how much came back says when they are next', () => {
  const days = [3, 5, 7, 10].map(rating => {
    const { store, act, id, time, pass, adds, topic } = open(); act('start', { todo_id: store.addTodo({ kind: 'review', topic_id: id('Deadlock') }).id }); pass(15); store.saveSession({ rating }, act('stop').saved.id)
    assert.deepEqual([time('Deadlock'), topic('Deadlock').lastRating], [[0, 0, 15, 0], rating]); adds(); return topic('Deadlock').left
  })
  assert.ok(days[0] === 1 && days[2] > days[1] && days[3] > days[2], `the more came back, the longer until next time: ${days}`)
})

test('PYQs one by one: each topic gets the time of its own questions', () => {
  const { solve, time, topic, adds, sessions } = open(); solve(100, 5); solve(101, 4, 'A'); solve(200, 6)
  assert.deepEqual([time('Deadlock'), time('Trees')], [[0, 0, 0, 9], [0, 0, 0, 6]]); assert.deepEqual([topic('Deadlock').solved, topic('Deadlock').correct, sessions().length], [2, 1, 2]); adds()
})

test('PYQs from the list: the clock’s time is the topic’s, but for a question of another one', () => {
  const { store, act, id, solve, time, topic, pass, adds, sessions } = open(), pick = store.addTodo({ kind: 'solve', topic_id: id('Deadlock') })
  act('start', { todo_id: pick.id }); solve(100, 10); solve(101, 5); pass(5); act('stop'); assert.deepEqual([time('Deadlock'), topic('Deadlock').solved], [[0, 0, 0, 20], 2])
  pass(60); act('start', { todo_id: pick.id }); solve(102, 10); solve(200, 7); pass(3); act('stop')
  assert.deepEqual([time('Deadlock'), time('Trees'), topic('Deadlock').solved, topic('Trees').solved], [[0, 0, 0, 33], [0, 0, 0, 7], 3, 1]); assert.equal(sessions().length, 2); adds()
  pass(60); act('start', { todo_id: pick.id }); pass(30); store.saveSession({ amount: 12, correct: 9 }, act('stop').saved.id); assert.deepEqual([time('Deadlock'), topic('Deadlock').solved, topic('Deadlock').correct], [[0, 0, 0, 63], 15, 12], 'questions from elsewhere, typed in'); adds()
})

test('the clock on mixed questions, as in “to solve again”: each topic gets the time and the results of its questions', () => {
  const { act, solve, time, topic, pass, adds, sessions, id, store } = open(); act('start', { kind: 'solve' }); solve(100, 10); solve(101, 5, 'A'); solve(200, 7); pass(8); act('finish')
  const now = () => [time('Deadlock'), time('Trees'), topic('Deadlock').solved, topic('Deadlock').correct, topic('Trees').solved]
  assert.deepEqual(now(), [[0, 0, 0, 15], [0, 0, 0, 7], 2, 1, 1]); assert.deepEqual([sessions().length, sessions()[0].focus_s, sessions()[0].topics, sessions()[0].shares.map(s => [s.title, s.seconds, s.amount])], [1, 1800, [], [['Deadlock', 900, 2], ['Trees', 420, 1]]]); adds('the eight minutes without a question are nobody’s')
  pass(1); solve(201, 2); assert.deepEqual([time('Trees'), sessions()[0].focus_s], [[0, 0, 0, 9], 1920], 'one more in the break'); adds()
  act('back'); solve(102, 6); pass(1); act('stop'); assert.deepEqual([now(), sessions().length], [[[0, 0, 0, 21], [0, 0, 0, 9], 3, 2, 2], 1]); adds()
  assert.equal(store.lastSolved(), null, 'what a block was about, and not one of its questions'); store.saveSession({ topic_id: id('Trees') }, sessions()[0].id); assert.deepEqual(time('Deadlock'), [0, 0, 0, 21], 'it can still be put down to a topic'); assert.equal(time('Trees')[3] + 21, sessions()[0].focus_s / 60); adds()
})

test('a mixed test: each topic gets the time of its questions, also of those left open', () => {
  const { store, mixed, time, topic, pass, adds, sessions, subject } = open(), { id } = mixed.begin({ subjects: [subject('OS').id, subject('PDS').id], count: 6, minutes: 60 }), { questions } = mixed.test(id), of = name => questions.filter(q => byId.get(q.id).topic === name)
  assert.ok(of('Deadlock').length > 1 && of('Trees').length > 1); const open1 = of('Trees')[0]
  questions.forEach((q, i) => { pass(i + 1); mixed.answer(id, { position: q.position, answer: q === open1 ? '' : 'B', seconds: (i + 1) * 60 }) }); pass(4); mixed.end(id)
  for (const name of ['Deadlock', 'Trees']) assert.deepEqual([time(name), topic(name).solved], [[0, 0, 0, of(name).reduce((n, q) => n + q.position, 0)], of(name).filter(q => q !== open1).length], name)
  assert.equal(sessions()[0].focus_s, 25 * 60); adds('four minutes were nobody’s')
  const s = stats(store, bank); assert.deepEqual(s.subjects.filter(x => x.hours).map(x => [x.short, Math.round(x.hours * 60)]), ['PDS', 'OS'].map(k => [k, time(k === 'OS' ? 'Deadlock' : 'Trees')[3]]).sort(([a], [b]) => s.subjects.findIndex(x => x.short === a) - s.subjects.findIndex(x => x.short === b))); assert.equal(Math.round(s.hours.practice * 60), 25)
})

test('a test ends the lecture that runs, is timed itself, and the lecture goes on where it was', () => {
  const { store, act, timer, mixed, watch, id, time, pass, adds, subject, sessions } = open(), list = store.addGoal({ kind: 'playlist', title: 'OS', items: VIDEOS }).id, pick = store.addTodo({ kind: 'study', goal_id: list })
  act('start', { todo_id: pick.id, topic_id: id('Trees') }); watch(12)
  const test = mixed.begin({ subjects: [subject('OS').id], count: 4, minutes: 30 }); assert.deepEqual([test.saved.focus_s, test.saved.topics[0].title, timer.current()], [720, 'Trees', null])
  assert.throws(() => act('start', { todo_id: pick.id, topic_id: id('Trees') }), e => e.status === 409 && /test is running/.test(e.message))
  mixed.test(test.id).questions.forEach(q => { pass(5); mixed.answer(test.id, { position: q.position, answer: 'B', seconds: 300 }) }); mixed.end(test.id)
  assert.deepEqual([time('Trees'), time('Deadlock')], [[12, 0, 0, 0], [0, 0, 0, 20]])
  assert.equal(act('start', { todo_id: pick.id, topic_id: id('Trees') }).state.video.at, 720); watch(3); act('stop'); assert.deepEqual(time('Trees'), [15, 0, 0, 0]); adds()
  act('start', { kind: 'review', topic_id: id('Trees') }); pass(10); act('finish'); mixed.begin({ subjects: [subject('OS').id], count: 4, minutes: 30 }); assert.equal(timer.current(), null, 'a break just ends'); assert.equal(sessions().filter(s => s.kind === 'review').length, 1)
})

test('practice while a test runs: the result counts, the time is the test’s', () => {
  const { mixed, solve, pass, subject, sessions, time, adds, topic } = open(), { id } = mixed.begin({ subjects: [subject('PDS').id], count: 4, minutes: 30 }), [q] = mixed.test(id).questions
  pass(8); mixed.answer(id, { position: q.position, answer: 'B', seconds: 480 }); solve(100, 2); pass(10); mixed.end(id); assert.deepEqual([time('Trees'), time('Deadlock'), topic('Deadlock').solved, sessions().reduce((n, s) => n + s.focus_s, 0) / 60], [[0, 0, 0, 8], [0, 0, 0, 0], 1, 20]); adds()
})

test('something else for a topic is in its history and in the log of the day, and in no sum', () => {
  const { store, act, id, pass, time, topic, adds, sessions } = open(), pick = store.addTodo({ kind: 'other', topic_id: id('Deadlock') }), before = store.topic(id('Deadlock')); assert.throws(() => store.addTodo({ kind: 'other' }), /Choose/)
  assert.equal(act('start', { todo_id: pick.id }).state.kind, 'other'); pass(45); store.saveSession({ kind: 'other', note: 'class test' }, act('stop').saved.id)
  assert.deepEqual([time('Deadlock'), topic('Deadlock').seconds, topic('Deadlock').startedDay, topic('Deadlock').status, topic('Deadlock').studiedDay], [[0, 0, 0, 0], 0, null, 'new', null])
  assert.deepEqual(store.topic(id('Deadlock')).history.map(h => [h.kind, h.seconds, h.note]), [['other', 2700, 'class test']]); assert.deepEqual([before.history.length, sessions().length, store.todos()[0].done, store.todos()[0].seconds], [0, 1, true, 2700])
  assert.deepEqual([stats(store, bank).hours.total, store.rows().sessions.length, agenda(store).done, store.lastTopic()], [0, 0, 0, null]); adds()
  store.saveSession({ kind: '', topic_id: id('Deadlock') }, sessions()[0].id); assert.deepEqual([time('Deadlock'), agenda(store).done, store.topic(id('Deadlock')).history.length], [[45, 0, 0, 0], 2700, 1], 'it was a lecture after all'); adds()
})

test('a lecture from outside YouTube is lecture time', () => {
  const { store, act, id, pass, time, adds } = open(); act('start', { todo_id: store.addTodo({ kind: 'study', topic_id: id('Trees') }).id }); pass(50); act('stop'); assert.deepEqual([time('Trees'), store.lastTopic()], [[50, 0, 0, 0], id('Trees')]); adds()
})

test('put right afterwards, everything still adds up', () => {
  const { store, act, solve, id, pass, time, topic, adds, sessions } = open(); act('start', { kind: 'solve' }); solve(100, 10); solve(200, 20); act('stop'); const s = sessions()[0].id
  store.saveSession({ focus_s: 900 }, s); assert.deepEqual([time('Deadlock'), time('Trees')], [[0, 0, 0, 5], [0, 0, 0, 10]], 'half the time: half for each'); adds()
  store.saveSession({ focus_s: 3600 }, s); assert.deepEqual([time('Deadlock'), time('Trees')], [[0, 0, 0, 10], [0, 0, 0, 20]]); adds()
  store.saveSession({ kind: 'review', topic_id: id('Trees'), rating: 7 }, s); assert.deepEqual([time('Deadlock'), time('Trees')], [[0, 0, 0, 0], [0, 0, 60, 0]], 'they were notes after all'); adds()
  store.saveSession({ kind: 'questions', topic_id: id('Trees'), rating: null }, s); assert.deepEqual([time('Deadlock'), time('Trees')], [[0, 0, 0, 10], [0, 0, 0, 50]]); adds()
  store.removeTopic(id('Trees')); assert.deepEqual([time('Deadlock'), store.pieces().find(p => p.topic == null).seconds], [[0, 0, 0, 10], 3000]); adds(); store.removeSession(s); assert.deepEqual([time('Deadlock'), topic('Deadlock').solved], [[0, 0, 0, 0], 0]); adds(); pass(1)
})

test('all of it in any order adds up after every step', () => {
  let shares = 0
  for (let seed = 1; seed <= 6; seed++) {
    const o = open(), { store, act, timer, mixed, practice, id, pass, watch, adds, subject, sessions } = o; let r = seed; const n = k => { r = (r + 0x6d2b79f5) | 0; let t = Math.imul(r ^ (r >>> 15), 1 | r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % k }, names = ['Deadlock', 'Trees'], done = []
    const list = store.addGoal({ kind: 'playlist', title: 'P', items: [{ id: 'x', title: 'x', seconds: 90_000 }] }).id, book = store.addGoal({ kind: 'book', title: 'B', total: 5000 }).id
    const about = [{ kind: 'study', goal_id: list }, { kind: 'study', goal_id: book }, { kind: 'study' }, { kind: 'review' }, { kind: 'solve' }, { kind: 'solve', topic_id: null }, { kind: 'other' }]
    const steps = {
      start: () => { const topic_id = id(names[n(2)]); act('start', { topic_id, ...about[n(7)] }) }, stop: () => act('stop'), finish: () => act('finish'), back: () => act('back'), pause: () => act('pause'), resume: () => act('resume'),
      watch: () => timer.current()?.video && watch(1 + n(5)), pass: () => pass(1 + n(20)), solve: () => { const m = 1 + n(9); pass(m); practice.attempt((n(2) ? 100 : 200) + n(40), { answer: 'AB'[n(2)], seconds: m * 60 }) },
      test: () => mixed.begin({ subjects: [subject('OS').id, subject('PDS').id], count: 3 + n(5), minutes: 10 + n(30) }), say: () => { const t = mixed.running(); if (t) { const q = mixed.test(t.id).questions[n(3)], m = 1 + n(4); pass(m); if (mixed.running()) mixed.answer(t.id, { position: q.position, answer: ['', 'A', 'B'][n(3)], seconds: (q.seconds ?? 0) + m * 60 }) } }, end: () => { const t = mixed.running(); if (t) mixed.end(t.id) },
      edit: () => { const l = sessions(), s = l[n(l.length || 1)]; if (s) store.saveSession(n(2) ? { focus_s: 60 * (1 + n(90)) } : { topic_id: id(names[n(2)]), rating: null }, s.id) }, remove: () => { const l = sessions(); if (l.length > 9) store.removeSession(l[n(l.length)].id) },
    }
    for (let i = 0; i < 250; i++) { const what = i % 3 ? Object.keys(steps)[n(14)] : timer.current()?.phase === 'focus' ? ['pass', 'watch', 'solve', 'stop'][n(4)] : mixed.running() ? 'end' : 'start'; done.push(what); try { steps[what]() } catch (e) { if (!e.status) throw e } // what a button would refuse
      adds(`${seed}: ${done.slice(-6).join(', ')}`) }
    const kinds = new Set(sessions().map(s => s.kind)); assert.ok(sessions().length > 8 && kinds.size >= 4, `${seed}: enough was tried, ${sessions().length} of ${[...kinds]}`); shares += store.pieces().filter(p => p.share).length
  }
  assert.ok(shares > 10, `${shares} topics had a share of a session`)
})
