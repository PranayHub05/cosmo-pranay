import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { habits, consistency, usualStart } from '../server/habits.mjs'

const at = (d, h = 10, m = 0) => new Date(2026, 11, d, h, m).getTime()
const near = (a, b, e = 0.001) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`)

test('consistency is the share of hours already on the right day', () => {
  near(consistency([3600, 3600, 3600]), 1)
  near(consistency([36000, ...Array(9).fill(0)]), 0.1)
  near(consistency([2, 4]), 1 - 1 / 6)
  assert.equal(consistency([0, 0]), null)
})

test('the usual start goes round midnight', () => {
  const s = usualStart([at(1, 23, 50), at(3, 0, 10), at(4, 0, 0)])
  assert.deepEqual([s.minute % 1440, s.strays], [0, 10])
  assert.equal(usualStart([at(1)]), null)
})

test('a period adds up, and days before the record began are not days missed', () => {
  const store = createStore(openDb(':memory:'), { clock: () => at(27, 20) }), topic = store.subjects().find(s => s.name === 'Operating System').topics[0]
  const log = (d, h, minutes, over) => store.saveSession({ started_at: at(d, h), ended_at: at(d, h) + minutes * 60e3, focus_s: minutes * 60, ...over })
  log(24, 9, 90, { source: 'timer', lost_s: 600, distractions: 3 }); log(25, 9, 10); log(27, 10, 60); log(27, 18, 30); log(27, 19, 0.5, { topic_id: topic.id, kind: 'review', rating: 8 })
  const s = habits(store)
  assert.deepEqual([s.from, s.seconds, s.daysStudied, s.days, s.longest], ['2026-12-24', 190 * 60 + 30, 3, 4, 5400])
  near(s.regularity, 0.5); near(s.focusRate, 0.9); near(s.distractionsPerHour, 2) // only the timer knows what was lost
})

test('an empty record has no numbers to divide by', () => {
  const s = habits(createStore(openDb(':memory:'), { clock: () => at(27) }))
  assert.deepEqual([s.seconds, s.regularity, s.focusRate, s.consistency, s.start], [0, 0, null, null, null])
})

test('what follows on within half an hour is one sitting', () => {
  const store = createStore(openDb(':memory:'), { clock: () => at(27, 20) }), [a, b, d] = store.subjects()[2].topics
  const review = (t, h, m, minutes) => store.saveSession({ topic_id: t.id, kind: 'review', rating: 7, started_at: at(27, h, m), focus_s: minutes * 60 })
  review(a, 10, 0, 10); review(b, 10, 15, 10); review(d, 18, 0, 5); store.saveSession({ started_at: at(27, 12), focus_s: 3600 })
  assert.deepEqual((({ seconds, sittings, focusRate }) => [seconds, sittings, focusRate])(habits(store, { days: 7 })), [3600 + 1500, 3, null])
})
