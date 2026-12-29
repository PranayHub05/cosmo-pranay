// Spreading a goal over the days, and guessing when it will be done.
// Amounts are in the goal's own unit: seconds of video, pages, questions, or seconds of study.
import { addDays, daysBetween, weekday } from './days.mjs'

/** Units an hour of study gets through before there is any record of yours. Shown as an assumption. */
export const ASSUMED_PACE = { book: 15, questions: 12, hours: 3600 }

/** How far back the finish date looks for your current rate. */
const RATE_DAYS = 14
/** With at least this many whole weeks behind it, it goes by those instead, up to so many. */
const LEAST_WEEKS = 3, MOST_WEEKS = 8
const LONGEST = 3650

const isStudyDay = (day, studyDays) => !studyDays || !studyDays.some(Boolean) || studyDays[weekday(day)]

export function studyDaysIn(from, to, studyDays) {
  let n = 0
  for (let d = from; d <= to && n < LONGEST; d = addDays(d, 1)) if (isStudyDay(d, studyDays)) n++
  return n
}

/** Overlapping ranges merged: re-reading a chapter is study, not progress. */
export function union(ranges) {
  const out = []
  for (const [a, b] of ranges.toSorted((x, y) => x[0] - y[0])) {
    const last = out.at(-1)
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b)
    else out.push([a, b])
  }
  return out
}

/** The pages a range holds, of those the book has. */
export const pagesIn = (book, from, to) => Math.max(0, Math.min(book.total, to) - Math.max(1, from) + 1)

/** How much of a goal the sessions come to. For a book also which pages, and the one to go on from. */
export function progress(goal, sessions) {
  const before = goal.done_before ?? 0
  if (goal.kind !== 'book') return { done: Math.min(goal.total, before + sum(sessions, s => s.amount)), covered: [], nextAt: null }
  const named = sessions.filter(s => s.from_at != null && s.to_at != null), loose = sum(sessions.filter(s => !named.includes(s)), s => s.amount)
  const covered = union([...(before >= 1 ? [[1, before]] : []), ...named.map(s => [s.from_at, s.to_at])])
  return { done: Math.min(goal.total, loose + sum(covered, ([a, b]) => pagesIn(goal, a, b))), covered, nextAt: nextPage(goal, covered, loose) }
}

/** The first page not read yet, skipping as many as were logged without saying which. */
function nextPage(book, covered, loose) {
  let page = 1, left = Math.floor(loose)
  while (page <= book.total) {
    const run = covered.find(([a, b]) => page >= a && page <= b)
    if (run) page = run[1] + 1
    else if (left-- > 0) page++
    else break
  }
  return page <= book.total ? page : null
}

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0)

/** This much of a video is all of it: the rest is goodbyes. */
const WATCHED = 0.95
/** How many seconds of a video its stretches come to. All of it once next to nothing is missing, so that a playlist can be finished. */
function seenOf(video, stretches) {
  const seen = sum(union(stretches.map(w => [w.from_s, w.to_s - 1])), ([a, b]) => Math.min(b + 1, video.seconds) - Math.min(a, video.seconds))
  return seen >= WATCHED * video.seconds ? video.seconds : seen
}
/** How much further a playlist is for new stretches: what of them had not been watched before. */
export function newlySeen(videos, before, more) {
  const own = Map.groupBy(before, w => w.item_id), fresh = Map.groupBy(more, w => w.item_id)
  return sum(videos.filter(v => fresh.has(v.id)), v => seenOf(v, [...(own.get(v.id) ?? []), ...fresh.get(v.id)]) - seenOf(v, own.get(v.id) ?? []))
}

/**
 * What was watched of each video of a playlist, and where to go on: { item_id, at }, or null once there is nothing left.
 * That is where the latest stretch ended, or the next video after it if that was the end. Hours nobody knows the videos of
 * (from before, or logged without the player) are taken to be the first ones not watched here.
 */
