// What missed days do to a forest: nothing, a fire, or an asteroid. A port of Memory Forest's events.py
// (MIT, Barak Levy). Days are counted backwards: 0 is today. `free` holds the rest days of your plan,
// which are neither studied nor missed.
import { crc32 } from 'node:zlib'
import { need } from '../errors.mjs'
import { median } from './trees.mjs'

export const LEVELS = ['peaceful', 'wild', 'merciless']
const LOOKBACK = 3660, NEWS_DAYS = 7, CRATER_GONE = 400
const FIRE = { perDay: 0.05, most: 0.5 }
const BIG = { window: 14, jump: 1.25, more: 1, history: 7 } // half as long again as any day of the two weeks before, in hours
const GRASS_FULL = 30
/** Topics overdue before it is out of hand. Anki starts at 30 cards; a topic takes far longer than a card. */
const HELL_LEAST = 10
const CLEARED_WITHIN = 7

/** Each number: the level it belongs to (null: all), its default, and its limits. */
export const NUMBERS = { strikeAfter: ['merciless', 1, 1, 14], fireFrom: ['wild', 3, 1, 14], fireHeal: ['wild', 7, 1, 30], grassAfter: [null, 7, 3, 60] }
export const MARKS = ['crows', 'grass', 'tumbleweeds']

export const ownRules = level => ({ ...Object.fromEntries(MARKS.map(m => [m, level !== 'peaceful'])), ...Object.fromEntries(Object.entries(NUMBERS).map(([k, [, v]]) => [k, v])) })

export function cleanCustom(level, custom) {
  const own = ownRules(level), out = {}
  for (const [k, v] of Object.entries(custom)) {
    need(k in own, `There is no nature rule called ${k}.`)
    if (MARKS.includes(k)) need(typeof v === 'boolean', `${k} is on or off.`)
    else need(Number.isInteger(v) && v >= NUMBERS[k][2] && v <= NUMBERS[k][3], `That is not a possible number of days.`)
    if (v !== own[k]) out[k] = v
  }
  return out
}
export const rulesOf = cfg => ({ ...ownRules(cfg.nature), ...cfg.natureCustom })

const NONE = new Set()

/** Days missed in a row up to yesterday. */
export function missedBefore(days, free = NONE) {
  let run = 0
  for (let d = 1; d < LOOKBACK && !days.has(d); d++) if (!free.has(d)) run++
  return run
}

const oldest = days => Math.min(Math.max(...days), LOOKBACK)

/** The days an asteroid struck: each time `after` days in a row were missed. */
export function strikes(days, after = 1, free = NONE) {
  const out = []
  if (!days.size) return out
  let run = 0
  for (let d = oldest(days); d > 0; d--) {
    if (days.has(d)) run = 0
    else if (!free.has(d) && ++run === after) out.push(d)
  }
  return out
}

function streakBefore(days, ago) {
  let d = ago, run = 0
  while (!days.has(d) && d < LOOKBACK) d++
  while (days.has(d + run)) run++
  return run
}

/** Every strike takes the trees standing then. A new forest grows from the last crater. */
export function merciless(trees, days, after = 1, free = NONE) {
  const hits = strikes(days, after, free), craters = []
  let latest = null, prev = null
  for (const ago of hits) {
    const lost = trees.filter(t => t.ago >= ago && (prev == null || t.ago < prev))
    prev = ago
    if (!lost.length) continue
    latest = { ago, lost: lost.length, streak: streakBefore(days, ago), before: lost }
    if (ago <= CRATER_GONE) craters.push({ ago, lost: latest.lost, streak: latest.streak })
  }
  const kept = hits.length ? trees.filter(t => t.ago < hits.at(-1)) : trees
  if (hits.length && kept[0]?.gap) { const { gap, ...first } = kept[0]; kept[0] = first }
  const missed = missedBefore(days, free) + 1, waiting = days.size && !days.has(0) && !free.has(0) && missed <= after
  return { hits, trees: kept, craters, latest, doom: waiting ? { missed, grace: after, left: after - missed } : null }
}

export const isNews = strike => strike.ago <= NEWS_DAYS

