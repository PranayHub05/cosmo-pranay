import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer, elapsedOf, leftOf } from '../server/timer.mjs'

const MIN = 60_000, START = new Date(2026, 11, 27, 10).getTime()
function open(settings = {}) {
  const c = { t: START }, store = createStore(openDb(':memory:'), { clock: () => c.t }), timer = createTimer(store)
  store.saveSettings(settings)
  const pass = minutes => { c.t += minutes * MIN }, log = () => store.sessions({ from: '2026-12-01', to: '2026-12-31' })
  return { store, timer, c, pass, log, act: (a, input) => timer.act(a, input) }
}

test('a block of 90 minutes, a break of 5, and the time exactly as it ran out', () => {
  const { store, act, pass, log, timer, c } = open()
  const { id } = store.addGoal({ kind: 'hours', title: 'Aptitude', total: 36000, subject_id: store.subjects()[10].id })
  const s = act('start', { goal_id: id }).state
  assert.deepEqual([s.phase, leftOf(s, c.t) / MIN, s.kind, s.round], ['focus', 90, 'study', 1])
  pass(91.5) // a tab in the background was late to notice
  const { state, saved } = act('finish', { id: s.id, atZero: true })
  assert.deepEqual([log()[0].focus_s, log()[0].lost_s, log()[0].source, log()[0].goal_id, log()[0].subject_id], [5400, 0, 'timer', id, store.subjects()[10].id])
  assert.deepEqual([state.phase, leftOf(state, c.t) / MIN, state.session_id], ['break', 3.5, saved.id])
  pass(3.5 + 4)
  const next = act('start').state
  assert.deepEqual([next.round, next.goal_id, next.lost / MIN], [2, id, 4], 'the same goal again, four minutes late')
  pass(30); act('stop')
  assert.deepEqual([log()[0].focus_s, log()[0].lost_s, timer.current()], [1800, 240, null])
})

test('pauses are lost time, unless they are so long that you left', () => {
  const { act, pass, log, c } = open()
  let s = act('start', { minutes: 60 }).state
  pass(10); act('pause'); pass(5); s = act('resume').state
  assert.deepEqual([elapsedOf(s, c.t) / MIN, leftOf(s, c.t) / MIN], [10, 50])
  pass(10); act('pause'); pass(45)
  const { state, saved } = act('resume')
  assert.ok(saved)
  assert.deepEqual([log()[0].focus_s, log()[0].lost_s], [1200, 300], 'the first part, without the 45 minutes')
  assert.deepEqual([leftOf(state, c.t) / MIN, state.round], [40, 1], 'the rest of the hour, afresh')
})

test('more time, less time, distractions, and finishing early', () => {
  const { act, pass, log, c } = open()
  act('start', { minutes: 50 })
  assert.equal(leftOf(act('adjust', { minutes: 10 }).state, c.t) / MIN, 60)
  pass(58)
  assert.equal(leftOf(act('adjust', { minutes: -5 }).state, c.t) / MIN, 1, 'never less than a minute')
  act('distraction', { note: 'pay the exam fee' }); act('distraction')
  act('set', { note: 'Deadlock, Banker’s algorithm' })
  pass(20); act('finish') // ran over, on purpose
  assert.deepEqual([log()[0].focus_s, log()[0].distractions, log()[0].note], [78 * 60, 2, 'Deadlock, Banker’s algorithm\n- pay the exam fee'])
})

test('a long break comes every so many blocks', () => {
  const { act, pass } = open({ longBreakEvery: 2 })
  const lengths = []
  for (let i = 0; i < 4; i++) { act('start'); pass(90); lengths.push(act('finish', { atZero: true }).state.length / MIN); pass(5) }
  assert.deepEqual(lengths, [5, 20, 5, 20])
})

test('"I am not done" takes the break back', () => {
  const { act, pass, log, c } = open()
  act('start'); pass(90)
  act('finish', { atZero: true }); pass(3)
  const s = act('back', { minutes: 10 }).state
  assert.deepEqual([elapsedOf(s, c.t) / MIN, leftOf(s, c.t) / MIN], [93, 10])
  pass(10); act('finish', { atZero: true })
  assert.deepEqual(log().map(l => l.focus_s), [103 * 60])
})

test('the block after a break goes on with the same topic, or after a rated review with the next pick', () => {
  const { store, act, pass } = open(), of = name => store.topics().find(t => t.title === name).id
  act('start', { kind: 'study', topic_id: of('Trees') }); pass(60)
  store.saveSession({ topic_id: of('Graphs') }, act('finish').saved.id)
  assert.equal(act('start').state.topic_id, of('Graphs'), 'as you put it right in the break')
  act('discard')

  const [review, next] = [{ kind: 'review', topic_id: of('Trees') }, { kind: 'solve', topic_id: of('Hashing') }].map(t => store.addTodo(t).id), rated = () => { pass(25); store.saveSession({ rating: 7 }, act('finish').saved.id) }
  act('start', { todo_id: review }); rated()
  assert.equal(act('start').state.todo_id, next, 'a rated review is done')
  pass(30); act('stop'); act('start', { todo_id: review }); rated()
  assert.throws(() => act('start'), /nothing else is left/)
})