export function videosOf(videos, stretches, done) {
  const own = Map.groupBy(stretches, w => w.item_id), latest = (list = []) => list.toSorted((a, b) => a.at - b.at || a.id - b.id).at(-1), over = (v, at) => at >= WATCHED * v.seconds
  let loose = Math.max(0, done - sum(videos, v => seenOf(v, own.get(v.id) ?? [])))
  const items = videos.map(v => { const seen = seenOf(v, own.get(v.id) ?? []), more = Math.min(loose, v.seconds - seen); loose -= more; return { ...v, seen: seen + more, done: over(v, seen + more) } })
  /** Where a video goes on: where you left it, or from its start if that was the end. One never opened here, after the part of it that was logged. */
  const from = v => { const w = latest(own.get(v.id)); return { item_id: v.id, at: w ? (over(v, w.to_s) ? 0 : w.to_s) : v.done ? 0 : Math.floor(v.seen) } }
  const last = latest(stretches), i = items.findIndex(v => v.id === last?.item_id)
  if (i >= 0 && !over(items[i], last.to_s)) return { items, next: from(items[i]), from }
  const next = [...items.slice(i + 1), ...items.slice(0, i + 1)].find(v => !v.done)
  return { items, next: next ? from(next) : null, from }
}

/** Units per hour of study, leaning on `usual` until this goal has a few hours of its own. */
export function paceOf(goal, sessions, usual) {
  const own = sessions.filter(s => s.amount > 0 && s.focus_s > 0)
  const hours = sum(own, s => s.focus_s) / 3600
  if (goal.kind === 'hours' || goal.kind === 'playlist') return { perHour: 3600 * (goal.speed ?? 1), hours, own: hours > 0 } // an hour is an hour
  return { perHour: (sum(own, s => s.amount) + (usual ?? ASSUMED_PACE[goal.kind])) / (hours + 1), hours, own: hours > 0 }
}

/** Where a goal stands today: what to do, what is left, when it ends. `usual` is your pace and `usualDaily` your amount a day on others of its kind. */
export function planGoal(goal, sessions, { today, studyDays, usual, usualDaily }) {
  const before = progress(goal, sessions.filter(s => s.day < today))
  const now = progress(goal, sessions)
  const pace = paceOf(goal, sessions, usual)
  const remaining = Math.max(0, goal.total - now.done)
  const startOfDay = Math.max(0, goal.total - before.done)
  const off = !isStudyDay(today, studyDays)
  const late = Boolean(goal.deadline && goal.deadline < today)

  let quota = 0
  if (goal.per_day) quota = off ? 0 : Math.min(startOfDay, goal.per_day)
  else if (goal.deadline) quota = off && !late ? 0 : startOfDay / Math.max(1, late ? 1 : studyDaysIn(today, goal.deadline, studyDays))
  if (goal.kind === 'book' || goal.kind === 'questions') quota = Math.max(0, Math.min(startOfDay, Math.ceil(quota - 1e-9)))

  const doneToday = now.done - before.done
  const finish = remaining ? predictFinish(goal, sessions, { today, studyDays, remaining, quota, doneToday, usualDaily }) : { day: today, rate: 0, from: 'done' }
  return {
    ...now, remaining, quota, doneToday, leftToday: Math.max(0, quota - doneToday), off, late,
    quotaSeconds: Math.round(quota / pace.perHour * 3600), leftTodaySeconds: Math.round(Math.max(0, quota - doneToday) / pace.perHour * 3600),
    secondsNeeded: Math.round(remaining / pace.perHour * 3600),
    pace: pace.perHour, paceIsYours: pace.own || usual != null,
    spent: sum(sessions, s => s.focus_s), finish: finish.day, finishEarly: finish.early ?? null, finishLate: finish.late ?? null, finishFrom: finish.from, rate: finish.rate, weekly: finish.rate * (studyDays?.filter(Boolean).length || 7),
    behind: goal.deadline && finish.day ? Math.max(0, daysBetween(goal.deadline, finish.day)) : 0,
  }
}

function predictFinish(goal, sessions, { today, studyDays, remaining, quota, doneToday, usualDaily }) {
  const from = [goal.start_day, addDays(today, 1 - RATE_DAYS)].sort().at(-1)
  // Today counts once something is logged; an untouched morning is not a slow day.
  const to = doneToday > 0 ? today : addDays(today, -1)
  const days = from <= to ? studyDaysIn(from, to, studyDays) : 0
  const recent = sessions.filter(s => s.day >= from && s.day <= to)
  const weeks = Math.min(MOST_WEEKS, Math.floor(daysBetween(goal.start_day, today) / 7))
  if (weeks >= LEAST_WEEKS && recent.some(s => s.amount > 0)) {
    const each = Array.from({ length: weeks }, (_, i) => sum(sessions.filter(s => s.day >= addDays(today, -7 * (i + 1)) && s.day < addDays(today, -7 * i)), s => s.amount)), f = forecast(each, remaining), on = d => (d == null || d > LONGEST ? null : addDays(today, Math.max(0, Math.ceil(d - 1e-9) - 1)))
    if (f) return { day: on(f.likely), early: on(f.early), late: on(f.late), rate: sum(each, x => x) / weeks / (studyDays?.filter(Boolean).length || 7), from: 'weeks' }
  }
  let rate = days >= 3 ? sum(recent, s => s.amount) / days : 0, source = 'rate'
  if (days < 3 || (!rate && !sessions.length)) { rate = goal.per_day || quota; source = 'plan' }
  // Without a plan or a record of its own, it is taken to go as the others did, whose amount a day counts every day.
  if (!rate && days < 3 && usualDaily) { rate = usualDaily * 7 / (studyDays?.filter(Boolean).length || 7); source = 'history' }
  if (!(rate > 0)) return { day: null, rate: 0, from: days >= 3 ? 'stalled' : 'none' }
  return { day: finishAfter(today, remaining, rate, studyDays, doneToday < rate ? rate - doneToday : 0), rate, from: source }
}

