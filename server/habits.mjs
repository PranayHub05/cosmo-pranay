// The numbers on how you study: how much, how steadily, how focused. No page shows them at the moment; they come back in another form.
import { addDays, weekday } from './days.mjs'

const sum = (list, f = x => x) => list.reduce((n, x) => n + f(x), 0)
const share = (a, b) => (b ? a / b : null)

/** Focus rate: of the time meant for focus, how much was. Pauses and breaks that ran over are the rest. Only the timer sees those. */
export function focusRate(sessions) {
  const timed = sessions.filter(s => s.source === 'timer')
  return share(sum(timed, s => s.focus_s), sum(timed, s => s.focus_s + s.lost_s))
}

const SITTING = 30 * 60_000
/** How many times you sat down to study: sessions with less than half an hour between them are one. */
export function sittings(list) {
  let n = 0, last = -Infinity
  for (const s of list) { if (s.started_at - last > SITTING) n++; last = Math.max(last, s.ended_at) }
  return n
}

/**
 * Consistency: one minus the share of your hours that would have to move to another day for every
 * study day to be the same (the Hoover index). 100% is the same every day; all in one day of ten is 10%.
 */
export function consistency(seconds) {
  const total = sum(seconds), mean = total / seconds.length
  return total ? 1 - sum(seconds, s => Math.abs(s - mean)) / (2 * total) : null
}

/** The usual time of day of a first session, and how far it strays, on a clock face (so 23:50 and 0:10 are close). */
export function usualStart(firsts) {
  if (firsts.length < 3) return null
  const angle = ms => { const d = new Date(ms); return (d.getHours() * 60 + d.getMinutes()) / 1440 * 2 * Math.PI }
  const x = sum(firsts, f => Math.cos(angle(f))) / firsts.length, y = sum(firsts, f => Math.sin(angle(f))) / firsts.length
  const middle = Math.atan2(y, x)
  const off = firsts.map(f => { const d = Math.abs(angle(f) - middle) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d) }).sort((a, b) => a - b)
  return { minute: Math.round((middle / (2 * Math.PI) * 1440 + 1440) % 1440), strays: Math.round(off[Math.floor(off.length / 2)] / (2 * Math.PI) * 1440) }
}

/** The last `days` days, or the whole record. It starts on the first day there is one: days before it are not days missed. */
export function habits(store, { days = 30 } = {}) {
  const { sessions } = store.rows(), { studyDays } = store.settings(), today = store.today(), first = sessions[0]?.day ?? today, from = days ? [addDays(today, 1 - days), first].sort().at(-1) : first
  const mine = sessions.filter(s => s.day >= from && s.day <= today), byDay = Map.groupBy(mine, s => s.day), list = []
  for (let d = from; d <= today; d = addDays(d, 1)) list.push({ day: d, focus_s: sum(byDay.get(d) ?? [], s => s.focus_s) })
  const counted = list.filter(d => studyDays[weekday(d.day)] || d.focus_s > 0), timed = mine.filter(s => s.source === 'timer')
  return {
    from, seconds: sum(mine, s => s.focus_s), sittings: sum([...byDay.values()], sittings), daysStudied: list.filter(d => d.focus_s > 0).length, days: counted.length,
    /** Regularity: of your study days, how many reached the minimum. */
    regularity: share(counted.filter(d => d.focus_s >= (store.minimum?.() ?? 15) * 60).length, counted.length),
    consistency: counted.length > 1 ? consistency(counted.map(d => d.focus_s)) : null,
    focusRate: focusRate(mine), distractionsPerHour: share(sum(timed, s => s.distractions), sum(timed, s => s.focus_s) / 3600),
    longest: Math.max(0, ...mine.map(s => s.focus_s)), start: usualStart([...byDay.values()].map(l => Math.min(...l.map(s => s.started_at)))),
  }
}
