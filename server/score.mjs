// How prepared you are, out of 100: what the past papers would give you today.
//
// A question of a paper counts for its marks x studied x remembered x solve x in time. The first is how much of its topic you
// have been through, the second is for the memory model to say, the last two come from the questions you solved.
//
// It is counted low on purpose, so that it never flatters: see CAUTION.

/** What stays off the score. These were set on simulated students, whose real score is known, some of them in every kind of trouble below: see test/score.test.mjs. */
export const CAUTION = {
  /** Skill is taken from the low end of what your results allow: this many standard deviations below what they make most likely. */
  spread: 2,
  /** Skill is lower in the exam hall than at your desk. */
  hall: 0.3,
  /** Of the questions you solve, how many you may have seen solved before, in a lecture say: getting those right shows nothing. */
  seen: 0.25,
  /** A topic you have never solved a question on is taken to be weaker than those you have. */
  untested: 0.3,
  /** In the hall a question takes you this many times as long. */
  slower: 1.35,
  /** What each question solved added to skill, for looking back: this many standard deviations below what is most likely, though never nothing. */
  practice: 0.5, least: 0.05,
}

/** What is taken for granted before your results say otherwise: a value, and how far people are from it. Skill 0 solves every other normal question. */
const START = { level: [-0.6, 0.6], practice: [0.2, 0.2], easy: [-1, 0.3], hard: [1, 0.3], subject: [0, 0.7], topic: [0, 0.6] }
/** Where the first of these stand among the values that are fitted. */
const LEVEL = 0, PRACTICE = 1, EASY = 2, HARD = 3
/** Of the right answers to a question, how many a blind guess gets. */
const GUESS = { one: 1 / 4, truth: 1 / 2 }

/** The exam lasts three hours, of which a quarter of one goes to reading what you skip and to checking. */
export const MINUTES = 180
const SPARE = 15
/** Questions in a paper, and the marks of an average one. */
export const QUESTIONS = 65
const PER_QUESTION = 100 / QUESTIONS
/** Your pace goes by your last tries. Until you have some, by this many made-up ones, slower than the exam wants them. */
const PACE_FROM = 100, PACE_START = { tries: 10, minutes: 4 }
/** Nobody stays on a question for longer than this in the exam. One that was left open on the screen says nothing about your pace. */
const LONGEST_TRY = 10 * 60

const sigmoid = x => 1 / (1 + Math.exp(-x)), sum = (list, f = x => x) => list.reduce((n, x) => n + f(x), 0)

/** Each question of the papers with its share of an average one, in marks out of 100. */
export const weigh = papers => papers.map(p => { const all = sum(p, q => q.marks); return p.map(q => ({ ...q, weight: q.marks / all * 100 / papers.length })) })

/** Makes ready to solve H x = b for a symmetric positive H (Cholesky), which is overwritten: gives x for any b. */
function solverOf(H) {
  const n = H.length
  for (let i = 0; i < n; i++) {
    const row = H[i]
    for (let j = 0; j <= i; j++) { const other = H[j]; let v = row[j]; for (let k = 0; k < j; k++) v -= row[k] * other[k]; row[j] = i === j ? Math.sqrt(v) : v / other[j] }
  }
  return b => {
    const x = Float64Array.from(b)
    for (let i = 0; i < n; i++) { const row = H[i]; for (let k = 0; k < i; k++) x[i] -= row[k] * x[k]; x[i] /= row[i] }
    for (let i = n - 1; i >= 0; i--) { x[i] /= H[i][i]; for (let k = 0; k < i; k++) x[k] -= H[i][k] * x[i] }
    return x
  }
}

/**
 * Your skill, from your first try at each question (item response theory):
 *   chance of a right answer = guess + (1 - guess) x remembered x solve,  solve = 1 / (1 + e^(difficulty - skill)),
 *   skill = your level + subject + topic + practice x ln(1 + questions solved on the topic).
 * `tries`: { topic, subject, level, type, right, recall, before }, oldest first; `before` is how many came before it on its topic.
 * `topics`: [topic, subject] of all there are. Finds the values that explain the results best without straying further from START than they must.
 */
