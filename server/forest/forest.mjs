// Puts the forest together: reads the study record, applies the rules, and hands Memory Forest's renderer
// the same kind of page data its Anki add-on would (payload.py and events_state.py there; MIT, Barak Levy).
import { addDays, dayNumber, dayOf, daysBetween, isDay } from '../days.mjs'
import { need } from '../errors.mjs'
import { animalDays, anniversaries, arrivals, countsFor, forPage, guide } from './animals.mjs'
import { COLOURS, ENVS, LANDMARKS, LANDSCAPES, TILES, hasScript, scriptsFor } from './catalog.mjs'
import { FOREST_DEFAULTS, KEPT_ON_RESTORE, STARTS, cleanForest, layoutOf } from './config.mjs'
import { READY, lookOf, sceneryColours, tileOffered } from './look.mjs'
import * as nature from './nature.mjs'
import { readRecord } from './record.mjs'
import { recapOf } from './recap.mjs'
import { LOOK, PRESETS, TIMES, WEATHERS, applyPreset, chooseMood, followSeason, lastDayOf, match, ofTheDay, sceneName, skyEvents, unlocked } from './scene.mjs'
import * as grow from './trees.mjs'
import { NOT_FOUND } from './weather.mjs'
import { RECAP_STRINGS, STRINGS, amountOf, journalLine, newsLine, progressLine, stringsFor } from './words.mjs'

const ANIMATIONS = { on: true, off: false, system: 'system' }, WEEK = { sunday: 0, monday: 1, saturday: 6 }
const NEW_FOREST = 7, HELL_DAYS = 30

