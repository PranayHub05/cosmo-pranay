// When to revise what. FSRS-7 (the scheduler Anki's FSRS project publishes) models how a memory fades;
// this file replays your ratings through it, and fits it to you.
import { defineScheduler, dateChrono } from 'ts-fsrs'
import { FSRS7Model, FSRS7_DEFAULT_WEIGHTS, checkFSRS7Parameters, clipFSRS7Parameters } from 'ts-fsrs/models/fsrs-7'
import { setImmediate } from 'node:timers/promises'
import { DAY_MS, addDays, daysBetween } from './days.mjs'

export const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4

/** The highest rating out of 10 that still counts as forgotten, as hard, and as good. */
export const DEFAULT_CUTS = { again: 3, hard: 5, good: 8 }

export const DEFAULT_FIT = { method: 'default', weights: null, scale: 1, n: 0 }

/** Below this many rated revisions the FSRS optimizer changes nothing (measured: 40 none, 80 some). */
export const FULL_FIT_FROM = 64

/** A topic is slipping once the chance of having forgotten it is this many times what you accept: at 90%, from 85% down. */
const SLIPPING = 1.5

/** A topic forgotten this often needs relearning, not another revision (Anki calls it a leech). */
export const KEEPS_SLIPPING = 4

export function gradeOf(rating, cuts = DEFAULT_CUTS) {
  return rating <= cuts.again ? AGAIN : rating <= cuts.hard ? HARD : rating <= cuts.good ? GOOD : EASY
}

const models = new Map()
function modelFor(weights) {
  const key = weights ? weights.join() : ''
  if (!models.has(key)) {
    if (models.size > 8) models.clear()
    const w = weights ? [...checkFSRS7Parameters(weights)] : FSRS7_DEFAULT_WEIGHTS
    models.set(key, defineScheduler({ model: FSRS7Model, chrono: dateChrono }).create({ config: { weights: w, fractionalDays: true } }).model)
  }
  return models.get(key)
}

/**
 * The memory model of one person. `scale` stretches time: at 0.5 everything fades twice as fast as
 * the weights say. It is what can be learned from a handful of revisions; the weights need dozens.
 */
export function createModel({ weights = null, scale = 1 } = {}) {
  const m = modelFor(weights)
  return {
    next: (state, elapsed, grade) => m.algorithm.next_state(state, state ? elapsed / scale : 0, grade),
    recall: (state, elapsed) => m.forgettingCurve(state, Math.max(0, elapsed) / scale),
    /** Days until recall has faded to `retention`. */
    interval: (state, retention) => m.nextInterval(state, retention) * scale,
  }
}

/** Replays one topic's reviews, oldest first. */
export function replay(model, reviews, cuts = DEFAULT_CUTS) {
  let state = null, last = null, lapses = 0
  for (const r of reviews) {
    const grade = gradeOf(r.rating, cuts)
    if (state && grade === AGAIN) lapses++
    state = model.next(state, last ? (r.at - last.at) / DAY_MS : 0, grade)
    last = r
  }
  return { state, last, lapses }
}

/** Whole days to wait after a revision: never the same day, a topic is a sitting's work and not a flashcard. */
const wait = (model, state, retention) => Math.max(1, Math.round(model.interval(state, retention)))

/** Of all the times a topic was studied, those that ended in a rating: only they say anything about memory. */
export const recalls = events => events.filter(e => e.rating != null)

/**
 * How one topic stands, as a card would in Anki. New until something of it was logged for review; learning from
 * then until the review the next day, and again after forgetting it; in review from there on, when FSRS says so.
 * `state` and `at` are for working out what is remembered on other days.
 */
