import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CAUTION, cautiousSkill, paceOf, rankOf, scoreOf, weigh } from '../server/score.mjs'

/** Chance that comes out the same every time (mulberry32). */
function dice(seed) {
  const next = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  return { next, between: (a, b) => a + (b - a) * next(), bell: (mean = 0, sd = 1) => mean + sd * Math.sqrt(-2 * Math.log(next() + 1e-12)) * Math.cos(2 * Math.PI * next()) }
}
const sum = (list, f = x => x) => list.reduce((n, x) => n + f(x), 0), sigmoid = x => 1 / (1 + Math.exp(-x)), HARDNESS = [0, -1, 0, 1]

// An exam like the real one: 23 papers of 65 questions on 110 topics of 11 subjects, some of which are asked far more often.
const made = dice(1), TOPICS = Array.from({ length: 110 }, (_, i) => [i, i % 11]), question = () => ({ topic: Math.floor(110 * made.next() ** 1.7), level: [1, 2, 2, 2, 3][Math.floor(5 * made.next())], hard: made.bell(0, 0.6) })
const papers = weigh(Array.from({ length: 23 }, () => Array.from({ length: 65 }, (_, i) => ({ ...question(), marks: i < 30 ? 1 : 2 }))))

/**
 * A student who can be looked into: how good they are at each topic is decided first; what they solve, and what a paper would
 * really give them, follow from that. `trouble` is what makes the record look better than they are.
 */
function student(r, solved, { hall = 0, slower = 1, seen = 0, onlyBest = false, uneven = 0.6, forget = 0, gain = r.between(0, 0.5) } = {}) {
  const all = r.between(-1.4, 1.4), subjects = Array.from({ length: 11 }, () => r.bell(0, 0.4)), good = TOPICS.map(([, s]) => all + subjects[s] + r.bell(0, uneven)), guess = r.between(0.2, 0.35), speed = Math.exp(r.bell(Math.log(2), 0.35))
  const been = TOPICS.map(t => t[0]).filter(() => r.next() < 0.2 + 0.8 * r.next()), solves = onlyBest ? been.toSorted((a, b) => good[b] - good[a]).slice(0, Math.ceil(been.length / 2)) : been, count = new Map(), tries = [], seconds = []
  for (let i = 0; i < solved && solves.length; i++) {
    const topic = solves[Math.floor(solves.length * r.next() ** 1.3)], before = count.get(topic) ?? 0, { level, hard } = question(), type = r.next() < 0.65 ? 'one' : 'number', recall = r.between(0.88, 0.99)
    const knows = r.next() < seen ? 1 : recall * (1 - forget) * sigmoid(good[topic] + gain * Math.log(1 + before) - HARDNESS[level] - hard), lucky = type === 'one' ? guess : 0
    tries.push({ topic, subject: topic % 11, level, type, recall, before, right: r.next() < knows + (1 - knows) * lucky }); count.set(topic, before + 1); seconds.push(60 * speed * 1.5 * Math.exp(r.bell(-0.08, 0.4)))
  }
  const standing = new Map(been.map(t => [t, { subject: t % 11, studied: 1, notes: true, known: true, recall: Math.max(0.4, 1 - Math.abs(r.bell(0, 0.13))), solved: count.get(t) ?? 0, tested: count.has(t) }]))
  const real = sum(papers, p => {
    let left = 180 - 65 * 0.2
    return sum(p.filter(q => standing.has(q.topic)).map(q => {
      const t = standing.get(q.topic), knows = t.recall * (1 - forget) * sigmoid(good[q.topic] + gain * Math.log(1 + t.solved) - hall - HARDNESS[q.level] - q.hard)
      return { sure: knows + r.bell(0, 0.1), marks: q.weight * knows, minutes: q.marks * speed * slower }
    }).sort((a, b) => b.sure - a.sure), q => { const share = Math.min(1, Math.max(0, left / q.minutes)); left -= q.minutes; return q.marks * share })
  })
  const skill = cautiousSkill(tries, TOPICS, papers, standing), pace = paceOf(seconds)
  return { standing, tries, real, skill, pace, score: scoreOf(papers, standing, skill, pace * CAUTION.slower).yours }
}

test('the score never flatters, whatever makes the record look better than its owner', () => {
  const troubles = { none: {}, 'worse in the hall': { hall: 0.4 }, 'much slower in the hall': { slower: 1.3 }, 'saw a quarter of the questions before': { seen: 0.25 }, 'solves only the best topics': { onlyBest: true }, 'very uneven': { uneven: 0.9 }, 'forgets more than it seems': { forget: 0.1 }, 'practice does nothing': { gain: 0 } }
  const r = dice(7), all = Object.entries(troubles).flatMap(([name, trouble]) => [0, 5, 20, 60, 200, 800].flatMap(solved => Array.from({ length: solved > 200 ? 3 : 6 }, () => ({ name, solved, ...student(r, solved, trouble) }))))
  for (const { name, solved, real, score } of all) assert.ok(score <= real, `${name}, ${solved} solved: ${score.toFixed(1)}, though it is ${real.toFixed(1)}`)
  // Low, but still worth something: it goes along with the real one, and comes closer the more there is to go by.
  const mean = (l, f) => sum(l, f) / l.length, near = n => mean(all.filter(s => s.solved === n), s => s.score / s.real), many = all.filter(s => s.solved >= 200), a = mean(many, s => s.real), b = mean(many, s => s.score)
  assert.ok(near(0) < near(60) && near(60) < near(800) && near(800) > 0.5, [0, 60, 800].map(n => near(n).toFixed(2)).join())
  assert.ok(sum(many, s => (s.real - a) * (s.score - b)) / Math.sqrt(sum(many, s => (s.real - a) ** 2) * sum(many, s => (s.score - b) ** 2)) > 0.85)
})

