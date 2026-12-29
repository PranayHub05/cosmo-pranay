import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planGoal, schedule, progress, history, estimate, studyDaysIn, finishAfter, forecast } from '../server/plan.mjs'
import { addDays } from '../server/days.mjs'

const today = '2026-12-27' // a Sunday
const every = Array(7).fill(true), noSunday = [false, true, true, true, true, true, true]
const goal = (over = {}) => ({ id: 1, kind: 'book', title: 'Galvin', total: 300, speed: 1, start_day: today, deadline: null, per_day: null, status: 'active', items: [], ...over })
const read = (day, from, to, minutes = 60) => ({ day, from_at: from, to_at: to, amount: to - from + 1, focus_s: minutes * 60 })
const videos = lengths => lengths.map((m, i) => ({ position: i + 1, title: `L${i + 1}`, seconds: m * 60 }))

test('a deadline spreads what is left over the study days up to it', () => {
  const g = goal({ deadline: addDays(today, 9) })
  assert.equal(planGoal(g, [], { today, studyDays: every }).quota, 30)
  assert.equal(studyDaysIn(today, addDays(today, 9), noSunday), 8)
  const off = planGoal(g, [], { today, studyDays: noSunday })
  assert.equal(off.off, true)
  assert.equal(off.quota, 0)
})

test("today's share does not shrink while you work through it", () => {
  const g = goal({ deadline: addDays(today, 9) })
  const p = planGoal(g, [read(today, 1, 20)], { today, studyDays: every })
  assert.deepEqual([p.quota, p.doneToday, p.leftToday, p.remaining, p.nextAt], [30, 20, 10, 280, 21])
  const next = planGoal(g, [read(today, 1, 20)], { today: addDays(today, 1), studyDays: every })
  assert.equal(next.quota, Math.ceil(280 / 9), 'the shortfall moves to the days after')
})

test('pages read twice are progress once', () => {
  const g = goal()
  const p = progress(g, [read(today, 1, 20), read(today, 11, 30), read(today, 51, 60)])
  assert.equal(p.done, 40)
  assert.deepEqual(p.covered, [[1, 30], [51, 60]])
  assert.equal(p.nextAt, 31)
})

test('the finish date follows your real rate, not the plan', () => {
  const start = addDays(today, -10)
  const g = goal({ start_day: start, deadline: addDays(today, 5) })
  const slow = Array.from({ length: 10 }, (_, i) => read(addDays(start, i), i * 10 + 1, i * 10 + 10))
  const p = planGoal(g, slow, { today, studyDays: every })
  assert.equal(p.rate, 10)
  assert.equal(p.finish, addDays(today, 19), '200 pages at 10 a day, today included')
  assert.equal(p.behind, 14)
  const stalled = planGoal(goal({ start_day: addDays(today, -40) }), [read(addDays(today, -40), 1, 10)], { today, studyDays: every })
  assert.deepEqual([stalled.finish, stalled.finishFrom], [null, 'stalled'])
})

test('with a few weeks behind it, the finish is a range', () => {
  const weeks = [10, 14, 6, 12, 8, 10, 13, 7], f = forecast(weeks, 60), steady = forecast([10, 10, 10], 20)
  assert.equal(f.likely, 42); assert.ok(f.early < 42 && f.late > 42 && f.late - 42 > 42 - f.early, 'late can be later than early is earlier')
  assert.deepEqual([steady.early, steady.likely, steady.late].map(Math.round), [14, 14, 14]); assert.equal(forecast([0, 0, 0], 5), null)
  const start = addDays(today, -28), log = Array.from({ length: 28 }, (_, i) => read(addDays(start, i), i * 5 + 1, i * 5 + (i % 7 < 3 ? 6 : 4))), p = planGoal(goal({ start_day: start, deadline: addDays(today, 40) }), log, { today, studyDays: every })
  assert.equal(p.finishFrom, 'weeks'); assert.ok(p.finishEarly <= p.finish && p.finish <= p.finishLate, JSON.stringify([p.finishEarly, p.finish, p.finishLate])); assert.equal(Math.round(p.weekly), 34)
})

test('a playlist counts hours and nothing else', () => {
  const g = goal({ kind: 'playlist', total: 10 * 3600, items: videos([300, 300]), done_before: 3600, deadline: addDays(today, 4) }), log = [{ day: today, focus_s: 3600, amount: 3600 }, { day: today, focus_s: 3600, amount: 5400 }]
  assert.deepEqual(progress(g, log), { done: 12600, covered: [], nextAt: null }, 'an hour before, an hour, and one played at 1.5')
  const days = schedule(g, planGoal(g, [], { today, studyDays: every }), { today, studyDays: every })
  assert.deepEqual([days.length, days.reduce((n, d) => n + d.amount, 0), days[0].from], [5, 9 * 3600, undefined])
})

test('book pages are scheduled with their chapters', () => {
  const g = goal({ total: 100, per_day: 40, items: [{ position: 1, title: 'Processes', page_from: 1, page_to: 60 }, { position: 2, title: 'Threads', page_from: 61, page_to: 100 }] })
  const days = schedule(g, planGoal(g, [], { today, studyDays: every }), { today, studyDays: every })
  assert.deepEqual(days.map(d => [d.day, d.from, d.to, d.titles.join('+')]), [
    [today, 1, 40, 'Processes'], [addDays(today, 1), 41, 80, 'Processes+Threads'], [addDays(today, 2), 81, 100, 'Threads']])
})

