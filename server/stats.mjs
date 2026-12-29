// The Stats page: always the same list of things that were measured, for all subjects or one, over a period. It says how many
// there were and between which values the real one lies. What to make of it is up to whoever reads it: nothing here judges or advises.
import { DAY_MS, addDays, dayStart, daysBetween } from './days.mjs'
import { need } from './errors.mjs'
import { HARD, gradeOf } from './memory.mjs'
import { knownMarks } from './practice.mjs'
import { CAUTION, ENOUGH, MINUTES, QUESTIONS, SAT_IN, cautiousSkill, paceOf, rankOf, scoreOf, weigh } from './score.mjs'

const sum = (list, f = x => x) => list.reduce((n, x) => n + f(x), 0)
/** The value below which a share `q` of a sorted list lies. */
const quantile = (sorted, q) => { const i = (sorted.length - 1) * q, a = Math.floor(i); return sorted[a] + ((sorted[a + 1] ?? sorted[a]) - sorted[a]) * (i - a) }
const median = list => quantile(list.toSorted((a, b) => a - b), 0.5)

/** 95% of a normal distribution lies within this many standard deviations. */
const Z = 1.959964
/** `right` of `n` as a share, and the range the real share lies in 19 times out of 20 (Wilson's interval, which also holds for a few). */
export function shareOf(right, n) {
  if (!n) return { n, share: null, low: null, high: null }
  const p = right / n, whole = 1 + Z * Z / n, middle = (p + Z * Z / (2 * n)) / whole, off = Z / whole * Math.sqrt(p * (1 - p) / n + Z * Z / (4 * n * n))
  return { n, share: p, low: Math.max(0, middle - off), high: Math.min(1, middle + off) }
}
/** How many there are, the middle one, and between which values the middle half lies. */
export function spreadOf(list) {
  const l = list.toSorted((a, b) => a - b), at = q => (l.length ? quantile(l, q) : null)
  return { n: l.length, median: at(0.5), low: at(0.25), high: at(0.75) }
}

/** The periods to choose from, by their days: in how many steps each is drawn, and of how many days. 0 is everything, a month at a time. */
const PERIODS = { 30: [30, 1], 90: [13, 7], 365: [52, 7], 0: null } // the first step takes a day more or less, so that they come to the period
function stepsOf(days, first, today) {
  if (PERIODS[days]) { const [n, each] = PERIODS[days]; return Array.from({ length: n }, (_, i) => ({ from: addDays(today, i ? 1 - each * (n - i) : 1 - days), to: addDays(today, -each * (n - i - 1)) })) }
  const out = []
  for (let from = `${first.slice(0, 7)}-01`; from <= today;) { const next = `${addDays(from, 32).slice(0, 7)}-01`, to = addDays(next, -1); out.push({ from, to: to < today ? to : today }); from = next }
  return out
}

/** What falls into each step, which follow each other without a gap. */
function sorted(list, steps) {
  const out = steps.map(() => [])
  for (const x of list) {
    let i = 0, end = steps.length
    while (i < end) { const m = (i + end) >> 1; if (steps[m].to < x.day) i = m + 1; else end = m }
    if (i < steps.length && x.day >= steps[i].from) out[i].push(x)
  }
  return out
}

/** What hours are spent on: the four things to do for a topic. For what you know of it a book is learned from as a lecture is. */
const KINDS = ['lecture', 'book', 'review', 'practice'], hoursOf = s => ({ book: 'book', review: 'review', questions: 'practice' })[s.kind] ?? 'lecture', kindOf = s => ({ review: 'review', questions: 'practice' })[s.kind] ?? 'learn'

/** Hours a topic takes until you have been through a few: then yours count. */
const TOPIC_HOURS = 3, A_FEW = 3
/** Anki calls a card mature once it comes back after three weeks or more. */
const MATURE = 21
/** A review is late once it comes a quarter of its wait, and at least two days, after its date. */
const LATE = 1.25, LATE_DAYS = 2
/** Where the groups end. They are the same for everyone, however many fall into each. */
const MINUTE_ENDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, Infinity], RECALL_ENDS = [0, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1.001]

