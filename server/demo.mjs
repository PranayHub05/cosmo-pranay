// A year of made-up study for `npm run demo`: someone preparing for GATE beside their classes, with exams,
// a holiday, a memory that fades a little faster than most, and a list for today.
import { DAY_MS, addDays, dayStart, weekday } from './days.mjs'
import { createModel, recalls, replay } from './memory.mjs'
/** A real one, as YouTube listed it in December 2026: [id, seconds, title] of each video. So there is something to play. */
import REAL from './demo-playlist.json' with { type: 'json' }

const DAYS = 420, HOUR = 3_600_000
const THEIRS = createModel({ scale: 0.75 })

/** Always the same year: a small seeded generator (mulberry32). */
function dice(seed) {
  const next = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  return { next, between: (a, b) => a + next() * (b - a), pick: list => list[Math.floor(next() * list.length)], chance: p => next() < p }
}

const lectures = (names, from, to, r) => names.map(title => ({ title, seconds: Math.round(r.between(from, to) * 60) }))
const numbered = (n, name) => Array.from({ length: n }, (_, i) => `${name} ${i + 1}`)
const chapters = list => list.map(([title, page_from]) => ({ title, page_from }))

export async function fillDemo(store, clock, bank = null) {
  const r = dice(2027), real = store.now(), today = store.today(), first = addDays(today, -DAYS), ends = n => addDays(today, n)
  const subject = Object.fromEntries(store.subjects().map(s => [s.short, s]))
  const goTo = (day, hour) => { clock.skew = Math.min(real, dayStart(day, 0) + hour * HOUR) - Date.now() }
  const add = (short, g) => store.addGoal({ subject_id: subject[short].id, ...g })
  const starts = {
    0: () => {
      add('Maths', { kind: 'book', title: 'Discrete Mathematics and Its Applications', author: 'Kenneth Rosen', total: 610, items: chapters([['Logic and proofs', 1], ['Sets and functions', 121], ['Counting', 405], ['Relations', 599]]) })
      add('Digital', { kind: 'playlist', title: 'Digital Logic, full course', author: 'Demo channel', items: lectures(numbered(64, 'Lecture'), 9, 24, r) })
    },
    90: () => add('Algo', { kind: 'book', title: 'Introduction to Algorithms', author: 'Cormen, Leiserson, Rivest, Stein', total: 640, items: chapters([['Getting started', 5], ['Divide and conquer', 65], ['Heapsort', 151], ['Quicksort', 170], ['Hash tables', 253], ['Dynamic programming', 359], ['Greedy algorithms', 414], ['Graph algorithms', 531]]) }),
    130: () => add('TOC', { kind: 'playlist', title: 'Theory of Computation, full course', author: 'Demo channel', items: lectures(numbered(72, 'Lecture'), 9, 34, r) }),
    210: () => add('Maths', { kind: 'questions', title: 'Engineering Maths previous years', total: 900 }),
    240: () => add('COA', { kind: 'playlist', title: 'Computer Organization, full course', author: 'Demo channel', items: lectures(numbered(55, 'Lecture'), 14, 38, r) }),
    322: () => add('OS', { kind: 'book', title: 'Operating System Concepts', author: 'Silberschatz, Galvin, Gagne', total: 780, deadline: ends(45), items: chapters([['Introduction', 3], ['Processes', 105], ['Threads', 159], ['CPU scheduling', 199], ['Synchronization', 257], ['Deadlocks', 317], ['Main memory', 349], ['Virtual memory', 389], ['File systems', 529]]) }),
    340: () => add('PDS', { subject_id: null, kind: 'questions', title: 'GATE CS previous years, 2010 to 2026', total: 1700, deadline: ends(35) }),
    400: () => { const { videos, ...about } = REAL; for (let i = 0; i < 48; i++) r.next(); /* as many as its made-up lectures took: the rest of the year stays as it was */ add('Networks', { kind: 'playlist', ...about, deadline: ends(21), items: videos.map(([ref, seconds, title]) => ({ ref, seconds, title })) }) },
    396: () => add('Compiler', { kind: 'book', title: 'Compilers: Principles, Techniques, and Tools', author: 'Aho, Lam, Sethi, Ullman', total: 420, items: chapters([['Introduction', 1], ['Lexical analysis', 109], ['Syntax analysis', 191], ['Syntax-directed translation', 303], ['Intermediate code', 357]]) }),
    402: () => add('DBMS', { kind: 'playlist', title: 'Database Systems, full course', author: 'Demo channel', items: lectures(numbered(58, 'Lecture'), 12, 36, r) }),
    404: () => add('Aptitude', { kind: 'hours', title: 'Aptitude practice', total: 30 * 3600, per_day: 30 * 60 }),
  }

  const away = d => (d > 326 && d < 337) || (d > 186 && d < 190) // semester exams, a holiday
  /** The topic a goal is at: as far along the subject as along the goal. Questions are on something known, or mixed. */
  const known = new Set(), topicOf = goal => { const list = Object.values(subject).filter(s => goal.subject_id == null || s.id === goal.subject_id).flatMap(s => s.topics); return goal.kind === 'questions' ? (l => (r.chance(0.75) ? r : luck).pick(l))(list.filter(t => known.has(t.id) && (!bank || left(t) > 9))) : list[Math.min(list.length - 1, Math.floor(goal.plan.done / goal.total * list.length))] }
  // How they do at previous years' questions: some topics suit them better than others, hard ones go worse, and practice helps.
  const luck = dice(41), bell = () => (luck.next() + luck.next() + luck.next() - 1.5) * 2, suits = new Map(Object.values(subject).flatMap(s => { const all = 0.4 * bell(); return s.topics.map(t => [t.id, all + 0.6 * bell() - 0.2]) }))
  const bankOf = t => (bank?.about(t.bank) ?? []).filter(q => q.type !== 'written'), solvedOf = new Map(), left = t => bankOf(t).length - (solvedOf.get(t.id) ?? 0)
  const keep = store.db.prepare('insert into attempts(question, topic_id, session_id, at, day, seconds, answer, correct) values (?, ?, ?, ?, ?, ?, ?, ?)')
  /** The next questions of a topic, the newest first, for as long as there is time. */
  function solve(topic, minutes) {
    const out = [], before = solvedOf.get(topic.id) ?? 0
    for (const q of bankOf(topic).slice(before)) {
      const guess = { one: 0.25, truth: 0.5 }[q.type] ?? 0, skill = suits.get(topic.id) + 0.28 * Math.log(1 + before + out.length) + 0.5 * bell(), right = luck.chance(guess + (1 - guess) * 0.94 / (1 + Math.exp(q.level - 2 - skill)))
      const seconds = Math.round(60 * Math.min(14, 1.7 * (q.marks ?? 1.5) * Math.exp(0.45 * bell()) * (right ? 0.9 : 1.5)))
      if (out.length && out.reduce((n, x) => n + x.seconds, seconds) > minutes * 60) break
      out.push({ q, right, seconds })
    }
    solvedOf.set(topic.id, before + out.length)
    return out
  }
  function study(goal, minutes, d, more = {}) {
    const next = goal.plan.nextAt, topic = topicOf(goal)
    if (topic) known.add(topic.id)
    const solved = goal.kind === 'questions' && bank && topic ? solve(topic, minutes) : []
    const did = goal.kind === 'book' && next ? { from_at: next, to_at: Math.min(goal.total, next + Math.round(minutes / 60 * r.between(8, 13))) }
      : goal.kind === 'questions' ? (n => (solved.length ? { amount: solved.length, correct: solved.filter(x => x.right).length } : { amount: n, correct: Math.round(n * 0.6) }))(Math.round(minutes / 60 * r.between(8, 14)))
        : goal.kind === 'playlist' ? { fresh: r.chance(0.6) } : {}
    const { id } = store.saveSession({ goal_id: goal.id, topic_id: topic?.id ?? null, source: r.chance(0.85) ? 'timer' : 'manual', started_at: store.now() - minutes * 60_000, ended_at: store.now(), focus_s: minutes * 60, lost_s: Math.round(r.next() ** 2 * 900), distractions: Math.floor(r.between(0, 4 - d / DAYS * 2)), ...did, ...more })
    let at = store.now() - solved.reduce((n, x) => n + x.seconds, 0) * 1000
    for (const { q, right, seconds } of solved) keep.run(q.id, topic.id, id, at += seconds * 1000, store.today(), seconds, right ? q.answer : '-', Number(right))
  }
  function review(topic, minutes, more = {}) {
    const { state, last } = replay(THEIRS, recalls(store.topic(topic.id).history)), kept = !last || r.chance(THEIRS.recall(state, (store.now() - last.at) / DAY_MS))
    store.saveSession({ topic_id: topic.id, kind: 'review', source: 'timer', rating: kept ? Math.round(r.between(5, 10)) : Math.round(r.between(1, 3)), started_at: store.now() - minutes * 60_000, ended_at: store.now(), focus_s: minutes * 60, ...more })
  }

  // Half of the time goes to lectures from elsewhere, with notes: topic by topic, an evening or two or three on each.
  const course = ['Digital', 'Maths', 'Algo', 'PDS', 'TOC', 'COA', 'OS', 'DBMS', 'Networks', 'Compiler'].flatMap(s => subject[s].topics).slice(0, 82)
  let at = 0
  function watch(minutes) {
    store.saveSession({ topic_id: course[at].id, fresh: true, source: 'timer', started_at: store.now() - minutes * 60_000, ended_at: store.now(), focus_s: minutes * 60, lost_s: Math.round(r.next() ** 2 * 900), distractions: Math.floor(r.between(0, 3)) })
    known.add(course[at].id)
    if (r.chance(0.42) && at < course.length - 1) at++
  }

  for (let d = 0; d < DAYS; d++) {
    const day = addDays(first, d), late = d > DAYS - 37 // the last five weeks: every day counts
    if (starts[d]) { goTo(day, 8); starts[d]() }
    if (away(d) || (!late && r.chance(weekday(day) === 0 ? 0.34 : 0.14))) continue
    let hour = weekday(day) % 6 === 0 ? r.between(8.5, 11) : r.between(16.5, 19)
    for (let b = Math.max(1, Math.round(r.between(0.6, late ? 2.8 : 2))); b > 0; b--) {
      const goal = r.pick(store.goals('active').filter(g => g.plan.remaining > 0)), minutes = Math.round(r.pick([50, 60, 90, 90, 90, 75]) * r.between(0.8, 1))
      if (!goal || hour > 21.5) break
      goTo(day, hour + minutes / 60)
      if (r.chance(0.55)) watch(minutes); else study(goal, minutes, d)
      hour += minutes / 60 + r.between(0.1, 0.8)
    }
    if (d > DAYS - 9 || r.chance(0.1)) continue // the last days' reviews are still waiting
    goTo(day, hour)
    for (const topic of store.topics().filter(t => t.due === day)) {
      const minutes = Math.round(r.between(12, 30))
      if (hour + minutes / 60 > 24.5) break
      goTo(day, hour += minutes / 60)
      review(topic, minutes)
      hour += 0.05
    }
  }

  store.saveSettings({ targetMinutes: 210 })
  await store.settled(); await store.refit(true)

  // Yesterday something was left; today two things are done and two are still to do.
  goTo(ends(-1), 20); store.addTodo({ kind: 'study', topic_id: subject.Networks.topics.find(t => t.name === 'TCP flow control').id })
  goTo(today, 23)
  const due = store.topics().filter(t => t.due === today), named = title => store.goals('active').find(g => g.title.startsWith(title)), pick = p => store.addTodo(p).id
  const [seen, one, , two] = [named('Database Systems'), due[0], null, due[1]], a = pick({ kind: 'study', goal_id: seen.id }), b = one && pick({ kind: 'review', topic_id: one.id })
  study(seen, 50, DAYS, { todo_id: a, source: 'timer', fresh: true, started_at: store.now() - 100 * 60_000, ended_at: store.now() - 50 * 60_000 })
  if (one) review(one, 20, { todo_id: b, started_at: store.now() - 25 * 60_000, ended_at: store.now() - 5 * 60_000 })
  if (two) pick({ kind: 'review', topic_id: two.id })
  pick({ kind: 'study', goal_id: named('Compilers').id })
  store.mark(ends(-86), 'exam', 'Mock test 1'); store.mark(ends(14), 'exam', 'Mock test 4')
  clock.skew = 0
}
