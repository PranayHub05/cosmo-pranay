// Who has moved into the forest, and what brings the next one. A port of Memory Forest's milestones.py
// (MIT, Barak Levy). There reviews and well-known cards bring animals; here hours of study and
// well-remembered topics do, at a hundredth of the count. Trees and streaks are as they were.
import { addDays, dayNumber, weekday } from '../days.mjs'
import { streaks } from './trees.mjs'

const say = n => n.toLocaleString('en')
const s = n => (n === 1 ? '' : 's')

/** What is counted: how the reason reads, and what is still missing. */
const TRACKS = {
  trees: { of: x => x.trees, why: n => `your forest reached ${say(n)} trees`, more: n => `${say(n)} more tree${s(n)}` },
  streak: { of: x => x.longest, now: x => x.current, why: n => `you kept a ${say(n)}-day streak`, more: n => `${say(n)} more day${s(n)} in a row` },
  hours: { of: x => x.hours, why: n => `you studied for ${say(n)} hours`, more: n => `${say(n)} more hour${s(n)} of study` },
  known: { of: x => x.known, why: n => `you knew ${say(n)} topics well`, more: n => `${say(n)} more topic${s(n)} known well` },
  days: { of: x => x.studyDays, why: n => `you studied on ${say(n)} days`, more: n => `${say(n)} more day${s(n)} studied` },
  old: { of: x => x.old + x.ancient, more: () => 'when one of your trees grows old' },
  ancient: { of: x => x.ancient, more: n => `${say(n)} more ancient tree${s(n)}` },
}

