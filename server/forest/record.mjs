// The study record the forest and the heatmap are drawn from: what was done on each day, and how each
// topic holds up now. Days are counted backwards, as in Memory Forest: 0 is today.
import { DAY_MS, daysBetween } from '../days.mjs'
import { KEEPS_SLIPPING, gradeOf, recalls, replay } from '../memory.mjs'
import { sittings } from '../habits.mjs'
import { MATURE_DAYS } from './trees.mjs'

const CURED_FOR = 7
/** Revisions in one day, none forgotten, that make it a clean one. */
const CLEAN = 5

export function readRecord(store) {
  const rows = store.rows(), today = store.today(), settings = store.settings(), ago = day => daysBetween(day, today)
  const work = rows.sessions.filter(s => s.day <= today)

  const all = { sessions: work, events: [...rows.events.values()].flat() }, firsts = new Set(Array.from(rows.events.values(), list => list[0]))

  /** What was done on each day, of the work whose goal `counts`. Newest first. */
  function days(counts = () => true, { sessions, events } = all) {
    const out = new Map(), at = day => { const n = ago(day); let d = out.get(n); if (!d) out.set(n, d = { seconds: 0, sessions: 0, revisions: 0, fresh: 0, questions: 0, pages: 0, focus: 0, lost: 0, topics: new Set() }); return d }
    const mine = sessions.filter(s => counts(s.goal_id))
    for (const [day, list] of Map.groupBy(mine, s => s.day)) {
      const d = at(day)
      d.sessions = sittings(list)
      for (const s of list) {
        d.seconds += s.focus_s
        if (s.source === 'timer') { d.focus += s.focus_s; d.lost += s.lost_s }
        if (s.kind === 'questions') d.questions += s.amount
        if (s.kind === 'book') d.pages += s.amount
      }
    }
    for (const e of events) {
      if (e.day > today || !counts(e.goal_id)) continue
      const d = at(e.day)
      d.topics.add(e.topic_id)
      if (firsts.has(e)) d.fresh++
      if (e.rating != null) d.revisions++
    }
    return new Map([...out].sort((a, b) => a[0] - b[0]))
  }

  /** The same for one goal after the other, without going through everything for each. */
  function daysByGoal() {
    const sessions = Map.groupBy(work, s => s.goal_id), events = Map.groupBy(all.events, e => e.goal_id)
    return id => days(undefined, { sessions: sessions.get(id) ?? [], events: events.get(id) ?? [] })
  }

  /** The topics studied so far, as the trees they belong to need them. */
  function topics() {
    const model = store.model(), before = store.now() - CURED_FOR * DAY_MS, out = new Map()
    for (const t of rows.topics) {
      if (t.recall == null || t.paused) continue // nothing rated yet: nothing is known of it
      const known = t.strength >= MATURE_DAYS, stubborn = t.lapses >= KEEPS_SLIPPING
      let cured = false
      if (stubborn && known) { const { state } = replay(model, recalls(rows.events.get(t.id)).filter(e => e.at < before), settings.cuts); cured = Boolean(state) && model.interval(state, 0.9) < MATURE_DAYS }
      out.set(t.id, { id: t.id, strength: t.strength, recall: t.recall, slipping: t.status === 'slipping', known, leech: stubborn && !known, cured })
    }
    return out
  }

  /** How many topics come up for review on each day from today on, of those studied for a goal that `counts`; and how many wanted to be back before today. */
  function due(counts = () => true, limit = 800) {
    const out = []
    let overdue = 0
    for (const t of rows.topics) {
      if (!t.due || t.paused || !rows.events.get(t.id).some(e => counts(e.goal_id))) continue
      if (t.natural < today) overdue++
      if (t.left <= limit) out[t.left] = (out[t.left] ?? 0) + 1
    }
    return { days: Array.from(out, n => n ?? 0), overdue }
  }

  /** What surprises some animals into coming. */
  function surprises() {
    const hour = ms => new Date(ms).getHours(), out = { morning: false, evening: false, clean: false }
    for (const s of work) {
      if (out.morning && out.evening) break
      const from = hour(s.started_at), to = hour(s.ended_at)
      if (from >= settings.rollover && from < 10) out.morning = true
      if (from >= 20 || to >= 20 || from < settings.rollover) out.evening = true
    }
    const byDay = new Map()
    for (const list of rows.events.values()) for (const e of recalls(list)) { const d = byDay.get(e.day) ?? byDay.set(e.day, [0, 0]).get(e.day); d[0]++; if (gradeOf(e.rating, settings.cuts) === 1) d[1]++ }
    out.clean = [...byDay.values()].some(([n, forgotten]) => n >= CLEAN && !forgotten)
    return out
  }

  return { today, days, daysByGoal, topics, due, surprises }
}
