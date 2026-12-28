// Study days. As in Anki, a day rolls over a few hours after midnight, so a session at 1 am still
// belongs to the evening before. Days are ISO strings ("2026-12-27"); arithmetic is on day numbers.

export const DAY_MS = 86_400_000

const pad = n => String(n).padStart(2, '0')

/** What `f` says of a day never changes, and the same few days are asked for thousands of times: so it is worked out once. */
const KEPT = 20_000
function once(f) {
  const known = new Map()
  return day => {
    let out = known.get(day)
    if (out === undefined) { out = f(day); if (known.size >= KEPT) known.clear(); known.set(day, out) }
    return out
  }
}

/** Day number (days since 1970-01-01) of an ISO date. */
export const dayNumber = once(iso => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY_MS))

export const isoOf = once(number => new Date(number * DAY_MS).toISOString().slice(0, 10))

export const addDays = (iso, n) => isoOf(dayNumber(iso) + n)

/** Whole days from a to b (positive when b is later). */
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a)

/** The study day an instant falls on, in the computer's own time zone. */
export function dayOf(ms, rollover = 4) {
  const d = new Date(ms)
  // Calendar arithmetic rather than subtracting hours: on a clock-change night those differ.
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getHours() < rollover ? 1 : 0))
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

/** The instant a study day begins. */
export function dayStart(iso, rollover = 4) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, rollover).getTime()
}

/** 0 = Sunday … 6 = Saturday. Day 0 was a Thursday. */
export const weekday = iso => ((dayNumber(iso) + 4) % 7 + 7) % 7

export function isDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value + 'T00:00:00Z')) && isoOf(dayNumber(value)) === value
}
