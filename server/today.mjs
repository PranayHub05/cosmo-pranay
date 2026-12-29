// The one daily screen: what you picked for today, what is scheduled to pick from (lectures, notes and books), and which topics are new or to be
// reviewed. Cosmo never fills the list.
import { daysBetween } from './days.mjs'
import { shares } from './plan.mjs'

const brief = t => t && { id: t.id, title: t.title, subject: t.subject, short: t.short || t.subject, subject_id: t.subject_id, status: t.status, unseen: t.unseen, recall: t.recall, link: t.link, due: t.due, lastDay: t.lastDay }
const source = g => g && { id: g.id, kind: g.kind, title: g.title, url: g.url, source_id: g.source_id, subject_id: g.subject_id, next: g.next, nextAt: g.plan.nextAt, done: g.plan.done, total: g.total, speed: g.speed, remaining: g.plan.remaining, last_topic: g.last_topic }

/** `again` are the PYQs that come back today: see practice.mjs. */
export function agenda(store, again = null) {
  const today = store.today(), s = store.settings(), events = store.events(), every = store.topics(events), topics = every.filter(t => !t.away && !t.paused), all = store.goals(), { usual, each } = store.room(), target = s.targetMinutes * 60
  const topicOf = new Map(every.map(t => [t.id, t])), goalOf = new Map(all.map(g => [g.id, g])), did = store.sessions({ from: today, to: today })
  // `last` is the latest session for a pick: whether it was rated, and what to open to rate it still. `about` are the topics it was used for.
  const full = t => { const mine = did.filter(x => x.todo_id === t.id), [x] = mine; return { ...t, about: [...new Set(mine.toReversed().flatMap(x => x.topics.map(t => t.title)))], topic: brief(topicOf.get(t.topic_id)) ?? null, goal: source(goalOf.get(t.goal_id)) ?? null, last: x ? { id: x.id, rating: x.topics[0]?.rating ?? null, fresh: x.topics[0]?.fresh ?? false, amount: x.amount, correct: x.correct } : null } }
  const list = store.todos().map(full), picked = new Set(list.filter(t => t.kind === 'review').map(t => t.topic_id)), going = new Set(list.map(t => t.goal_id))
  // Reviews of today: still to do, the first ones and what was forgotten before the rest; and done, with the latest rating. The others that are due have a later day.
  const review = topics.filter(t => t.due === today).sort((a, b) => (b.status === 'learning') - (a.status === 'learning') || a.recall - b.recall).map(brief), open = new Set(review.map(t => t.id))
  const rated = new Map(did.toReversed().filter(x => x.kind === 'review' || x.topics[0]?.rating).flatMap(x => x.topics).map(t => [t.id, t.rating])), done = [...rated].filter(([id]) => !open.has(id)).map(([id, rating]) => ({ ...brief(topicOf.get(id)), rating }))
  // The notes to pick from come with their memory, the most forgotten first.
  const still = review.filter(t => !picked.has(t.id)), memory = store.outlooks(still.map(t => t.id), events), notes = still.map(t => ({ ...t, memory: memory.get(t.id) })).sort((a, b) => a.memory.recall - b.memory.recall), later = topics.filter(t => t.due > today && t.natural <= today).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.recall - b.recall)).map(brief)
  // Of the day you aim for, notes come first, but leave at least half of it to go on with lectures and books.
  const goals = all.filter(g => ['playlist', 'book'].includes(g.kind) && g.status === 'active' && g.start_day <= today && g.plan.remaining > 0), part = shares(goals, Math.max(target / 2, target - (review.length + done.length) * each - (again?.seconds ?? 0)))
  const left = kind => goals.filter(g => g.kind === kind && !going.has(g.id) && (g.plan.off || part.get(g.id) >= 60)), short = new Map(every.map(t => [t.subject_id, t.short || t.subject]))
  const lecture = g => ({ ...source(g), short: short.get(g.subject_id) ?? null, seconds: g.plan.off ? 0 : Math.max(300, Math.round(part.get(g.id) / 300) * 300) })
  const book = g => { const from = g.plan.off ? null : g.plan.nextAt; return { ...source(g), short: short.get(g.subject_id) ?? null, from, to: from && Math.min(g.total, from + Math.max(1, Math.round(part.get(g.id) * g.plan.pace / 3600)) - 1) } }
  return {
    now: store.now(), today, exam: s.examDay ? { name: s.examName, day: s.examDay, days: daysBetween(today, s.examDay) } : null,
    list, topics: { started: topics.filter(t => t.startedDay === today && !(t.lastDay < today)).map(t => ({ ...brief(t), seconds: t.time.lecture + t.time.book })), review, done, later },
    scheduled: { lectures: left('playlist').map(lecture), notes, books: left('book').map(book), again: again && { count: again.questions.length, wrong: again.wrong, seconds: again.seconds } }, each: Math.round(each), last_lecture: store.lastTopic(), last_solved: store.lastSolved(),
    done: did.reduce((n, x) => n + (x.kind === 'other' ? 0 : x.focus_s), 0), usual: Math.round(usual), target,
  }
}
