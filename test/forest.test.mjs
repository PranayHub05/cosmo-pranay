import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createForest } from '../server/forest/forest.mjs'
import { createWeather } from '../server/forest/weather.mjs'
import { addDays, dayOf } from '../server/days.mjs'

const NOON = new Date(2026, 8, 20, 12).getTime(), DAY = 86_400_000 // no season's scenery in September
/** Study `ago` days ago; `page()` is what the browser gets. */
function open(cfg = {}, now = NOON) {
  const c = { t: now }, db = openDb(':memory:'), store = createStore(db, { clock: () => c.t }), weather = createWeather(store, { fetch: () => { throw new Error('No tests on the network') } }), forest = createForest(store, weather)
  store.saveSettings({ examDay: '' })
  forest.save(cfg)
  const study = (ago, minutes = 60, more = {}) => store.saveSession({ started_at: c.t - ago * DAY - 3 * 3_600_000, focus_s: minutes * 60, ...more })
  return { c, store, forest, study, days: (from, to = 0, minutes) => { for (let d = from; d >= to; d--) study(d, minutes) }, page: (more = {}) => forest.page(more), iso: ago => addDays(dayOf(c.t, 0), -ago) }
}

test('every day of study grows one tree, however long; a few minutes do not', () => {
  const f = open()
  f.study(3); f.study(2, 10); f.study(1, 20); f.study(0, 200); f.study(0, 30)
  const { trees, stats } = f.page()
  assert.deepEqual(trees.map(t => [t.ago, t.date]), [[3, f.iso(3)], [1, f.iso(1)], [0, f.iso(0)]])
  assert.deepEqual([stats.trees, stats.planted_today, stats.today_cards], [3, true, 3.8])
  assert.deepEqual(trees.map(t => t.stage), [3, 1, 0].map(ago => (ago >= 3 ? 2 : ago ? 1 : 0)), 'a seedling today, a sapling yesterday')
})

test('time spent revising counts as study, and today’s tree is announced once', () => {
  const f = open(), topic = f.store.subjects()[0].topics[0]
  assert.equal(f.page().plantedToday, null)
  f.study(0, 16, { topic_id: topic.id, kind: 'review', rating: 7 })
  assert.equal(f.page({ trying: true }).plantedToday, null, 'not while trying out settings')
  assert.match(f.page().plantedToday, /first tree/)
  assert.equal(f.page().plantedToday, null)
  assert.equal(f.page().stats.trees, 1)
})

test('trees can also stand for new topics, or for a number of hours', () => {
  const f = open({ plantBy: 'new' }), [a, b] = f.store.subjects()[0].topics
  f.study(3, 60, { topic_id: a.id }); f.study(2, 60, { topic_id: a.id }); f.study(1, 60, { topic_id: b.id }); f.study(0)
  assert.deepEqual(f.page().trees.map(t => t.ago), [3, 1], 'the days something was studied for the first time')
  f.forest.save({ plantBy: 'every', plantEvery: 2, plantEveryUnit: 'hours' })
  assert.deepEqual(f.page().trees.map(t => [t.ago, t.from ?? t.ago]), [[2, 3], [0, 1]])
})

test('the streak passes over rest days and ends at a missed one; animals come with it', () => {
  const f = open()
  f.days(8, 0)
  let p = f.page()
  assert.deepEqual([p.stats.streak, p.stats.longest_streak], [9, 9])
  assert.ok(p.visitors.length >= 1, 'a week brings the first')

  const g = open()
  for (const d of [6, 5, 3, 1, 0]) g.study(d) // 20 September 2026 is a Sunday: the 16th and 18th are missing
  assert.equal(g.page().stats.streak, 2)
  g.store.saveSettings({ studyDays: [true, true, true, false, true, false, true] }) // no Wednesdays, no Fridays
  assert.equal(g.page().stats.streak, 5)
  assert.deepEqual(g.page().calendar.free.map(([d]) => d), [2, 4])

  const h = open({ streakWeek: 6, streakWeekSince: addDays(dayOf(NOON, 0), -30) })
  for (const d of [5, 4, 2, 1, 0]) h.study(d)
  assert.equal(h.page().stats.streak, 5, 'one day off a week was allowed')
})

test('a week away leaves a pond, and with Peaceful nothing else', () => {
  const f = open()
  f.days(30, 20); f.days(8, 0)
  const p = f.page()
  assert.equal(p.trees.length, 20)
  assert.deepEqual(p.trees.filter(t => t.gap).map(t => [t.ago, t.gap, t.gap_from, t.gap_to]), [[8, 11, f.iso(19), f.iso(9)]])
  assert.deepEqual([p.fire, p.strike, p.doom, p.stats.ponds], [null, null, null, 1])
})