// key, what it counts, how many, its name, how it arrives, how it came to stay, and a reason of its own if it has one.
// The order is the order they move in when several are due.
const LIST = [
  ['rabbit', 'trees', 50, 'A rabbit', 'A rabbit wandered in', 'Moved in'],
  ['deer', 'streak', 30, 'A deer', 'A deer wandered in', 'Moved in'],
  ['fox', 'hours', 100, 'A fox', 'A fox wandered in', 'Moved in'],
  ['owl', 'ancient', 1, 'An owl', 'An owl wandered in', 'Moved in', 'your first tree became ancient'],
  ['heron', 'days', 100, 'A heron', 'A heron wandered in', 'Moved in'],
  ['stag', 'streak', 100, 'A stag', 'A stag wandered in', 'Moved in'],
  ['cabin', 'days', 365, 'A cabin', 'A little cabin now stands at the edge of your forest', 'Built'],
  ['bear', 'streak', 730, 'A bear', 'A bear wandered in', 'Moved in', 'you kept a two-year streak'],
  ['squirrel', 'known', 100, 'A family of squirrels', 'A family of squirrels wandered in', 'Moved in'],
  ['eagle', 'known', 250, 'An eagle', 'An eagle wandered in', 'Moved in'],
  // from here on: the animals Memory Forest draws but has switched off
  ['butterflies', 'trees', 10, 'Butterflies', 'Butterflies came', 'Came'],
  ['mouse', 'trees', 25, 'A field mouse', 'A field mouse wandered in', 'Moved in'],
  ['hedgehog', 'trees', 100, 'A hedgehog', 'A hedgehog wandered in', 'Moved in'],
  ['snail', 'trees', 150, 'A snail', 'A snail crept in', 'Moved in'],
  ['rabbit_kits', 'trees', 200, 'Rabbit kits', 'Kits joined the rabbit', 'Joined the rabbit'],
  ['badger', 'trees', 300, 'A badger', 'A badger dug its sett', 'Moved in'],
  ['woodpecker', 'trees', 500, 'A woodpecker', 'A woodpecker flew in', 'Moved in'],
  ['boar', 'trees', 750, 'A wild boar', 'A wild boar wandered in', 'Moved in'],
  ['moose', 'trees', 1000, 'A moose', 'A moose wandered in', 'Moved in'],
  ['horse', 'trees', 1250, 'Wild horses', 'Wild horses wandered in', 'Moved in'],
  ['boar_piglets', 'trees', 1500, 'Piglets', 'Piglets joined the boar', 'Joined the boar'],
  ['bison', 'trees', 2000, 'Bison', 'Bison wandered in', 'Moved in'],
  ['finches', 'streak', 7, 'A pair of finches', 'A pair of finches flew in', 'Moved in'],
  ['pheasant', 'streak', 14, 'A pair of pheasants', 'A pair of pheasants wandered in', 'Moved in'],
  ['fawn', 'streak', 60, 'A fawn', 'A fawn joined the deer', 'Joined the deer'],
  ['cranes', 'streak', 150, 'A pair of cranes', 'A pair of cranes flew in', 'Moved in'],
  ['wolf', 'streak', 365, 'A pair of wolves', 'A pair of wolves wandered in', 'Moved in'],
  ['geese', 'streak', 500, 'Wild geese', 'Wild geese flew over', 'Came'],
  ['white_stag', 'streak', 1000, 'The white stag', 'The white stag wandered in', 'Came'],
  ['bear_cubs', 'streak', 1500, 'Bear cubs', 'Cubs joined the bear', 'Joined the bear'],
  ['sea_otter', 'hours', 10, 'A sea otter', 'A sea otter swam in', 'Moved in'],
  ['magpie', 'hours', 50, 'A magpie', 'A magpie flew in', 'Moved in'],
  ['frog', 'hours', 200, 'A frog', 'A frog hopped in', 'Moved in'],
  ['fox_kits', 'hours', 250, 'Fox kits', 'Kits joined the fox', 'Joined the fox'],
  ['beaver', 'hours', 500, 'A beaver', 'A beaver built its lodge', 'Moved in'],
  ['toad', 'hours', 750, 'A toad', 'A toad hopped in', 'Moved in'],
  ['swans', 'hours', 2500, 'A pair of swans', 'A pair of swans swam in', 'Moved in'],
  ['snowy_owl', 'hours', 5000, 'A snowy owl', 'A snowy owl flew in', 'Moved in'],
  ['tits', 'known', 3, 'Blue tits', 'Blue tits flew in', 'Moved in'],
  ['jay', 'known', 10, 'A jay', 'A jay flew in', 'Moved in'],
  ['mole', 'known', 15, 'A mole', 'A mole popped up', 'Came'],
  ['kingfisher', 'known', 25, 'A kingfisher', 'A kingfisher flew in', 'Moved in'],
  ['owlets', 'known', 50, 'Owlets', 'Owlets hatched beside the owl', 'Hatched'],
  ['goat', 'known', 500, 'A mountain goat', 'A mountain goat wandered in', 'Moved in'],
  ['birdhouse', 'days', 100, 'A birdhouse', 'A birdhouse went up', 'Built'],
  ['cabin_2', 'days', 730, 'A porch', 'The cabin got a porch', 'Added'],
  ['cabin_3', 'days', 1095, 'A stone chimney', 'The cabin got a stone chimney', 'Added'],
  ['cabin_4', 'days', 1460, 'A window in the roof', 'The cabin got a window in the roof', 'Added'],
  ['cabin_5', 'days', 1825, 'A side room', 'The cabin got a side room', 'Added'],
  ['cabin_6', 'days', 2190, 'Roses on the cabin', 'Roses grew over the cabin', 'Added'],
  ['cabin_7', 'days', 2555, 'A veranda all round', 'The cabin got a veranda all round', 'Added'],
  ['raccoon', 'days', 550, 'A raccoon', 'A raccoon wandered in', 'Moved in'],
  ['nuthatch', 'old', 1, 'A nuthatch', 'A nuthatch flew in', 'Moved in', 'your first tree grew old'],
  ['mushrooms', 'ancient', 10, 'A ring of mushrooms', 'A ring of mushrooms came up', 'Came up', 'ten of your trees became ancient'],
  ['deer_herd', 'ancient', 100, 'A herd of deer', 'The deer brought a herd', 'Came', 'a hundred of your trees became ancient'],
  ['turtle', 'days', 365, 'Turtles', 'Turtles swam in', 'Moved in'],
  ['ducks', 'surprise', 1, 'A family of ducks', 'A family of ducks swam in', 'Moved in', 'you studied every day of a month'],
  ['goldfinches', 'surprise', 1, 'Goldfinches', 'Goldfinches flew in', 'Moved in', "you studied on your forest's birthday"],
  ['badger_cubs', 'surprise', 1, 'Badger cubs', 'Cubs joined the badger', 'Joined the badger', 'you studied in every month of a year'],
  ['blackbird', 'surprise', 1, 'A blackbird', 'A blackbird sang in', 'Moved in', 'you studied before 10 in the morning'],
  ['bats', 'surprise', 1, 'Bats', 'Bats flew in', 'Came', 'you studied after 8 in the evening'],
  ['hoglets', 'surprise', 1, 'Hoglets', 'Hoglets joined the hedgehog', 'Joined the hedgehog', 'you studied on both days of a weekend'],
  ['stoat', 'surprise', 1, 'A stoat in ermine', 'A stoat in its white winter coat came', 'Moved in', 'you studied in the first week of January'],
  ['hare', 'surprise', 1, 'A hare', 'A hare ran in', 'Moved in', 'you reviewed five topics in a day and forgot none'],
  ['pine_marten', 'surprise', 1, 'A pine marten', 'A pine marten came', 'Moved in', 'you finished every review due in a day'],
].map(([key, track, n, name, came, stayed, why]) => ({ key, track, n, name, came, stayed, why: why ?? TRACKS[track].why(n) }))

