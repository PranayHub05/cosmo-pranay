// Study days in, trees out. A port of Memory Forest's forest_data.py and tree_rule.py (MIT, Barak Levy),
// where a tree holds a day of study and the topics studied on it instead of a day's cards.
// Days are counted backwards, as there: 0 is today, 1 yesterday.
import { createHash } from 'node:crypto'
import { addDays, dayNumber, weekday } from '../days.mjs'

export const SEEDLING = 0, SAPLING = 1, YOUNG = 2, MATURE = 3, OLD = 4, ANCIENT = 5
export const MATURE_DAYS = 21, OLD_DAYS = 180, ANCIENT_DAYS = 365
const YOUNG_DAYS = 3 // a sapling for its first days, as when planting by study there
const CROWN = { trees: 30, least: 5, shares: [0.7, 1.35] }
const PINE_PERCENT = 34
const HEALTH = [0.12, 0.25, 0.45]
const BREAK_DAYS = 7, TREES_PER_POND = 20
/** How many trees stand in the forest at once, and how many in a row. */
export const STANDING = 60, ROW = 12

export function median(values) {
  const v = [...values].sort((a, b) => a - b), mid = v.length >> 1
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

const seedOf = day => createHash('sha1').update(`anki-forest-${day}`).digest().readUInt32BE(0) & 0x7fffffff

/** What it takes to plant a tree. */
export function ruleOf(cfg) {
  if (cfg.plantBy === 'new') return { kind: 'new', amount: 1, unit: 'topics' }
  if (cfg.plantBy === 'every') return { kind: 'every', amount: cfg.plantEvery, unit: cfg.plantEveryUnit }
  return { kind: 'study', amount: cfg.plantMinimum, unit: cfg.plantMinimumUnit }
}

/** How much of a rule's unit a day holds. */
export function measure(unit, d) {
  if (unit === 'minutes') return Math.floor(d.seconds / 60)
  if (unit === 'hours') return d.seconds / 3600
  return d[unit === 'topics' ? 'fresh' : unit]
}

/** Which days carry a tree: day -> the first day it stands for. `count` is how far along the next one is. */
export function plant(rule, amounts) {
  if (rule.kind !== 'every') {
    const days = new Map([...amounts].filter(([d, n]) => d >= 0 && n > 0 && n >= rule.amount).map(([d]) => [d, d]))
    return { days, count: amounts.get(0) ?? 0 }
  }
  const days = new Map()
  let count = 0, begun = null
  for (const [d, n] of [...amounts].filter(([d, n]) => d >= 0 && n > 0).sort((a, b) => b[0] - a[0])) {
    begun ??= d
    count += n
    if (count >= rule.amount - 1e-9) { days.set(d, begun); count %= rule.amount; if (rule.amount - count < 1e-9) count = 0; begun = null }
  }
  return { days, count }
}

export function stageOf(strength, age) {
  if (age === 0) return SEEDLING
  if (age < YOUNG_DAYS) return SAPLING
  return strength >= ANCIENT_DAYS ? ANCIENT : strength >= OLD_DAYS ? OLD : strength >= MATURE_DAYS ? MATURE : YOUNG
}

const healthOf = share => HEALTH.filter(t => share >= t).length

function crown(amount, before) {
  if (before.length < CROWN.least) return 1
  const usual = median(before.slice(-CROWN.trees))
  return amount < usual * CROWN.shares[0] ? 0 : amount < usual * CROWN.shares[1] ? 1 : 2
}

const round = (n, digits = 0) => Math.round(n * 10 ** digits) / 10 ** digits
export const hours = seconds => Math.max(0.1, round(seconds / 3600, 1))

/**
 * The trees, oldest first. `days` is the study log by day, `topics` what is known about each topic now.
 *
 * A tree grows with every day you go on studying after it, or as fast as the topics of its day settle in
 * memory, whichever is further along, but never faster than its age. Its leaves turn when those topics slip.
 */
export function growTrees({ today, days, topics, rule, planted }) {
  const studied = [...days.keys()].sort((a, b) => a - b)
  const trees = [], usual = [], first = new Map()
  let since = studied.length // how many days were studied after a tree's; the oldest tree comes first, so it only falls
  for (const d of [...planted.days.keys()].sort((a, b) => b - a)) {
    const from = planted.days.get(d), span = []
    for (let x = d; x <= from; x++) if (days.has(x)) span.push(days.get(x))
    if (!span.length) continue
    const held = [...new Set(span.flatMap(x => [...x.topics]))].map(id => topics.get(id)).filter(Boolean)
    const strengths = held.map(t => t.strength)
    while (since && studied[since - 1] >= d) since--
    const grown = Math.max(since, held.length ? Math.min(d, median(strengths)) : 0)
    const slipping = held.filter(t => t.slipping).length, stage = stageOf(grown, d)
    const amount = span.reduce((n, x) => n + measure(rule.unit, x), 0), date = addDays(today, -d), seed = seedOf(dayNumber(date))
    trees.push({
      ago: d, date, n: hours(span.reduce((n, x) => n + x.seconds, 0)), stage,
      size: rule.kind === 'every' ? 1 : crown(amount, usual), health: held.length && stage >= YOUNG ? healthOf(slipping / held.length) : 0,
      kind: seed % 100 < PINE_PERCENT ? 1 : 0, seed,
      remembered: held.length ? round(held.reduce((n, t) => n + t.recall, 0) / held.length, 3) : 1, measured: held.length > 0,
      strength: held.length ? round(median(strengths), 1) : 0, struggling: slipping, ...(from !== d && { from }),
    })
    usual.push(amount)
    for (const t of held) if (!first.has(t.id)) first.set(t.id, d)
  }
  return { trees, first }
}

export function statsOf(trees, log) {
  return {
    trees: trees.length, cards: Math.round(trees.reduce((n, t) => n + t.n, 0)),
    ancient: trees.filter(t => t.stage === ANCIENT).length, old: trees.filter(t => t.stage === OLD).length, young: trees.filter(t => t.stage === YOUNG).length,
    yellowing: trees.filter(t => t.health > 0).length, forest_age: trees[0]?.ago ?? 0, oldest_date: trees[0]?.date ?? null,
    planted_today: trees.at(-1)?.ago === 0, today_cards: trees.at(-1)?.ago === 0 ? trees.at(-1).n : 0, ponds: trees.filter(t => t.gap).length, ...log,
  }
}

/** The streak now, and the longest there was. Days in `free` neither count nor break it. */
export function streaks(days, free = new Set()) {
  if (!days.size) return [0, 0]
  let now = 0, longest = 0, run = 0
  for (let d = 0; days.has(d) || free.has(d) || d === 0; d++) now += days.has(d) ? 1 : 0
  for (let d = Math.max(...days); d >= 0; d--) { run = days.has(d) ? run + 1 : free.has(d) ? run : 0; longest = Math.max(longest, run) }
  return [now, longest]
}

/** Days not studied that a five or six day week allows for, since the day that week was chosen. */
export function daysOff(days, free, perWeek, since, today, weekStart) {
  const out = new Set(), used = new Map()
  if (!perWeek || since == null || !days.size) return out
  for (let d = Math.min(since, Math.max(...days)); d > 0; d--) {
    if (days.has(d) || free.has(d)) continue
    const date = addDays(today, -d), week = dayNumber(date) - (weekday(date) - weekStart + 7) % 7
    if ((used.get(week) ?? 0) < perWeek) { used.set(week, (used.get(week) ?? 0) + 1); out.add(d) }
  }
  return out
}

function breaks(days, oldest, countsFrom) {
  const out = []
  let gap = 0
  for (let d = countsFrom == null ? oldest : Math.min(oldest, countsFrom); d >= 0; d--) {
    if (!days.has(d)) { gap++; continue }
    if (gap >= BREAK_DAYS) out.push([d, gap])
    gap = 0
  }
  return out
}

/** A week or more away leaves a pond before the tree you came back with. */
export function withPonds(trees, days, today, { countsFrom = null, short = false } = {}) {
  const out = trees.map(({ gap, gap_from, gap_to, gap_short, ...t }) => t)
  if (!out.length) return out
  const ponds = []
  for (const [resumed, length] of breaks(days, out[0].ago, countsFrom)) {
    const at = out.findIndex(t => t.ago <= resumed), i = at < 0 ? out.length : at, last = ponds.at(-1)
    if (last && i <= last[0] + 1) { last[1] += length; last[3] = resumed + 1 } else ponds.push([i, length, resumed + length, resumed + 1])
  }
  let kept = 0
  for (const [i, gap, began, ended] of ponds) {
    if (kept >= Math.max(1, Math.floor(i / TREES_PER_POND))) continue
    kept++
    Object.assign(out[Math.min(i, out.length - 1)], { gap, gap_from: addDays(today, -began), gap_to: addDays(today, -ended), ...(short && { gap_short: true }) })
  }
  return out
}

/**
 * A place for every tree there ever was: rows of twelve, filled from left to right, each new row in front of the last.
 * Counted from the first tree, so a tree keeps its column for good and only moves back as rows begin before it.
 * As in the add-on, a pond takes two to four places side by side and keeps two rows before it clear, and one that
 * doesn't fit where it falls waits for the next place that does.
 */
function settle(trees) {
  const clear = new Set(), wet = new Set(), waiting = [], cells = new Map(), ponds = new Map()
  let next = 0
  const open = c => { while (clear.has(c)) c++; return c }
  const slots = t => Math.min(4, Math.max(2, Math.ceil(t.gap / 10)))
  const fits = (c, n) => {
    const row = Math.floor(c / ROW), col = c % ROW
    if (col + n > ROW || Array.from({ length: n }, (_, i) => c + i).some(x => clear.has(x))) return false
    for (let r = row - 3; r <= row + 3; r++) for (let x = Math.max(0, col - 1); x <= Math.min(ROW - 1, col + n); x++) if (wet.has(r * ROW + x)) return false
    return true
  }
  const dig = t => {
    ponds.set(t, { cell: next, slots: slots(t) })
    for (let i = slots(t); i > 0; i--, next++) { wet.add(next); clear.add(next + ROW).add(next + 2 * ROW) }
  }
  for (const t of trees) {
    if (t.gap) waiting.push(t)
    for (let i = 0; i < waiting.length; i++) { next = open(next); if (fits(next, slots(waiting[i]))) { dig(waiting.splice(i, 1)[0]); i = -1 } }
    next = open(next)
    cells.set(t, next++)
  }
  for (const t of waiting) { for (next = open(next); !fits(next, slots(t));) next = open(next + 1); dig(t) }
  return trees.map(t => ({ ...t, cell: cells.get(t), ...(t.gap && { pond: ponds.get(t) }) }))
}

/** The trees that stand in the forest: the newest sixty, or the sixty up to `last`. Those before them have made room. */
export function standing(trees, last = trees.length - 1) {
  return trees.length <= STANDING ? trees : settle(trees).slice(Math.max(0, last + 1 - STANDING), Math.max(last + 1, STANDING))
}