test('the last sixty trees stand in the forest: each keeps its column and only ever moves back', () => {
  const f = open(), caption = p => p.i18n.strings['caption.n_trees'].other
  f.days(59, 0)
  let p = f.page()
  assert.deepEqual([p.trees.length, p.trees[0].cell, caption(p)], [60, undefined, '{n} trees'], 'up to sixty, the add-on’s own rows')

  const spots = trees => new Map(trees.map(t => [t.date, [t.cell % 12, Math.floor(trees.at(-1).cell / 12) - Math.floor(t.cell / 12)]]))
  let before = null
  for (let day = 1; day <= 26; day++) {
    f.c.t += DAY; f.study(0)
    p = f.page()
    assert.deepEqual([p.trees.length, p.trees.at(-1).ago, p.stats.trees], [60, 0, 60 + day])
    const now = spots(p.trees)
    if (before) for (const [date, [column, back]] of now) if (before.has(date)) {
      assert.equal(column, before.get(date)[0], 'the same column')
      assert.ok([0, 1].includes(back - before.get(date)[1]), 'where it was, or one row back')
    }
    before = now
  }
  assert.deepEqual([caption(p), p.merged], ['Last 60 of {n} trees', null])
  assert.deepEqual(p.trees.map(t => t.cell), p.trees.map((_, i) => 26 + i), 'one after the other, with nothing in between')
})

test('beyond sixty trees, a pond still has its place, with nothing growing in front of it', () => {
  const f = open()
  f.days(110, 40); f.days(30, 0)
  const { trees } = f.page(), cells = new Set(trees.map(t => t.cell)), { pond, gap } = trees.find(t => t.gap)
  assert.deepEqual([trees.length, cells.size, gap, pond.slots], [60, 60, 9, 2])
  assert.ok(pond.cell % 12 + pond.slots <= 12, 'side by side in one row')
  for (let i = 0; i < pond.slots; i++) for (const row of [0, 1, 2]) assert.ok(!cells.has(pond.cell + i + row * 12))
})

test('the page of a goal studied long ago shows the forest as it was then', () => {
  const f = open(), old = f.store.addGoal({ kind: 'hours', title: 'Long ago', total: 36_000 }).id, none = f.store.addGoal({ kind: 'hours', title: 'Not begun', total: 36_000 }).id
  f.days(150, 0)
  f.study(100, 60, { goal_id: old }); f.study(90, 60, { goal_id: old })
  const then = f.page({ goalId: old })
  assert.deepEqual([then.trees.length, then.trees.at(-1).ago, then.trees.filter(t => !t.dim).map(t => t.ago), then.litCount], [60, 90, [100, 90], 2])
  assert.equal(f.page({ goalId: none }).trees.at(-1).ago, 0, 'one never studied: as it is now')
  f.study(3, 60, { goal_id: old })
  assert.equal(f.page({ goalId: old }).trees.at(-1).ago, 0, 'taken up again: as it is now')
})

test('Wild: smoke warns, fire spreads, a week of study puts it out', () => {
  const f = open({ nature: 'wild' })
  f.days(20, 3)
  assert.ok(f.page().fire.smoke > 0, 'two days missed')
  f.c.t += DAY
  const { fire, trees } = f.page()
  assert.ok(fire.trees > 0 && trees.some(t => t.burn) && fire.left === 7)
  for (let i = 0; i < 7; i++) { f.study(0); f.c.t += DAY }
  f.c.t -= DAY
  assert.ok(f.page().fire.out && !f.page().trees.some(t => t.burn))
  assert.equal(f.page().trees.length, 25)
})

test('Merciless: the asteroid waits for the day to end, takes the trees, and gives them back when you switch', () => {
  const f = open({ nature: 'merciless' })
  f.page()
  f.days(12, 1)
  assert.deepEqual([f.page().doom.left, f.page().trees.length], [0, 12])
  f.c.t += DAY
  f.study(0)
  const { trees, strike } = f.page()
  assert.deepEqual([trees.length, strike.lost, strike.date], [1, 12, f.iso(1)])
  f.forest.message(`struck:${strike.seen}`)
  assert.equal(f.page().strike.fresh, false, 'it falls once')
  assert.equal(f.forest.message(`strike:${strike.seen}`).before.length, 12, 'and can be watched again')
  f.forest.save({ nature: 'peaceful' })
  assert.equal(f.page().trees.length, 13)
})

