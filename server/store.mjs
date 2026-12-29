// Everything the app can do to its data. The API is a thin layer over this, and so are the tests.
import { bringUpToDate, openDb, transaction } from './db.mjs'
import { DAY_MS, addDays, dayOf, daysBetween, isDay } from './days.mjs'
import { UserError, need } from './errors.mjs'
import { DEFAULT_SETTINGS, cleanSettings, knownSettings } from './settings.mjs'
import { DEFAULT_FIT, createModel, curves, describe, fit, gradeOf, preview, recalls, replay, outlook } from './memory.mjs'
import { LAST_STRETCH, capacity, turns } from './calendar.mjs'
import { knownForest } from './forest/config.mjs'
import { alsoCalled } from './terms.mjs'
import { estimate, history, newlySeen, pagesIn, planGoal, progress, schedule, union, videosOf } from './plan.mjs'

const KINDS = ['playlist', 'book', 'questions', 'hours']

/** The things to do for a topic: something new (a lecture, or a book), its notes, its questions, and anything else. */
const PICKS = ['study', 'review', 'solve', 'other']

export const LONGEST_SESSION = 16 * 3600
/** Longer on one question, and you were away. */
export const LONGEST_QUESTION = 30 * 60

const str = (v, max, name) => {
  const s = typeof v === 'string' ? v.trim() : ''
  need(s.length <= max, `The ${name} can be at most ${max} characters long.`)
  return s
}
const whole = (v, name, min = 0, max = 1e6) => {
  need(Number.isInteger(v) && v >= min && v <= max, `The ${name} must be a whole number from ${min} to ${max}.`)
  return v
}
const amount = (v, name, min = 0, max = 1e9) => {
  need(typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max, `The ${name} isn't a number I can use.`)
  return v
}
const maybe = (v, check) => (v == null || v === '' ? null : check(v))
const day = name => v => (need(isDay(v), `The ${name} isn't a date.`), v)
const link = v => {
  const s = str(v, 2000, 'link')
  need(!s || /^(https?:\/\/|obsidian:\/\/|notion:\/\/|onenote:|file:\/\/\/)/i.test(s), 'A link should start with https://, or be an obsidian://, notion://, onenote: or file:/// link.')
  return s
}

const plain = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})

/** Puts the rows of an export into these tables, in place of what is there. */
function fill(db, tables, data) {
  for (const t of tables.toReversed()) db.prepare(`delete from ${t}`).run()
  for (const t of tables) {
    const known = new Set(db.prepare(`select name from pragma_table_info('${t}')`).all().map(c => c.name))
    for (const row of data[t]) {
      need(row && typeof row === 'object', 'That file has data Cosmo does not know.')
      const cols = Object.keys(row)
      need(cols.length && cols.every(c => known.has(c)), 'That file has data Cosmo does not know.')
      db.prepare(`insert into ${t}(${cols.join(', ')}) values (${cols.map(() => '?').join(', ')})`).run(...Object.values(row))
    }
  }
}

const DAYS = { sessions: ['day'], todos: ['day'], marks: ['day'], attempts: ['day'], tests: ['day'], goals: ['start_day', 'deadline', 'finished_day'] }
const IMPOSSIBLE = { subjects: 'marks not between 0 and 100', sessions: 'focus_s > 86400 or lost_s < 0 or amount < 0 or distractions < 0 or started_at < 0 or ended_at < started_at or correct < 0 or correct > amount', goal_items: 'seconds < 0 or page_from < 1 or page_to < page_from', goals: 'done_before < 0', session_topics: 'correct > amount' }
/** Someone may have changed an exported file by hand. What the screens would never have let in stays out. */
function sound(db) {
  for (const [table, columns] of Object.entries(DAYS)) for (const c of columns) for (const { v } of db.prepare(`select distinct ${c} v from ${table} where ${c} is not null`).all()) need(isDay(v), `That file has a date that doesn’t exist: “${String(v).slice(0, 20)}”. Nothing was changed.`)
  for (const [table, what] of Object.entries(IMPOSSIBLE)) need(!db.prepare(`select 1 from ${table} where ${what}`).get(), 'That file has numbers that can’t be, such as a negative time. Nothing was changed.')
}

/** Said when a file breaks the rules of the data itself. The log has the details. */
function unread(e) {
  if (e instanceof UserError) return e
  console.error('Could not import:', e)
  return new UserError('That file couldn’t be read: it is damaged, or its parts don’t fit together. Nothing was changed.')
}

/** An export of an older Cosmo as this one would have written it: it goes into a data file of its own version, which then takes all the steps since. */
function asOfToday(data) {
  const old = openDb(':memory:', { upTo: data.version })
  try {
    old.exec('pragma foreign_keys = off')
    const tables = old.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name <> 'settings' order by rowid").all().map(t => t.name)
    need(tables.every(t => Array.isArray(data[t])), "That isn't a file exported from Cosmo.")
    fill(old, tables, data)
    for (const [key, value] of [['app', data.settings], ['forest', data.forest], ['forestState', data.forestState]]) old.prepare('insert into settings(key, value) values (?, ?) on conflict(key) do update set value = excluded.value').run(key, JSON.stringify(value ?? {}))
    bringUpToDate(old)
    return createStore(old).exportAll()
  } catch (e) { throw unread(e) } finally { old.close() }
}