const BY_KEY = new Map(LIST.map(a => [a.key, a]))
const FIRST_TEN = LIST.slice(0, 10)

/** Young ones and herds come only once their own kind is here. */
const FAMILY = { rabbit_kits: 'rabbit', boar_piglets: 'boar', fawn: 'deer', bear_cubs: 'bear', fox_kits: 'fox', owlets: 'owl', deer_herd: 'deer', badger_cubs: 'badger', hoglets: 'hedgehog' }

const AWAY = 30 // days away that let turtles in

/** The numbers animals go by. `days` are the days studied, counted backwards; `skip` the ones that don't break a streak. */
export function countsFor({ trees, days, skip, today, hours, known, surprises, ponds, old, ancient }) {
  const [current, longest] = streaks(days, skip), date = d => addDays(today, -d), dates = new Set([...days].map(date))
  let away = 0, run = 0
  if (days.size) for (let d = Math.max(...days); d >= 0; d--) if (days.has(d)) { away = Math.max(away, run); run = 0 } else run++
  const months = new Set([...dates].map(d => d.slice(0, 7)))
  const fullMonth = [...months].some(m => {
    const last = addDays(addDays(m + '-28', 4).slice(0, 8) + '01', -1)
    if (last > today) return false
    for (let d = m + '-01'; d <= last; d = addDays(d, 1)) if (!dates.has(d) && !skip.has(dayNumber(today) - dayNumber(d))) return false
    return true
  })
  const years = Map.groupBy(months, m => m.slice(0, 4)), born = trees[0]?.date
  const birthday = Boolean(born) && [...dates].some(d => d.slice(0, 4) > born.slice(0, 4) && d.slice(5) === (born.slice(5) === '02-29' && !dates.has(d.slice(0, 4) + '-02-29') ? '02-28' : born.slice(5)))
  return {
    trees: trees.length, old, ancient, ponds, hours: Math.floor(hours), known, current, longest, studyDays: days.size, away,
    surprises: new Set([fullMonth && 'ducks', birthday && 'goldfinches', [...years.values()].some(m => m.length === 12) && 'badger_cubs',
      surprises.morning && 'blackbird', surprises.evening && 'bats', [...dates].some(d => weekday(d) === 6 && dates.has(addDays(d, 1))) && 'hoglets',
      [...dates].some(d => d.slice(5) >= '01-01' && d.slice(5) <= '01-07') && 'stoat', surprises.clean && 'hare', surprises.cleared && 'pine_marten'].filter(Boolean)),
  }
}

function earned(a, c) {
  if (a.track === 'surprise') return c.surprises.has(a.key)
  if (a.key === 'heron' && c.ponds > 0) return true
  if (a.key === 'turtle' && c.away >= AWAY) return true
  return TRACKS[a.track].of(c) >= a.n
}

/**
 * Who is here now. On the first look everyone already earned moves in at once, with no day to it;
 * after that one a day, so that a good week does not spend them all.
 */
export function arrivals(counts, known, today, more = true) {
  const out = { ...known }, due = (more ? LIST : FIRST_TEN).filter(a => !(a.key in out) && earned(a, counts))
  const family = a => !FAMILY[a.key] || FAMILY[a.key] in out
  if (today == null) {
    for (const a of due) if (!FAMILY[a.key]) out[a.key] = null
    for (const a of due) if (FAMILY[a.key] && family(a)) out[a.key] = null
  } else if (!Object.values(out).includes(today)) {
    const next = due.find(family)
    if (next) out[next.key] = today
  }
  return out
}

const reason = (a, c) => (a.key === 'heron' && c.ponds > 0 ? 'a pond formed' : a.why)

