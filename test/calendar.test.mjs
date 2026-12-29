import { test } from 'node:test'
import assert from 'node:assert/strict'
import { capacity, turns } from '../server/calendar.mjs'
import { createModel, describe as describeTopic } from '../server/memory.mjs'
import { DAY_MS, addDays, dayNumber, dayOf, daysBetween, isDay, isoOf, weekday } from '../server/days.mjs'

const EVERY = Array(7).fill(true), TODAY = '2026-12-28' // a Monday
const topic = (id, due, over = {}) => ({ id, due, learning: false, lastDay: '2026-12-01', left: id / 100, ...over }), recall = t => t.left
const plan = (topics, over) => Object.fromEntries(turns(topics, { today: TODAY, studyDays: EVERY, room: 2, recall, ...over }))

test('what a day holds follows your hours, not a fixed number', () => {
  const at = (hours, reviews = []) => capacity({ days: Array(8).fill(hours * 3600), reviews, target: 4 * 3600 }).room
  assert.deepEqual([2, 3.5, 6, 9].map(h => at(h)), [5, 5, 7, 11], 'half of a usual day, and never less than half of the four hours aimed for')
  assert.ok(at(3.5, Array(20).fill(10 * 60)) > at(3.5), 'quicker reviews: more of them fit')
  assert.equal(capacity({ days: [3600], reviews: [], target: 14_400 }).usual, 14_400, 'your target, until there are enough days')
  assert.equal(capacity({ days: [600, 700, 650, 600, 620], reviews: [], target: 900 }).room, 1, 'always at least one')
})

test('when reviews are all you still do, they don’t get fewer and fewer', () => {
  // 119 topics learned in ten weeks of four hours a day, then only what is listed, nine in ten remembered.
  let seed = 11; const chance = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const model = createModel(), start = new Date(2026, 11, 28, 12).getTime(), topics = Array.from({ length: 119 }, (_, id) => ({ id, events: [] })), spent = [], waits = []; let next = 0, least = Infinity
  for (let n = 0; n < 210; n++) {
    const today = addDays(TODAY, n), now = start + n * DAY_MS, learning = n < 70, { room } = capacity({ days: spent.slice(-14).filter(Boolean), reviews: Array(20).fill(1500), target: 14_400 })
    if (learning) for (let i = 0; i < 2; i++) topics[next++ % 119].events.push({ at: now, day: today, rating: null, fresh: true })
    const seen = topics.filter(t => t.events.length).map(t => ({ ...t, ...describeTopic(model, t.events, { now, today, retention: 0.9, cuts: { again: 3, hard: 5, good: 8 } }) }))
    const day = turns(seen.map(t => ({ ...t, learning: t.status === 'learning' })), { today, studyDays: EVERY, room, recall: (t, on) => (t.state ? model.recall(t.state, daysBetween(t.lastDay, on)) : 0) }), list = seen.filter(t => day.get(t.id) === today)
    if (!learning) { least = Math.min(least, room); waits.push(...seen.filter(t => t.due <= today && !list.includes(t)).map(t => daysBetween(t.due, today))) }
    for (const t of list) t.events.push({ at: now + 1, day: today, rating: chance() < 0.9 ? 8 : 2 })
    spent.push((learning ? 14_400 : 0) + list.length * 1500)
  }
  assert.equal(least, 5); assert.ok(Math.max(0, ...waits) <= 3, `the longest wait is ${Math.max(0, ...waits)} days`)
})

test('the most forgotten come first, and the rest moves on by itself', () => {
  const due = [topic(5, TODAY), topic(1, '2026-12-20'), topic(3, TODAY), topic(2, '2026-12-25'), topic(4, TODAY)]
  assert.deepEqual(plan(due), { 1: TODAY, 2: TODAY, 3: '2026-12-29', 4: '2026-12-29', 5: '2026-12-30' })
  assert.deepEqual(plan(due, { done: 1 }), { 1: TODAY, 2: '2026-12-29', 3: '2026-12-29', 4: '2026-12-30', 5: '2026-12-30' }, 'one was reviewed today already')
  assert.deepEqual(plan(due, { today: '2027-01-08' }), { 1: '2027-01-08', 2: '2027-01-08', 3: '2027-01-09', 4: '2027-01-09', 5: '2027-01-10' }, 'days missed: the same plan, later')
  assert.deepEqual(plan([topic(1, '2027-03-04')]), { 1: '2027-03-04' })
})

test('what was learned yesterday is never put off, and leaves room for the most forgotten; days off are left free', () => {
  const learned = [1, 2, 3].map(id => topic(id, TODAY, { learning: true })), noMonday = EVERY.with(1, false)
  assert.deepEqual(plan([...learned, topic(8, TODAY), topic(9, TODAY)]), { 1: TODAY, 2: TODAY, 3: TODAY, 8: TODAY, 9: '2026-12-29' })
  assert.deepEqual(plan([...learned, topic(9, '2027-01-04')], { studyDays: noMonday }), { 1: '2026-12-29', 2: '2026-12-29', 3: '2026-12-29', 9: '2027-01-05' })
})