export function createStore(db, { clock = Date.now } = {}) {
  const prepared = new Map()
  const q = sql => {
    if (!prepared.has(sql)) prepared.set(sql, db.prepare(sql))
    return prepared.get(sql)
  }
  const tx = work => transaction(db, work)
  const now = () => Math.round(clock())

  // ---- small things kept as JSON: settings, the running timer, the fitted memory, the forest's own state

  const read = (key, fallback = null) => { const r = q('select value from settings where key = ?').get(key); return r ? JSON.parse(r.value) : fallback }
  const write = (key, value) => { q('insert into settings(key, value) values (?, ?) on conflict(key) do update set value = excluded.value').run(key, JSON.stringify(value)) }

  const settings = () => ({ ...DEFAULT_SETTINGS, ...read('app', {}) })
  function saveSettings(patch) {
    cleanSettings(patch)
    // All of it or nothing: a day that begins at another hour moves what was done around it.
    tx(() => {
      const { rollover: old } = settings(), next = patch.rollover ?? old
      write('app', { ...read('app', {}), ...patch })
      if (next === old) return
      for (const [table, at] of [['sessions', 'started_at'], ['todos', 'created_at'], ['attempts', 'at'], ['tests', 'at']]) for (const x of q(`select id, day, ${at} at from ${table}`).all()) {
        const day = dayOf(x.at, next)
        if (x.day !== day && (table === 'sessions' || x.day === dayOf(x.at, old))) q(`update ${table} set day = ? where id = ?`).run(day, x.id)
      }
    })
    if (patch.cuts) refit(true)
    return settings()
  }

  const today = () => dayOf(now(), settings().rollover)

  // ---- memory

  const params = () => read('fit', DEFAULT_FIT)
  const options = (s = settings()) => ({ now: now(), today: today(), retention: s.retention, cuts: s.cuts })

  /**
   * Every topic of a session, with what the shares in it come to. The topic the session itself is about has no share of its own: it gets all that is left over.
   * In data from before Cosmo's first version there can be two of those (`among`, and which one it is): they divide it.
   */
  const ABOUT = `(select *, coalesce(sum(seconds) over whole, 0) seconds_out, coalesce(sum(amount) over whole, 0) amount_out, coalesce(sum(correct) over whole, 0) correct_out,
      count(*) filter (where seconds is null) over whole among, row_number() over (partition by session_id, seconds is null order by topic_id) nth from session_topics window whole as (partition by session_id)) st join sessions s on s.id = st.session_id`
  const PART = (of, what) => { const left = `max(0, s.${of} - st.${what}_out)`; return `case when st.seconds is not null then st.${what} when st.among = 1 then ${left} else ${left} * st.nth / st.among - ${left} * (st.nth - 1) / st.among end` }
  /**
   * Every minute and every question once: by topic, and what belongs to none. All sums of a topic, a subject or a period are made of these.
   * Something else you did for a topic isn't in them: it is only in the topic's history and in the log of its day.
   */
  const PIECES = `select s.id, s.day, s.ended_at at, s.kind, st.topic_id topic, t.subject_id subject, st.seconds is not null share, st.rating, st.fresh, ${PART('focus_s', 'seconds')} seconds, ${PART('amount', 'amount')} amount, ${PART('correct', 'correct')} correct
      from ${ABOUT} join topics t on t.id = st.topic_id where s.kind <> 'other'
    union all select s.id, s.day, s.ended_at, s.kind, null, s.subject_id, 0, null, 0, max(0, s.focus_s - coalesce(sum(o.seconds), 0)), max(0, s.amount - coalesce(sum(o.amount), 0)), max(0, s.correct - coalesce(sum(o.correct), 0))
      from sessions s left join session_topics o on o.session_id = s.id where s.kind <> 'other' group by s.id having count(o.topic_id) = count(o.seconds)`
  const pieces = () => q(`${PIECES} order by at, id`).all()

  /** topic id -> every session about it, oldest first */
  function events() {
    const rows = q(`select st.topic_id, s.ended_at at, s.day, s.kind, st.rating, st.fresh, s.id session_id, s.goal_id, ${PART('focus_s', 'seconds')} seconds from ${ABOUT} where s.kind <> 'other' order by s.ended_at, s.id`).all()
    return Map.groupBy(rows, r => r.topic_id)
  }

  /** What a day of yours holds, going by the last two weeks and the time your reviews take. */
  function room(s = settings(), now = today()) {
    return capacity({ target: s.targetMinutes * 60, days: q("select sum(focus_s) n from sessions where kind <> 'other' and day between ? and ? group by day having n > 0").all(addDays(now, -14), addDays(now, -1)).map(r => r.n),
      reviews: q("select focus_s n from sessions where kind = 'review' and focus_s > 0 order by started_at desc limit 20").all().map(r => r.n) })
  }

  const TOPICS = 'select t.*, t.name title, s.name subject, s.short, s.archived from topics t join subjects s on s.id = t.subject_id'
  /** Neither notes nor questions nor something else: a lecture, or a book. */
  const LECTURE = "s.kind not in ('review', 'questions', 'other')"
  /** What the sessions about a topic come to: the time of its lectures, books, notes and questions, and how the questions went. How its notes stand is for the memory model to say. */
  const DONE = `select topic id, sum(seconds) seconds, ${[['lecture', "kind not in ('review', 'questions', 'book')"], ['book', "kind = 'book'"], ['notes', "kind = 'review'"], ['pyqs', "kind = 'questions'"]].map(([name, is]) => `sum(iif(${is}, seconds, 0)) ${name}`).join(', ')},
    min(iif(kind not in ('review', 'questions'), day, null)) startedDay, max(iif(kind not in ('review', 'questions', 'book'), day, null)) lectureDay, max(iif(kind = 'book', day, null)) bookDay,
    sum(iif(kind = 'questions', amount, 0)) solved, max(iif(kind = 'questions' and amount > 0, day, null)) solvedDay, sum(iif(correct is not null, amount, 0)) marked, sum(coalesce(correct, 0)) correct from (${PIECES}) where topic is not null group by topic`

  /**
   * Every topic as it stands. `natural` is the day FSRS would have it back, `due` the day it gets: the same one or
   * later, when the days before it are full. Before the exam it can be earlier too.
   */
  function topics(all = events()) {
    const s = settings(), opts = options(s), model = createModel(params()), none = { seconds: 0, time: { lecture: 0, book: 0, notes: 0, pyqs: 0 }, startedDay: null, lectureDay: null, bookDay: null, solved: 0, solvedDay: null, marked: 0, correct: 0 }
    const done = new Map(q(DONE).all().map(({ lecture, book, notes, pyqs, ...r }) => [r.id, { ...r, time: { lecture, book, notes, pyqs } }]))
    const list = q(`${TOPICS} order by t.subject_id, t.position, t.id`).all().map(t => ({ ...t, ...(done.get(t.id) ?? none), studiedDay: all.get(t.id)?.at(-1).day ?? null, ...describe(model, all.get(t.id) ?? [], opts) }))
    const reviewed = q("select count(distinct st.topic_id) n from session_topics st join sessions s on s.id = st.session_id where s.day = ? and s.kind = 'review'").get(opts.today).n
    const day = turns(list.filter(t => t.due && !t.paused && !t.archived).map(t => ({ ...t, learning: t.status === 'learning' })), {
      today: opts.today, studyDays: s.studyDays, room: room(s, opts.today).room, done: reviewed, exam: s.examDay > opts.today ? s.examDay : null,
      recall: (t, on) => (t.state ? model.recall(t.state, daysBetween(t.lastDay, on)) : 0),
    })
    return list.map(({ state, at, archived, ...t }) => { const due = day.get(t.id) ?? t.due; return { ...t, terms: alsoCalled(t.name), away: Boolean(archived), natural: t.due, due, left: due && daysBetween(opts.today, due) } })
  }

  function subjects() {
    const bySubject = Map.groupBy(topics(), t => t.subject_id), spent = new Map(q(`select subject id, sum(seconds) s from (${PIECES}) group by subject`).all().map(r => [r.id, r.s]))
    return q('select * from subjects order by position, id').all().map(s => ({ ...s, seconds: spent.get(s.id) ?? 0, topics: bySubject.get(s.id) ?? [] }))
  }

  function topic(id) {
    const all = events(), t = topics(all).find(t => t.id === id)
    need(t, 'That topic no longer exists.', 404)
    const model = createModel(params()), opts = options(), past = all.get(id) ?? [], { examDay } = settings(), last = examDay > opts.today && daysBetween(opts.today, addDays(examDay, -LAST_STRETCH))
    // What would wait past the last stretch before the exam comes back in it.
    return { ...t, choices: preview(model, past, opts).map(c => ({ ...c, late: last !== false && c.days > Math.max(1, last) })), history: [...past, ...q("select s.ended_at at, s.day, s.kind, st.rating, st.fresh, s.id session_id, s.focus_s seconds, s.note from session_topics st join sessions s on s.id = st.session_id where st.topic_id = ? and s.kind = 'other'").all(id)].sort((a, b) => a.at - b.at).map(({ topic_id, goal_id, ...e }) => ({ ...e, fresh: Boolean(e.fresh) })), curve: curveOf(model, recalls(past), opts, t.due), material: materialOf(id) }
  }

  /** Where a topic was learned from: time on a playlist, pages of a book. */
  function materialOf(id) {
    const rows = q(`select s.goal_id, g.title, g.kind, s.focus_s, s.from_at, s.to_at from session_topics st join sessions s on s.id = st.session_id join goals g on g.id = s.goal_id where st.topic_id = ? and ${LECTURE} order by s.started_at`).all(id)
    return [...Map.groupBy(rows, r => r.goal_id)].map(([goalId, list]) => ({ goal_id: goalId, title: list[0].title, kind: list[0].kind, seconds: list.reduce((n, r) => n + r.focus_s, 0), pages: union(list.filter(r => r.from_at != null).map(r => [r.from_at, r.to_at])) }))
  }

  /** The topic's memory over time, as it was between revisions and as it will be until past the next one. */
  function curveOf(model, past, opts, due) {
    if (!past.length) return []
    const points = []
    for (let i = 0; i < past.length; i++) {
      const { state } = replay(model, past.slice(0, i + 1), opts.cuts)
      const from = past[i].at, end = past[i + 1]?.at ?? Math.max(opts.now, from + daysBetween(past[i].day, due) * DAY_MS * 1.4)
      for (let k = 0; k <= 16; k++) { const at = from + (end - from) * k / 16; points.push([Math.round(at), Math.round(model.recall(state, (at - from) / DAY_MS) * 1000) / 1000]) }
    }
    return points
  }

  /** Where the memory of each of these topics is going. */
  function outlooks(ids, all = events()) { const model = createModel(params()), opts = options(); return new Map(ids.map(id => [id, outlook(model, all.get(id), opts)])) }

  let fitting = null
  /** Learns your memory again, in the background, once there is enough new to learn from. */
  function refit(force = false) {
    const all = [...events().values()], have = all.reduce((n, e) => n + Math.max(0, recalls(e).length - 1), 0)
    const { seen = 0 } = params()
    if (fitting || (!force && Math.abs(have - seen) < Math.max(3, seen / 10))) return fitting
    const cuts = settings().cuts
    fitting = fit(all.map(recalls), cuts)
      .then(f => write('fit', { ...f, seen: have, at: now() }))
      .catch(e => console.error('Could not fit your memory curve:', e))
      .finally(() => { fitting = null })
    return fitting
  }

  // ---- subjects and topics

  const subjectExists = id => need(id != null && q('select 1 from subjects where id = ?').get(id), 'That subject no longer exists.', 404)
  const topicExists = id => need(Number.isInteger(id) && q('select 1 from topics where id = ?').get(id), 'That topic no longer exists.', 404)
  const last = (table, where = '1') => q(`select coalesce(max(position), -1) + 1 n from ${table} where ${where}`).get().n

  function addSubject({ name, short }) {
    const n = str(name, 100, 'name')
    need(n, 'Give the subject a name.')
    return { id: Number(q('insert into subjects(name, short, position, created_at) values (?, ?, ?, ?)').run(n, str(short, 20, 'short name'), last('subjects'), now()).lastInsertRowid) }
  }
  const editSubject = (id, p) => update('subjects', id, {
    name: p.name !== undefined && (need(str(p.name, 100, 'name'), 'Give the subject a name.'), str(p.name, 100, 'name')),
    short: p.short !== undefined && str(p.short, 20, 'short name'), archived: p.archived !== undefined && Number(Boolean(p.archived)),
  })
  function removeSubject(id) { tx(() => { need(q('delete from subjects where id = ?').run(id).changes, 'That subject is already gone.', 404); offTheClock() }) }

  /** What was deleted is no longer what the block on the clock is about, nor the one before the break. A number that is free again may soon belong to something else. */
  function offTheClock() {
    const there = (table, id) => (id != null && q(`select 1 from ${table} where id = ?`).get(id) ? id : null)
    const clean = s => {
      if (!s) return s
      const { video, watched, ...rest } = s, out = { ...s, goal_id: there('goals', s.goal_id), topic_id: there('topics', s.topic_id), todo_id: there('todos', s.todo_id) }
      // Without its playlist the clock is worked by hand.
      if (video && out.goal_id == null) { delete out.video; delete out.watched }
      if ('session_id' in rest) out.session_id = there('sessions', s.session_id)
      if (s.goesOn) out.goesOn = { ...s.goesOn, id: there('sessions', s.goesOn.id) }
      if (s.back) out.back = clean(s.back)
      return out
    }
    const s = read('timer'), next = clean(s)
    if (s && JSON.stringify(next) !== JSON.stringify(s)) write('timer', { ...next, rev: (s.rev ?? 0) + 1 })
  }

  function addTopic({ subject_id: subjectId, name, section, notes, link: url }) {
    subjectExists(subjectId)
    const names = String(name ?? '').split('\n').map(n => str(n, 200, 'name')).filter(Boolean) // a pasted list makes a topic of each line
    need(names.length, 'Give the topic a name.')
    return tx(() => names.map(n => Number(q('insert into topics(subject_id, section, name, bank, notes, link, position, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(subjectId, str(section, 100, 'section'), n, n, str(notes, 20000, 'notes'), link(url), last('topics', `subject_id = ${Number(subjectId)}`), now()).lastInsertRowid)))
  }
  function editTopic(id, p) {
    if (p.subject_id !== undefined) subjectExists(p.subject_id)
    return update('topics', id, {
      name: p.name !== undefined && (need(str(p.name, 200, 'name'), 'Give the topic a name.'), str(p.name, 200, 'name')),
      section: p.section !== undefined && str(p.section, 100, 'section'), subject_id: p.subject_id !== undefined && p.subject_id,
      notes: p.notes !== undefined && str(p.notes, 20000, 'notes'), link: p.link !== undefined && link(p.link), paused: p.paused !== undefined && Number(Boolean(p.paused)),
    })
  }
  function removeTopic(id) { tx(() => { need(q('delete from topics where id = ?').run(id).changes, 'That topic is already gone.', 404); offTheClock() }) }

  /** Sets the columns whose value isn't `false` (which stands for "not in this patch"). */
  function update(table, id, columns) {
    const set = Object.entries(columns).filter(([, v]) => v !== false)
    if (set.length) need(q(`update ${table} set ${set.map(([k]) => `${k} = ?`).join(', ')} where id = ?`).run(...set.map(([, v]) => v), id).changes, 'That no longer exists.', 404)
  }

  const inOrder = ids => need(ids.every(Number.isInteger), 'Only what is on the list can be put in order.')

  // ---- goals

  const goalRow = id => { const g = q('select * from goals where id = ?').get(id); need(g, 'That goal no longer exists.', 404); return g }
  const itemsOf = id => q('select * from goal_items where goal_id = ? order by position').all(id)
  const sessionsOf = id => q('select * from sessions where goal_id = ? order by started_at').all(id)
  const withItems = g => ({ ...g, items: itemsOf(g.id) })

  /** How you usually do with this kind of goal, judged by the others of its kind. */
  const past = (kind, except, speed, of = sessionsOf) => history(kind, q('select * from goals where kind = ? and id is not ?').all(kind, except ?? null), of, today(), speed)

  const planning = () => ({ today: today(), studyDays: settings().studyDays })
  const planned = (g, of = sessionsOf) => { const { pace, perDay } = past(g.kind, g.id, g.speed, of); return { ...g, plan: planGoal(g, of(g.id), { ...planning(), usual: pace, usualDaily: perDay }) } }

  /** The chapter a book goes on in. */
  const chapterOf = g => (g.kind === 'book' && g.items.find(i => i.page_from <= g.plan.nextAt && i.page_to >= g.plan.nextAt)) || null
  /** The topic a goal was used for last; without a goal, that of the last lecture from elsewhere. */
  const lastTopic = (id = null) => q(`select st.topic_id id from session_topics st join sessions s on s.id = st.session_id where s.goal_id is ? and (s.goal_id is not null or ${LECTURE}) and st.seconds is null order by s.started_at desc, s.id desc limit 1`).get(id)?.id ?? null
  /** The topic questions were solved on last. */
  const lastSolved = () => q("select st.topic_id id from session_topics st join sessions s on s.id = st.session_id where s.kind = 'questions' and st.seconds is null order by s.started_at desc, s.id desc limit 1").get()?.id ?? null

  function goals(status) {
    const rows = status ? q('select * from goals where status = ? order by position, id').all(status) : q("select * from goals order by status = 'archived', status = 'done', position, id").all()
    const got = new Map(), of = id => { if (!got.has(id)) got.set(id, sessionsOf(id)); return got.get(id) } // each is judged by the others, too
    return rows.map(g => { const p = planned(withItems(g), of), { items, ...rest } = p; return { ...rest, count: items.length, next: chapterOf(p)?.title ?? null, last_topic: lastTopic(g.id) } })
  }

  /** The videos of a playlist that can be played here, with what was watched of each and where to go on. Null for what isn't one, or was typed in by hand. */
  function videos(id) {
    const g = withItems(goalRow(id))
    return g.kind === 'playlist' && g.items.some(i => i.ref) ? videosOf(g.items, watchedOf(id), progress(g, sessionsOf(id)).done) : null
  }
  /** The stretches watched of a playlist. A session that belongs to another one now keeps its own, but they count only once it is back. */
  const watchedOf = id => q('select w.* from watched w join goal_items i on i.id = w.item_id join sessions s on s.id = w.session_id where i.goal_id = ? and s.goal_id = i.goal_id order by w.at, w.id').all(id)
  /** What the player saw says how far a playlist is, whatever the clock or you say about the time. Each session counts what none before it had seen, so that changing or deleting one leaves the others right. */
  function recount(id) {
    const g = withItems(goalRow(id)), own = Map.groupBy(watchedOf(id), w => w.session_id), seen = new Map()
    for (const s of own.size ? sessionsOf(id) : []) {
      const mine = own.get(s.id); if (!mine) continue
      const amount = newlySeen(g.items, [...new Set(mine.map(w => w.item_id))].flatMap(v => seen.get(v) ?? []), mine)
      if (amount !== s.amount) q('update sessions set amount = ? where id = ?').run(amount, s.id)
      for (const w of mine) seen.set(w.item_id, [...(seen.get(w.item_id) ?? []), w])
    }
  }

  function goal(id) {
    const g = planned(withItems(goalRow(id))), seen = videos(id)
    return { ...g, ...(seen && { items: seen.items.map(v => ({ ...v, at: seen.from(v).at })), next_video: seen.next }), last_topic: lastTopic(id), sessions: sessionRows('s.goal_id = ?', id), schedule: g.status === 'active' ? schedule(g, g.plan, planning()) : [] }
  }

  const TOTAL = { playlist: 'length', book: 'number of pages', questions: 'number of questions', hours: 'number of hours' }

  function cleanItems(kind, items, total) {
    if (kind === 'playlist') return items.map((v, i) => ({ position: i + 1, title: str(v.title, 500, 'video title') || `Video ${i + 1}`, seconds: amount(v.seconds, 'video length', 1), page_from: null, page_to: null, ref: str(v.ref ?? v.id, 40, 'video id') }))
    if (kind !== 'book') return []
    const rows = items.filter(c => str(c.title, 500, 'chapter title') || c.page_from).map(c => ({ title: str(c.title, 500, 'chapter title'), page_from: whole(c.page_from, `first page of “${c.title}”`, 1, total) })).sort((a, b) => a.page_from - b.page_from)
    // Books list only where chapters begin: each one runs up to the next.
    return rows.map((c, i) => ({ position: i + 1, title: c.title || `Chapter ${i + 1}`, seconds: null, page_from: c.page_from, page_to: Math.max(c.page_from, (rows[i + 1]?.page_from ?? total + 1) - 1), ref: '' }))
  }
  function putItems(id, items) {
    for (const i of items) q('insert into goal_items(goal_id, position, title, seconds, page_from, page_to, ref) values (?, ?, ?, ?, ?, ?, ?)').run(id, i.position, i.title, i.seconds, i.page_from, i.page_to, i.ref)
  }

  function addGoal(input) {
    const kind = input.kind
    need(KINDS.includes(kind), 'A goal is a playlist, a book, a number of questions, or a number of hours.')
    const title = str(input.title, 300, 'title')
    need(title, 'Give the goal a name.')
    if (input.subject_id != null) subjectExists(input.subject_id)
    const videos = kind === 'playlist' && input.items?.length ? cleanItems(kind, input.items) : null
    const total = videos ? videos.reduce((n, v) => n + v.seconds, 0) : kind === 'book' || kind === 'questions' ? whole(input.total, TOTAL[kind], 1) : amount(input.total, TOTAL[kind], 60)
    const items = videos ?? cleanItems(kind, input.items ?? [], total)
    const start = maybe(input.start_day, day('start date')) ?? today(), deadline = maybe(input.deadline, day('end date'))
    need(!deadline || deadline >= start, 'The end date is before the start date.')
    return tx(() => {
      const id = Number(q(`insert into goals(kind, title, subject_id, total, speed, url, source_id, author, done_before, start_day, deadline, per_day, position, created_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(kind, title, input.subject_id ?? null, total, amount(input.speed ?? 1, 'speed', 0.25, 4), link(input.url), str(input.source_id, 80, 'playlist id'), str(input.author, 200, 'author'),
        doneBefore(kind, input.done_before ?? 0, total), start, deadline, maybe(input.per_day, v => amount(v, 'amount a day', 0.01)), last('goals'), now()).lastInsertRowid)
      putItems(id, items)
      return { id }
    })
  }

  function doneBefore(kind, v, total) {
    amount(v, 'amount already done')
    need(v < total, 'That is already all of it: there would be nothing left to do.')
    return kind === 'book' ? Math.floor(v) : v
  }

  function editGoal(id, p) {
    const g = withItems(goalRow(id))
    if (p.subject_id != null) subjectExists(p.subject_id)
    const start = p.start_day !== undefined ? day('start date')(p.start_day) : g.start_day, deadline = p.deadline !== undefined ? maybe(p.deadline, day('end date')) : g.deadline
    need(!deadline || deadline >= start, 'The end date is before the start date.')
    need(p.status === undefined || ['active', 'done', 'archived'].includes(p.status), 'A goal is active, done or archived.')
    const fixed = g.kind === 'playlist' && g.items.length // its length is the sum of its videos
    const total = p.total === undefined || fixed ? g.total : g.kind === 'book' || g.kind === 'questions' ? whole(p.total, TOTAL[g.kind], 1) : amount(p.total, TOTAL[g.kind], 60)
    const readTo = g.kind === 'book' && total < g.total ? q('select max(to_at) n from sessions where goal_id = ?').get(id).n ?? 0 : 0
    need(readTo <= total, `You have read up to page ${readTo}, so the book can’t end before that.`)
    tx(() => {
      const full = isFull(id)
      if (p.items !== undefined && g.kind === 'book') { q('delete from goal_items where goal_id = ?').run(id); putItems(id, cleanItems('book', p.items, total)) }
      update('goals', id, {
        title: p.title !== undefined && (need(str(p.title, 300, 'title'), 'Give the goal a name.'), str(p.title, 300, 'title')),
        subject_id: p.subject_id !== undefined && p.subject_id, author: p.author !== undefined && str(p.author, 200, 'author'), url: p.url !== undefined && link(p.url), total,
        speed: p.speed !== undefined && amount(p.speed, 'speed', 0.25, 4), start_day: start, deadline, per_day: p.per_day !== undefined && maybe(p.per_day, v => amount(v, 'amount a day', 0.01)),
        done_before: p.done_before !== undefined && doneBefore(g.kind, p.done_before, total), in_forest: p.in_forest !== undefined && Number(Boolean(p.in_forest)),
        status: p.status !== undefined && p.status, finished_day: p.status !== undefined && (p.status === 'active' ? null : g.finished_day ?? sessionsOf(id).at(-1)?.day ?? today()),
      })
      // Sessions about a topic keep that topic's subject.
      if (p.subject_id !== undefined) q('update sessions set subject_id = ? where goal_id = ? and id not in (select session_id from session_topics)').run(p.subject_id, id)
      // Another total may finish it, or leave something to do again. What you say about that yourself stands.
      if (p.status === undefined && isFull(id) !== full) settle(id, full)
    })
  }

  function orderGoals(ids) { inOrder(ids); tx(() => ids.forEach((id, i) => q('update goals set position = ? where id = ?').run(i, id))) }

  /** Its study time stays in the record unless you say otherwise: the hours were real. */
  function removeGoal(id, { sessions = false } = {}) {
    goalRow(id)
    tx(() => {
      if (sessions) q('delete from sessions where goal_id = ?').run(id)
      q('delete from goals where id = ?').run(id)
      offTheClock()
    })
  }

  /** The playlist as it is on YouTube now: its order, its titles and lengths, what is new. A video that is gone there goes here too, unless something of it was watched. */
  function followPlaylist(id, videos) {
    return tx(() => {
      const g = withItems(goalRow(id)), full = isFull(id), seen = new Map((videosOf(g.items, watchedOf(id), progress(g, sessionsOf(id)).done)).items.map(v => [v.id, v.seen > 0])), clock = read('timer'), playing = new Set([clock, clock?.back].flatMap(s => [s?.video, ...(s?.watched ?? [])]).map(v => v?.item_id))
      const known = Map.groupBy(g.items, i => i.ref), list = cleanItems('playlist', videos).map(v => { const old = known.get(v.ref)?.shift(); return old ? { ...old, title: v.title, seconds: v.seconds } : v }), here = new Set(list.map(v => v.id))
      const gone = g.items.filter(i => !here.has(i.id)), stay = gone.filter(i => !i.ref || seen.get(i.id) || playing.has(i.id)), added = list.filter(v => v.id == null).length, was = new Map(g.items.map(i => [i.id, i.seconds])), changed = list.filter(v => v.id != null && v.seconds !== was.get(v.id)).length
      // One that stays keeps its place behind the video it came after.
      for (const i of stay) { const before = g.items.slice(0, g.items.indexOf(i)).findLast(b => list.some(v => v.id === b.id)); list.splice(before ? list.findIndex(v => v.id === before.id) + 1 : 0, 0, i) }
      for (const i of gone) if (!stay.includes(i)) q('delete from goal_items where id = ?').run(i.id)
      q('update goal_items set position = -position where goal_id = ?').run(id)
      list.forEach((v, n) => (v.id == null ? putItems(id, [{ ...v, position: n + 1 }]) : q('update goal_items set position = ?, title = ?, seconds = ? where id = ?').run(n + 1, v.title, v.seconds, v.id)))
      q("update goals set total = ?, status = case when ? > 0 and status = 'done' then 'active' else status end where id = ?").run(list.reduce((n, v) => n + v.seconds, 0), added, id)
      recount(id); settle(id, full)
      return { added, removed: gone.length - stay.length, changed }
    })
  }

  function estimateGoal(input) {
    need(KINDS.includes(input.kind), 'Unknown kind of goal.')
    const speed = amount(input.speed ?? 1, 'speed', 0.25, 4)
    return estimate({ ...input, total: amount(input.total, 'total', 0.01), speed }, { past: past(input.kind, input.except, speed), ...planning(), minutesADay: settings().targetMinutes / Math.max(1, q("select count(*) n from goals where status = 'active'").get().n + 1) })
  }

  // ---- sessions

  const SESSIONS = `select s.*, g.title goal_title, g.kind goal_kind, sub.name subject from sessions s left join goals g on g.id = s.goal_id left join subjects sub on sub.id = s.subject_id`
  function sessionRows(where, ...args) {
    const rows = q(`${SESSIONS} where ${where} order by s.started_at desc, s.id desc`).all(...args)
    const about = Map.groupBy(q(`select st.session_id, st.rating, st.fresh, st.seconds, st.amount, st.correct, t.id, t.name title, t.subject_id from session_topics st join topics t on t.id = st.topic_id where st.session_id in (select s.id from sessions s where ${where}) order by st.seconds desc, st.topic_id`).all(...args), t => t.session_id)
    // `topics` is what the session is about, `shares` are the topics of single questions in it.
    return rows.map(s => { const { own = [], part = [] } = Object.groupBy(about.get(s.id) ?? [], t => (t.seconds == null ? 'own' : 'part')); return { ...s, topics: own.map(({ session_id, seconds, amount, correct, ...t }) => ({ ...t, fresh: Boolean(t.fresh) })), shares: part.map(({ id, title, subject_id, seconds, amount, correct }) => ({ id, title, subject_id, seconds, amount, correct })) } })
  }
  const sessions = ({ from, to }) => sessionRows('s.day between ? and ?', day('first day')(from), day('last day')(to))

  function cleanSession(input) {
    const g = input.goal_id != null ? withItems(goalRow(input.goal_id)) : null, about = input.topic_id != null ? q('select subject_id from topics where id = ?').get(input.topic_id) : null
    need(input.topic_id == null || about, 'That topic no longer exists.', 404)
    if (input.subject_id != null) subjectExists(input.subject_id)
    const kind = g?.kind ?? (['review', 'questions', 'other'].includes(input.kind) ? input.kind : '')
    const started = whole(input.started_at, 'start time', 0, 4e12), focus = Math.round(input.focus_s)
    need(Number.isInteger(focus) && focus >= 0, 'Enter how long you studied.'); need(focus <= LONGEST_SESSION, `One session can be ${LONGEST_SESSION / 3600} hours long at most.`)
    const ended = whole(input.ended_at ?? started + focus * 1000, 'end time', started, 4e12)
    need(started <= now() + 60_000, 'That session is in the future.')
    const s = { goal_id: g?.id ?? null, subject_id: about?.subject_id ?? input.subject_id ?? g?.subject_id ?? null, kind, todo_id: input.todo_id != null && q('select 1 from todos where id = ?').get(input.todo_id) ? input.todo_id : null, started_at: started, ended_at: ended, day: dayOf(started, settings().rollover), focus_s: focus,
      lost_s: whole(Math.round(input.lost_s ?? 0), 'lost time', 0, 86400), distractions: whole(input.distractions ?? 0, 'number of distractions', 0, 999),
      from_at: null, to_at: null, amount: 0, correct: null, note: str(input.note, 5000, 'note') }
    if (g?.kind === 'book' && (input.from_at != null || input.to_at != null)) {
      s.from_at = whole(input.from_at ?? input.to_at, 'first page', 1, g.total)
      s.to_at = whole(input.to_at ?? input.from_at, 'last page', 1, g.total)
      need(s.from_at <= s.to_at, 'The last page comes before the first.')
      s.amount = pagesIn(g, s.from_at, s.to_at)
    } else if (g?.kind === 'playlist') s.amount = input.amount != null ? amount(input.amount, 'video time') : focus * g.speed
    else if (g?.kind === 'hours') s.amount = focus
    else if (kind === 'book' || kind === 'questions') s.amount = input.amount != null ? whole(input.amount, kind === 'book' ? 'number of pages' : 'number of questions') : 0
    if (kind === 'questions' && input.correct != null) { s.correct = whole(input.correct, 'number correct'); need(s.correct <= s.amount, 'More questions were right than were solved.') }
    need(focus > 0 || s.amount > 0, 'Enter how long you studied.')
    return { s, g }
  }

  /** The stretches of video a session is about, if any are given: those of its playlist. Null leaves the ones it has. */
  function stretchesOf(given, g) {
    if (!given) return null
    const known = g?.kind === 'playlist' && new Set(g.items.map(i => i.id))
    need(Array.isArray(given) && given.every(w => w && [w.item_id, w.from_s, w.to_s, w.at].every(n => Number.isInteger(n) && n >= 0)), 'That is not a part of a video.')
    return known ? given.filter(w => known.has(w.item_id) && w.to_s > w.from_s) : []
  }

  /** What still holds of a session being changed. Pages of one book mean nothing in another goal. */
  function leftOf(old, input) {
    const { id, day: _, kind, source, created_at, ...kept } = old
    if (old.goal_id == null) kept.kind = kind
    if (input.goal_id !== undefined && input.goal_id !== old.goal_id) {
      const to = input.goal_id == null ? input.kind ?? kind : goalRow(input.goal_id).kind, solved = kind === 'questions' && to === 'questions' // from another set they are solved all the same
      for (const k of ['from_at', 'to_at', ...(solved ? [] : ['amount', 'correct'])]) delete kept[k]
      if (solved && input.goal_id == null) kept.kind = kind
    }
    if (input.focus_s !== undefined && kind === 'playlist') delete kept.amount
    if (input.ended_at === undefined && (input.started_at !== undefined || input.focus_s !== undefined)) {
      const focus = input.focus_s ?? old.focus_s, paused = Math.max(0, old.ended_at - old.started_at - old.focus_s * 1000)
      kept.ended_at = (input.started_at ?? old.started_at) + focus * 1000 + paused
    }
    return kept
  }

  /** Pages come back the next day by themselves. A lecture does when you made notes of it, and until you say so it goes by the last one from the same source. */
  function freshByDefault({ kind, goal_id: goalId }) {
    if (['review', 'questions', 'other'].includes(kind)) return 0
    return kind === 'book' ? 1 : q(`select st.fresh from session_topics st join sessions s on s.id = st.session_id where s.goal_id is ? and ${LECTURE} order by s.started_at desc, s.id desc limit 1`).get(goalId)?.fresh ?? 0
  }

  /** Saves a session and everything that follows from it: which topic it was about, how well that is known, and whether its goal is now done. */
  function saveSession(input, id = null) {
    const old = id ? q('select * from sessions where id = ?').get(id) : null, was = old ? q('select topic_id, rating, fresh from session_topics where session_id = ? and seconds is null').get(id) : null
    need(!id || old, 'That session no longer exists.', 404)
    const { s, g } = cleanSession(old ? { ...leftOf(old, input), ...input } : input), stretches = stretchesOf(input.watched, g)
    const touched = [...new Set([old?.goal_id, g?.id].filter(x => x != null))]
    const out = tx(() => {
      const full = new Map(touched.map(t => [t, isFull(t)])), names = Object.keys(s)
      if (old) q(`update sessions set ${names.map(n => `${n} = ?`).join(', ')} where id = ?`).run(...Object.values(s), id)
      else id = Number(q(`insert into sessions(${names.join(', ')}, source, created_at) values (${names.map(() => '?').join(', ')}, ?, ?)`).run(...Object.values(s), input.source === 'timer' ? 'timer' : 'manual', now()).lastInsertRowid)
      if (!old || ['topic_id', 'rating', 'fresh'].some(k => input[k] !== undefined)) {
        const pick = k => (input[k] !== undefined ? input[k] : was?.[k] ?? null), topicId = pick('topic_id'), rating = maybe(pick('rating'), v => whole(v, 'rating', 1, 10))
        need(rating == null || topicId != null, 'Choose the topic this rating is for.')
        const fresh = Number(Boolean(pick('fresh') ?? freshByDefault(s)))
        q('delete from session_topics where session_id = ? and (seconds is null or topic_id is ?)').run(id, topicId)
        if (topicId != null) q('insert into session_topics(session_id, topic_id, rating, fresh) values (?, ?, ?, ?)').run(id, topicId, rating, fresh)
      }
      if (stretches) { q('delete from watched where session_id = ?').run(id); for (const w of stretches) q('insert into watched(session_id, item_id, from_s, to_s, at) values (?, ?, ?, ?, ?)').run(id, w.item_id, w.from_s, w.to_s, w.at) }
      share(id)
      touched.forEach(t => { recount(t); settle(t, full.get(t)) })
      return { id, finished: touched.some(t => !full.get(t) && isFull(t)) }
    })
    refit()
    return out
  }

  function removeSession(id) {
    const s = q('select * from sessions where id = ?').get(id)
    need(s, 'That session was already deleted.', 404)
    tx(() => {
      const full = s.goal_id != null && isFull(s.goal_id)
      q('delete from sessions where id = ?').run(id)
      if (s.goal_id != null) { recount(s.goal_id); settle(s.goal_id, full) }
      offTheClock()
    })
    refit()
  }

  /**
   * Works out what each topic has of a session on questions, but for the one it is about: the time of its questions, answered or not, and how they went.
   * Always from the questions themselves, so it comes to the same however often it is done, and never to more than the session has.
   */
  function share(id) {
    q('delete from session_topics where session_id = ? and seconds is not null').run(id)
    const s = q('select kind, focus_s, started_at from sessions where id = ?').get(id), test = q('select id from tests where session_id = ?').get(id); if (s?.kind !== 'questions') return
    const own = q('select topic_id from session_topics where session_id = ?').get(id)?.topic_id ?? null, went = q('select topic_id id, count(*) amount, sum(correct) correct, sum(min(seconds, ?, max(0, (at - ?) / 1000))) seconds from attempts where session_id = ? and topic_id is not null and topic_id is not ? group by topic_id').all(LONGEST_QUESTION, s.started_at, id, own)
    const parts = new Map(went.map(p => [p.id, test ? { ...p, seconds: 0 } : p]))
    if (test) for (const { id, seconds } of q('select topic_id id, sum(seconds) seconds from test_questions where test_id = ? and topic_id is not null and topic_id is not ? group by topic_id having sum(seconds) > 0 or max(answer) <> \'\'').all(test.id, own)) parts.set(id, { amount: 0, correct: 0, ...parts.get(id), id, seconds })
    const list = [...parts.values()], all = list.reduce((n, p) => n + p.seconds, 0), fit = all > s.focus_s ? s.focus_s / all : 1
    for (const p of list) q('insert into session_topics(session_id, topic_id, seconds, amount, correct) values (?, ?, ?, ?, ?)').run(id, p.id, Math.floor(p.seconds * fit), p.amount, p.correct)
  }

  /** What was solved in Practice while the clock ran on questions belongs to its block. Questions of another topic than the block's take their time along: see `share`. */
  function takeIn(id, from, to) {
    const own = q('select distinct s.id, s.goal_id, s.amount, s.correct from attempts a join sessions s on s.id = a.session_id where s.focus_s = 0 and s.id <> ? and a.at between ? and ? and not exists (select 1 from tests where session_id = s.id)').all(id, from, to)
    if (!own.length) return
    tx(() => {
      const goals = [...new Set([q('select goal_id from sessions where id = ?').get(id).goal_id, ...own.map(s => s.goal_id)])].filter(g => g != null).map(g => [g, isFull(g)])
      for (const s of own) { q('update attempts set session_id = ? where session_id = ?').run(id, s.id); q('delete from sessions where id = ?').run(s.id) }
      q('update sessions set amount = amount + ?, correct = coalesce(correct, 0) + ? where id = ?').run(own.reduce((n, s) => n + s.amount, 0), own.reduce((n, s) => n + (s.correct ?? 0), 0), id)
      share(id); for (const [g, full] of goals) settle(g, full)
    })
  }

  /** The mixed test whose time runs now, if there is one. */
  const testing = () => { const t = q('select id, at, limit_s from tests where ended_at is null order by id desc limit 1').get(); return t && now() < t.at + t.limit_s * 1000 ? t : null }

  const isFull = id => { const g = withItems(goalRow(id)); return progress(g, sessionsOf(id)).done >= g.total - 0.5 }
  function settle(id, wasFull) {
    const full = isFull(id), g = goalRow(id)
    if (full && g.status === 'active') q("update goals set status = 'done', finished_day = ? where id = ?").run(sessionsOf(id).at(-1)?.day ?? today(), id)
    else if (!full && wasFull && g.status === 'done') q("update goals set status = 'active', finished_day = null where id = ?").run(id)
  }

  // ---- today's list: what you picked for a day, and nothing you didn't

  const TODOS = 'select d.*, (select sum(focus_s) from sessions where todo_id = d.id) seconds, exists(select 1 from sessions where todo_id = d.id) done from todos d'
  const todos = () => q(`${TODOS} where day = ? order by position, id`).all(today()).map(t => ({ ...t, seconds: t.seconds ?? 0, done: Boolean(t.done) }))
  const todo = id => { const t = q(`${TODOS} where id = ?`).get(id); need(t, 'That is no longer on your list.', 404); return t }

  function addTodo({ kind, topic_id: topicId = null, goal_id: goalId = null }) {
    const about = topicId == null ? null : q('select subject_id from topics where id = ?').get(topicId)
    need(topicId == null || about, 'That topic no longer exists.', 404)
    let g = goalId == null ? null : goalRow(goalId)
    if (kind === 'study' && g?.kind === 'questions') kind = 'solve'
    need(PICKS.includes(kind) && (about || g), 'Choose a topic, a book or a playlist.')
    need(!['review', 'other'].includes(kind) || about, kind === 'review' ? 'Choose the topic to review.' : 'Choose the topic it is for.')
    if (kind === 'review' || kind === 'other') g = null
    // Questions on a topic count towards the set you are working through, if there is one it could be from.
    if (kind === 'solve' && !g) g = q("select * from goals where status = 'active' and kind = 'questions' and (subject_id is null or subject_id = ?) order by subject_id is null, position limit 1").get(about.subject_id) ?? null
    const same = todos().find(t => !t.done && t.kind === kind && t.topic_id === topicId && t.goal_id === (g?.id ?? null))
    return same ?? todo(Number(q('insert into todos(day, position, kind, topic_id, goal_id, created_at) values (?, ?, ?, ?, ?, ?)').run(today(), last('todos', `day = '${today()}'`), kind, topicId, g?.id ?? null, now()).lastInsertRowid))
  }
  function orderTodos(ids) { inOrder(ids); tx(() => ids.forEach((id, i) => q('update todos set position = ? where id = ?').run(i, id))) }
  function removeTodo(id) { need(q('delete from todos where id = ?').run(id).changes, 'That is no longer on your list.', 404) }

  // ---- marks on the heatmap

  const ICONS = ['pin', 'exam', 'trip', 'birthday', 'star', 'heart', 'done', 'sick']
  const marks = () => q('select * from marks order by day').all()
  function mark(d, icon, name) {
    need(ICONS.includes(icon), 'Unknown icon.')
    q('insert into marks(day, icon, name) values (?, ?, ?) on conflict(day) do update set icon = excluded.icon, name = excluded.name').run(day('day')(d), icon, str(name, 40, 'name'))
  }
  function unmark(d) { q('delete from marks where day = ?').run(d) }

  // ---- in and out

  const TABLES = ['subjects', 'goals', 'goal_items', 'topics', 'todos', 'sessions', 'session_topics', 'watched', 'attempts', 'marks', 'tests', 'test_questions']
  const VERSION = q('pragma user_version').get().user_version

  function exportAll() {
    const { youtubeKey, ...app } = read('app', {})
    return { app: 'cosmo', version: VERSION, exported: new Date(now()).toISOString(), settings: app, forest: read('forest', {}), forestState: read('forestState', {}), ...Object.fromEntries(TABLES.map(t => [t, q(`select * from ${t}`).all()])) }
  }

  /** Replaces everything with an exported file, of this Cosmo or an older one. The caller keeps a backup. */
  function importAll(data) {
    need(data?.app === 'cosmo' && Number.isInteger(data.version) && data.version > 0, "That isn't a file exported from Cosmo.")
    need(data.version <= VERSION, 'That file comes from a newer Cosmo. Update the app, then try again.')
    if (data.version < VERSION) data = asOfToday(data)
    need(TABLES.every(t => Array.isArray(data[t])), "That isn't a file exported from Cosmo.")
    const settingsIn = knownSettings(data.settings)
    try {
      tx(() => {
        db.exec('pragma defer_foreign_keys = on')
        fill(db, TABLES, data); sound(db)
        write('app', { ...settingsIn, youtubeKey: read('app', {}).youtubeKey ?? '' })
        write('forest', knownForest(data.forest))
        write('forestState', plain(data.forestState))
        q("delete from settings where key in ('timer', 'fit')").run()
      })
    } catch (e) { throw unread(e) }
    return refit(true)
  }

  /** Stretches of days, given as [first, last]: what was studied, and what comes up for review in them. */
  function log(ranges) {
    for (const [a, b] of ranges) { day('first day')(a); day('last day')(b) }
    const inside = d => ranges.some(([a, b]) => d >= a && d <= b), from = ranges.map(r => r[0]).sort()[0], to = ranges.map(r => r[1]).sort().at(-1)
    return { sessions: sessions({ from, to }).filter(s => inside(s.day)), due: topics().filter(t => t.due && !t.paused && !t.away && inside(t.due)).map(({ id, title, subject, status, unseen, lastDay, recall, due }) => ({ id, title, subject, status, unseen, lastDay, recall, due })) }
  }
  const session = id => { const [s] = sessionRows('s.id = ?', id); need(s, 'That session no longer exists.', 404); return s }

  function rows() { const all = events(); return { sessions: q("select * from sessions where kind <> 'other' order by started_at").all(), events: all, topics: topics(all).filter(t => !t.away) } }

  return {
    db, read, write, now, today, dayOf: t => dayOf(t, settings().rollover), together: tx, settings, saveSettings,
    subjects, events, topics, topic, topicExists, goalExists: goalRow, outlooks, room, addSubject, editSubject, removeSubject, addTopic, editTopic, removeTopic, todos, todo, addTodo, orderTodos, removeTodo,
    goals, goal, videos, addGoal, editGoal, orderGoals, removeGoal, followPlaylist, estimateGoal, lastTopic, lastSolved,
    sessions, log, session, saveSession, removeSession, takeIn, share, testing, pieces, marks, mark, unmark, exportAll, importAll, rows,
    memory: () => ({ ...params(), curves: curves(params()) }), model: () => createModel(params()), refit, settled: () => fitting ?? Promise.resolve(), gradeOf: r => gradeOf(r, settings().cuts),
  }
}