test('the pieces make 100 marks, and each stands for what it says', () => {
  const { standing, skill, pace } = student(dice(3), 300), at = (change, p = pace, only) => scoreOf(papers, new Map([...standing].map(([k, t]) => [k, { ...t, ...change }])), skill, p, only), now = at({})
  assert.ok(Math.abs(sum(Object.values(now)) - 100) < 1e-6 && Object.values(now).every(x => x >= 0))
  const nothing = scoreOf(papers, new Map(), skill, pace); assert.ok(nothing.yours === 0 && Math.abs(nothing.unstudied - 100) < 1e-6)
  assert.equal(at({ recall: 1 }).forgotten, 0); assert.ok(at({ recall: 0.5 }).yours < now.yours)
  assert.equal(at({}, 1e-6).slow, 0); assert.ok(at({}, pace * 4).slow > now.slow && at({}, pace * 4).yours < now.yours, 'too slow is lost, though known')
  assert.equal(at({ solved: 4 }).wrong, 0, 'too few questions say nothing about what is wrong'); assert.equal(at({ solved: 5 }).untested, 0)
  const half = at({ studied: 0.5, solved: 0 }), begun = at({ studied: 0.5, solved: 0, known: false })
  assert.ok(half.unstudied < begun.unstudied && half.untested > begun.untested && Math.abs(half.yours - begun.yours) < 1e-9, 'what is known but not shown is not tested, rather than not studied')
})

test('the subjects’ marks are the marks of the whole', () => {
  const { standing, skill, pace } = student(dice(5), 400)
  for (const [t, s] of TOPICS) if (!standing.has(t)) standing.set(t, { subject: s, studied: 0, known: false, recall: 0, solved: 0, tested: false })
  const slow = pace * 3, all = scoreOf(papers, standing, skill, slow), each = Array.from({ length: 11 }, (_, s) => scoreOf(papers, standing, skill, slow, s))
  assert.ok(all.slow > 1); for (const k of Object.keys(all)) assert.ok(Math.abs(sum(each, x => x[k]) - all[k]) < 1e-9, `${k}: the time is that of the whole paper`)
})

test('results count for what they show', () => {
  const standing = new Map([[1, { subject: 1, studied: 1, known: true, recall: 1, solved: 20, tested: true }]]), t = standing.get(1), run = (right, over = {}, n = 20) => cautiousSkill(Array.from({ length: n }, (_, i) => ({ topic: 1, subject: 1, level: 2, type: 'one', recall: 1, before: i, right: right(i), ...over })), TOPICS, papers, standing)
  const at = s => s.skill(1, t), all = at(run(() => true)), none = at(run(() => false)), half = at(run(i => i % 2 === 0))
  assert.ok(none < half && half < all, [none, half, all].join())
  assert.ok(at(run(() => true, { level: 3 })) > all && at(run(() => true, { level: 1 })) < all, 'a hard one shows more than an easy one')
  assert.ok(at(run(i => i % 2 === 0, { type: 'number' })) > half, 'half of those that can be guessed show less than half of those that cannot')
  assert.ok(at(run(() => false, { recall: 0.5 })) > none, 'failing what you had forgotten says less about your skill')
  const good = run(() => true), other = subject => good.solve(good.skill(2, { subject, solved: 0, tested: false }), 2)
  assert.ok(other(5) < other(1) && other(1) < good.solve(at(good), 2)); assert.ok(other(5) < 0.3, 'doing well on one topic proves little about another subject')
  assert.ok(good.skill(1, { ...t, fitted: 20, solved: 5 }) < good.skill(1, t), 'back when fewer were solved there was less skill')
  const few = run(() => true, {}, 5); assert.ok(few.solve(at(few), 2) < 0.4, 'five right answers in a row are not proof yet')
})

test('a rank as in the organisers’ table, and a pace from your last tries', () => {
  assert.deepEqual([rankOf(100), rankOf(90), rankOf(60), rankOf(30), rankOf(0), rankOf(-1) <= 123967], [1, 2, 922, 14563, 117749, true])
  assert.ok(rankOf(34) > rankOf(35) && rankOf(35) < 14563)
  assert.equal(paceOf([]), 4 / (100 / 65), 'four minutes a question until you have solved some'); assert.ok(paceOf(Array(200).fill(120)) < 2.3 / (100 / 65) && paceOf([...Array(200).fill(600), ...Array(100).fill(60)]) < 1.5 / (100 / 65), 'the last hundred count')
  const usual = Array(100).fill(120); assert.ok(paceOf([...usual, 8 * 3600]) < paceOf(usual) * 1.05, 'one that was left open for eight hours says nothing about your pace'); assert.equal(paceOf([...usual, 8 * 3600]), paceOf([...usual, 600]))
})