/** All there is about each topic, oldest first. Topics go by their name in the question bank, which stays when you rename one. */
function recordOf(store, bank) {
  const model = store.model(), { retention, cuts } = store.settings(), topics = store.topics().filter(t => !t.away)
  const record = new Map(topics.map(t => [t.bank ?? t.id, { subject: t.subject_id, recall: t.recall, lectures: [], notes: [], reviews: [], tries: [] }])), keys = new Map(topics.map(t => [t.id, t.bank ?? t.id]))
  const attempts = store.db.prepare('select question, topic_id, session_id, at, day, seconds, correct from attempts order by at, id').all(), bySession = Map.groupBy(attempts, a => a.session_id), seen = new Set(), reviews = []
  for (const a of attempts) {
    const q = bank?.question(a.question)
    // Only the first try shows what you could do, and a written question says only what you thought of it.
    if (!q || seen.has(a.question)) continue
    seen.add(a.question)
    if (q.type !== 'written') record.get(q.topic)?.tries.push({ at: a.at, day: a.day, level: q.level, type: q.type, marks: knownMarks(q), right: Boolean(a.correct), seconds: a.seconds })
  }
  const pieces = store.pieces().filter(s => s.topic != null), shared = new Set(pieces.filter(s => s.share).map(s => `${s.id}/${s.topic}`))
  for (const s of pieces) {
    const t = record.get(keys.get(s.topic)), kind = kindOf(s)
    if (!t) continue
    if (kind === 'learn') t.lectures.push({ at: s.at, hours: s.seconds / 3600 })
    if (s.fresh) t.notes.push(s.at)
    if (s.rating != null) {
      const grade = gradeOf(s.rating, cuts), last = t.reviews.at(-1), gone = last ? (s.at - last.at) / DAY_MS : 0
      if (last && gone >= 0.5) reviews.push({ day: s.day, subject: t.subject, kept: grade > 1, late: gone > Math.max(last.wait * LATE, last.wait + LATE_DAYS), mature: last.wait >= MATURE })
      const state = model.next(last?.state ?? null, gone, grade)
      t.reviews.push({ at: s.at, state, wait: Math.max(1, Math.round(model.interval(state, retention))) })
    }
    // Questions from a book or a test, of which only the number and how many were right is known. The score takes them for normal MCQs.
    if (kind === 'practice') { const own = (bySession.get(s.id) ?? []).filter(a => (s.share ? a.topic_id === s.topic : !shared.has(`${s.id}/${a.topic_id}`))), more = s.amount - own.length, right = s.correct == null ? null : s.correct - sum(own, a => a.correct); for (let i = 0; i < more; i++) t.tries.push({ at: s.at, day: s.day, level: 2, type: 'one', marks: null, right: right == null ? null : i < right, seconds: null, logged: true }) }
  }
  for (const t of record.values()) { t.tries.sort((a, b) => a.at - b.at); t.hours = sum(t.lectures, l => l.hours) }
  return { record, reviews, model }
}

const upTo = (list, at) => { let n = list.length; while (n && (list[n - 1].at ?? list[n - 1]) > at) n--; return n }

/** What is remembered of a topic. Until it is reviewed, what you learned is taken to fade as something that was hard: nothing has shown yet that it wasn't. */
function recallAt(model, t, at) {
  const since = from => model.recall(model.next(null, 0, HARD), (at - from) / DAY_MS), last = list => list[upTo(list, at) - 1], made = last(t.notes) ?? -Infinity, rated = last(t.reviews)
  if (rated) return Math.min(model.recall(rated.state, (at - rated.at) / DAY_MS), made > rated.at ? since(made) : 1)
  const touched = Math.max(made, last(t.lectures)?.at ?? -Infinity, last(t.tries)?.at ?? -Infinity)
  return touched > -Infinity ? since(touched) : 1
}