/** Eight times in ten, a value lies within this many standard deviations of the likeliest. */
const EIGHT_IN_TEN = 1.2816

/**
 * When `left` will be done, going by what each of the last weeks brought: in how many days, at the likeliest and at the two ends
 * between which it falls eight times in ten. Weeks differ, and a few of them don't tell exactly what is usual: d weeks bring d x the mean, give or take the root of (d + d x d / weeks) x their variance.
 */
export function forecast(weeks, left) {
  const n = weeks.length, mean = sum(weeks, x => x) / n, variance = sum(weeks, x => (x - mean) ** 2) / (n - 1)
  if (!(mean > 0)) return null
  // Where mean x d is off by that much from what is left: a quadratic in d, whose ends are the early and the late one.
  const z = EIGHT_IN_TEN ** 2 * variance, a = mean ** 2 - z / n, b = 2 * mean * left + z, root = Math.sqrt(Math.max(0, b * b - 4 * a * left * left))
  return { likely: left / mean * 7, early: 2 * left * left / (b + root) * 7, late: a > 0 ? (b + root) / (2 * a) * 7 : null }
}

/** Less than this is not worth sitting down for, in seconds. */
const LEAST = 15 * 60

/**
 * What is still to do today for each playlist and book: id -> seconds of study. A finish date or an amount a day says how much
 * falls on today. Those without share what is left of the `free` time, each by how long it still takes.
 */
export function shares(goals, free) {
  const own = g => g.per_day || (g.deadline && !g.plan.late), seconds = (g, n) => n / g.plan.pace * 3600, takes = g => seconds(g, g.plan.remaining + g.plan.doneToday), others = goals.filter(g => !own(g))
  const rest = Math.max(0, free - sum(goals.filter(own), g => g.plan.quotaSeconds)), all = sum(others, takes)
  const share = g => (g.plan.off ? 0 : Math.max(0, Math.min(takes(g), Math.max(LEAST, rest * takes(g) / all)) - seconds(g, g.plan.doneToday)))
  return new Map(goals.map(g => [g.id, own(g) ? g.plan.leftTodaySeconds : share(g)]))
}

/** The study day on which `remaining` runs out at `rate` a day, with `first` still to do today. */
export function finishAfter(today, remaining, rate, studyDays, first = rate) {
  let left = remaining, d = today
  if (isStudyDay(d, studyDays)) left -= first
  for (let i = 0; left > 1e-6 && i < LONGEST; i++) {
    d = addDays(d, 1)
    if (isStudyDay(d, studyDays)) left -= rate
  }
  return left > 1e-6 ? null : d
}

/** The coming days of a goal: how much time, which pages or how many questions fall on each. Things you count come whole: at one every other day, the days between have none and are left out. */
export function schedule(goal, plan, { today, studyDays, limit = 400 }) {
  if (!plan.remaining) return []
  const perDay = goal.per_day || (goal.deadline && !plan.late ? plan.quota || dailyFrom(goal, plan, today, studyDays) : plan.rate || plan.quota)
  if (!(perDay > 0)) return []
  const out = [], whole = goal.kind === 'book' || goal.kind === 'questions'
  let day = today, passed = 0, given = 0, page = plan.nextAt, room = isStudyDay(today, studyDays) ? plan.leftToday : 0
  while (plan.remaining - passed > 1e-6 && out.length < limit && daysBetween(today, day) < LONGEST) {
    passed = Math.min(plan.remaining, passed + room)
    const amount = (whole ? Math.round(passed + 1e-9) : passed) - given
    if (amount > 1e-6) {
      given += amount
      if (goal.kind === 'book') {
        const to = Math.min(goal.total, page + amount - 1)
        out.push({ day, amount: to - page + 1, from: page, to, titles: chaptersIn(goal, page, to) })
        page = to + 1
        if (page > goal.total) break
      } else out.push({ day, amount })
    }
    day = addDays(day, 1)
    room = isStudyDay(day, studyDays) ? perDay : 0
  }
  return out
}