/** The animals as the page wants them, each with what it did to be here. */
export function forPage(here, counts, today, more = true) {
  return LIST.filter(a => a.key in here && (more || FIRST_TEN.includes(a))).map(a => {
    const day = here[a.key], why = reason(a, counts), quiet = a.key === 'turtle' && counts.away >= AWAY
    return { key: a.key, day, new: day === today, ...(day != null && { since: today - day }), name: a.name, ...(FAMILY[a.key] && { family_of: FAMILY[a.key] }),
      came: quiet ? 'Turtles swam in on a quiet day' : `${a.came}: ${why}`, stayed: quiet ? 'Moved in on a quiet day.' : `${a.stayed} when ${why}.` }
  })
}

/** Where each arrival stands on the heatmap: the day it was earned where the record tells, else the day it moved in. */
export function animalDays(animals, trees, log, today) {
  const studied = [...log.keys()].sort((a, b) => b - a), streakAt = new Map(), hoursAt = new Map(), marks = LIST.filter(a => a.track === 'hours').map(a => a.n)
  let run = 0, last = null, seconds = 0
  for (const d of studied) {
    run = last != null && last - d === 1 ? run + 1 : 1; last = d
    if (!streakAt.has(run)) streakAt.set(run, d)
    seconds += log.get(d).seconds
    for (const n of marks) if (seconds >= n * 3600 && !hoursAt.has(n)) hoursAt.set(n, d)
  }
  const on = { trees: n => trees[n - 1]?.ago, streak: n => streakAt.get(n), hours: n => hoursAt.get(n), days: n => studied[n - 1] }
  return animals.flatMap(v => {
    const a = BY_KEY.get(v.key), pond = a.key === 'heron' ? trees.find(t => t.gap)?.ago : undefined
    const ago = pond ?? (a.key === 'turtle' ? undefined : on[a.track]?.(a.n)) ?? (v.day != null ? today - v.day : null)
    return ago != null && ago >= 0 ? [{ key: v.key, ago, name: v.name, stayed: v.stayed, came: v.came }] : []
  })
}

const ROWS = { trees: 'Trees', streak: 'Streak', hours: 'Hours', known: 'Known well', cabin: 'Cabin', time: 'Time', surprises: 'Surprises' }
const TIME = ['heron', 'owl', 'nuthatch', 'turtle', 'mushrooms', 'raccoon', 'deer_herd']
const rowOf = a => (TIME.includes(a.key) ? 'time' : a.key === 'birdhouse' || a.key.startsWith('cabin') ? 'cabin' : a.track === 'surprise' ? 'surprises' : a.track)
const countedAs = { old: 'age', ancient: 'age' }

/** The guide under the forest: who came, who is next in each row, and how far off they are. */
export function guide(counts, animals) {
  const here = new Set(animals.map(v => v.key)), near = []
  const rows = Object.keys(ROWS).map(row => {
    const list = LIST.filter(a => rowOf(a) === row), found = new Set()
    if (row === 'time') list.sort((a, b) => TIME.indexOf(a.key) - TIME.indexOf(b.key)); else if (row !== 'surprises') list.sort((a, b) => a.n - b.n)
    return { row, items: list.map(a => {
      if (here.has(a.key)) return { key: a.key, state: 'have' }
      if (a.track === 'surprise') return { key: a.key, state: 'surprise' }
      const counted = countedAs[a.track] ?? a.track
      if (found.has(counted)) return { key: a.key, state: 'later' }
      found.add(counted)
      const t = TRACKS[a.track], left = Math.max(0, a.n - (t.now ?? t.of)(counts))
      near.push([left / a.n, a.key])
      return { key: a.key, state: 'next', left, n: a.n, name: a.name, more: t.more(left), done: Math.round((1 - left / a.n) * 1000) / 1000 }
    }) }
  })
  return { rows, next: near.sort((a, b) => a[0] - b[0]).slice(0, 3).map(x => x[1]), count: here.size, labels: ROWS }
}

/** Trees planted on this day in an earlier year, by their place in the forest. */
export function anniversaries(trees, today) {
  const leapless = today.slice(5) === '02-28' && new Date(Date.UTC(+today.slice(0, 4), 1, 29)).getUTCMonth() !== 1
  return trees.flatMap((t, i) => (t.date.slice(0, 4) < today.slice(0, 4) && (t.date.slice(5) === today.slice(5) || (leapless && t.date.slice(5) === '02-29')) ? [i] : []))
}
