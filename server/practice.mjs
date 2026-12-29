// Practice: the question bank, and what became of each question. The bank (questions.db) is a file of its own that
// books.mjs makes from the books; every try at a question is in your data file, and counts as study on its topic. Whatever you tried
// comes back one day, like the notes do.
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { need } from './errors.mjs'
import { DEFAULT_CUTS, describe } from './memory.mjs'
import { turns } from './calendar.mjs'
import { addDays } from './days.mjs'
import { LONGEST_QUESTION } from './store.mjs'

/** Tries at one topic with less than this between them are one sitting, and so one session. */
const SITTING = 30 * 60_000

/** Questions that come back get up to this share of a usual day, so that notes, lectures and new questions keep theirs. */
const SHARE = 0.2
/** Seconds one of them takes, until enough of yours were timed: counted as if it were this many of them. */
const USUAL_REPEAT = 120, ASSUMED = 10, TIMED = 50
/** Even on a short day it is this many. */
const LEAST = 3
/** The exam has three hours for its hundred marks: so many seconds for each. */
const A_MARK = 108
/** What a try says about your memory, as a rating of notes would: not solved, solved but slowly, solved in the time the exam gives. */
const WRONG = 1, SLOW = 7, QUICK = 10

/** Since then every GATE CS paper is built alike: 10 questions of aptitude and 55 of computer science. The first 5 and the first 25 of them carry one mark, the others two. */
const ALIKE_SINCE = 2014
/** What a question of such a paper is worth. The books print it only since 2018; before that its number tells. */
export const marksOf = ({ marks, number }) => marks ?? (Number(number.replace(/\D/g, '')) <= (number.startsWith('GA') ? 5 : 25) ? 1 : 2)

/** What a question is worth, if that is known. */
export const knownMarks = q => (q.marks || (q.exam === 'GATE CSE' && q.year >= ALIKE_SINCE) ? marksOf(q) : null)

/** Every question but those without a right option. Null when there is no bank, or a damaged one: it can be made again, and is no reason not to start. */
export function openBank(file) {
  if (!existsSync(file)) return null
  const db = new DatabaseSync(file, { readOnly: true })
  try { return bankOf(db) } catch (e) { db.close(); console.error(`${file} can't be read:`, e); return null }
}

function bankOf(db) {
  const rows = db.prepare("select id, topic, exam, year, paper, number, type, answer, level, marks, options, solution from questions where type <> 'void' order by year desc, exam, paper, id").all()
  const byId = new Map(rows.map(r => [r.id, r])), byTopic = Map.groupBy(rows, r => r.topic), sizes = db.prepare('select part, width, height from pictures where question = ?'), picture = db.prepare('select png from pictures where question = ? and part = ?'), words = db.prepare('select words from questions where id = ?')
  // What the exam asks: all questions of these papers, also those that turned out to have no right option.
  const asked = db.prepare("select topic, year, paper, number, level, marks from questions where exam = 'GATE CSE' and year >= ? order by year, paper, id").all(ALIKE_SINCE).map(q => ({ topic: q.topic, level: q.level, marks: marksOf(q), of: `${q.year} ${q.paper}`.trim() }))
  return {
    size: rows.length, years: [Math.min(...rows.map(r => r.year)), Math.max(...rows.map(r => r.year))],
    papers: [...Map.groupBy(asked, q => q.of).values()], about: name => byTopic.get(name) ?? [], question: id => byId.get(id) ?? null,
    words: id => words.get(id).words, pictures: id => Object.fromEntries(sizes.all(id).map(({ part, ...size }) => [part, size])), picture: (id, part) => picture.get(id, part)?.png ?? null, close: () => db.close(),
  }
}

/** "5,0" is five where people write it so, and "1,000" a thousand. */
export const numberOf = said => { const s = said.trim(); return s ? Number(/^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s) ? s.replaceAll(',', '') : s.replace(',', '.')) : NaN }

/** Whether an answer is right. A written one has none to compare with: you say how it went. Several letters must all be there and no others. A number may lie anywhere in its range; a single one with decimals may be off by half a percent, as old keys give it rounded. */
export function isRight({ type, answer }, said) {
  if (type === 'written') return said === 'Solved'
  if (type === 'number') {
    const x = numberOf(said)
    return Number.isFinite(x) && answer.split(';').some(r => { const [a, b] = r.split(':').map(Number), low = Math.min(a, b ?? a), high = Math.max(a, b ?? a), near = b !== undefined ? 1e-9 * Math.max(1, Math.abs(a)) : Number.isInteger(a) ? 0 : Math.abs(a) * 0.005; return x >= low - near && x <= high + near })
  }
  return said.split(';').sort().join(';').toLowerCase() === answer.toLowerCase()
}