export function createForest(store, weather) {
  const config = () => ({ ...FOREST_DEFAULTS, ...store.read('forest', {}) })
  const state = () => store.read('forestState', {}), keep = patch => store.together(() => store.write('forestState', { ...state(), ...patch }))

  const save = patch => store.together(() => saved(patch))
  function saved(patch) {
    const next = { ...config(), ...cleanForest(patch) }
    if (patch.nature || patch.natureCustom) next.natureCustom = nature.cleanCustom(next.nature, next.natureCustom)
    if (patch.streakWeek != null && patch.streakWeek !== config().streakWeek && patch.streakWeekSince === undefined) next.streakWeekSince = store.today()
    store.write('forest', Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(FOREST_DEFAULTS[k]))))
    return config()
  }
  function restoreDefaults() {
    const now = store.read('forest', {})
    store.write('forest', Object.fromEntries(Object.entries(now).filter(([k]) => KEPT_ON_RESTORE.includes(k))))
    return config()
  }

  /** The day's minimum in minutes, which habits.mjs measures regularity by. */
  store.minimum = () => { const c = config(); return c.plantBy === 'study' && c.plantMinimumUnit === 'minutes' ? c.plantMinimum : 15 }

  const goalRows = () => store.db.prepare('select id, title, kind, status, finished_day, total, in_forest from goals order by position, id').all()

  /** Everything up to the drawing: which trees stand, in what state, and what happened to them. */
  function build(cfg, { goal = null, own = false, weekStart, trying }) {
    const record = readRecord(store), { today } = record, goals = goalRows(), left = new Set(goals.filter(g => !g.in_forest).map(g => g.id))
    const inForest = id => !left.has(id), rule = grow.ruleOf(cfg), number = dayNumber(today)
    const everything = record.days(inForest), scope = own ? record.days(id => id === goal) : everything
    const start = cfg.startOn ? daysBetween(cfg.startOn, today) : null, since = map => (start == null ? map : new Map([...map].filter(([d]) => d <= start)))
    const kept = cfg.keepEarlier || start == null, days = kept ? scope : since(scope), counted = since(scope), countsFrom = cfg.keepEarlier ? start : null

    const planned = store.settings().studyDays, oldest = Math.max(0, ...scope.keys()), free = new Set()
    for (let d = 0; d <= oldest; d++) if (!planned[(dayNumber(addDays(today, -d)) + 4) % 7] && !scope.has(d)) free.add(d)
    const offSince = isDay(cfg.streakWeekSince) ? daysBetween(cfg.streakWeekSince, today) : null
    const offFor = map => grow.daysOff(new Set(map.keys()), free, 7 - cfg.streakWeek, offSince, today, weekStart)

    const planted = grow.plant(rule, new Map([...(own ? (kept ? everything : since(everything)) : days)].map(([d, x]) => [d, grow.measure(rule.unit, x)])))
    const topics = record.topics(), grown = grow.growTrees({ today, days, topics, rule, planted })
    for (const [id, d] of grown.first) {
      const t = topics.get(id), tree = grown.trees.find(x => x.ago === d)
      if (t.leech) tree.leeches = (tree.leeches ?? 0) + 1
      if (t.cured) tree.cured = (tree.cured ?? 0) + 1
    }

    const rules = nature.rulesOf(cfg), short = cfg.plantBy === 'study' && cfg.plantMinimumNature, study = new Set(days.keys())
    // What nature goes by is all the study there was, or with this choice only the days that reached the minimum.
    const enough = short ? new Set(planted.days.keys()) : new Set(since(record.days()).keys())
    let trees = grow.withPonds(grown.trees, short ? enough : study, today, { countsFrom, short }), hit = null
    const extras = { nature: cfg.nature, craters: [], strike: null, doom: null, fire: null, strikeAfter: rules.strikeAfter, shortDays: short }
    const known = state(), ruleKey = `${rule.kind}:${rule.amount}:${rule.unit}`, iso = d => addDays(today, -d)
    if (!trying) followRule(known, cfg, rules, short ? ruleKey : '', today)
    if (cfg.nature === 'merciless') {
      const out = nature.merciless(trees, enough, rules.strikeAfter, free)
      if (out.latest) Object.assign(extras, strikeFor(out, iso, number, trying))
      if (out.hits.length) { hit = out.hits.at(-1); trees = grow.withPonds(out.trees, short ? enough : study, today, { countsFrom: hit, short }) }
      extras.doom = out.doom && (short ? { ...out.doom, short: true } : out.doom)
    } else if (cfg.nature === 'wild') {
      const out = nature.setFire(trees, enough, { limit: grow.STANDING, from: rules.fireFrom, heal: rules.fireHeal, free })
      trees = out.trees
      extras.fire = out.fire && (short ? { ...out.fire, short: true } : out.fire)
    }

    // Animals belong to the forest standing now: what an asteroid took, it took with them.
    const alive = map => (hit == null ? map : new Map([...map].filter(([d]) => d < hit))), life = alive(counted), skip = new Set([...free, ...offFor(life)])
    const total = map => [...map.values()].reduce((n, d) => n + d.seconds, 0) / 3600
    const base = grow.statsOf(trees, {}), counts = countsFor({ trees, days: new Set(life.keys()), skip, today, hours: total(life), known: [...topics.values()].filter(t => t.known).length,
      surprises: { ...record.surprises(), cleared: known.revisionsCleared === true }, ponds: base.ponds, old: base.old, ancient: base.ancient })
    const key = `${ruleKey}${own ? `:goal ${goal}` : ''}${hit == null ? '' : `:${number - hit}`}${cfg.startOn ? `:from ${cfg.startOn}` : ''}${cfg.moreAnimals ? '' : ':ten'}`
    const before = known.animals?.[key], here = arrivals(counts, before ?? {}, before && !trying ? number : null, cfg.moreAnimals)
    if (!trying && JSON.stringify(here) !== JSON.stringify(before)) keep({ animals: { ...known.animals, [key]: here } })
    const visitors = forPage(here, counts, number, cfg.moreAnimals)

    trees = nature.markBigDays(trees)
    const lastNew = Math.min(...[...days].filter(([, d]) => d.fresh).map(([d]) => d))
    const moreToStart = store.db.prepare('select count(*) n from topics where paused = 0 and id not in (select topic_id from session_topics)').get().n > 0
    extras.stagnation = rule.kind === 'new' && moreToStart && rules.grass ? nature.stagnation(study, Number.isFinite(lastNew) ? lastNew : null, rules.grassAfter) : 0
    const due = record.due(own ? id => id === goal : inForest)
    // The backlog is always the whole forest's: a goal without any would otherwise pass for having dealt with it.
    extras.backlog = backlog((own ? record.due(inForest) : due).overdue, [...everything].filter(([d]) => d > 0 && d <= HELL_DAYS).map(([, d]) => d.revisions), number, trying)
    extras.marks = Object.fromEntries(nature.MARKS.map(m => [m, rules[m]]))
    if (!rules.crows) trees = trees.map(({ leeches, ...t }) => t)
    if (!rules.tumbleweeds) { extras.clearedQuietly = extras.backlog.cleared; Object.assign(extras.backlog, { hell: 0, cleared: false }) }

    return { today, number, goals, record, rule, planted, trees, extras, visitors, counts, scope, days, counted, everything, free, offFor, start, kept, countsFrom, due }
  }

  /** Overdue revision out of hand, and the week it was dealt with. */
  function backlog(overdue, counts, number, trying) {
    const s = state(), b = nature.overdueHell(overdue, counts), cleared = nature.clearedBacklog(overdue, number, s.hellDay ?? null, s.clearedDay ?? null)
    if (!trying && ((b.hell && (s.hellDay !== number || s.hellLevel !== b.hell)) || (cleared && s.clearedDay !== number))) keep({ ...(b.hell && { hellDay: number, hellLevel: b.hell }), ...(cleared && { clearedDay: number }) })
    return { ...b, cleared, ...(cleared && { was: s.hellLevel ?? 0.5 }) }
  }

  /** Strikes from before you chose Merciless took trees, but they are not news. */
  function followRule(known, cfg, rules, minimum, today) {
    const rule = cfg.nature === 'merciless' ? `merciless:${rules.strikeAfter}:${minimum}` : cfg.nature
    if (known.strikeRule?.rule !== rule) { known.strikeRule = { rule, since: known.strikeRule ? today : null }; keep({ strikeRule: known.strikeRule }) }
  }

  const replays = new Map()
  function strikeFor({ latest, craters }, iso, number, trying) {
    const seen = iso(latest.ago), s = state(), news = nature.isNews(latest) && (!s.strikeRule?.since || seen >= s.strikeRule.since), fresh = news && !trying && !(s.strikeSeen >= seen)
    const before = grow.standing(latest.before)
    replays.clear(); replays.set(seen, { before })
    return { craters: craters.map(c => ({ ...c, date: iso(c.ago) })), strike: { date: seen, lost: latest.lost, ...(fresh && { before }), seen, fresh, news, told: news && (fresh || s.strikeSeenDay === number) } }
  }

  /** Whether a tree turned ancient today; the first look only takes note of those that already were. */
  function newAncient(trees, number, key, trying) {
    const s = state(), now = trees.filter(t => t.stage === grow.ANCIENT).map(t => t.date), was = s.ancient?.[key]
    const turned = was ? now.filter(d => !was.includes(d)) : []
    if (!trying && (!was || turned.length)) keep({ ancient: { ...s.ancient, [key]: [...new Set([...(was ?? []), ...now])] }, ...(turned.length && { ancientDay: number }) })
    return turned.length > 0 || (s.ancientDay === number && now.length > 0)
  }

  /**
   * The page data for the home screen, or for a goal's. `trying` is while the settings are open: nothing is
   * remembered then. The visitor's language and first day of the week come from their browser.
   */
  function page({ goalId = null, weekStart: week = 1, trying = false } = {}) {
    const now = store.now(), date = dayOf(now, 0)
    if (!trying) season(date)
    const cfg = config(), weekStart = WEEK[cfg.weekStart] ?? week, goal = goalId == null ? null : goalRows().find(g => g.id === goalId)
    need(goalId == null || goal, 'That goal no longer exists.', 404)
    const hidden = goal && goal.status !== 'active' && !cfg.finishedGoals
    const showForest = goal ? cfg.goalForest !== 'off' && !hidden : cfg.mainForest, showHeatmap = goal ? cfg.goalHeatmap && !hidden : cfg.mainHeatmap
    if (!showForest && !showHeatmap) return { off: true, layout: layoutOf(cfg, Boolean(goal)) }
    const own = Boolean(goal) && cfg.goalForest !== 'highlight', highlight = Boolean(goal) && !own
    const f = build(cfg, { goal: goalId, own, weekStart, trying }), { today } = f

    const all = f.trees, lit = highlight ? f.record.days(id => id === goalId) : null
    const shown = lit ? all.map(t => { let on = false; for (let d = t.ago; d <= (t.from ?? t.ago); d++) on ||= lit.has(d); return { ...t, dim: !on } }) : all
    // A goal studied long ago has no tree among the newest: its page shows the forest as it was then.
    const last = lit ? shown.findLastIndex(t => !t.dim) : -1, trees = grow.standing(shown, last >= 0 && last < shown.length - grow.STANDING ? last : undefined)
    const birthdays = anniversaries(trees, today), glowing = all.length && all[0].ago < NEW_FOREST && all.at(-1).ago === 0 ? [trees.length - 1] : birthdays

    const calendar = showHeatmap ? calendarOf(cfg, f, { weekStart, goalId, highlight }) : null, fromStart = f.start != null && (cfg.streakFromStart || (showHeatmap && !f.kept && !cfg.record))
    const streakDays = fromStart ? f.counted : f.scope, [streak, longest] = grow.streaks(new Set(streakDays.keys()), new Set([...f.free, ...f.offFor(streakDays)]))
    const stats = grow.statsOf(all, { streak, longest_streak: longest, streak_week: cfg.streakWeek, reviews: [...f.counted.values()].reduce((n, d) => n + d.sessions, 0), today_reviews: f.scope.get(0)?.sessions ?? 0, mature_cards: f.counts.known })

    const { real, place, error } = weather.now(cfg), mood = chooseMood(cfg, now, real, place)
    const events = skyEvents(stats, today, !goal && newAncient(trees, f.number, `${f.rule.kind}:${cfg.startOn}`, trying)), look = { look: lookOf(cfg, mood.environment, date), size: { width: cfg.heatmapWidth, fill: cfg.heatmapFill } }
    const recap = goal ? null : recapFor(f, weekStart, look)
    return {
      trees, stats: { ...stats, ancient: trees.filter(t => t.stage === grow.ANCIENT).length }, merged: null, visitors: f.visitors, ...(cfg.moreAnimals && { moreVisitors: true, hiddenVisitors: cfg.hiddenVisitors, guide: guide(f.counts, f.visitors) }),
      anniversaries: glowing, mood, events,
      journal: newsLine(f.extras) || journalLine({ trees, stats, visitors: f.visitors, mood, today, anniversaries: birthdays, events, stagnation: f.extras.stagnation, rule: f.rule, studied: f.scope.size > 0 }),
      onlyReviews: !all.length && f.rule.kind === 'new' && f.scope.size > 0, plantBy: f.rule.kind, plantAmount: f.rule.kind === 'new' ? '' : amountOf(f.rule.amount, f.rule.unit), progress: progressLine(f.rule, f.planted),
      forestSeed: all[0]?.seed ?? 0, dayNumber: f.number + 719163, testForest: false, animations: ANIMATIONS[cfg.animations], tooltips: true,
      i18n: { lang: 'en', format: 'en-GB', dir: 'ltr', plural: 'one_other', strings: { ...STRINGS, ...(all.length > trees.length && stringsFor(trees.length)) } }, recapStrings: RECAP_STRINGS,
      zoom: false, maxWidth: cfg.maxWidth, layout: layoutOf(cfg, Boolean(goal)), credit: mood.source === 'real', weatherError: error, environmentName: ENVS[mood.environment].label, ...sceneName(cfg, date, state().season),
      inAnki: true, channel: 'cosmo', deckId: goalId, deckName: goal?.title ?? null, highlight, litCount: lit ? shown.filter(t => !t.dim).length : null, news: null, newDot: '', recap, showForest,
      calendar: calendar && { ...calendar, ...look }, ...f.extras,
      plantedToday: planted(cfg, all, f.number, trying), scripts: [...scriptsFor(mood), ...look.look.files],
    }
  }

  /** "A new tree was planted", said once a day. */
  function planted(cfg, trees, number, trying) {
    if (trying || trees.at(-1)?.ago !== 0 || state().plantedDay === number) return null
    keep({ plantedDay: number })
    return cfg.plantingMessage ? (trees.length === 1 ? 'Your first tree was planted. Another grows each day you study.' : 'A new tree was planted in your forest today.') : null
  }

  function calendarOf(cfg, f, { weekStart, goalId, highlight }) {
    const mine = highlight ? id => id === goalId : null, record = mine ? f.record.days(mine) : cfg.record || f.kept ? f.scope : f.days
    const oldest = Math.max(0, ...record.keys()), row = Array.from({ length: oldest + 1 }, (_, i) => record.get(oldest - i)), iso = d => addDays(f.today, -d)
    const lost = d => (d?.focus ? Math.round(d.lost / (d.focus + d.lost) * 1000) / 10 : null), { examDay, examName } = store.settings()
    const marks = store.marks().map(({ day, icon, name }) => ({ day, icon, name }))
    if (examDay && !marks.some(m => m.day === examDay) && state().examMarkOff !== examDay) marks.push({ day: examDay, icon: 'exam', name: examName.slice(0, 40) })
    return {
      view: cfg.calendar, shadeBy: cfg.shade, weekStart, start: iso(oldest), days: row.map(d => d?.sessions ?? 0), time: row.map(d => d?.seconds ?? 0), answerTime: row.map(lost),
      due: (mine ? f.record.due(mine) : f.due).days, planted: f.trees.map(t => [t.ago, t.n]), animals: mine ? [] : animalDays(f.visitors, f.trees, f.counted, f.number),
      ponds: f.trees.filter(t => t.gap).map(t => [t.gap_from, t.gap_to]), forestStart: !f.kept && cfg.record ? cfg.startOn : null, hiddenBefore: !f.kept && !cfg.record ? cfg.startOn : null,
      countsFrom: f.countsFrom != null ? cfg.startOn : null, streakFromStart: cfg.streakFromStart, marks, gone: [], free: [...f.free].filter(d => d <= oldest).sort((a, b) => a - b).map(d => [d, d]),
      daysOff: [...f.offFor(cfg.streakFromStart ? f.counted : record)].sort((a, b) => a - b), browse: true,
    }
  }

  function recapFor(f, weekStart, look) {
    const iso = d => addDays(f.today, -d), log = new Map([...f.scope].map(([d, x]) => [iso(d), x])), year = f.today.slice(5) >= '12-01' ? +f.today.slice(0, 4) : +f.today.slice(0, 4) - 1
    const finished = f.goals.filter(g => g.status === 'done' && g.finished_day).map(g => ({ name: g.title, full: g.title, date: g.finished_day, cards: g.total })).sort((a, b) => (a.date < b.date ? -1 : 1))
    return recapOf({ today: f.today, log, trees: f.trees, skip: new Set([...f.free, ...f.offFor(f.scope)].map(iso)), off: new Set([...f.offFor(f.scope)].map(iso)),
      animals: animalDays(f.visitors.map(({ day, ...v }) => ({ ...v, day: null })), f.trees, f.counted, f.number).map(a => ({ key: a.key, date: iso(a.ago), name: a.name, came: a.came })), finished, weekStart, look, answered: state().recap?.[year] })
  }

  /** What the renderer sends back, in its own words: "shade:time", "mark:2027-02-06:exam:GATE", … */
  function message(text) {
    const [what, ...rest] = text.split(':')
    if (what === 'shade') save({ shade: rest[0] })
    else if (what === 'view') save({ calendar: rest[0] })
    else if (what === 'mark') { store.mark(rest[0], rest[1], rest.slice(2).join(':')); if (state().examMarkOff === rest[0]) keep({ examMarkOff: null }) }
    else if (what === 'unmark') { store.unmark(rest[0]); if (rest[0] === store.settings().examDay) keep({ examMarkOff: rest[0] }) }
    else if (what === 'hide_visitor') save({ hiddenVisitors: [...config().hiddenVisitors.filter(k => k !== rest[0]), ...(rest[1] === '1' ? [rest[0]] : [])] })
    else if (what === 'struck') keep({ strikeSeen: [state().strikeSeen ?? '', rest[0]].sort()[1], strikeSeenDay: dayNumber(store.today()) })
    else if (what === 'strike') { if (!replays.has(rest[0])) page({ trying: true }); return replays.get(rest[0]) ?? null }
    else if (what === 'recap' && (rest[0] === 'opened' || rest[0] === 'dismissed')) {
      const was = state().recap?.[rest[1]], how = rest[0] + (rest[2] === 'early' ? ':early' : '')
      if (was !== 'opened' && !(rest[2] === 'early' && was === 'opened:early')) keep({ recap: { ...state().recap, [rest[1]]: how } })
    } else need(['deep', 'typing', 'bars', 'news'].includes(what), 'The forest sent something I do not know.')
    return null
  }

  function season(date) {
    const { change, record } = followSeason(config(), state().season, date)
    if (Object.keys(change).length) save(change)
    if (JSON.stringify(record) !== JSON.stringify(state().season)) keep({ season: record })
  }

  /** The colour of the scenery on show, or its two: the rest of the app wears it. */
  function colour() { const now = store.now(); season(dayOf(now, 0)); return COLOURS.keys[chooseMood(config(), now).environment] ?? COLOURS.keys.natural }

  /** What the settings offer, today. */
  function choices() {
    const now = store.now(), day = dayOf(now, 0), cfg = config(), record = readRecord(store), rule = grow.ruleOf(cfg), goals = goalRows(), { environment } = chooseMood(cfg, now)
    const start = cfg.startOn && !cfg.keepEarlier ? daysBetween(cfg.startOn, record.today) : Infinity, first = Math.max(...record.days().keys())
    const planted = (days, from = Infinity) => grow.plant(rule, new Map([...days].filter(([d]) => d <= from).map(([d, x]) => [d, grow.measure(rule.unit, x)]))).days.size
    const inForest = record.days(id => !goals.some(g => g.id === id && !g.in_forest)), trees = planted(inForest, start), daysOf = record.daysByGoal()
    return {
      presets: PRESETS.filter(p => unlocked(p, day)).map(p => ({ key: p.key, label: p.label, note: p.note, look: p.look, until: p.season ? lastDayOf(p, day) : null })), today: ofTheDay(day, cfg.surpriseLeftOut).key,
      match: match(cfg)?.key ?? null, look: LOOK, environments: labels(ENVS), landscapes: labels(LANDSCAPES), landmarks: labels(LANDMARKS), weathers: WEATHERS, times: TIMES,
      colours: { ready: READY, sceneries: sceneryColours(day) }, here: { colours: COLOURS.keys[environment] ?? COLOURS.keys.natural, tile: lookOf({ ...cfg, tiles: 'scenery' }, environment, day).tile },
      tiles: Object.entries(TILES).filter(([k, t]) => tileOffered(k, day) && !t.follow).map(([key, t]) => ({ key, label: t.label, tip: t.tip, env: t.env ?? null, gaps: t.gaps !== false, smooth: t.smooth === true, radius: t.smoothRadius ?? 1.8, grow: t.smoothGrow ?? 0, script: hasScript(`heatmap/${key}.js`) })),
      starts: STARTS, nature: { levels: nature.LEVELS, numbers: nature.NUMBERS, own: Object.fromEntries(nature.LEVELS.map(l => [l, nature.ownRules(l)])) },
      goals: goals.map(g => ({ id: g.id, title: g.title, kind: g.kind, status: g.status, in_forest: Boolean(g.in_forest), trees: planted(daysOf(g.id)) })), trees, earlier: planted(inForest) - trees,
      day: record.today, first: Number.isFinite(first) ? addDays(record.today, -first) : null, weather: weather.now(cfg), notFound: NOT_FOUND,
    }
  }
  const labels = list => Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.label]))

  return { config, save, restoreDefaults, applyPreset: key => save(applyPreset(key, config())), page, message, choices, colour, revisionsCleared: () => { if (!state().revisionsCleared) keep({ revisionsCleared: true }) } }
}