function fitSkill(tries, topics) {
  const at = new Map(), from = [], spread = [], add = (key, [value, sd]) => { if (!at.has(key)) { at.set(key, from.length); from.push(value); spread.push(sd) } }
  for (const k of ['level', 'practice', 'easy', 'hard']) add(k, START[k]) // LEVEL, PRACTICE, EASY, HARD
  for (const [, subject] of topics) add(`s${subject}`, START.subject)
  for (const [topic] of topics) add(`t${topic}`, START.topic)
  /** Which values a question's chance hangs on, and how. */
  const parts = (topic, subject, level, solved) => [[LEVEL, 1], [PRACTICE, Math.log(1 + solved)], ...(level === 1 ? [[EASY, -1]] : level === 3 ? [[HARD, -1]] : []), [at.get(`s${subject}`), 1], [at.get(`t${topic}`), 1]]
  const size = from.length, rows = tries.filter(t => at.has(`t${t.topic}`)).map(t => { const x = parts(t.topic, t.subject, t.level, t.before); return { on: x.map(p => p[0]), by: x.map(p => p[1]), guess: 1 - (1 - CAUTION.seen) * (1 - (GUESS[t.type] ?? 0)), recall: t.recall, right: t.right } })
  /** How likely a question goes right, by the values given; `s` is the part that skill decides. */
  const solves = ({ on, by }, values) => { let x = 0; for (let k = 0; k < on.length; k++) x += values[on[k]] * by[k]; return sigmoid(x) }, chance = ({ guess, recall }, s) => Math.min(0.9999, Math.max(1e-4, guess + (1 - guess) * recall * s))
  /** How well values explain the results, less how far they stray from START. */
  function fits(values) {
    let out = 0
    for (const r of rows) { const p = chance(r, solves(r, values)); out += Math.log(r.right ? p : 1 - p) }
    for (let i = 0; i < size; i++) out -= ((values[i] - from[i]) / spread[i]) ** 2 / 2
    return out
  }
  /** Which way better values lie, and how sharply everything speaks for the best ones (the lower half of a symmetric table). */
  function look(values) {
    const H = Array.from({ length: size }, (_, i) => { const r = new Float64Array(size); r[i] = 1 / spread[i] ** 2; return r }), pull = values.map((v, i) => (from[i] - v) / spread[i] ** 2)
    for (const r of rows) {
      const s = solves(r, values), p = chance(r, s), slope = (1 - r.guess) * r.recall * s * (1 - s), e = slope * (r.right ? 1 / p : -1 / (1 - p)), h = slope * slope / (p * (1 - p)), { on, by } = r
      for (let k = 0; k < on.length; k++) { pull[on[k]] += e * by[k]; const row = H[on[k]], w = h * by[k]; for (let l = 0; l < on.length; l++) if (on[l] <= on[k]) row[on[l]] += w * by[l] }
    }
    return { H, pull }
  }
  // Uphill until there is nothing left to gain. A step that overshoots is halved until it does better than where it started.
  let values = Float64Array.from(from), now = fits(values)
  for (let round = 0; round < 60; round++) {
    const { H, pull } = look(values), step = solverOf(H)(pull)
    let part = 1, next = values, then = now
    do { next = values.map((v, i) => v + part * step[i]); then = fits(next); part /= 2 } while (then < now && part > 1e-6)
    const gained = then - now
    if (gained > 0) { values = next; now = then }
    if (gained < 1e-7) break
  }
  return { values, parts, solveWith: solverOf(look(values).H) }
}

/**
 * The chance to solve a question of a topic, once it is remembered. Your results are taken as they are, also when practice
 * seems to have done harm. But for a time with fewer questions than they are about (`fitted`), `growth` is what each added.
 */
function solver({ values, parts }, growth, off = 0) {
  const skill = (topic, { subject, solved, fitted = solved, tested }) => sum(parts(topic, subject, 2, fitted), ([i, c]) => values[i] * c) + growth * (Math.log(1 + solved) - Math.log(1 + fitted)) - off - (tested ? 0 : CAUTION.untested)
  return { skill, solve: (skill, level) => sigmoid(skill - (level === 1 ? values[EASY] : level === 3 ? values[HARD] : 0)) }
}

/**
 * Your skill as low as the results allow. That is not the low end of every value at once, which nobody has, but the likeliest
 * of all the ways to a score that low.
 */