test('what was written down in the break stays when the block goes on', () => {
  const { act, pass, log, store } = open()
  act('start'); pass(60); act('distraction', { note: 'phone' }); pass(30)
  const { id } = act('finish', { atZero: true }).saved
  store.saveSession({ note: '- phone\nBoyer-Moore again', topic_id: 1, rating: 6 }, id)
  pass(2); act('back'); pass(5); act('distraction', { note: 'doorbell' }); pass(5); act('finish', { atZero: true })
  assert.deepEqual(log().map(l => [l.id, l.focus_s / 60, l.distractions, l.note, l.topics[0].rating]), [[id, 102, 2, '- phone\nBoyer-Moore again\n- doorbell', 6]])

  act('back'); store.removeSession(id); pass(10); act('stop')
  assert.equal(log().length, 1, 'deleted meanwhile: written down anew')
})

test('the computer slept: asked, not assumed', () => {
  const { act, pass, log, timer, c } = open()
  const watched = minutes => { for (let i = 0; i < minutes; i += 2) { pass(2); act('seen') } }
  const gap = minutes => { act('start'); watched(20); pass(minutes); return act('seen').state.away }
  assert.deepEqual(gap(15), { from: START + 20 * MIN, to: START + 35 * MIN })
  assert.equal(elapsedOf(act('away', { studied: true }).state, c.t) / MIN, 35)
  act('discard'); assert.equal(log().length, 0)

  gap(15); assert.equal(elapsedOf(act('away').state, c.t) / MIN, 20, 'fifteen minutes lost')
  act('stop'); assert.deepEqual([log()[0].focus_s, log()[0].lost_s], [1200, 900])

  gap(200); act('away', { stop: true })
  assert.deepEqual([log()[0].focus_s, timer.current()], [1200, null])

  act('start'); watched(60); assert.equal(timer.current().away, undefined, 'a page that keeps looking is never asked')
})

test('a break nobody came back from ends the sitting', () => {
  const { act, pass, timer } = open()
  act('start'); pass(90); act('finish', { atZero: true }); pass(5 + 29)
  assert.equal(timer.current().phase, 'break')
  pass(1); assert.equal(timer.current(), null)
  assert.equal(act('start').state.round, 1)
})

test('a false start is not a session, and an old button does nothing', () => {
  const { act, pass, log } = open()
  const { id } = act('start').state
  pass(0.5); assert.equal(act('stop').short, true)
  assert.equal(log().length, 0)
  act('start'); pass(1)
  assert.throws(() => act('finish', { id }), /already ended/)
  assert.throws(() => act('start'), /already running/)
  assert.throws(() => act('constructor'), /Unknown/)
})

test('a pick from today’s list says what the block is about, and you say which topic a book or a lecture is on', () => {
  const { store, act, pass, log } = open(), os = store.subjects().find(s => s.short === 'OS'), named = n => os.topics.find(t => t.title === n).id
  const book = store.addGoal({ kind: 'book', title: 'Galvin', total: 780, subject_id: os.id }).id, pick = store.addTodo({ kind: 'study', goal_id: book })
  assert.equal(act('start', { todo_id: pick.id }).state.topic_id, null, 'nothing is guessed'); act('discard')
  assert.deepEqual((({ kind, goal_id, topic_id, todo_id }) => [kind, goal_id, topic_id, todo_id])(act('start', { todo_id: pick.id, topic_id: named('Deadlock') }).state), ['study', book, named('Deadlock'), pick.id])
  act('set', { topic_id: named('CPU scheduling') }); pass(90)
  act('finish', { atZero: true }); pass(5); act('start'); pass(30); act('stop')
  assert.deepEqual(log().map(s => [s.goal_id, s.topics[0].title, s.focus_s / 60]), [[book, 'CPU scheduling', 30], [book, 'CPU scheduling', 90]], 'the next block goes on with the same')
  assert.deepEqual(store.todos().map(t => [t.done, t.seconds / 60]), [[true, 120]])

  const review = store.addTodo({ kind: 'review', topic_id: named('Deadlock') }); assert.equal(act('start', { todo_id: review.id, topic_id: named('CPU scheduling') }).state.topic_id, named('Deadlock'), 'its topic is what was picked'); pass(20); act('stop')
  assert.deepEqual([log()[0].kind, log()[0].goal_id, log()[0].topics[0].fresh], ['review', null, false])
  const solve = act('start', { kind: 'solve', topic_id: named('Deadlock') }).state; assert.equal(solve.todo_id, null); pass(20); act('stop')
  assert.equal(log()[0].kind, 'questions')
  assert.throws(() => act('start', { todo_id: 999 }), /no longer on your list/)
  assert.throws(() => act('start', { todo_id: pick.id, topic_id: 9999 }), /no longer exists/)
})

test('a block is never about something that is gone', () => {
  const { store, act, timer } = open(), [t, other] = store.topics(), { id } = store.addGoal({ kind: 'hours', title: 'Lab', total: 7200 })
  act('start', { kind: 'study', topic_id: t.id, goal_id: id })
  store.removeTopic(other.id)
  assert.throws(() => act('set', { topic_id: other.id }), { message: 'That topic no longer exists.', status: 404 })
  assert.throws(() => act('set', { topic_id: String(t.id) }), { message: 'That topic no longer exists.', status: 404 })
  store.removeGoal(id)
  assert.throws(() => act('set', { note: 'x' }), { message: 'That goal no longer exists.', status: 404 })
  assert.deepEqual([timer.current().topic_id, act('set', { goal_id: null }).state.goal_id], [t.id, null])
})
