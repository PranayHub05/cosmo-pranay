// Every choice of the forest and its heatmap, with Memory Forest's own defaults except where noted.
import { DAY_MS, dayNumber, isDay } from '../days.mjs'
import { need } from '../errors.mjs'

const oneOf = (...list) => v => list.includes(v)
const bool = v => typeof v === 'boolean'
const int = (min, max) => v => Number.isInteger(v) && v >= min && v <= max
const keys = v => Array.isArray(v) && v.length < 200 && v.every(k => typeof k === 'string' && /^[a-z0-9_]{1,40}$/.test(k))
const key = v => typeof v === 'string' && /^[a-z0-9_]{1,40}$/.test(v)
const hex = v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)

export const STUDY_UNITS = ['minutes', 'questions', 'pages', 'revisions'], EVERY_UNITS = ['hours', 'questions', 'pages', 'revisions']

/** What a unit starts at when it is picked, for "at least … a day" and for "every …". */
export const STARTS = { study: { minutes: 15, questions: 10, pages: 10, revisions: 3 }, every: { hours: 5, questions: 50, pages: 50, revisions: 20 } }

const FIELDS = {
  environment: ['natural', key], landscape: ['lake', key], landmark: ['none', key], weather: ['clear', key], timeOfDay: ['golden_hour', key],
  surpriseLeftOut: [[], keys], city: ['', v => typeof v === 'string' && v.length <= 80],

  // Memory Forest plants for new cards by default. Here a tree stands for a day of study.
  plantBy: ['study', oneOf('new', 'study', 'every')],
  plantMinimum: [15, int(1, 9999)], plantMinimumUnit: ['minutes', oneOf(...STUDY_UNITS)], plantMinimumNature: [false, bool],
  plantEvery: [5, int(1, 99999)], plantEveryUnit: ['hours', oneOf(...EVERY_UNITS)],
  nature: ['peaceful', oneOf('peaceful', 'wild', 'merciless')], natureCustom: [{}, v => v && typeof v === 'object' && !Array.isArray(v)],
  animations: ['on', oneOf('on', 'off', 'system')], plantingMessage: [true, bool],
  // The add-on ships its larger set of animals switched off; its first animal comes after 30 days, this set's after 7.
  moreAnimals: [true, bool], hiddenVisitors: [[], keys],

  calendar: ['timeline', oneOf('timeline', 'by_year', 'streak')], shade: ['time', oneOf('reviews', 'time', 'median')],
  colours: ['scenery', v => v === 'scenery' || v === 'mine' || (typeof v === 'string' && /^ready:[a-z_]{1,40}$/.test(v))],
  mine: [['#2a9d8f', '#e9c46a'], v => Array.isArray(v) && v.length === 2 && v.every(hex)], mineTwo: [false, bool],
  tiles: ['scenery', key], busier: ['lighter', oneOf('lighter', 'darker')], weekStart: ['system', oneOf('system', 'monday', 'sunday', 'saturday')], record: [true, bool],
  streakWeek: [7, oneOf(7, 6, 5)], streakWeekSince: ['', v => v === '' || isDay(v)], streakFromStart: [false, bool],

  layout: ['under', oneOf('under', 'beside', 'one_beside', 'above', 'behind')], side: ['right', oneOf('right', 'left')], first: ['forest', oneOf('forest', 'heatmap')],
  behindHeatmap: ['under', oneOf('under', 'beside')], mainForest: [true, bool], mainHeatmap: [true, bool],
  goalForest: ['highlight', oneOf('highlight', 'own', 'off')], goalHeatmap: [true, bool], finishedGoals: [true, bool],
  maxWidth: [800, int(400, 2000)], heatmapWidth: ['forest', oneOf('fixed', 'forest', 'full')], heatmapFill: ['more', oneOf('more', 'bigger')],

  startOn: ['', v => v === '' || (isDay(v) && dayNumber(v) <= Date.now() / DAY_MS + 1)], keepEarlier: [false, bool],
}

export const FOREST_DEFAULTS = Object.fromEntries(Object.entries(FIELDS).map(([k, [v]]) => [k, v]))

/** Kept by "Restore defaults": how the heatmap is being looked at, and what counts as study. */
export const KEPT_ON_RESTORE = ['shade', 'calendar', 'hiddenVisitors', 'startOn', 'keepEarlier', 'record', 'streakFromStart', 'streakWeek', 'streakWeekSince',
  'plantBy', 'plantMinimum', 'plantMinimumUnit', 'plantMinimumNature', 'plantEvery', 'plantEveryUnit']

/** Of forest settings from elsewhere, those this Cosmo knows. */
export const knownForest = given => Object.fromEntries(Object.entries(given && typeof given === 'object' && !Array.isArray(given) ? given : {}).filter(([k, v]) => Object.hasOwn(FIELDS, k) && FIELDS[k][1](v)))

export function cleanForest(patch) {
  need(patch && typeof patch === 'object' && !Array.isArray(patch), 'Forest settings must be an object.')
  for (const [k, v] of Object.entries(patch)) {
    need(Object.hasOwn(FIELDS, k), `There is no forest setting called ${k}.`)
    need(FIELDS[k][1](v), `${JSON.stringify(v)} is not a possible value for ${k}.`)
  }
  return patch
}

const LAYOUTS = { under: ['below', 'below'], beside: ['side', 'side'], one_beside: ['side', 'below'], above: ['above', 'below'], behind: ['behind', 'below'] }

/** Where the renderer puts the forest and the heatmap around the page's own content. */
export function layoutOf(cfg, goalScreen = false) {
  const { layout: name, first } = cfg
  if (goalScreen) return { forest: name === 'behind' ? 'behind' : 'below', heatmap: 'below', first }
  const places = LAYOUTS[name].map(p => (p === 'side' ? cfg.side : p))
  let [forest, heatmap] = first === 'forest' || name === 'behind' ? places : places.toReversed()
  if (name === 'behind' && cfg.behindHeatmap === 'beside') heatmap = cfg.side
  return { forest, heatmap, first }
}
