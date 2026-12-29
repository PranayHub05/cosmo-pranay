// Always the same graphs in the same order, for all subjects or one, over a period. The words only say what is measured: what it
// means is for the reader to say. What each number is, is worked out in server/stats.mjs.
import { classes, dateOf, html, locale, number, percent, useData, useState } from './lib.js'
import { Choice, Empty } from './ui.js'
import { Chart, Columns, Dots, Figures, Over, Range, between } from './charts.js'
import { Sign } from './signs.js'
import { Sources } from './goals.js'

const PERIODS = [['30', '30 days'], ['90', '90 days'], ['365', 'Year'], ['0', 'All']]
/** The pieces of the paper's marks, in the order a question goes through them, and what each stands for. */
const PIECES = [['yours', 'Right'], ['slow', 'Out of time', 'You could solve them, but would not get to them'], ['forgotten', 'Forgotten', 'You could solve them if you remembered the topic'], ['wrong', 'Wrong', 'On topics with 5 PYQs or more, going by your results'], ['untested', 'Not tested', 'On topics you know, with fewer than 5 PYQs solved'], ['unstudied', 'Not studied', 'On topics you have not been through']]
/** From the most settled to the least. */
const RIPE = [['ready', 'Exam-ready'], ['mature', 'Mature'], ['young', 'Young'], ['learned', 'Just learned'], ['none', 'Not started']]
const HOURS = [['lecture', 'Lectures'], ['book', 'Books'], ['review', 'Notes'], ['practice', 'PYQs']], ANSWERS = [['right', 'Right'], ['wrong', 'Wrong']]

