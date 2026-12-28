import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CUTS, GOOD, createModel, describe as describeTopic, preview, gradeOf, fit, curves, recalls, outlook } from '../server/memory.mjs'
import { DAY_MS, dayOf } from '../server/days.mjs'

const T0 = new Date(2026, 11, 1, 10).getTime()
const review = (d, rating) => ({ at: T0 + d * DAY_MS, day: dayOf(T0 + d * DAY_MS), rating, fresh: 0 }), learned = (d, rating = null) => ({ ...review(d, rating), fresh: 1 })
const opts = (d, more = {}) => ({ now: T0 + d * DAY_MS, today: dayOf(T0 + d * DAY_MS), retention: 0.9, ...more })
const model = createModel()

test('ratings out of ten map to the four FSRS grades, at adjustable points', () => {
  assert.deepEqual([1, 3, 4, 5, 6, 8, 9, 10].map(r => gradeOf(r)), [1, 1, 2, 2, 3, 3, 4, 4])
  assert.equal(gradeOf(5, { again: 5, hard: 6, good: 9 }), 1)
})

test('recall fades with time, and an easier recall waits longer', () => {
  const at = d => describeTopic(model, [review(0, 7)], opts(d)).recall
  assert.ok(at(0) > 0.99 && at(1) > at(5) && at(5) > at(30))
  const days = preview(model, [review(0, 7)], opts(5)).map(p => p.days)
  assert.equal(days.length, 10)
  for (let i = 1; i < 10; i++) assert.ok(days[i] >= days[i - 1], `rating ${i + 1} waits at least as long as ${i}`)
  assert.ok(days[0] >= 1 && days[9] > days[0])
})

test('status goes from fresh to soon to due to slipping', () => {
  const seen = []
  for (let d = 0; d < 40; d++) { const s = describeTopic(model, [review(0, 7)], opts(d)).status; if (seen.at(-1) !== s) seen.push(s) }
  assert.deepEqual(seen, ['fresh', 'soon', 'due', 'slipping'])
  assert.equal(describeTopic(model, [], opts(0)).status, 'new')
})

test('the due day is when recall reaches the target', () => {
  const t = describeTopic(model, [review(0, 7)], opts(0))
  const there = describeTopic(model, [review(0, 7)], opts(t.interval)).recall
  assert.ok(Math.abs(there - 0.9) < 0.01, `recall on the due day is ${there}`)
})

test('as with a card in Anki: new, learning until the next day, then in review', () => {
  const at = (events, d) => { const t = describeTopic(model, events, opts(d)); return [t.status, t.due && Math.round((new Date(t.due) - new Date(dayOf(T0))) / DAY_MS)] }
  assert.deepEqual(at([], 0), ['new', null])
  assert.deepEqual(at([review(0, null)], 0), ['new', null], 'only watched: nothing to review')
  assert.deepEqual(at([learned(0)], 0), ['learning', 1])
  assert.deepEqual(at([learned(0)], 4), ['learning', 1], 'still waiting for its first review')
  assert.deepEqual(at([learned(0, 9)], 0), ['learning', 1], 'explained well at once: tomorrow all the same')
  assert.deepEqual(at([learned(0), review(1, 7)], 1), ['fresh', 6])
  assert.deepEqual(at([learned(0), review(1, 7), review(6, 2)], 6), ['learning', 7], 'forgotten: again the next day')
  const more = describeTopic(model, [learned(0), review(1, 8), review(6, 8), learned(8)], opts(8))
  assert.deepEqual([more.status, more.due, more.reviews], ['learning', dayOf(T0 + 9 * DAY_MS), 2], 'something new of it: back the next day, its history kept')
  assert.equal(describeTopic(model, [learned(0), review(1, 7), learned(6)], opts(6)).due, dayOf(T0 + 7 * DAY_MS), 'due today, but gone on with today: tomorrow')
  assert.equal(recalls([learned(0), review(1, 7), learned(2)]).length, 1)
})

// A student who forgets `speed` times faster than average, revising at the default times.
function student(speed, topics, each, seed) {
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const truth = createModel({ scale: 1 / speed })
  return Array.from({ length: topics }, (_, c) => {
    const h = []; let real = null, plan = null, at = T0 + c * 0.7 * DAY_MS
    for (let i = 0; i < each; i++) {
      const gap = i ? Math.max(1, Math.round(model.interval(plan, 0.9))) : 0
      const wait = Math.min(gap, 30)
      at += wait * DAY_MS
      const rating = i && rnd() > truth.recall(real, wait) ? 2 : [5, 7, 7, 8, 9][Math.floor(rnd() * 5)]
      h.push({ at, rating }); const g = gradeOf(rating)
      real = truth.next(real, wait, g); plan = model.next(plan, wait, g)
    }
    return h
  })
}