/** Everything the page shows, for one subject or all, over the last 30, 90 or 365 days or the whole record. */
export function stats(store, bank = null, { subject = null, days = 0 } = {}) {
  const now = store.now(), today = store.today(), { rollover, retention: aim } = store.settings(), subjects = store.db.prepare('select id, name, short from subjects where archived = 0 order by position, id').all()
  need(Object.hasOwn(PERIODS, days), 'That period is not possible.'); need(subject == null || subjects.some(s => s.id === subject), 'That subject no longer exists.', 404)
  const { record, reviews, model } = recordOf(store, bank), sessions = store.pieces().map(s => ({ day: s.day, kind: s.kind, subject: s.subject, focus_s: s.seconds })).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)), tries = [...record.values()].flatMap(t => t.tries.map(q => ({ ...q, subject: t.subject }))).filter(q => q.right != null)
  const steps = stepsOf(days, [sessions[0]?.day ?? today, ...tries.map(q => q.day), today].reduce((a, b) => (b < a ? b : a)), today), from = steps[0].from
  const inside = x => x.day >= from && x.day <= today, chosen = x => subject == null || x.subject === subject, over = (list, f) => sorted(list, steps).map(l => f(l))
  const right = l => shareOf(l.filter(q => q.right).length, l.length), kept = l => shareOf(l.filter(r => r.kept).length, l.length), hoursIn = l => sum(l, s => s.focus_s) / 3600, byKind = l => Object.fromEntries(KINDS.map(k => [k, hoursIn(l.filter(s => hoursOf(s) === k))]))
  const group = (name, list, share, rows) => ({ name, rows: rows.map(([title, test]) => ({ name: title, ...share(list.filter(test)) })) }), bins = (ends, f) => ends.slice(0, -1).map((from, i) => ({ from, to: Number.isFinite(ends[i + 1]) ? Math.min(ends[i + 1], from < 1 ? 1 : Infinity) : null, ...f(x => x >= from && x < ends[i + 1]) }))

  const studied = sessions.filter(inside), solved = tries.filter(inside), marks = bank && marksOf({ store, bank, now, record, model, subject, times: steps.map(s => (s.to === today ? now : dayStart(addDays(s.to, 1), rollover))) })
  const mine = studied.filter(chosen), own = solved.filter(chosen), known = own.filter(q => !q.logged), timed = known.filter(q => q.seconds > 0).map(q => ({ right: q.right, minutes: q.seconds / 60 })), reviewed = reviews.filter(r => inside(r) && chosen(r)), recalls = [...record.values()].filter(t => chosen(t) && t.recall != null).map(t => t.recall)
  return {
    today, subject, days, steps, aim, score: marks && marks.score,
    subjects: subjects.map(s => {
      const topics = [...record.values()].filter(t => t.subject === s.id), known = topics.filter(t => t.recall != null), hours = hoursIn(studied.filter(x => x.subject === s.id))
      return { ...s, ...(marks && marks.of(s.id)), hours, share: studied.length ? hours / hoursIn(studied) : null, topics: topics.length, begun: topics.filter(t => t.lectures.length || t.notes.length || t.reviews.length || t.tries.length).length, reviewed: known.length, recall: known.length ? sum(known, t => t.recall) / known.length : null, right: right(solved.filter(q => q.subject === s.id)) }
    }),
    pyqs: {
      ...right(own), over: over(own, right),
      minutes: { ...spreadOf(timed.map(q => q.minutes)), exam: MINUTES / QUESTIONS, bins: bins(MINUTE_ENDS, within => { const l = timed.filter(q => within(q.minutes)), good = l.filter(q => q.right).length; return { right: good, wrong: l.length - good } }) },
      kinds: [
        group('Difficulty', known, right, [['Easy', q => q.level === 1], ['Normal', q => q.level === 2], ['Hard', q => q.level === 3]]),
        group('Type', known, right, [['MCQ', q => q.type === 'one' || q.type === 'truth'], ['MSQ', q => q.type === 'many'], ['Numerical', q => q.type === 'number']]),
        group('Marks', known, right, [['1 mark', q => q.marks === 1], ['2 marks', q => q.marks === 2]]),
      ],
    },
    notes: {
      ...kept(reviewed), over: over(reviewed, kept),
      kinds: [group('Timing', reviewed, kept, [['On time', r => !r.late], ['Late', r => r.late]]), group('Topic', reviewed, kept, [['Young', r => !r.mature], ['Mature', r => r.mature]])],
      now: { ...spreadOf(recalls), bins: bins(RECALL_ENDS, within => ({ n: recalls.filter(within).length })) },
      ripe: marks && marks.ripe,
    },
    hours: { ...byKind(mine), total: hoursIn(mine), week: hoursIn(mine) / ((daysBetween(from, today) + 1) / 7), days: new Set(mine.filter(s => s.focus_s > 0).map(s => s.day)).size, over: over(mine, byKind) },
  }
}