test('a goal lights up its own trees, or has a forest to itself, or grows none', () => {
  const f = open(), one = f.store.addGoal({ kind: 'hours', title: 'One', total: 50 * 3600 }).id, two = f.store.addGoal({ kind: 'hours', title: 'Two', total: 50 * 3600 }).id
  f.study(2, 60, { goal_id: one }); f.study(1, 60, { goal_id: two }); f.study(0, 60, { goal_id: two })
  let p = f.page({ goalId: two })
  assert.deepEqual([p.trees.map(t => t.dim), p.litCount, p.deckName], [[true, false, false], 2, 'Two'])
  assert.deepEqual(p.calendar.days, [1, 1], 'its heatmap holds its own days')
  f.forest.save({ goalForest: 'own' })
  assert.deepEqual(f.page({ goalId: one }).trees.map(t => t.ago), [2])
  f.store.editGoal(two, { in_forest: false })
  assert.deepEqual(f.page().trees.map(t => t.ago), [2])
  f.forest.save({ goalForest: 'off', goalHeatmap: false })
  assert.equal(f.page({ goalId: one }).off, true)
  assert.throws(() => f.page({ goalId: 99 }), /no longer exists/)
})

test('a goal without waiting reviews does not pass for having cleared the forest’s', () => {
  const f = open({ goalForest: 'own' }), id = f.store.addGoal({ kind: 'hours', title: 'Quiet', total: 9 * 3600 }).id, topics = f.store.subjects().flatMap(s => s.topics).slice(0, 15)
  for (const t of topics) f.study(200, 60, { topic_id: t.id, kind: 'review', rating: 7 })
  f.study(0, 60, { goal_id: id })
  f.page(); f.page({ goalId: id })
  assert.doesNotMatch(f.page().journal, /caught up/)
  for (const t of topics) f.study(0, 10, { topic_id: t.id, kind: 'review', rating: 8 })
  assert.match(f.page().journal, /You caught up on your reviews/)
})

test('the heatmap: study by day, revision ahead, and marked days', () => {
  const f = open(), topic = f.store.subjects()[0].topics[0]
  f.study(2, 90, { topic_id: topic.id, rating: 9, fresh: false, source: 'timer', lost_s: 600 }); f.study(0, 30)
  const { calendar: c } = f.page(), due = f.store.topic(topic.id).left
  assert.deepEqual([c.days, c.time, c.answerTime], [[1, 0, 1], [5400, 0, 1800], [10, null, null]], 'only the timer knows how much time was lost')
  assert.deepEqual([c.due.length, c.due.at(-1)], [due + 1, 1])
  f.forest.message('mark:2026-10-02:star:Mock test'); f.forest.message('shade:median'); f.forest.message('view:by_year')
  const { marks, view, shadeBy } = f.page().calendar
  assert.deepEqual([marks, view, shadeBy], [[{ day: '2026-10-02', icon: 'star', name: 'Mock test' }], 'by_year', 'median'])
  f.forest.message('unmark:2026-10-02')
  f.store.saveSettings({ examDay: '2027-02-06' })
  assert.deepEqual(f.page().calendar.marks.map(m => [m.day, m.icon]), [['2027-02-06', 'exam']])
  f.forest.message('unmark:2027-02-06')
  assert.deepEqual(f.page().calendar.marks, [], 'taken off the heatmap, still the exam')
  assert.throws(() => f.forest.message('rm:-rf'), /do not know/)
})

test('a start date hides what came before, unless its trees are kept', () => {
  const f = open()
  f.days(5)
  f.forest.save({ startOn: f.iso(2) })
  assert.equal(f.page().trees.length, 3)
  assert.equal(f.page().calendar.days.length, 6, 'the heatmap goes further back')
  f.forest.save({ keepEarlier: true })
  assert.equal(f.page().trees.length, 6)
})

test('settings: only what is possible; restoring keeps what is about your study', () => {
  const f = open()
  for (const bad of [{ plantMinimum: 0 }, { nature: 'cruel' }, { maxWidth: '800' }, { colours: 'ready:<b>' }, { nonsense: 1 }, { nature: 'wild', natureCustom: { fireFrom: 99 } }]) assert.throws(() => f.forest.save(bad), e => e.name === 'UserError' || /possible|no .* called/.test(e.message))
  f.forest.save({ environment: 'aurora', plantMinimum: 45, nature: 'wild', natureCustom: { fireFrom: 2, crows: true }, maxWidth: 1200 })
  assert.deepEqual(f.forest.config().natureCustom, { fireFrom: 2 }, 'only what differs from the level')
  f.forest.restoreDefaults()
  const c = f.forest.config()
  assert.deepEqual([c.environment, c.nature, c.natureCustom, c.maxWidth, c.plantMinimum], ['natural', 'peaceful', {}, 800, 45])
})

test('a season’s scenery comes and goes by itself, and leaves your own choice alone', () => {
  const f = open({ environment: 'aurora' }, new Date(2026, 11, 20, 12).getTime())
  f.study(0)
  const winter = f.page().mood.environment
  f.c.t = new Date(2027, 1, 20, 12).getTime()
  assert.equal(f.page().mood.environment, 'aurora')
  assert.ok(['aurora', 'frozen_market'].includes(winter))
})