test('a few revisions already show who forgets faster than average', async () => {
  const quick = await fit(student(4, 20, 3, 5)), usual = await fit(student(1, 20, 3, 5))
  assert.equal(quick.method, 'scale')
  assert.ok(quick.scale < 0.9 && quick.scale < usual.scale, `forgets fast: ${quick.scale}, average: ${usual.scale}`)
  assert.ok(quick.loss.after < quick.loss.before)
  const { average, yours } = curves(quick)
  assert.ok(yours[10] < average[10])
})

test('with enough revisions the FSRS optimizer adds what one number cannot say', async () => {
  const f = await fit(student(4, 90, 5, 11))
  assert.ok(f.n >= 300)
  assert.equal(f.method, 'full')
  assert.equal(f.scale, 0.819, 'pausing in between changes nothing')
  assert.ok(f.scale < 1, `forgetting faster shows in the scale: ${f.scale}`)
  assert.ok(f.loss.after < f.loss.before, `${f.loss.after} < ${f.loss.before}`)
  assert.equal(f.weights.length, 34)
})

test('the same revisions always give the same memory, and a few more hardly move it', async () => {
  const all = student(2, 60, 5, 3), days = f => createModel(f).interval(createModel(f).next(null, 0, GOOD), 0.9)
  const [one, two, less] = await Promise.all([fit(all), fit(all), fit(all.map((h, i) => (i < 5 ? h.slice(0, -1) : h)))])
  assert.deepEqual(one, two)
  assert.ok(Math.abs(Math.log(days(one) / days(less))) < 0.25, `${days(one)} and ${days(less)} days`)
})

test('a short fit is done before anything else gets its turn, a long one lets others through', async () => {
  const over = async histories => { let done = false; const f = fit(histories).then(f => { done = true; return f }); await new Promise(next => setImmediate(next)); return [done, (await f).method] }
  assert.deepEqual(await over(student(4, 8, 3, 5)), [true, 'scale'])
  assert.deepEqual(await over(student(4, 90, 5, 11)), [false, 'full'])
})

test('nothing rated twice: nothing to learn yet', async () => {
  const f = await fit([[{ at: T0, rating: 7 }], []])
  assert.deepEqual([f.method, f.scale, f.n], ['default', 1, 0])
})

test('someone who never forgets pushes the optimizer to its limits, and still gets a schedule', async () => {
  const day = 86_400_000, histories = Array.from({ length: 60 }, (_, t) => [0, 3, 12, 40, 120].map((d, i) => ({ at: (t + d) * day, day: '', rating: 9 })))
  const f = await fit(histories)
  assert.equal(f.method, 'full')
  assert.ok(createModel(f).interval(createModel(f).next(null, 0, 3), 0.9) > 0)
})

test('where a memory goes: as it fell until now, and from here if it is left alone', () => {
  const model = createModel(), at = d => T0 + d * DAY_MS, look = (events, d) => outlook(model, events, { now: at(d), cuts: DEFAULT_CUTS }), rounded = Math.round
  const events = [learned(0), review(1, 7), review(6, 8)], seen = look(events, 26), { recall } = describeTopic(model, events, { now: at(26), today: dayOf(at(26)), retention: 0.9, cuts: DEFAULT_CUTS })
  assert.equal(seen.recall, recall, 'the same as everywhere else'); assert.ok(!seen.guess)
  assert.deepEqual([seen.past.at(-1), seen.left[0]], Array(2).fill([0, rounded(recall * 1e4) / 1e4]), 'the two lines meet now')
  assert.deepEqual([seen.past[0][0], seen.left.at(-1)[0]], [-25, 11], 'from a little before the last review, which was 20 days ago, but not before the first one')
  assert.ok(seen.past.some(([d, r]) => d === -20 && r === 1) && seen.left.every(([, r], i) => !i || r <= seen.left[i - 1][1]), 'a review lifts it, and from here it only falls')
  const fresh = look([learned(0)], 1), more = look([learned(0), review(1, 9), learned(20)], 21)
  assert.deepEqual([fresh.guess, more.guess, fresh.past[0], more.past[0]], [true, true, [-1, 1], [-1, 1]], 'new notes are taken as learned well, whatever is known of the old ones')
  assert.equal(fresh.recall, more.recall)
})
