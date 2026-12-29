// Mixed tests: questions from the subjects you tick, a time limit, and nothing given away before the end. The questions, what you answered and the time are
// kept here and not in the page, so a test goes on when Cosmo was closed, and ends when its time is up whether anybody looks or not.
import { need } from './errors.mjs'
import { isRight, knownMarks } from './practice.mjs'

const MOST_QUESTIONS = 100, MOST_MINUTES = 300
/** An answer that was on its way when the time ran out still counts. */
const LATE = 3000
/** Given up before this, without a single answer, it was no test. */
const LEAST = 60_000
/** What was tried in these last days comes only when there is nothing else left. */
const RECENT = 14

export function createMixed({ store, practice, timer = { current: () => null }, random = Math.random }) {
  const { db } = store
  const subjects = () => db.prepare('select id, name, short from subjects where archived = 0 order by position, id').all()
  const topicsOf = ids => db.prepare('select id, name, bank, subject_id from topics where subject_id in (select value from json_each(?))').all(JSON.stringify(ids))
  /** Written questions stay out: there is no answer to compare yours with. */
  const checkable = topic => (practice.bank?.about(topic.bank) ?? []).filter(q => q.type !== 'written')
  const shuffled = list => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] } return out }

  /** `count` questions, about as many of each subject as the exam asks. New ones first, then those you haven't seen for longest. */
  function pick(ids, count) {
    const topics = topicsOf(ids), subjectOf = new Map(topics.map(t => [t.bank, t.subject_id])), last = new Map(db.prepare('select question, max(at) at from attempts group by question').all().map(r => [r.question, r.at])), recent = store.now() - RECENT * 86_400_000
    const seen = q => { const at = last.get(q.id); return at == null ? 0 : at < recent ? 1 : 2 }
    const pools = ids.map(id => ({ id, asked: 0, take: 0, list: shuffled(topics.filter(t => t.subject_id === id).flatMap(checkable)).sort((a, b) => seen(a) - seen(b) || (seen(a) === 1 ? last.get(a.id) - last.get(b.id) : 0)) })).filter(p => p.list.length)
    for (const q of (practice.bank?.papers ?? []).flat()) { const p = pools.find(p => p.id === subjectOf.get(q.topic)); if (p) p.asked++ }
    // One after the other goes to the subject that is furthest behind its share, as long as it has questions left.
    for (let n = Math.min(count, pools.reduce((n, p) => n + p.list.length, 0)); n > 0; n--) pools.filter(p => p.take < p.list.length).reduce((a, b) => ((b.take + 1) / (b.asked || 1) < (a.take + 1) / (a.asked || 1) ? b : a)).take++
    return shuffled(pools.flatMap(p => p.list.slice(0, p.take)))
  }

  const row = id => { const t = db.prepare('select * from tests where id = ?').get(id); need(t, 'That test no longer exists.', 404); return t }
  const asked = id => db.prepare('select position, question, answer, seconds from test_questions where test_id = ? order by position').all(id)
  const endOf = t => t.at + t.limit_s * 1000
  /** Without the questions nobody can say what was right: an answered test then waits for them, and is written down once they are back. */
  const mustWait = t => !practice.bank && asked(t.id).some(a => a.answer)
  /** The one that is running, if there is one. Its time may have run out while nobody looked. */
  function running() {
    const t = db.prepare('select * from tests where ended_at is null order by id desc limit 1').get()
    if (t && store.now() >= endOf(t) + LATE) { if (!mustWait(t)) finish(t); return null }
    return t ?? null
  }

  /** Writes down what came of it: one session for the test, and a try for each question that was answered. */
  function finish(t) {
    const end = Math.min(store.now(), endOf(t)), tries = asked(t.id).filter(a => a.answer && practice.bank?.question(a.question)).map(a => ({ ...a, about: practice.bank.question(a.question) })), right = tries.map(a => Number(isRight(a.about, a.answer)))
    if (!tries.length && end - t.at < LEAST) return void db.prepare('delete from tests where id = ?').run(t.id)
    const counted = practice.counted(end), focus = Math.max(0, Math.round(Math.min(end - t.at, end - counted) / 1000)), day = store.dayOf(end), topicOf = new Map(topicsOf(JSON.parse(t.subjects)).map(x => [x.bank, x.id]))
    store.together(() => {
      const session = !focus && !tries.length ? null : store.saveSession({ kind: 'questions', source: 'timer', started_at: end - focus * 1000, ended_at: end, focus_s: focus, amount: tries.length, correct: right.reduce((a, b) => a + b, 0), note: 'Mixed test' }).id
      const put = db.prepare('insert into attempts(question, topic_id, session_id, at, day, seconds, answer, correct) values (?, ?, ?, ?, ?, ?, ?, ?)')
      // Tried in Practice too while the test ran: that one showed the solution, so it is the last word.
      const since = db.prepare('select min(at) at from attempts where question = ? and at between ? and ?')
      tries.forEach((a, i) => put.run(a.question, topicOf.get(a.about.topic) ?? null, session, (since.get(a.question, t.at, end).at ?? end + 1) - 1, day, a.seconds, a.answer, right[i]))
      db.prepare('update tests set ended_at = ?, session_id = ? where id = ?').run(end, session, t.id)
      // Each topic gets the time of its questions, also of those left open.
      const about = db.prepare('update test_questions set topic_id = ? where test_id = ? and question = ? and topic_id is null')
      for (const a of asked(t.id)) about.run(topicOf.get(practice.bank?.question(a.question)?.topic) ?? null, t.id, a.question)
      if (session) store.share(session)
    })
  }

  /** What there is to choose from, what you chose last time, and the test before. */
  function overview() {
    const now = running(), last = db.prepare('select id, day from tests where ended_at is not null order by id desc limit 1').get(), all = topicsOf(subjects().map(s => s.id)), list = subjects().map(s => ({ ...s, total: all.filter(t => t.subject_id === s.id).reduce((n, t) => n + checkable(t).length, 0) })).filter(s => s.total)
    const { subjects: ticked = null, count = 20, minutes = 55 } = store.read('mixed') ?? {}
    return { today: store.today(), subjects: list, chosen: { subjects: ticked?.filter(id => list.some(s => s.id === id)) ?? list.map(s => s.id), count, minutes }, running: now?.id ?? null, last: last ? (({ id, count, right }) => ({ id, day: last.day, count, right }))(test(last.id)) : null }
  }

  function begin({ subjects: ids, count, minutes }) {
    const known = new Set(subjects().map(s => s.id)); need(!running(), 'A test is running already.', 409)
    need(Array.isArray(ids) && ids.length && ids.every(id => known.has(id)), 'Tick at least one subject.')
    need(Number.isInteger(count) && count >= 1 && count <= MOST_QUESTIONS, `A test has 1 to ${MOST_QUESTIONS} questions.`); need(Number.isInteger(minutes) && minutes >= 1 && minutes <= MOST_MINUTES, `A test takes 1 to ${MOST_MINUTES} minutes.`)
    const ticked = [...new Set(ids)], picked = pick(ticked, count); need(picked.length, 'There are no questions on that.')
    return store.together(() => {
      // One thing at a time: a block that runs is written down as far as it got. Its playlist or book goes on there afterwards.
      const before = timer.current() && timer.act('stop').saved
      // The number of a cancelled test is not used again: a window that still shows that one must not answer for this one.
      const id = Math.max(db.prepare('select max(id) n from tests').get().n ?? 0, store.read('mixed')?.last ?? 0) + 1
      store.write('mixed', { subjects: ticked, count, minutes, last: id })
      db.prepare('insert into tests(id, at, day, limit_s, subjects) values (?, ?, ?, ?, ?)').run(id, store.now(), store.today(), minutes * 60, JSON.stringify(ticked)); const put = db.prepare('insert into test_questions(test_id, position, question) values (?, ?, ?)')
      picked.forEach((q, i) => put.run(id, i + 1, q.id))
      return { id, ...(before && { saved: store.session(before.id) }) }
    })
  }

  /** A test as the page may see it. While it runs that is the questions and your answers. Only afterwards comes what is right, and where each question is from. */
  function test(id) {
    running() // it may be over by now
    const t = row(id), over = t.ended_at != null, names = new Map(topicsOf(JSON.parse(t.subjects)).map(x => [x.bank, x])), short = new Map(subjects().map(s => [s.id, s.short || s.name]))
    const questions = asked(id).map(a => {
      const q = practice.bank?.question(a.question); if (!q) return { position: a.position, id: a.question, gone: true }
      const what = { position: a.position, id: q.id, type: q.type, marks: knownMarks(q), options: q.options, words: practice.bank.words(q.id), pictures: practice.bank.pictures(q.id), said: a.answer, seconds: a.seconds }
      return over ? { ...what, state: !a.answer ? 'open' : isRight(q, a.answer) ? 'solved' : 'failed', answer: q.answer, solution: q.solution, exam: q.exam, year: q.year, paper: q.paper, number: q.number, level: q.level, topic: names.get(q.topic)?.name ?? q.topic, short: short.get(names.get(q.topic)?.subject_id) ?? null } : what
    })
    return { id, now: store.now(), at: t.at, ends: endOf(t), minutes: t.limit_s / 60, over, count: questions.length, questions, ...(over && { day: t.day, took: Math.round((t.ended_at - t.at) / 1000), right: questions.filter(q => q.state === 'solved').length, answered: questions.filter(q => q.said).length }) }
  }

  /** What you say to a question, and the time you spent on it so far. You may change your mind until the end. */
  function answer(id, { position, answer: said, seconds }) {
    const t = row(id); need(t.ended_at == null && store.now() < endOf(t) + LATE, 'The time is up.', 409)
    need(typeof said === 'string' && said.length <= 100 && Number.isInteger(seconds) && seconds >= 0 && seconds <= t.limit_s + 60, 'That is not an answer.')
    need(db.prepare('update test_questions set answer = ?, seconds = ? where test_id = ? and position = ?').run(said.trim(), seconds, id, position).changes, 'That question is not in the test.', 404)
  }

  return {
    overview, begin, test, answer,
    /** Hands it in, before the time is up or right after. */
    end(id) { const t = row(id); if (t.ended_at == null) { need(!mustWait(t), 'The questions are missing just now. Your answers are kept, and the test is marked once the questions are back in Practice.', 409); finish(t) } return db.prepare('select 1 from tests where id = ?').get(id) ? test(id) : null },
    /** Gives it up: nothing of it is kept, as if it had never begun. */
    cancel(id) { running(); need(row(id).ended_at == null, 'That test is over already.', 409); db.prepare('delete from tests where id = ?').run(id) },
    /** For the clock at the top: which test runs, and until when. */
    running() { const t = running(); return t && { id: t.id, ends: endOf(t) } },
  }
}