export function fireState(days, from = 3, heal = 7, free = NONE) {
  if (!days.size) return null
  let share = 0, healed = 0, run = 0, first = 0, missed = 0, began = null, epoch = 0, out = false
  for (let d = oldest(days); d >= 0; d--) {
    if (days.has(d)) {
      run = 0
      if (share && ++healed >= heal) { share = 0; out = d === 0 }
    } else if (d && !free.has(d)) {
      if (!run++) first = d
      out = false
      if (run >= from) {
        if (!share) { began = first; epoch = [...days].filter(x => x > began).length; missed = 0 }
        share = Math.min(FIRE.most, Math.max(share, FIRE.perDay * (run - from + 1)))
        healed = 0; missed = Math.max(missed, run)
      }
    }
  }
  return share || out ? { share, healed, missed, began, epoch, out, news: Boolean(share) && (healed === 0 || (healed === 1 && days.has(0))) } : null
}

/** One more missed day and it burns. */
function smokeState(days, from, heal, free) {
  if (!days.size || days.has(0) || free.has(0) || missedBefore(days, free) !== from - 1 || fireState(days, from, heal, free)) return null
  const began = Math.min(...days) - 1
  return { began, epoch: [...days].filter(x => x > began).length }
}

function lot(trees, share, began, epoch, limit) {
  const pool = trees.slice(-limit).filter(t => t.ago > began), n = pool.length && Math.min(pool.length, Math.max(1, Math.round(share * pool.length)))
  const draw = new Map(pool.map(t => [t, crc32(`fire|${t.seed}|${epoch}`)]))
  return new Set(pool.toSorted((a, b) => draw.get(a) - draw.get(b)).slice(0, n))
}

export function setFire(trees, days, { limit, from = 3, heal = 7, free = NONE }) {
  const st = fireState(days, from, heal, free), info = { left: 0, trees: 0, missed: 0, began: null, out: false, news: false, smoke: 0, from, heal }
  if (!st) {
    const warn = smokeState(days, from, heal, free)
    if (!warn) return { trees, fire: null }
    const smoking = lot(trees, FIRE.perDay, warn.began, warn.epoch, limit)
    return { trees: trees.map(t => (smoking.has(t) ? { ...t, smoke: 1 } : t)), fire: { ...info, missed: from - 1, began: warn.began, smoke: smoking.size } }
  }
  Object.assign(info, { missed: st.missed, began: st.began, out: st.out, news: st.news })
  if (!st.share) return { trees, fire: info }
  const burning = lot(trees, st.share, st.began, st.epoch, limit), burn = Math.round((1 - st.healed / heal) * 1000) / 1000
  return { trees: trees.map(t => (burning.has(t) ? { ...t, burn } : t)), fire: { ...info, left: heal - st.healed, trees: burning.size } }
}

/** Flowers around a day well beyond any of the two weeks before it. */
export function markBigDays(trees) {
  return trees.map((t, i) => {
    if (i < BIG.history) return t
    let best = 0
    for (let j = i - 1; j >= 0 && trees[j].ago <= t.ago + BIG.window; j--) best = Math.max(best, trees[j].n)
    return best && t.n >= best * BIG.jump && t.n >= best + BIG.more ? { ...t, big: best } : t
  })
}

/** 0 to 1: how tall the grass is, when you keep studying but start nothing new. */
export function stagnation(days, lastNew, after = 7) {
  if (lastNew == null || lastNew < after || ![0, 1, 2].some(d => days.has(d))) return 0
  return Math.min(1, (lastNew - after + 1) / (GRASS_FULL - 7 + 1))
}

/** 0 to 1: how far overdue revision is out of hand, against your usual day of it. */
export function overdueHell(overdue, dayCounts) {
  const counts = dayCounts.filter(n => n > 0), usual = counts.length ? median(counts) : 0, limit = Math.max(HELL_LEAST, 2 * usual)
  return { overdue, usual: Math.round(usual), hell: overdue <= limit ? 0 : Math.round(Math.min(1, overdue / limit - 1) * 1000) / 1000 }
}

export function clearedBacklog(overdue, today, hellDay, clearedDay) {
  if (clearedDay === today) return true
  return overdue === 0 && hellDay != null && today - hellDay >= 0 && today - hellDay <= CLEARED_WITHIN && (clearedDay == null || clearedDay < hellDay)
}