export function createPractice({ store, bank, timer = { current: () => null } }) {
  const { db } = store
  // The last try decides: a question failed once and solved since is solved.
  const TRIES = 'select question, count(*) tries, max(at) at, day, seconds, correct from attempts'
  const state = t => (t ? (t.correct ? 'solved' : 'failed') : null)
  const topics = () => db.prepare('select t.id, t.name title, t.bank, t.subject_id, s.name subject, s.short from topics t join subjects s on s.id = t.subject_id where s.archived = 0 order by s.position, s.id, t.position, t.id').all()

  /** Every topic that has questions, with how far you are and how it goes. */
  function overview() {
    const last = new Map(db.prepare(`${TRIES} group by question`).all().map(t => [t.question, t])), sums = new Map(db.prepare('select topic_id, count(*) tries, sum(correct) correct, max(day) day from attempts group by topic_id').all().map(r => [r.topic_id, r]))
    return { size: bank?.size ?? 0, years: bank?.years ?? null, today: store.today(), topics: topics().map(({ bank: name, ...t }) => {
      const list = bank?.about(name) ?? [], now = list.map(q => state(last.get(q.id))), { tries = 0, correct = 0, day = null } = sums.get(t.id) ?? {}
      return { ...t, total: list.length, solved: now.filter(s => s === 'solved').length, failed: now.filter(s => s === 'failed').length, tries, correct, day }
    }).filter(t => t.total) }
  }

  let known = { key: null, list: [] }
  /**
   * Every question you have tried, and the day it comes back: worked out from its tries with the memory model of your notes, so what you got wrong is
   * back the next day and what was easy after months. Nothing piles up. What doesn't fit into a day moves on to the next, the wrong ones first.
   */
  function returning() {
    const today = store.today(), s = store.settings(), { usual } = store.room(), tried = db.prepare('select count(*), max(id), max(at), total(question) from attempts').get()
    const key = JSON.stringify([today, tried, bank?.size, usual, s.retention, s.studyDays, store.read('fit')?.at])
    if (known.key === key) return known.list
    const tries = Map.groupBy(db.prepare('select question, at, day, seconds, correct from attempts order by at, id').all(), t => t.question), model = store.model(), now = store.now()
    const list = [...tries].filter(([id]) => bank?.question(id)).map(([id, all]) => {
      const allowed = (knownMarks(bank.question(id)) ?? 1.5) * A_MARK, last = all.at(-1), first = all[0].day
      const { due, recall } = describe(model, all.map(t => ({ at: t.at, day: t.day, rating: !t.correct ? WRONG : t.seconds <= allowed ? QUICK : SLOW })), { now, today, retention: s.retention, cuts: DEFAULT_CUTS })
      return { id, topic: bank.question(id).topic, due: last.correct ? due : addDays(last.day, 1), wrong: !last.correct, rank: recall - (last.correct ? 0 : 1), again: last.day === today && first < today }
    })
    // Up to yesterday, so that a day keeps its measure while you work through it.
    const repeats = db.prepare('select a.seconds from attempts a where a.day < ? and exists (select 1 from attempts b where b.question = a.question and b.day < a.day) order by a.at desc limit ?').all(today, TIMED).map(r => Math.min(r.seconds, LONGEST_QUESTION))
    const each = (ASSUMED * USUAL_REPEAT + repeats.reduce((a, b) => a + b, 0)) / (ASSUMED + repeats.length), room = Math.max(LEAST, Math.round(usual * SHARE / each))
    const day = turns(list, { today, studyDays: s.studyDays, room, done: list.filter(q => q.again).length, recall: q => q.rank })
    known = { key, list: list.map(q => ({ ...q, day: day.get(q.id), each })) }
    return known.list
  }

  /** Those of today, the wrong ones first. */
  function again() {
    const today = store.today(), list = returning().filter(q => q.day === today).sort((a, b) => a.rank - b.rank), about = new Map(topics().map(t => [t.bank, t]))
    return { questions: list.map(q => ({ id: q.id, wrong: q.wrong, topic_id: about.get(q.topic)?.id ?? null, topic: about.get(q.topic)?.title ?? q.topic, short: about.get(q.topic)?.short ?? null })), wrong: list.filter(q => q.wrong).length, seconds: Math.round(list.length * (list[0]?.each ?? 0)) }
  }

  function topic(id) {
    const t = topics().find(t => t.id === id)
    need(t, 'That topic no longer exists.', 404)
    const last = new Map(db.prepare(`${TRIES} where question in (select value from json_each(?)) group by question`).all(JSON.stringify((bank?.about(t.bank) ?? []).map(q => q.id))).map(x => [x.question, x])), { bank: name, ...rest } = t, back = new Map(returning().map(q => [q.id, q.day]))
    return { ...rest, today: store.today(), questions: (bank?.about(name) ?? []).map(({ answer, solution, topic, options, ...q }) => { const x = last.get(q.id); return { ...q, state: state(x), tries: x?.tries ?? 0, seconds: x?.seconds ?? null, day: x?.day ?? null, back: back.get(q.id) ?? null } }) }
  }

  const find = id => { const q = bank?.question(id); need(q, 'That question is not in the bank.', 404); return q }
  /** One question to solve. Its answer stays here until there is one to compare it with; for a written one you need the solution to mark yourself. */
  function question(id) {
    const { answer, solution, topic, ...q } = find(id), t = topics().find(t => t.bank === topic), last = db.prepare(`${TRIES} where question = ? group by question`).get(id)
    return { ...q, ...(q.type === 'written' && { solution }), topic_id: t?.id ?? null, topic: t?.title ?? topic, words: bank.words(id), pictures: bank.pictures(id), state: state(last), last: last ? { day: last.day, seconds: last.seconds, tries: last.tries } : null }
  }

  /** Until when the time is counted already: by the running clock, up to a pause, or by the last session it wrote. A question opened in a block and answered in the break counts once. */
  function counted(now) {
    const s = timer.current()
    return s?.phase === 'focus' ? s.pausedAt ?? now : db.prepare("select max(ended_at) at from sessions where source = 'timer' and focus_s > 0 and ended_at <= ?").get(now).at ?? 0
  }

  /** A try: is it right, and the time it took as study. Tries that follow each other on a topic are one session. While the clock runs the time is the clock's, and only the result counts here. */
  const attempt = (id, what) => store.together(() => tried(id, what)) // the time and the try, or neither
  function tried(id, { answer, seconds }) {
    const asked = find(id), said = String(answer ?? '').trim(), took = Math.round(Number(seconds))
    need(said, 'Choose an answer first.'); need(asked.type !== 'written' || ['Solved', 'Failed'].includes(said), 'Mark it as solved or failed.')
    need(Number.isInteger(took) && took >= 0 && took < 86_400, 'That is not a time.')
    const correct = Number(isRight(asked, said)), now = store.now(), about = topics().find(t => t.bank === asked.topic)?.id ?? null, focus = store.testing() ? 0 : Math.min(took, LONGEST_QUESTION, Math.round((now - counted(now)) / 1000)) // a test's own clock has the time already
    const last = db.prepare('select a.topic_id, a.at, s.id, s.focus_s, s.amount, s.correct, exists(select 1 from tests where session_id = s.id) test from attempts a join sessions s on s.id = a.session_id order by a.at desc, a.id desc limit 1').get()
    const same = last && !last.test && last.topic_id === about && now - focus * 1000 - last.at < SITTING && (last.focus_s > 0) === (focus > 0), todo = !same && store.todos().find(t => t.kind === 'solve' && t.topic_id === about)
    const session = store.saveSession(same ? { focus_s: last.focus_s + focus, amount: last.amount + 1, correct: (last.correct ?? 0) + correct, ended_at: now }
      : { topic_id: about, kind: 'questions', source: 'timer', started_at: now - focus * 1000, ended_at: now, focus_s: focus, amount: 1, correct, ...(todo && { todo_id: todo.id, goal_id: todo.goal_id }) }, same ? last.id : null).id
    if (same) timer.longer?.(session, focus)
    db.prepare('insert into attempts(question, topic_id, session_id, at, day, seconds, answer, correct) values (?, ?, ?, ?, ?, ?, ?, ?)').run(id, about, session, now, store.today(), took, said, correct)
    store.share(session)
    return { correct: Boolean(correct), answer: asked.answer, solution: asked.solution, seconds: took }
  }

  /** How many questions there are on a topic. */
  const count = id => bank?.about(db.prepare('select bank from topics where id = ?').get(id)?.bank).length ?? 0

  /** What the exam asks of a topic: its marks in an average paper of 100, and in how many papers it was. */
  function worth(id) {
    const name = db.prepare('select bank from topics where id = ?').get(id)?.bank, papers = bank?.papers ?? [], inEach = papers.map(p => p.reduce((n, q) => n + (q.topic === name ? q.marks : 0), 0) / p.reduce((n, q) => n + q.marks, 0) * 100)
    return papers.length && bank.about(name).length ? { marks: inEach.reduce((a, b) => a + b, 0) / papers.length, in: inEach.filter(Boolean).length, of: papers.length } : null
  }

  return {
    overview, topic, question, attempt, count, worth, again, counted, picture: (id, part) => bank?.picture(id, part) ?? null,
    get bank() { return bank },
    /** Another bank from now on, or none. */
    use(next) { bank?.close?.(); bank = next },
  }
}
