// The forest: puts Memory Forest's renderer on the page and answers what it sends back, as Anki would.
import { addDays, api, firstWeekday, html, phone, shared, useData, useEffect, useRef } from './lib.js'
import { failed, toast } from './ui.js'

// ---- what differs from Memory Forest's own renderer, which is otherwise left as it is

const forest = window.AnkiForest, { rng, clamp } = forest.u, { env, layout } = forest, ROWS = 6

/**
 * Where the trees stand. Up to sixty are laid out by the add-on; after that they come with a place of their own
 * (server/forest/trees.mjs), in rows from the back to the front. Within its place a tree stands where the add-on would put it.
 */
forest.layout = trees => {
  if (trees.at(-1)?.cell == null) return layout(trees)
  const items = trees.flatMap((t, index) => [
    ...Array.from({ length: t.pond?.slots ?? 0 }, (_, i) => ({ pond: true, group: index, days: t.gap, from: t.gap_from, to: t.gap_to, short: t.gap_short, slots: t.pond.slots, first: i === 0, seed: (t.seed ^ (i * 7919 + 17)) >>> 0, cell: t.pond.cell + i })),
    { ...t, pond: undefined, index, variant: t.seed % 4 },
  ])
  const perRow = 12, row = i => Math.floor(i.cell / perRow), all = items.map(row), front = Math.max(...all), rows = Math.max(ROWS, front - Math.min(...all) + 1)
  for (const i of items) {
    const by = rng(i.seed || 1), fromFront = front - row(i)
    Object.assign(i, { fromFront, row: rows - 1 - fromFront, depth: 1 - fromFront / (rows - 1), rowGap: 1 / (rows - 1), x: ((i.cell % perRow) + 0.5 + (by() - 0.5) * 0.7 + (row(i) % 2 ? 0.5 : 0)) / (perRow + 0.5), jy: (by() - 0.5) * 0.6 })
  }
  return { items, perRow, rows, zoom: clamp(1 + (7 - Math.log2(trees.length)) * 0.15, 1, 1.8) }
}

/** The Christmas market clips its old round trees into two balls, one above the other: two trees on one day, by the look of it. They keep one crown here, as its younger ones do. */
forest.env = (name, it) => {
  if (name === 'frozen_market') {
    const { body, width } = it.tree, whole = c => (c.t.kind === 1 ? c : { ...c, t: { ...c.t, stage: 3 } })
    Object.assign(it.tree, { body: c => body(whole(c)), width: c => width(whole(c)) })
  }
  env(name, it)
}

// ---- the page's side of it

/** While the forest's settings are open, nothing is remembered: no animal has arrived because of a try-out. */
export const trying = shared(false)

let shown = null // the page data on screen: the messages below refer to its days
const tell = text => api('POST', '/forest/message', { text }).catch(failed)
const openLog = async (ranges, goal, due) => (await import('./log.js')).openLog(ranges, goal, due)
const day = offset => addDays(shown.today, offset)
const id = text => Number(text) || null

const answers = {
  settings: rest => import('./forest-settings.js').then(m => m.openForestSettings(rest === 'planting' ? 'forest' : 'scenery')),
  // A day of the heatmap, several of them, or the days a tree stands for.
  day: rest => { const [offset, goal, by] = rest.split(':'); openLog([[day(+offset), day(+offset)]], id(goal), by === 'due') },
  days: rest => { const [days, goal] = rest.split(':'); openLog(days.split(',').map(r => r.split('_').map(n => day(+n)).sort()), id(goal)) },
  browse: rest => { const [ago, goal, until = ago] = rest.split(':'); openLog([[day(-ago), day(-until)].sort()], id(goal)) },
  recap: rest => (rest.startsWith('save:') ? savePicture(rest) : (words(rest.startsWith('opened')), tell(`recap:${rest}`))),
  typing: on => { if (on === '0') words(false) },
  bars() {}, news() {}, deep: () => [],
}

/** The year in review counts its days in sessions, whatever the heatmap goes by. */
function words(inReview) {
  if (!shown?.recapStrings) return
  shown.usual ??= Object.fromEntries(Object.keys(shown.recapStrings).map(k => [k, shown.i18n.strings[k]]))
  Object.assign(shown.i18n.strings, inReview ? shown.recapStrings : shown.usual)
}

async function savePicture(rest) {
  const [, year, data] = /^save:(\d+):(data:image\/png;base64,.+)$/.exec(rest), name = `My study forest ${year}.png`
  if (phone) { try { if (!(await api('POST', '/save', { name, picture: data.split(',')[1] })).saved) return } catch (e) { return failed(e) } } else Object.assign(document.createElement('a'), { href: data, download: name }).click()
  document.dispatchEvent(new CustomEvent('memory-forest-recap-saved', { detail: name }))
}

window.pycmd = (text, answer) => {
  const [, what, rest = ''] = /^cosmo:([a-z_]+):?([\s\S]*)$/.exec(text) ?? []
  if (Object.hasOwn(answers, what ?? '')) { const out = answers[what](rest); if (answer) answer(out) } else tell(text.slice(6)).then(r => answer?.(r?.answer ?? null))
}

/**
 * The forest and its heatmap. The renderer lays itself out around the <table> beside it in the same <center>.
 * `backdrop` draws the forest alone, behind the whole window.
 */
export function Forest({ goal = null, backdrop = false }) {
  const ref = useRef(), last = useRef('')
  const { data } = useData(`/forest?week=${firstWeekday}${goal ? `&goal=${goal}` : ''}${trying.use() ? '&trying=1' : ''}`)

  useEffect(() => {
    if (!data) return
    const { plantedToday, scripts = [], ...page } = structuredClone(data)
    if (plantedToday) toast(plantedToday)
    if (backdrop) Object.assign(page, { layout: { forest: 'behind' }, calendar: undefined, recap: null, showForest: true, animations: false })
    const text = JSON.stringify(page)
    if (text === last.current) return void ref.current.afFit?.() // only the table beside it changed
    last.current = text
    if (page.off) return clear(ref.current)
    shown = { ...page, today: data.calendar ? addDays(data.calendar.start, data.calendar.days.length - 1) : null }
    forest.swap(ref.current.id, shown, scripts.map(s => `/forest/${s}`))
  }, [data])
  useEffect(() => { const el = ref.current; return () => { el.afSwaps = NaN; clear(el) } }, [])

  return html`<div id="forest" class="af-panel" ref=${ref}></div>`
}

/** Has the renderer put away what it keeps outside its own element: its layout, its listeners, its tooltips. */
function clear(el) {
  el.afCalStop?.()
  forest.mount(el, { showForest: false, inAnki: false, channel: 'cosmo', maxWidth: 0, i18n: { lang: 'en', format: 'en-GB', dir: 'ltr', plural: 'one_other', strings: {} } })
}
