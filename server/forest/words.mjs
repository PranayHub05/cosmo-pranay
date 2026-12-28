// Everything the forest says that Memory Forest says about cards, reviews and decks. The renderer looks
// each of its texts up by key, so these replace the originals one for one; {placeholders} stay as they were.

const s = n => (n === 1 ? '' : 's')
const both = text => ({ one: text, other: text })
const count = (one, other) => ({ one: `{n} ${one}`, other: `{n} ${other}` })
const say = n => n.toLocaleString('en', { maximumFractionDigits: 1 })

const SEE = 'Hover over one to see its day, click it to see what you studied.'
const topics = (after = '') => count(`topic to review${after}`, `topics to review${after}`)
const sessions = (before = '', after = '') => ({ one: `${before}{n} session${after}`, other: `${before}{n} sessions${after}` })
const away = after => count(`day without study${after}`, `days without study${after}`)

export const STRINGS = {
  'caption.n_trees': count('tree', 'trees'),
  'caption.days_you_studied_in_a_row': "Days you studied, in a row. A rest day in your plan doesn't break it.",
  'caption.one_tree_every_amount': `One tree every {amount}, one a day at most. ${SEE}`,
  'caption.one_tree_for_each_day_you': `One tree for each day you started a new topic. ${SEE}`,
  'caption.one_tree_for_each_day_you_studied': `One tree for each day with at least {amount}. ${SEE}`,
  'caption.trees_holding_cards_from_this_deck': 'Trees of days you worked on this goal stay in colour; the rest fade back. Change this with Goal pages in the forest settings.',
  'caption.trees_whose_cards_you_will_likely': 'Trees that have a year behind them: you went on studying for 365 days after they were planted, or what you studied that day will stay with you for over a year.',

  'event.asteroid.an_asteroid_strikes_when_ankis_day': 'An asteroid strikes when the day ends, unless you study before then. If it strikes, a new forest grows from its crater.',
  'event.asteroid.n_of_days_strikes_in_n_days': { one: '{missed} of {grace} days without study: an asteroid is on its way, and strikes in {n} day, when the day ends. Study today to turn it back.', other: '{missed} of {grace} days without study: an asteroid is on its way, and strikes in {n} days, when the day ends. Study today to turn it back.' },
  'event.asteroid.n_of_days_strikes_tomorrow': '{missed} of {grace} days without study: an asteroid is on its way, and strikes when tomorrow ends. Study today to turn it back.',
  'event.asteroid.n_of_days_strikes_tonight': '{missed} of {grace} days without study: an asteroid strikes when the day ends, unless you study before then. If it strikes, a new forest grows from its crater.',
  'event.asteroid.n_of_days_under_strikes_in_n_days': { one: '{missed} of {grace} days under your minimum: an asteroid is on its way, and strikes in {n} day, when the day ends. Reach your minimum today to turn it back.', other: '{missed} of {grace} days under your minimum: an asteroid is on its way, and strikes in {n} days, when the day ends. Reach your minimum today to turn it back.' },
  'event.asteroid.n_of_days_under_strikes_tomorrow': '{missed} of {grace} days under your minimum: an asteroid is on its way, and strikes when tomorrow ends. Reach your minimum today to turn it back.',
  'event.asteroid.n_of_days_under_strikes_tonight': '{missed} of {grace} days under your minimum: an asteroid strikes when the day ends, unless you reach your minimum before then. If it strikes, a new forest grows from its crater.',
  'event.asteroid.n_trees_lost_after_a_day': count('tree lost after a day without study; a new forest grows from here.', 'trees lost after a day without study; a new forest grows from here.'),
  'event.asteroid.n_trees_lost_after_n_days': count('tree lost after {days} days without study; a new forest grows from here.', 'trees lost after {days} days without study; a new forest grows from here.'),
  'event.asteroid.today_is_under_your_minimum': 'Today is still under your daily minimum. Reach it before the day ends to turn the asteroid back.',
  'event.fire.smoke_is_rising_after_n_days': { one: 'Smoke is rising after a day without study. Study today, or tomorrow the forest catches fire.', other: 'Smoke is rising after {n} days without study. Study today, or tomorrow the forest catches fire.' },
  'event.tumbleweeds.review_hell_n_reviews_overdue_clear': both('<b>Review hell</b>: {n} reviews waiting. Catch up and the tumbleweeds blow away.'),
  'event.tumbleweeds.review_hell_n_reviews_overdue_where': both('<b>Review hell</b>: {n} reviews waiting, where you usually do {usual} a day. Catch up and the tumbleweeds blow away.'),

  'heatmap.reviews': 'Sessions', 'heatmap.pace': 'Focus', 'heatmap.slow': 'Scattered', 'heatmap.fast': 'Focused',
  'heatmap.shade_each_day_by_how_many': 'Shade each day by how many sessions you had',
  'heatmap.shade_each_day_by_its_median': 'Shade each day by how little time you lost to pauses',
  'heatmap.n_reviews': sessions(), 'heatmap.n_reviews_2': { one: '{n}+ sessions', other: '{n}+ sessions' },
  'heatmap.n_reviews_in_time': sessions('', ' in {time}'), 'heatmap.n_reviews_no_time_kept': sessions('', ', no time kept'),
  'heatmap.n_reviews_so_far_due_still': sessions('', ' so far, {due} to review'), 'heatmap.n_reviews_so_far_in_time': sessions('', ' so far in {time}, {due} to review'),
  'heatmap.time_n_reviews': sessions('{time}, '), 'heatmap.time_so_far_n_reviews_due': sessions('{time} so far, ', ', {due} to review'),
  'heatmap.from_n_reviews': both('{from}–{n} sessions'), 'heatmap.under_n_reviews': sessions('Under '),
  'heatmap.about_n_reviews_a_day': sessions('About ', ' a day'), 'heatmap.about_n_reviews_a_day_studied': sessions('About ', ' per day studied'),
  'heatmap.about_n_reviews_and_time_a': sessions('About ', ' and {time} per day studied'), 'heatmap.about_n_reviews_and_time_a_2': sessions('About ', ' and {time} a day'),
  'heatmap.median_s_s_per_answer_n': sessions('{s}% of the time lost, ', ', {due} to review'), 'heatmap.median_s_s_per_answer_n_2': sessions('{s}% of the time lost, '),
  'heatmap.under_s_s_per_answer': 'Under {s}% lost', 'heatmap.s_s_per_answer': '{s}% lost or more', 'heatmap.from_to_s_per_answer': '{from}–{to}% lost',
  'heatmap.n_cards_due': topics(), 'heatmap.n_cards_due_after_today': topics(' after today'), 'heatmap.n_cards_due_later_this_month': topics(' later this month'),
  'heatmap.not_studied_yet_n_cards_due': { one: 'Not studied yet, {n} topic to review', other: 'Not studied yet, {n} topics to review' },
  'heatmap.nothing_due_today': 'A rest day in your plan', 'heatmap.nothing_was_due': 'A rest day in your plan', 'heatmap.nothing_due_yet': 'Nothing to review yet',
  'heatmap.before_your_first_review': 'Before your first session',
  'heatmap.planted_tree_n_cards': both('Planted tree: {n} h of study'), 'heatmap.planted_tree_n_new_cards': both('Planted tree: {n} h of study'),

  'journal.count_reviews_too': 'Count every day of study',

  'recap.finished_one': 'You finished {deck}.', 'recap.finished_many': { one: 'You finished {n} goal: {decks}.', other: 'You finished {n} goals: {decks}.' },
  'recap.n_new_cards': count('topic started', 'topics started'), 'recap.unit_new_cards': { one: 'topic started', other: 'topics started' },
  'recap.n_reviews_in_time': sessions('', ' in {time}'), 'recap.unit_reviews': { one: 'session', other: 'sessions' },

  'tooltip.n_cards': both('{n} h of study'), 'tooltip.click_to_see_these_cards': 'Click to see what you studied',
  'tooltip.a_big_learning_day_n_new': both('<b>A big day</b>: {n} h, up from {usual} h'),
  'tooltip.pct_still_going_well': 'no topics noted that day',
  'tooltip.n_of_total_relearning_or_lapsed': count('of its topics is slipping', 'of its topics are slipping'),
  'tooltip.n_leeches_here_the_crows_stay': { one: '{n} topic here keeps slipping: its crow stays until you know it well again (21 days in memory)', other: '{n} topics here keep slipping: the crows stay until you know them well again (21 days in memory)' },
  'tooltip.a_leech_here_mature_again_the': 'A topic that kept slipping is known well again: the robin stays a week',
  'tooltip.n_leeches_here_mature_again_the': count('topic that kept slipping is known well again: the robin stays a week', 'topics that kept slipping are known well again: the robin stays a week'),
  'tooltip.n_days_without_reviews': away(''), 'tooltip.n_days_without_reviews_in_month': away(', in {month}'), 'tooltip.n_days_without_reviews_from_from': away(', from {from} to {to}'),
  'tooltip.no_ponds_decks_tab': 'Rather have trees? On the Goals tab, tick “Start the forest on” and “Keep the trees from before it”.',
}