const some = (x, digits = 0) => (x == null ? '–' : number(x, digits)), spread = ({ low, high }, digits, unit = '') => (low == null ? '–' : `${number(low, digits)}–${number(high, digits)}${unit}`), hoursOf = x => `${number(x, 1)} h`
const month = (day, style) => new Intl.DateTimeFormat(locale, { month: style, ...(style === 'long' && { year: 'numeric' }), timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`))

/** What the steps of a period are called: in full, and short under every so many of them. */
function namesOf({ days, steps, today }) {
  const full = ({ from, to }) => (days === 30 ? dateOf(to, today) : days ? `${dateOf(from, today)} to ${dateOf(to, today)}` : month(from, 'long'))
  const tick = ({ to }, i) => (days === 30 ? ((steps.length - 1 - i) % 7 === 0 ? dateOf(to, today) : null) : !i || steps[i - 1].to.slice(0, 7) !== to.slice(0, 7) ? month(to, 'short') : null)
  return { full: steps.map(full), short: steps.map(tick) }
}

function Score({ score, names }) {
  const { value, of, parts, rank, sat, solved, papers, line } = score
  return html`<section class="card score"><div class="stack"><h2>Preparation score</h2><p class="score-now"><b>${number(value, 1)}</b> /${number(of, 1)}</p>
      <p class="small faint">What an average paper of the ${papers} since 2014 would give you today. Counted low on purpose.</p>
      <${Figures} list=${[['PYQs behind it', number(solved)], [`Rank in GATE ${sat.year}`, rank ? `${number(rank)} of ${number(sat.people)}` : '–']]} /></div>
    <${Over} height=${190} data=${line.map((v, i) => ({ value: v, tick: names.short[i], lines: [[number(v, 1), 'marks'], [names.full[i], '']] }))} most=${Math.max(of * 0.3, 0.1, ...line)} format=${v => number(v)} label="Preparation score over time" />
    <ul class="pieces">${PIECES.map(([key, name, means]) => html`<li key=${key} class=${key === 'yours' && 'yours'} title=${means}><span>${name}</span><b>${number(parts[key], 1)}</b><i><u style=${`width:${of ? parts[key] / of * 100 : 0}%`}></u></i></li>`)}</ul></section>`
}

function Subjects({ list, subject, choose }) {
  const paper = x => (x.marks == null ? null : x.marks / 100), most = Math.max(0.1, ...list.flatMap(x => [paper(x) ?? 0, x.share ?? 0])) // no marks without the question bank
  return html`<section class="card subjects-card"><h2>Subjects</h2><p class="small faint">In the order of the syllabus. Hours and PYQs are from the chosen period, the rest is as of today.</p>
    <div class="scroll"><table class="table"><thead><tr><th>Subject</th><th class="right">Score</th><th>Share of the <i class="key one"></i>marks and of your <i class="key grey"></i>hours</th><th class="right">Topics begun</th><th class="right">Remembered</th><th>PYQs right at first try</th><th class="right">Range</th><th class="right">PYQs</th></tr></thead><tbody>
      ${list.map(x => html`<tr key=${x.id} class=${classes(x.id === subject && 'at')} onClick=${() => choose(x.id === subject ? null : x.id)}>
        <td><button type="button" class="subject-pick" aria-pressed=${x.id === subject} title=${x.name}><${Sign} subject=${x} size=${22} />${x.short || x.name}</button></td>
        <td class="right"><b>${some(x.yours, 1)}</b> <span class="faint">of ${some(x.marks, 1)}</span></td>
        <td class="twin"><span><i class="one" style=${`width:${(paper(x) ?? 0) / most * 80}%`}></i>${percent(paper(x))}</span><span><i class="grey" style=${`width:${(x.share ?? 0) / most * 80}%`}></i>${percent(x.share)}</span></td>
        <td class="right">${x.begun} of ${x.topics}</td><td class="right">${percent(x.recall)}</td>
        <td class="with-range"><${Range} ...${x.right} /><b>${percent(x.right.share)}</b></td><td class="right">${between(x.right)}</td><td class="right">${number(x.right.n)}</td></tr>`)}</tbody></table></div></section>`
}

/** A share over time, with the range the real one lies in. */
const Shares = ({ title, note, figures, over, names, what, line }) => html`<${Chart} title=${title} note=${note} figures=${figures} head=${['Period', title, 'Range', what]} rows=${over.map((x, i) => [names.full[i], percent(x.share), between(x), x.n]).reverse()}>
  <${Over} data=${over.map((x, i) => ({ value: x.share, low: x.low, high: x.high, tick: names.short[i], lines: [[percent(x.share), x.n ? between(x) : ''], [number(x.n), what], [names.full[i], '']] }))} format=${v => percent(v)} line=${line} label=${`${title}, over time`} /><//>`

/** How many of each there were, by the group they fall into or by time. As in every table here, the latest period comes first. */
function Counts({ title, note, figures, keys, data, first, format = v => number(v), legend = keys, ...rest }) {
  return html`<${Chart} title=${title} note=${note} figures=${figures} legend=${legend} head=${[first, ...keys.map(k => k[1])]} rows=${(first === 'Period' ? data.toReversed() : data).map(d => [d.name, ...keys.map(([k]) => format(d[k]))])}>
    <${Columns} data=${data.map(d => ({ tick: d.tick, parts: keys.map(([k]) => [k, d[k]]), lines: [...keys.map(([k, name]) => [format(d[k]), name, k]), [d.name, '']] }))} format=${format} label=${title} ...${rest} /><//>`
}

const Groups = ({ title, note, groups, what }) => html`<${Chart} title=${title} note=${note} class=${groups.length > 2 && 'wide'} head=${['', 'Share', 'Range', what]} rows=${groups.flatMap(g => g.rows.map(r => [r.name, percent(r.share), between(r), r.n]))}><${Dots} groups=${groups} /><//>`

function Pyqs({ p, names }) {
  const span = ({ from, to }) => (to == null ? `${from}+` : `${from}–${to}`)
  return html`<h2>PYQs</h2><div class="pair">
    <${Shares} title="Right at first try" note="Of the PYQs you solved for the first time." over=${p.over} names=${names} what="PYQs" figures=${[['PYQs', number(p.n)], ['Right', percent(p.share)], ['Range', between(p)]]} />
    <${Counts} title="Minutes a PYQ" note="How many took how long, at the first try." keys=${ANSWERS} first="Minutes" data=${p.minutes.bins.map(b => ({ ...b, name: `${span(b)} min` }))} edges=${p.minutes.bins.map(b => String(b.from))} least=${4} mark=${{ at: p.minutes.exam, name: `exam ${number(p.minutes.exam, 1)}` }} figures=${[['PYQs', number(p.minutes.n)], ['Median', some(p.minutes.median, 1)], ['Middle half', spread(p.minutes, 1)], ['Exam gives', number(p.minutes.exam, 1)]]} />
    <${Groups} title="Right at first try, by kind of PYQ" note="Difficulty as in the books the PYQs come from." groups=${p.kinds} what="PYQs" /></div>`
}

function Notes({ n, aim, names }) {
  const span = ({ from, to }) => (from ? `${number(from * 100)}–${number(to * 100)}%` : `under ${number(to * 100)}%`), last = n.ripe?.line.at(-1)
  return html`<h2>Notes</h2><div class="pair">
    <${Shares} title="Remembered at reviews" note="Of the notes you reviewed again." over=${n.over} names=${names} what="reviews" line=${{ value: aim, name: ['aim', percent(aim)] }} figures=${[['Reviews', number(n.n)], ['Remembered', percent(n.share)], ['Range', between(n)], ['Aim', percent(aim)]]} />
    <${Counts} title="Remembered now" note="Topics with reviewed notes, by how likely you remember them today (FSRS)." keys=${[['n', 'Topics']]} legend=${null} first="Remembered" data=${n.now.bins.map(b => ({ ...b, name: span(b) }))} edges=${[...n.now.bins.map(b => (Math.round(b.from * 100) % 10 ? null : number(b.from * 100))), '100%']} least=${4} figures=${[['Topics', number(n.now.n)], ['Median', percent(n.now.median)], ['Middle half', n.now.low == null ? '–' : `${number(n.now.low * 100)}–${percent(n.now.high)}`]]} />
    <${Groups} title="Remembered at reviews, by kind" note="Late: a quarter of the wait past its date. Mature: back after 21 days or more." groups=${n.kinds} what="Reviews" />
    ${n.ripe && html`<${Counts} title="Maturity" note="Marks of an average paper by how settled their topics are." keys=${RIPE} legend=${RIPE.map(([k, name]) => [k, `${name} ${number(last[k], 1)}`])} first="Period" data=${n.ripe.line.map((x, i) => ({ ...x, name: names.full[i], tick: names.short[i] }))} format=${v => number(v, 1)} most=${n.ripe.of} />`}</div>`
}

const Hours = ({ h, names }) => html`<h2>Hours</h2><${Counts} title="Hours studied" note="By what they were spent on." keys=${HOURS} first="Period" data=${h.over.map((x, i) => ({ ...x, name: names.full[i], tick: names.short[i] }))} format=${v => hoursOf(v)} height=${220}
  figures=${[['Total', hoursOf(h.total)], ['A week', hoursOf(h.week)], ['Days studied', number(h.days)], ...HOURS.map(([k, name]) => [name, hoursOf(h[k])])]} />`

export function Stats() {
  const [subject, choose] = useState(null), [days, setDays] = useState('0'), { data, stale } = useData(`/stats?days=${days}${subject ? `&subject=${subject}` : ''}`)
  if (!data) return null
  const names = namesOf(data)
  return html`<div class="head"><h1>Stats</h1><div class="row"><select aria-label="Subject" value=${subject ?? ''} onChange=${e => choose(Number(e.target.value) || null)}><option value="">All subjects</option>${data.subjects.map(x => html`<option key=${x.id} value=${x.id}>${x.name}</option>`)}</select><${Choice} label="Period" value=${days} options=${PERIODS} onChange=${setDays} /></div></div>
    <p class="small faint">A shaded area or a line around a percentage is its range: the real value lies in it 19 times out of 20.</p>
    <div class=${classes('stack stats', stale && 'stale')}>
      ${data.score ? html`<${Score} score=${data.score} names=${names} />` : html`<${Empty} title="No past papers here"><p>The preparation score is worked out from them, and they come with the question bank.</p><//>`}
      <${Subjects} list=${data.subjects} subject=${subject} choose=${choose} /><${Pyqs} p=${data.pyqs} names=${names} /><${Notes} n=${data.notes} aim=${data.aim} names=${names} /><${Hours} h=${data.hours} names=${names} /><${Sources} today=${data.today} subject=${subject} /></div>`
}