test('a set that is used now and then: a question every few days, not none on every day', () => {
  const days = (perWeek, total) => { const g = goal({ kind: 'questions', total }), plan = { ...planGoal(g, [], { today, studyDays: every }), rate: perWeek / 7 }; return schedule(g, plan, { today, studyDays: every }) }, sum = list => list.reduce((n, d) => n + d.amount, 0)
  const few = days(3, 60), some = days(10, 440); assert.deepEqual([few, some].map(l => [sum(l), l.some(d => d.amount < 1 || !Number.isInteger(d.amount))]), [[60, false], [440, false]])
  assert.deepEqual([few.length, few.slice(0, 3).map(d => d.day)], [60, [2, 4, 6].map(n => addDays(today, n))]); assert.equal(few.at(-1).day, addDays(today, 139), 'sixty at three a week take twenty weeks'); assert.equal(days(3, 482).length, 400)
  const book = goal({ total: 10 }), read = schedule(book, { ...planGoal(book, [], { today, studyDays: every }), rate: 0.5 }, { today, studyDays: every }); assert.deepEqual([read.length, read.at(-1).to, read.at(-1).day], [10, 10, addDays(today, 19)])
})

test('a new book gets an end date from the books before it', () => {
  const old = [goal({ id: 7, title: 'CLRS', total: 200, status: 'done', start_day: '2026-10-01', finished_day: '2026-10-20' }), goal({ id: 8, title: 'Morris Mano', total: 100, status: 'done', start_day: '2026-11-01', finished_day: '2026-11-10' })]
  const log = { 7: Array.from({ length: 20 }, (_, i) => read(addDays('2026-10-01', i), i * 10 + 1, i * 10 + 10, 60)), 8: Array.from({ length: 10 }, (_, i) => read(addDays('2026-11-01', i), i * 10 + 1, i * 10 + 10, 30)) }
  const past = history('book', old, id => log[id], today)
  assert.equal(past.amount, 300)
  assert.equal(past.pace, 12, '300 pages in 25 hours')
  assert.equal(past.perDay, 10)
  const e = estimate({ kind: 'book', total: 240 }, { past, today, studyDays: every })
  assert.deepEqual([e.hours, e.from, e.finish, e.paceIsYours], [20, 'history', addDays(today, 23), true])
  assert.ok(e.finishEarly < e.finish && e.finish < e.finishLate)
  const chosen = estimate({ kind: 'book', total: 240, per_day: 24 }, { past, today, studyDays: every })
  assert.deepEqual([chosen.finish, chosen.minutesADay], [addDays(today, 9), 120])
})

test('with no history the estimate says it is an assumption', () => {
  const e = estimate({ kind: 'book', total: 150 }, { past: history('book', [], () => [], today), today, studyDays: every, minutesADay: 60 })
  assert.deepEqual([e.paceIsYours, e.from, e.basis, e.hours], [false, 'assumed', null, 10])
  assert.equal(e.finish, addDays(today, 9))
  const p = estimate({ kind: 'playlist', total: 36000, speed: 1.5, deadline: addDays(today, 9) }, { today, studyDays: every })
  assert.ok(Math.abs(p.hours - 6.667) < 0.001)
  assert.equal(p.finish, addDays(today, 9))
})

test('a goal without a plan ends as the earlier ones would have it, until it has days of its own', () => {
  const g = goal({ total: 100 })
  const at = more => planGoal(g, [], { today, studyDays: every, ...more })
  assert.deepEqual([at().finish, at().finishFrom], [null, 'none'], 'nothing to go by')
  assert.deepEqual([at({ usualDaily: 10 }).finish, at({ usualDaily: 10 }).finishFrom], [addDays(today, 9), 'history'])
  assert.equal(at({ usualDaily: 10 }).quota, 0, 'a guess asks nothing of you today')
  assert.equal(schedule(g, at({ usualDaily: 10 }), { today, studyDays: every }).reduce((n, d) => n + d.amount, 0), 100)
  assert.equal(planGoal(goal({ total: 100, per_day: 20 }), [], { today, studyDays: every, usualDaily: 10 }).finishFrom, 'plan')
})

test('the pace of earlier playlists is brought to the speed of the next one', () => {
  const goals = [goal({ id: 1, kind: 'playlist', speed: 1, status: 'done', finished_day: '2026-11-10' }), goal({ id: 2, kind: 'playlist', speed: 2, status: 'done', finished_day: '2026-11-20' })]
  const rows = { 1: [{ day: '2026-11-01', amount: 36000, focus_s: 36000 }], 2: [{ day: '2026-11-11', amount: 72000, focus_s: 36000 }] }
  const at = speed => history('playlist', goals, id => rows[id], today, speed)
  assert.deepEqual([at(1).pace, at(2).pace, at(1.5).pace], [3600, 7200, 5400], 'both played for as long as their videos last')
  assert.deepEqual(at(1).list.map(g => g.pace), [3600, 7200], 'the record itself keeps what happened')
  assert.equal(estimate({ kind: 'playlist', total: 54000, speed: 1.5, per_day: 5400 }, { past: at(1.5), today, studyDays: every }).hours, 10)
})

test('days off move the finish, and nothing loops forever', () => {
  assert.equal(finishAfter('2027-01-01', 30, 10, noSunday), '2027-01-04', 'Fri, Sat, then Monday')
  assert.equal(finishAfter(today, 1e9, 1, every), null)
  assert.ok(studyDaysIn(today, addDays(today, 6), Array(7).fill(false)) === 7, 'no study day ticked means every day')
})