/** While the year in review is open its best day and month are in hours, through the heatmap's own text, and its trees are the year's. */
export const RECAP_STRINGS = { 'heatmap.n_reviews': count('hour', 'hours'), 'caption.n_trees': STRINGS['caption.n_trees'] }

/** Once there are more trees than stand in the forest. */
export const stringsFor = standing => ({ 'caption.n_trees': both(`Last ${standing} of {n} trees`) })

export function amountOf(n, unit) {
  const of = { minutes: `minute${s(n)} of study`, hours: `hour${s(n)} of study`, questions: `question${s(n)}`, pages: `page${s(n)}`, revisions: `review${s(n)}`, topics: `new topic${s(n)}` }
  return `${say(n)} ${of[unit]}`
}

/** What today's tree still needs. */
export function progressLine(rule, planted) {
  if (rule.kind === 'new' || (rule.kind === 'study' && planted.days.has(0))) return ''
  const have = rule.unit === 'hours' ? Math.floor(planted.count * 10) / 10 : Math.floor(planted.count), amount = amountOf(rule.amount, rule.unit)
  return rule.kind === 'study' ? `${say(have)} of ${amount} today. ${say(rule.amount - have)} more to plant a tree.` : `${say(have)} of ${amount} towards the next tree.`
}

function fireLine({ fire, shortDays: short }) {
  if (!fire) return ''
  if (fire.smoke) {
    if (short) return 'Smoke is rising from your forest. Reach your daily minimum today, or it catches fire.'
    const missed = fire.from - 1
    return !missed ? 'Smoke is rising from your forest. Study today, or it catches fire.' : `Smoke is rising from your forest after ${missed === 1 ? 'a day' : `${missed} days`} without study. Study today, or it catches fire.`
  }
  if (fire.out) return 'The last of the fire is out. Your forest is green again.'
  if (!fire.news) return ''
  const trees = `${say(fire.trees)} tree${s(fire.trees)} ${fire.trees === 1 ? 'is' : 'are'} burning`, days = `${fire.heal} day${s(fire.heal)}`
  return short ? `A fire broke out: ${trees}. Reach your minimum on ${days} to put it out.` : `A fire broke out while you were away: ${trees}. Study on ${days} to put it out.`
}