test('close to the exam, spare room goes to what would be weakest on the day', () => {
  const late = [7, 8, 9].map(id => topic(id, '2027-06-01')), exam = '2027-01-20'
  assert.deepEqual(plan(late, { exam }), { 7: TODAY, 8: TODAY, 9: '2026-12-29' })
  assert.deepEqual(plan(late, { exam: '2027-05-01' })[7], addDays('2027-05-01', -45), 'not before the last stretch')
  assert.deepEqual(plan([topic(7, '2027-06-01', { lastDay: '2026-12-26' })], { exam }), { 7: '2027-01-02' }, 'nor so soon after a review')
})

test('a year with three breaks of ten days: the syllabus gets done, and most of it is there on exam day', () => {
  let seed = 7; const chance = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const model = createModel(), HOURS = 3.5, exam = addDays(TODAY, 405), start = new Date(2026, 11, 28, 12).getTime(), away = n => [60, 150, 260].some(a => n >= a && n < a + 10), studyDays = EVERY.with(0, false)
  const topics = [], { room, each } = capacity({ days: Array(10).fill(HOURS * 3600), reviews: [], target: 0 })
  let left = 0, covered = null, most = 0
  for (let n = 0; n < 405; n++) {
    const now = start + n * DAY_MS, today = dayOf(now)
    if (!studyDays[weekday(today)] || away(n)) continue
    const seen = topics.map(t => ({ ...t, ...describeTopic(model, t.events, { now, today, retention: 0.9 }) }))
    const day = turns(seen.map(t => ({ ...t, learning: t.status === 'learning' })), { today, studyDays, room, exam, recall: (t, on) => (t.state ? model.recall(t.state, daysBetween(t.lastDay, on)) : 0) })
    const now_ = seen.filter(t => day.get(t.id) === today)
    most = Math.max(most, now_.length)
    for (const { id } of now_) {
      const t = topics[id], real = t.real, held = chance() < model.recall(real.state, (now - real.at) / DAY_MS / t.speed), grade = held ? (x => (x < 0.15 ? 2 : x < 0.85 ? 3 : 4))(chance()) : 1
      t.real = { state: model.next(real.state, (now - real.at) / DAY_MS / t.speed, grade), at: now }; t.events.push({ at: now, day: today, rating: [2, 5, 7, 10][grade - 1], fresh: 0 })
    }
    left += HOURS * 3600 - now_.length * each
    for (; left >= 3 * 3600 && topics.length < 119; left -= 3 * 3600) { const x = chance(); topics.push({ id: topics.length, speed: 0.45 + chance() * 1.3, events: [{ at: now, day: today, rating: null, fresh: 1 }], real: { state: model.next(null, 0, x < 0.4 ? 1 : x < 0.75 ? 2 : 3), at: now } }) }
    if (topics.length === 119) { covered ??= today; left = 0 }
  }
  const known = topics.map(t => model.recall(t.real.state, (start + 405 * DAY_MS - t.real.at) / DAY_MS / t.speed)), mean = known.reduce((a, b) => a + b) / known.length
  assert.ok(covered && covered < '2027-09-15', `all of it once by ${covered}`)
  assert.ok(mean > 0.87, `recall on exam day: ${mean}`)
  assert.ok(known.filter(r => r < 0.8).length < 20, `${known.filter(r => r < 0.8).length} weak`)
  assert.ok(most <= room + 3, `at most ${most} reviews in a day`)
})

test('days are what the calendar says, however often and in whatever order they are asked for', () => {
  const numbers = Array.from({ length: 30_000 }, (_, i) => i * 7919 % 30_000 - 5_000) // 1956 to 2038, more than are kept
  for (const n of [...numbers, ...numbers.slice(0, 100)]) {
    const d = new Date(n * DAY_MS), iso = d.toISOString().slice(0, 10)
    assert.ok(isoOf(n) === iso && dayNumber(iso) === n && weekday(iso) === d.getUTCDay(), iso)
  }
  assert.deepEqual([addDays('2028-02-28', 1), addDays('2027-02-28', 1), daysBetween('2027-12-31', '2028-12-31')], ['2028-02-29', '2027-03-01', 366])
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(['2028-02-29', '2027-02-29', '2027-13-01', 'today', null].map(isDay), [true, false, false, false, false])
    assert.ok(Number.isNaN(dayNumber('today')) && Number.isNaN(weekday('today')))
    assert.throws(() => isoOf(NaN), RangeError)
  }
})
