// The year in review, offered from December to mid-January. A port of Memory Forest's recap.py (MIT, Barak
// Levy) in study hours. Unlike there, it waits until the year holds a week of study: this record starts empty.
import { addDays, daysBetween, weekday } from '../days.mjs'

const LEAST_DAYS = 7
const NOT_ANIMALS = ['cabin', 'birdhouse', 'mushrooms']

export function yearFor(day) {
  const year = +day.slice(0, 4), md = day.slice(5)
  return md >= '12-01' ? year : md <= '01-15' ? year - 1 : null
}

/** Unbroken runs of study days as [length, first, last]; the days in `skip` don't break one. */
export function runs(studied, skip, first, last) {
  const out = []
  let run = null
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (studied.has(d)) run = run ? [run[0] + 1, run[1], d] : [1, d, d]
    else if (!skip.has(d) && run) { out.push(run); run = null }
  }
  return run ? [...out, run] : out
}

/** What kind of year it was. */
export function label(year, studied, last, firstEver, streak, skip, off) {
  if (!studied.length) return { key: 'quiet' }
  const gaps = studied.slice(1).map((d, i) => [studied[i], d, daysBetween(studied[i], d) - 1]).filter(g => g[2] > 0)
  const away = gaps.filter(([a, , n]) => n - Array.from({ length: n }, (_, k) => addDays(a, k + 1)).filter(d => skip.has(d)).length >= 14)
  if (away.length && streak?.[0] >= 30 && streak[2] >= addDays(last, -1)) {
    const back = away.at(-1)[1]
    if (studied.filter(d => d >= back).length >= 0.9 * (daysBetween(back, last) + 1)) return { key: 'comeback', month: +back.slice(5, 7) - 1 }
  }
  if (firstEver && +firstEver.slice(0, 4) === year && daysBetween(firstEver, last) < 90) return { key: 'new', date: firstEver, days: studied.length }
  const seen = new Set(studied), span = daysBetween(studied[0], last) + 1 - [...off].filter(d => d >= studied[0] && d <= last && !seen.has(d)).length
  if (studied.length >= 7 && studied.length >= 0.8 * span) return { key: 'steady' }
  const tally = (n, f) => studied.reduce((t, d) => (t[f(d)]++, t), Array(n).fill(0))
  if (studied.length >= 12 && tally(7, weekday).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b) >= 0.85 * studied.length) return { key: 'weekly' }
  const months = tally(12, d => +d.slice(5, 7) - 1), top = months.indexOf(Math.max(...months))
  if (months[top] >= 7 && months[top] >= studied.length / 3) return { key: 'season', month: top, days: months[top] }
  return { key: studied.length >= 3 ? 'patient' : 'quiet' }
}

/** `log` is what was done by date, `answered` what was said to this year's card before. */
export function recapOf({ today, log, trees, skip, off, animals, finished, weekStart, look, answered }) {
  const year = yearFor(today)
  if (year == null) return null
  const start = `${year}-01-01`, end = [`${year}-12-31`, today].sort()[0], early = year === +today.slice(0, 4)
  const days = [...log].filter(([d]) => d >= start && d <= end).sort((a, b) => (a[0] < b[0] ? -1 : 1)), studied = days.map(([d]) => d)
  if (studied.length < LEAST_DAYS) return null
  const sum = (list, f) => list.reduce((n, [, d]) => n + f(d), 0), hours = seconds => Math.round(seconds / 3600)
  const seconds = sum(days, d => d.seconds), best = days.reduce((a, b) => (b[1].seconds > a[1].seconds ? b : a))
  const months = Array.from({ length: 12 }, (_, m) => days.filter(([d]) => +d.slice(5, 7) === m + 1)), top = months.reduce((a, l, m) => (sum(l, d => d.seconds) > sum(months[a], d => d.seconds) ? m : a), 0)
  const streaks = runs(new Set(studied), skip, start, end), longest = streaks.reduce((a, b) => (b[0] > a[0] ? b : a)), firstEver = [...log.keys()].sort()[0]
  const span = daysBetween(start, end), all = Array.from({ length: span + 1 }, (_, i) => log.get(addDays(start, i))), agoIn = set => [...set].map(d => daysBetween(d, end)).filter(a => a >= 0 && a <= span).sort((a, b) => a - b)
  return {
    year, early, last: end, first: studied[0], studied: studied.length, reviews: sum(days, d => d.sessions), seconds, newCards: sum(days, d => d.fresh),
    trees: trees.filter(t => t.date >= start && t.date <= end).length,
    bestDay: [best[0], hours(best[1].seconds)], bestMonth: months.filter(l => l.length).length > 1 ? [top, hours(sum(months[top], d => d.seconds)), months[top].length] : null, bestStreak: longest,
    label: label(year, studied, end, firstEver, streaks.at(-1), skip, off),
    animals: animals.filter(a => a.date >= start && a.date <= end && !NOT_ANIMALS.includes(a.key)).sort((a, b) => (a.date < b.date ? -1 : 1)),
    calendar: { view: 'by_year', shadeBy: 'time', weekStart, start, days: all.map(d => d?.sessions ?? 0), time: all.map(d => d?.seconds ?? 0), due: [], planted: [], animals: [], ponds: [], marks: [], gone: [], browse: false,
      free: agoIn(skip).map(a => [a, a]), daysOff: agoIn(off), ...look },
    finished: finished.filter(g => g.date >= start && g.date <= end),
    entry: !answered || (answered.endsWith(':early') && !early) ? 'card' : 'link',
  }
}