/** What nature did, when it is news. */
export function newsLine(extras) {
  const { strike, backlog } = extras
  if (strike?.news && strike.told) return `An asteroid took your forest of ${say(strike.lost)} tree${s(strike.lost)}. A new one grows from here.`
  return fireLine(extras) || (backlog?.cleared ? 'You caught up on your reviews. The tumbleweeds blew away.' : extras.clearedQuietly ? 'You caught up on your reviews.' : '')
}

const TREES = [1, 10, 25, 50, 100, 250, 500, 1000, 2000, 5000], STREAKS = [7, 30, 50, 100, 200, 365, 500, 730, 1000]
const nth = n => `${say(n)}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const shortDate = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** The one line under the forest: the most worth telling today, or nothing. */
export function journalLine({ trees, stats, visitors, mood, today, anniversaries, events, stagnation, rule, studied }) {
  if (!trees.length) return rule.kind === 'new' && studied ? 'Only new topics plant trees right now.' : 'Keep studying and your first tree will take root here.'
  const arrived = visitors.find(v => v.new)
  if (arrived) return arrived.came + '.'
  const starry = mood.time === 'night' && ['clear', 'after_rain'].includes(mood.weather)
  if (events.includes('harvest_moon') && starry) return "A harvest moon rises over your forest's anniversary."
  if (events.includes('meteor_shower') && starry) return 'Meteors are falling tonight.'
  if (events.includes('new_ancient')) return `One of your trees became ancient today.${starry ? ' Watch for a shooting star.' : ''}`
  if (anniversaries.length) {
    const { date } = trees[anniversaries[0]], years = +today.slice(0, 4) - +date.slice(0, 4)
    return `The tree you planted on ${shortDate(date)} turned ${years === 1 ? 'a year' : `${years} years`} old today.`
  }
  if (stats.planted_today && TREES.includes(stats.trees)) return stats.trees === 1 ? 'Your first tree. Another grows each day you study.' : `Your ${nth(stats.trees)} tree, planted today with ${say(stats.today_cards)} h of study.`
  if (stats.planted_today && STREAKS.includes(stats.streak)) return `${say(stats.streak)} days in a row. The forest has not missed one.`
  if (stagnation) {
    const days = trees.at(-1).ago, weeks = Math.floor(days / 7)
    return `The grass is growing tall: no new topic for ${days < 7 ? `${days} day${s(days)}` : weeks < 2 ? 'a week' : `${weeks} weeks`}.`
  }
  return ''
}