/** What needs the past papers: the preparation score with its pieces, and the marks by how settled their topics are, at each of the `times`. */
function marksOf({ store, bank, now, record, model, subject, times }) {
  const papers = weigh(bank.papers), topics = [...record].filter(([key]) => bank.about(key).length).map(([key, t]) => [key, t.subject])
  // Hours a topic takes you: the middle one of those you have been through, in its subject if there are a few.
  const been = [...record.values()].filter(t => t.hours && t.reviews.length), usual = new Map(), hoursOf = subject => { if (!usual.has(subject)) { const own = been.filter(t => t.subject === subject), of = own.length >= A_FEW ? own : been; usual.set(subject, of.length >= A_FEW ? median(of.map(t => t.hours)) : TOPIC_HOURS) } return usual.get(subject) }

  /** How every topic stood at a time. */
  const standing = (at = now) => new Map([...record].map(([key, t]) => {
    const heard = sum(t.lectures.slice(0, upTo(t.lectures, at)), l => l.hours), solved = upTo(t.tries, at), known = upTo(t.reviews, at) > 0, notes = known || upTo(t.notes, at) > 0
    // Been through: by the hours it took, or shown by questions. Notes on what you learned elsewhere stand for themselves.
    const studied = Math.min(1, Math.max(heard / hoursOf(t.subject), solved / ENOUGH, notes && !heard ? 1 : 0))
    return [key, { subject: t.subject, studied, known: known && studied > 0, recall: studied ? recallAt(model, t, at) : 0, solved, fitted: t.tries.length, tested: solved > 0 }]
  }))
  const tries = [...record].flatMap(([key, t]) => t.tries.map((q, i) => ({ ...q, topic: key, subject: t.subject, before: i, recall: recallAt(model, t, q.at - 1) }))).filter(q => q.right != null).sort((a, b) => a.at - b.at)
  const present = standing(), skill = cautiousSkill(tries, topics, papers, present), pace = paceOf(tries.filter(q => q.seconds != null).map(q => q.seconds)) * CAUTION.slower, score = (then, only) => scoreOf(papers, then, skill, pace, only)
  const weight = new Map(); for (const q of papers.flat()) weight.set(q.topic, (weight.get(q.topic) ?? 0) + q.weight)
  const marksIn = only => sum([...weight].filter(([topic]) => only == null || record.get(topic)?.subject === only), ([, w]) => w)

  /** The marks by how settled their topics are. */
  function ripeness(then, at) {
    const out = { none: 0, learned: 0, young: 0, mature: 0, ready: 0 }
    for (const [topic, w] of weight) {
      const t = then.get(topic), studied = t?.studied ?? 0, last = studied && record.get(topic).reviews[upTo(record.get(topic).reviews, at) - 1], been = t?.known ? 1 : studied
      if (subject != null && t?.subject !== subject) continue
      out.none += w * (1 - been)
      if (studied) out[!last ? 'learned' : last.wait < MATURE ? 'young' : t.solved >= ENOUGH && skill.solve(skill.skill(topic, t), 2) >= 0.5 ? 'ready' : 'mature'] += w * been
    }
    return out
  }

  // The whole paper in whole marks and a subject in tenths, never rounded up.
  const parts = rounded(score(present, subject), subject == null ? 1 : 0.1), past = times.map(at => ({ at, then: at === now ? present : standing(at) }))
  return {
    score: { value: parts.yours, of: Number(sum(Object.values(parts)).toFixed(1)), parts, rank: subject == null ? rankOf(parts.yours) : null, sat: SAT_IN, solved: tries.filter(q => subject == null || q.subject === subject).length, papers: papers.length, line: past.map(({ then }) => Math.floor(score(then, subject).yours * 10) / 10) },
    ripe: { of: marksIn(subject), line: past.map(({ then, at }) => ripeness(then, at)) },
    of: id => ({ marks: marksIn(id), yours: Math.floor(score(present, id).yours * 10) / 10 }),
  }
}

/** The pieces in steps of so many marks, still making the whole. What is yours is rounded down. */
function rounded(parts, step) {
  const out = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.floor(v / step + 1e-6)])), rest = Object.keys(parts).filter(k => k !== 'yours').sort((a, b) => parts[b] / step - out[b] - (parts[a] / step - out[a]))
  for (let left = Math.round(sum(Object.values(parts)) / step) - sum(Object.values(out)), i = 0; left > 0; left--, i++) out[rest[i % rest.length]]++
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Number((v * step).toFixed(1))]))
}
