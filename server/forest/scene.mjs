// Which scenery, sky and time of day to draw. A port of Memory Forest's scene.py and presets.py (MIT, Barak Levy).
import { createHash } from 'node:crypto'
import { dayNumber, addDays } from '../days.mjs'
import { ENVS, LANDSCAPES, LANDMARKS } from './catalog.mjs'

export const WEATHERS = { clear: 'Clear', cloudy: 'Cloudy', fog: 'Fog', rain: 'Rain', storm: 'Thunderstorm', snow: 'Snow', deep_winter: 'Deep winter', after_rain: 'After the rain' }
export const TIMES = { dawn: 'Dawn', day: 'Day', golden_hour: 'Golden hour', dusk: 'Dusk', night: 'Night' }
export const LOOK = ['environment', 'landscape', 'landmark', 'weather', 'timeOfDay']
const SKY = ['weather', 'timeOfDay'], DAILY = 'daily'

const season = s => s && { first: `${s.first}-${s.from}`, from: s.from, to: s.to }
export const PRESETS = [
  ...Object.entries(ENVS).filter(([, e]) => e.preset).map(([env, { preset: p }]) => ({
    key: p.key ?? env, label: p.label, note: p.note ?? '', season: season(p.season),
    look: { environment: env, landscape: p.landscape, landmark: p.landmark ?? 'none', weather: p.weather ?? 'clear', timeOfDay: p.time ?? 'day' },
  })),
  { key: DAILY, label: 'Surprise me daily', note: 'A different scenery every day, taking turns so each one comes round in order.', look: Object.fromEntries(LOOK.map(k => [k, DAILY])) },
]
const BASE = PRESETS[0]
export const presetOf = key => PRESETS.find(p => p.key === key)
const homeTime = env => PRESETS.find(p => p.look.environment === env)?.look.timeOfDay ?? 'day'

export const unlocked = (p, day) => !p.season || (day >= p.season.first && day.slice(5) >= p.season.from && day.slice(5) <= p.season.to)
export const lastDayOf = (p, day) => `${day.slice(0, 4)}-${p.season.to}`
const inSeason = day => PRESETS.find(p => p.season && unlocked(p, day))

function turns(day, leftOut) {
  const all = PRESETS.filter(p => p.key !== DAILY && unlocked(p, day)), mine = all.filter(p => !leftOut.includes(p.key))
  return mine.length ? mine : all
}

/** Today's turn of "Surprise me daily": in order, never the same scenery two days running when a season begins or ends. */
export function ofTheDay(day, leftOut = []) {
  const ordinal = d => dayNumber(d) + 719163, changes = new Set() // Python's date.toordinal, which the turns are counted from
  for (const p of PRESETS) if (p.season) for (let y = +p.season.first.slice(0, 4); y <= +day.slice(0, 4); y++) { changes.add(`${y}-${p.season.from}`); changes.add(addDays(`${y}-${p.season.to}`, 1)) }
  let shift = 0
  for (const d of [...changes].filter(d => d <= day).sort()) {
    const before = turns(addDays(d, -1), leftOut), now = turns(d, leftOut)
    if (now.length === before.length && now.every((p, i) => p === before[i])) continue
    const yesterday = before[(ordinal(d) - 1 + shift) % before.length]
    shift = now[ordinal(d) % now.length] === yesterday && now.length > 1 ? 1 : 0
  }
  const now = turns(day, leftOut)
  return now[(ordinal(day) + shift) % now.length]
}

export const followsRealSky = cfg => SKY.every(k => cfg[k] === 'auto')
const compared = cfg => LOOK.filter(k => !(followsRealSky(cfg) && SKY.includes(k)))

/** The preset a look is, or null when it is a mix of your own. */
export const match = cfg => PRESETS.find(p => compared(cfg).every(k => cfg[k] === p.look[k])) ?? null

export function applyPreset(key, cfg) {
  const p = presetOf(key)
  return p ? { ...p.look, ...(followsRealSky(cfg) && { weather: 'auto', timeOfDay: 'auto' }) } : {}
}

/** A seasonal scenery puts itself up once in its week, and yours comes back when the week is over. */
export function followSeason(cfg, record, day) {
  const look = Object.fromEntries(LOOK.map(k => [k, cfg[k]])), now = inSeason(day), tag = now ? `${now.key}:${day.slice(0, 4)}` : null
  const gone = PRESETS.some(p => p.look.environment === look.environment && !unlocked(p, day)), same = (a, b) => LOOK.every(k => a[k] === b[k])
  let { done = [], active = null } = record ?? {}, change = {}
  if (active && active.tag !== tag) { if (same(look, active.applied) || gone) change = { ...active.before }; active = null } else if (gone) change = applyPreset(BASE.key, look)
  if (now && !done.includes(tag)) {
    const before = Object.keys(change).length ? change : look
    change = applyPreset(now.key, before)
    active = { tag, before, applied: { ...before, ...change } }
    done = [...done, tag].slice(-10)
  }
  return { change, record: { done, active } }
}