export function cautiousSkill(tries, topics, papers, standing) {
  const fitted = fitSkill(tries, topics), best = solver(fitted, 0), slope = new Float64Array(fitted.values.length), cells = new Map()
  for (const q of papers.flat()) { const t = standing.get(q.topic); if (t?.studied) { const key = `${q.topic} ${q.level}`, c = cells.get(key); if (c) c.weight += q.weight; else cells.set(key, { ...q, t }) } }
  for (const { topic, level, weight, t } of cells.values()) {
    const s = best.solve(best.skill(topic, t), level), d = weight * t.studied * t.recall * s * (1 - s)
    for (const [i, c] of fitted.parts(topic, t.subject, level, t.solved)) slope[i] += d * c
  }
  const towards = fitted.solveWith(slope), sd = Math.sqrt(slope.reduce((n, v, i) => n + v * towards[i], 0)), doubt = Math.sqrt(fitted.solveWith(slope.map((_, i) => Number(i === PRACTICE)))[PRACTICE])
  return solver({ ...fitted, values: fitted.values.map((v, i) => v - (sd ? CAUTION.spread * towards[i] / sd : 0)) }, Math.max(CAUTION.least, fitted.values[PRACTICE] - CAUTION.practice * doubt), CAUTION.hall)
}

/** Minutes you take for a mark. */
export function paceOf(seconds) {
  const last = seconds.slice(-PACE_FROM)
  return (PACE_START.tries * PACE_START.minutes + sum(last, s => Math.min(s, LONGEST_TRY)) / 60) / (PACE_START.tries + last.length) / PER_QUESTION
}

/** With this many questions solved on a topic, its results say how you stand on it. With fewer, it counts as not tested. */
export const ENOUGH = 5

/**
 * The 100 marks of an average paper, by what becomes of them, or with `only` those of one subject. The time is always that of
 * the whole paper. `standing`: topic -> { subject, studied, recall, solved, tested, known: its notes were reviewed }, and
 * `fitted` where `solved` is not how many there are.
 *   yours       you would get them
 *   slow        you could, but time is up before you get there, though you start with the surest
 *   forgotten   you could if you remembered the topic
 *   wrong       you would not solve them
 *   untested    you know the topic, but have solved too few questions on it: they count low until you do
 *   unstudied   what you have not been through
 */
export function scoreOf(papers, standing, { skill, solve }, pace, only = null) {
  const out = { yours: 0, slow: 0, forgotten: 0, wrong: 0, untested: 0, unstudied: 0 }, known = new Map()
  const about = topic => {
    if (!known.has(topic)) { const t = standing.get(topic); known.set(topic, { counts: only == null || t?.subject === only, t: t?.studied ? { ...t, chance: (s => [0, 1, 2, 3].map(l => solve(s, l)))(skill(topic, t)) } : null }) }
    return known.get(topic)
  }
  for (const paper of papers) {
    const tried = []
    for (const { topic, level, marks, weight } of paper) {
      const { counts, t } = about(topic)
      if (!t) { if (counts) out.unstudied += weight; continue }
      const w = counts ? weight * t.studied : 0, s = t.chance[level]
      if (counts) { out[t.known ? 'untested' : 'unstudied'] += weight - w; out.forgotten += w * s * (1 - t.recall); out[t.solved < ENOUGH ? 'untested' : 'wrong'] += w * (1 - s) }
      tried.push({ sure: s * t.recall, gain: w * s * t.recall, minutes: marks * t.studied * pace })
    }
    let left = MINUTES - SPARE
    for (const { gain, minutes } of tried.sort((a, b) => b.sure - a.sure)) { const share = Math.min(1, Math.max(0, left / minutes)); left -= minutes; out.yours += gain * share; out.slow += gain * (1 - share) }
  }
  return out
}

/** Those who sat GATE 2024 CS, by marks: below 0, then 0 to 10 and so on. From the organisers' own report, page 11: https://gate2024.iisc.ac.in */
const SAT = [6219, 46197, 38416, 18573, 8337, 3609, 1695, 686, 205, 29, 1]
export const SAT_IN = { year: 2024, people: sum(SAT) }
/** The rank those marks would have had among them. Within ten marks people are taken to be spread evenly, though most are near the lower end: so this too is on the safe side. */
export function rankOf(marks) {
  const above = sum(SAT.map((people, i) => (i ? people * Math.min(1, Math.max(0, (i * 10 - marks) / 10)) : 0)))
  return Math.min(SAT_IN.people, Math.floor(above) + 1)
}