export function describe(model, events, { now, today, retention, cuts }) {
  const rated = recalls(events), learned = events.findLast(e => e.fresh)
  if (!rated.length && !learned) return { status: 'new', reviews: 0, lapses: 0, recall: null, due: null }
  const { state, last, lapses } = replay(model, rated, cuts), interval = state && wait(model, state, retention)
  // Something new of it comes back the next day: not later, however well the rest is known, and not the same day either.
  const next = learned && (!last || learned.at >= last.at) ? addDays(learned.day, 1) : null, natural = state && addDays(last.day, interval)
  const due = next ?? natural, recall = state && model.recall(state, Math.max(0, now - last.at) / DAY_MS), left = daysBetween(today, due)
  return {
    status: next || gradeOf(last.rating, cuts) === AGAIN ? 'learning' : left > 0 ? (left <= 2 || left <= interval / 4 ? 'soon' : 'fresh') : 1 - recall >= (1 - retention) * SLIPPING ? 'slipping' : 'due',
    recall, due, left, interval, unseen: Boolean(next), lastDay: last?.day ?? null, lastRating: last?.rating ?? null, lapses, reviews: rated.length,
    strength: state && model.interval(state, 0.9), state, at: last?.at ?? null,
  }
}

/** What each rating from 1 to 10 would do, shown on the buttons: days until the topic comes back. */
export function preview(model, events, { now, retention, cuts }) {
  const { state, last } = replay(model, recalls(events), cuts)
  const elapsed = last ? Math.max(0, now - last.at) / DAY_MS : 0
  const byGrade = {}
  for (const grade of [AGAIN, HARD, GOOD, EASY]) byGrade[grade] = wait(model, model.next(state, elapsed, grade), retention)
  return Array.from({ length: 10 }, (_, i) => ({ rating: i + 1, grade: gradeOf(i + 1, cuts), days: byGrade[gradeOf(i + 1, cuts)] }))
}

/** Of the time since the last review, how much more the picture shows before it, and how much ahead; and the least it looks ahead, in days. */
const BEFORE = 0.35, AHEAD = 0.55, LEAST_AHEAD = 2

/**
 * How a memory came to where it is, and where it goes from here if it is left alone: two lines of [days from now, recall]. Notes made since the last rating, or never rated, are taken as learned well the day they were made: `guess` says so.
 */
export function outlook(model, events, { now, cuts }) {
  const rated = recalls(events), made = events.findLast(e => e.fresh), guess = !rated.length || made?.at >= rated.at(-1).at, reviews = guess ? [{ at: made.at, rating: cuts.good }] : rated
  const last = reviews.at(-1), since = Math.max(0.5, (now - last.at) / DAY_MS), first = Math.max(reviews[0].at, last.at - since * BEFORE * DAY_MS), ahead = Math.max(LEAST_AHEAD, since * AHEAD)
  const line = (state, gone, days, at) => Array.from({ length: 25 }, (_, k) => [round(at + days * k / 24, 3), round(model.recall(state, gone + days * k / 24), 4)]), past = []
  let state = null
  reviews.forEach((r, i) => {
    state = model.next(state, i ? (r.at - reviews[i - 1].at) / DAY_MS : 0, gradeOf(r.rating, cuts))
    const end = reviews[i + 1]?.at ?? now, from = Math.max(r.at, first)
    if (end > from) past.push(...line(state, (from - r.at) / DAY_MS, (end - from) / DAY_MS, (from - now) / DAY_MS))
  })
  const gone = (now - last.at) / DAY_MS
  return { guess, recall: model.recall(state, gone), past, left: line(state, gone, ahead, 0) }
}
const round = (x, digits) => Math.round(x * 10 ** digits) / 10 ** digits

// ---- fitting ----------------------------------------------------------------------------------

/** Half a day: a second look the same evening says little about forgetting. */
const TELLING_GAP = 0.5

/** Histories as [{at, grade}], oldest first, only those with something to learn from. */
const gradesOf = (histories, cuts) => histories.map(h => h.map(r => ({ at: r.at, grade: gradeOf(r.rating, cuts) }))).filter(h => h.length > 1)

/** How badly a model predicts the recalls: the usual log loss, lower is better. */
function logLoss(model, histories) {
  let sum = 0, n = 0
  for (const h of histories) {
    let state = null, last = null
    for (const r of h) {
      const elapsed = last ? (r.at - last.at) / DAY_MS : 0
      if (state && elapsed >= TELLING_GAP) {
        const p = Math.min(0.9999, Math.max(0.0001, model.recall(state, elapsed)))
        sum -= Math.log(r.grade > AGAIN ? p : 1 - p)
        n++
      }
      state = model.next(state, elapsed, r.grade)
      last = r
    }
  }
  return { sum, n }
}

