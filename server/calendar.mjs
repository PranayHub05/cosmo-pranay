// Which day each topic gets its review. FSRS says when a memory is about to fade; this fits that into the hours you
// have. Nothing is stored and nothing is late: it is worked out afresh each time, from today on.
import { addDays, daysBetween, weekday } from './days.mjs'

/** Reviews get up to this share of a day, so that there is always room to go on with something new. It is a usual day of yours, or the one you aim for if
 *  that is longer: when reviews are all you still do, half of them would be the next limit, and half of those the one after it. */
const SHARE = 0.5
/** Seconds a review takes, until enough of yours were timed: counted as if it were this many of them. */
const USUAL_REVIEW = 25 * 60, ASSUMED = 5
/** Days with study that say what a usual day is; before that your target does. */
const LEAST_DAYS = 5

const median = list => { const v = list.toSorted((a, b) => a - b), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2 }

/** What a day holds. `days` are the seconds of recent days with study, `reviews` those of your latest reviews. */
export function capacity({ days, reviews, target }) {
  const usual = days.length >= LEAST_DAYS ? median(days) : target, each = (ASSUMED * USUAL_REVIEW + reviews.reduce((a, b) => a + b, 0)) / (ASSUMED + reviews.length)
  return { usual, each, room: Math.max(1, Math.round(Math.max(usual, target) * SHARE / each)) }
}

/** In this last stretch before the exam, room to spare goes to what would be weakest on the day. */
export const LAST_STRETCH = 45
/** What was reviewed less than this many days ago is left alone then. */
const SETTLED = 7

/** The topics of which the least will be left `on` a day, first. */
const weakest = (list, recall, on) => { const left = new Map(list.map(t => [t, recall(t, on)])); return list.toSorted((a, b) => left.get(a) - left.get(b)) }

/**
 * topic id -> its day. Each topic wants to come back on `due`. What is being learned gets its day at once; the rest
 * takes the room that is left, the most forgotten first, and what doesn't fit moves on to the next study day. New notes
 * never take all of it: as long as there is room at all, the most forgotten topic has a place.
 * `done` is how many were reviewed today already, and `recall(topic, day)` what will be left of a topic on a day.
 */
export function turns(topics, { today, studyDays, room, done = 0, exam = null, recall }) {
  const out = new Map(), from = exam && addDays(exam, -LAST_STRETCH)
  let waiting = topics.filter(t => t.due)
  for (let day = today, n = 0; waiting.length && n < 3650; day = addDays(day, 1), n++) {
    if (!studyDays[weekday(day)]) continue
    const ready = waiting.filter(t => t.due <= day), left = Math.max(0, room - (day === today ? done : 0))
    const go = ready.filter(t => t.learning)
    go.push(...weakest(ready.filter(t => !t.learning), recall, day).slice(0, left && Math.max(1, left - go.length)))
    if (exam && day >= from && day < exam && go.length < left) go.push(...weakest(waiting.filter(t => t.due > day && t.lastDay && daysBetween(t.lastDay, day) >= SETTLED), recall, exam).slice(0, left - go.length))
    for (const t of go) out.set(t.id, day)
    if (go.length) waiting = waiting.filter(t => !out.has(t.id))
  }
  return out
}