const SYNODIC = 29.530588853, NEW_MOON = Date.UTC(2000, 0, 6, 18, 14)
export const moonPhase = ms => { const x = ((ms - NEW_MOON) / 86_400_000 / SYNODIC) % 1; return x < 0 ? x + 1 : x }

const HOUR = 3_600_000
export function timeOfDay(now, rise, set) {
  const at = (h, m) => { const d = new Date(now); d.setHours(h, m, 0, 0); return d.getTime() }
  rise ??= at(6, 30); set ??= at(19, 0)
  if (now >= rise - HOUR && now < rise + HOUR) return 'dawn'
  if (now >= set - HOUR && now < set + HOUR) return 'dusk'
  if (now >= set - 2 * HOUR && now < set - HOUR) return 'golden_hour'
  return now >= rise + HOUR && now < set - HOUR ? 'day' : 'night'
}

const roll = (day, salt) => createHash('sha1').update(`${day}|${salt}`).digest().readUInt32BE(0) / 2 ** 32

/** `real` is the live weather, when a city is set and it could be read. */
export function chooseMood(cfg, now, real = null, place = null) {
  const d = new Date(now), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const daily = ofTheDay(day, cfg.surpriseLeftOut), want = Object.fromEntries(LOOK.map(k => [k, cfg[k] === DAILY ? daily.look[k] : cfg[k]]))
  const useReal = Boolean(real) && want.weather === 'auto'
  let rise = null, set = null
  if (useReal && real.sunrise) {
    // The forecast's sunrise may be yesterday's: move it by whole days to the one nearest now.
    const moved = Math.round((now - (real.sunrise + real.sunset) / 2) / 86_400_000) * 86_400_000
    rise = real.sunrise + moved; set = real.sunset + moved
  }
  let weather = want.weather, source = 'manual'
  if (!WEATHERS[weather]) {
    weather = useReal ? real.weather : match(cfg)?.look.weather ?? BASE.look.weather
    source = useReal ? 'real' : 'preset'
    if (weather === DAILY) weather = daily.look.weather
  }
  const time = TIMES[want.timeOfDay] ? want.timeOfDay : useReal && real.polar ? (real.polar === 'day' ? 'day' : 'night') : timeOfDay(now, rise, set)
  const environment = ENVS[want.environment] ? want.environment : BASE.look.environment
  return {
    time, home: homeTime(environment), clock: !TIMES[want.timeOfDay], weather, special: environment, environment,
    wind: useReal ? Boolean(real.windy) : ['cloudy', 'rain', 'storm'].includes(weather) && roll(day, 'wind') < 0.3,
    landscape: LANDSCAPES[want.landscape] ? want.landscape : BASE.look.landscape, landmark: LANDMARKS[want.landmark] ? want.landmark : BASE.look.landmark,
    moon: Math.round(moonPhase(now) * 1000) / 1000, source, ...(useReal && { temp: real.temp, city: place?.name }),
  }
}

/** Rare skies: meteors on big streaks and the Perseids, a harvest moon on the forest's birthday. */
export function skyEvents(stats, today, newAncient) {
  const out = []
  if ([100, 200, 365, 500, 730, 1000].includes(stats.streak) || today.slice(5) === '08-12') out.push('meteor_shower')
  if (stats.forest_age && stats.forest_age % 365 === 0) out.push('harvest_moon')
  if (newAncient) out.push('new_ancient')
  return out
}

const shortDay = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })

/** The scenery's name under the forest, and where it came from. */
export function sceneName(cfg, day, record) {
  const p = match(cfg)
  if (p === BASE) return {}
  if (!p) return ENVS[cfg.environment] ? { sceneName: ENVS[cfg.environment].label, sceneTip: 'Your own mix, from Customize in the forest settings.' } : {}
  if (p.key === DAILY) return { sceneName: ofTheDay(day, cfg.surpriseLeftOut).label, sceneTip: "Today's scenery, from Surprise me daily. Tomorrow brings the next one." }
  if (!p.season) return { sceneName: p.label }
  const back = record?.active?.tag?.startsWith(p.key + ':') && LOOK.some(k => record.active.before[k] !== record.active.applied[k])
  return { sceneName: p.label, sceneTip: back ? `Seasonal scenery, for this week only. Yours comes back on ${shortDay(addDays(lastDayOf(p, day), 1))}.` : `Seasonal scenery, here until ${shortDay(lastDayOf(p, day))}.` }
}