/** How far from average a person's memory usually is: the spread of ln(scale) expected before seeing any data. */
const SCALE_SPREAD = 0.6

/** With `pauses`, whatever else is asked of Cosmo meanwhile gets its turn. */
async function fitScale(histories, pauses) {
  let best = { cost: Infinity, scale: 1 }
  for (let x = -50; x <= 50; x++) {
    if (pauses) await setImmediate()
    const ln = x / 20
    const cost = logLoss(createModel({ scale: Math.exp(ln) }), histories).sum + ln * ln / (2 * SCALE_SPREAD ** 2)
    if (cost < best.cost) best = { cost, scale: Math.round(Math.exp(ln) * 1000) / 1000 }
  }
  return { scale: best.scale }
}

let optimizer
/** fsrs-rs, the Rust optimizer Anki itself uses. A native module: if it can't load, the scale alone still works. */
const loadOptimizer = () => optimizer ??= import('@open-spaced-repetition/binding').catch(e => {
  console.warn(`The FSRS optimizer could not load (${e.message}). Reviews still adapt to you, in one number instead of all of them.`)
  return null
})

async function fitWeights(histories, scale) {
  const lib = await loadOptimizer()
  if (!lib) return null
  const items = []
  for (const h of histories) {
    const reviews = h.map((r, i) => new lib.FSRSBindingReview(r.grade, i ? Math.max(0, (r.at - h[i - 1].at) / DAY_MS / scale) : 0))
    for (let i = 2; i <= reviews.length; i++) items.push(new lib.FSRSBindingItem(reviews.slice(0, i)))
  }
  try {
    return await lib.computeParameters(items, { enableShortTerm: true, modelVersion: 'FSRS-7' })
  } catch (e) {
    console.warn(`The FSRS optimizer gave up (${e.message}). Reviews still adapt to you, in one number instead of all of them.`)
    return null
  }
}

/** With this many revisions the optimizer's weights count for half, the average ones for the other half. */
const HALF_TRUST = 200

/**
 * Fits the model to one person's revisions: first how fast they forget overall, then, with enough of them,
 * the FSRS optimizer on what that leaves unexplained. Its weights are trusted more the more there is to go by.
 *
 * Nothing is chosen between, so the schedule never jumps from one model to another. On 48 simulated learners
 * whose memory was known, this came a tenth closer to it with 80 revisions, and a fifth to two fifths closer
 * with 200 to 900, than the optimizer alone or than taking whichever did best on the latest reviews.
 */
export async function fit(histories, cuts = DEFAULT_CUTS) {
  const h = gradesOf(histories, cuts)
  const n = logLoss(createModel(), h).n
  if (!n) return { ...DEFAULT_FIT }
  // A short fit is done before the next page asks for its days; a long one is waited for by nobody.
  const long = n >= FULL_FIT_FROM, { scale } = await fitScale(h, long), found = long ? await fitWeights(h, scale) : null, trust = n / (n + HALF_TRUST)
  // Clipped, because the optimizer works in single precision: its 0.99 comes back just past the scheduler's limit.
  const weights = found && [...clipFSRS7Parameters(FSRS7_DEFAULT_WEIGHTS.map((w, i) => w + (found[i] - w) * trust))]
  const out = { ...DEFAULT_FIT, method: weights ? 'full' : 'scale', weights, scale, n }
  return { ...out, loss: { before: mean(logLoss(createModel(), h)), after: mean(logLoss(createModel(out), h)) } }
}

const mean = ({ sum, n }) => (n ? sum / n : null)

/** The forgetting curve after learning something well once: yours beside the average one. */
export function curves(params, days = 30) {
  // The first day takes most of the fall, so it is drawn more finely: [days, recall].
  const at = [0, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, ...Array.from({ length: days }, (_, d) => d + 1)]
  const line = model => { const s = model.next(null, 0, GOOD); return at.map(d => [d, Math.round(model.recall(s, d) * 1000) / 1000]) }
  return { average: line(createModel()), yours: line(createModel(params)) }
}