const dailyFrom = (goal, plan, today, studyDays) => plan.remaining / Math.max(1, studyDaysIn(today, goal.deadline, studyDays))

const chaptersIn = (goal, from, to) => (goal.items ?? []).filter(i => i.page_from != null && i.page_from <= to && (i.page_to ?? i.page_from) >= from).map(i => i.title)

const quantile = (sorted, q) => { const i = (sorted.length - 1) * q, a = Math.floor(i); return sorted[a] + ((sorted[a + 1] ?? sorted[a]) - sorted[a]) * (i - a) }

/** What your earlier goals of a kind say about the next one. A playlist's pace is brought to the `speed` the next one plays at. */
export function history(kind, goals, sessionsOf, today, speed = null) {
  const list = [], at = g => (kind === 'playlist' && speed ? speed / g.speed : 1)
  for (const goal of goals.filter(g => g.kind === kind)) {
    const own = sessionsOf(goal.id).filter(s => s.amount > 0)
    if (!own.length) continue
    const hours = sum(own, s => s.focus_s) / 3600, amount = sum(own, s => s.amount)
    const days = own.map(s => s.day).sort()
    const end = goal.status === 'active' ? today : goal.finished_day ?? days.at(-1)
    list.push({ id: goal.id, title: goal.title, subject_id: goal.subject_id, status: goal.status, total: goal.total, speed: goal.speed ?? 1, amount, hours,
      pace: hours > 0 ? amount / hours : null, first: days[0], last: days.at(-1),
      days: Math.max(1, daysBetween(days[0], end) + 1), studied: new Set(days).size })
  }
  const timed = list.filter(g => g.hours > 0)
  const hours = sum(timed, g => g.hours), all = sum(timed, g => g.amount)
  const each = timed.map(g => g.pace * at(g)).sort((a, b) => a - b)
  const pace = hours > 0 ? sum(timed, g => g.amount * at(g)) / hours : null
  // One or two books say little about how much books differ, so the range is a plain fifth either way.
  const spread = each.length >= 3 ? [Math.min(quantile(each, 0.2), pace), Math.max(quantile(each, 0.8), pace)] : pace && [pace / 1.25, pace * 1.25]
  const span = sum(list, g => g.days)
  return { list, pace, low: spread?.[0] ?? null, high: spread?.[1] ?? null, perDay: span ? sum(list, g => g.amount * at(g)) / span : null, hours, amount: all }
}

/** A goal not made yet: how many hours it will take, and when it would be done. */
export function estimate({ kind, total, speed = 1, per_day: perDay, deadline }, { past, today, studyDays, minutesADay }) {
  const usual = kind === 'playlist' ? null : past?.pace ?? null
  const pace = kind === 'playlist' ? 3600 * speed : usual ?? ASSUMED_PACE[kind]
  const hours = total / pace
  const range = usual && past.low ? [total / past.high, total / past.low] : null
  let rate = perDay || null, from = 'plan'
  if (!rate && deadline) { rate = total / Math.max(1, studyDaysIn(today, deadline, studyDays)); from = 'deadline' }
  if (!rate && past?.perDay) { rate = past.perDay; from = 'history' }
  if (!rate) { rate = pace * (minutesADay || 60) / 60; from = 'assumed' }
  // Your rate per day already counts days off; a rate you choose is for the days you study.
  const days = from === 'history' ? null : studyDays
  const spread = from === 'history' && past.low ? [past.low / past.pace, past.high / past.pace] : null
  return {
    hours, hoursLow: range?.[0] ?? null, hoursHigh: range?.[1] ?? null, pace, paceIsYours: usual != null,
    rate, from, minutesADay: Math.round(rate / pace * 60),
    finish: finishAfter(today, total, rate, days),
    finishEarly: spread && finishAfter(today, total, rate * spread[1], days), finishLate: spread && finishAfter(today, total, rate * spread[0], days),
    basis: past?.list?.length ? { goals: past.list.length, amount: past.amount, hours: past.hours } : null,
  }
}
