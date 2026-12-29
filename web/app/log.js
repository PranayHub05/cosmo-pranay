// What was studied on a day or several, opened from the heatmap and the trees; and what comes up on a day ahead.
import { dateOf, duration, html, longDate, s, timeOf, useData, whenOf } from './lib.js'
import { Button, Dialog, known, show } from './ui.js'
import { coveredBy, openSession, sort } from './session.js'
import { PARTS } from './topic.js'

/** A topic with its subject in grey behind it. */
export const Named = ({ title, subject }) => html`<b>${title}</b>${subject && html` <span class="faint">${subject}</span>`}`

/** One session: its topic, where it came from, how it went. `within` a book's or playlist's own page the source goes without saying. */
export function SessionRow({ x, withDay, within }) {
  const [topic] = x.topics, part = sort(x), from = within ? '' : topic && x.goal_title ? x.goal_title : !x.goal_title && PARTS[part], line = [from, coveredBy(x)].filter(Boolean).join(', ')
  const name = topic?.title ?? ((!within && x.goal_title) || (part === 'solve' ? 'Mixed questions' : within ? 'Without a topic' : x.subject ?? PARTS[part]))
  return html`<li class="entry"><span class="when">${withDay && html`${dateOf(x.day)}<br />`}<span class="faint">${timeOf(x.started_at)}</span></span>
    <div><${Named} title=${name} subject=${topic && x.subject_id !== within?.subject_id && x.subject} />${line && html`<p class="small faint">${line}</p>`}${x.shares?.length > 0 && html`<p class="small faint">${topic ? 'Of it ' : ''}${x.shares.slice(0, 6).map(t => `${t.title} ${duration(t.seconds)}`).join(', ')}${x.shares.length > 6 ? ` and ${x.shares.length - 6} more topics` : ''}</p>`}${x.note && html`<p class="small note">${x.note}</p>`}</div>
    <span class="took">${topic?.rating && html`<b>${topic.rating}/10</b> `}${duration(x.focus_s)}</span>
    <${Button} kind="quiet" icon="edit" aria-label="Change this session" onClick=${() => openSession(x)} /></li>`
}

function Log({ ranges, goal, due, close }) {
  const { data } = useData(`/log?days=${ranges.map(r => r.join('_')).join(',')}`), one = ranges.length === 1 && ranges[0][0] === ranges[0][1], day = ranges[0][0]
  const today = useData('/today').data?.today ?? day
  const mine = list => (goal ? list.filter(x => x.goal_id === goal) : list), sessions = mine(data?.sessions ?? []), coming = data?.due ?? []
  const title = one ? longDate(day) : ranges.length === 1 ? `${dateOf(day)} to ${dateOf(ranges[0][1])}` : `${ranges.length} stretches of days`
  const list = sessions.toReversed(), total = sessions.reduce((n, x) => n + (x.kind === 'other' ? 0 : x.focus_s), 0)
  return html`<${Dialog} title=${title} wide onClose=${close}>
    ${data && html`${one && day !== today && html`<p class="faint">${whenOf(day, today)}</p>`}
      ${list.length > 0 && !due && html`<section><h3>${duration(total)} studied</h3><ul class="entries">${list.map(x => html`<${SessionRow} key=${x.id} x=${x} withDay=${!one} />`)}</ul></section>`}
      ${coming.length > 0 && html`<section><h3>${coming.length} topic${s(coming.length)} to review</h3><ul class="entries">${coming.map(t => html`<li class="entry coming" key=${t.id}><div><${Named} ...${t} /></div><span class=${`status ${t.status}`} title=${t.status === 'learning' ? null : 'Remembered as of today'}>${known(t)}</span></li>`)}</ul></section>`}
      ${!coming.length && (due || !list.length) && html`<p>${day > today ? 'Nothing comes up for review then.' : 'Nothing was logged.'}</p>`}
      ${one && day <= today && html`<${Button} icon="plus" kind="start" onClick=${() => openSession({ goal_id: goal, started_at: new Date(`${day}T18:00`).getTime() > Date.now() ? undefined : new Date(`${day}T18:00`).getTime() })}>Add time to this day<//>`}`}
  <//>`
}

export const openLog = (ranges, goal, due) => show(close => html`<${Log} ranges=${ranges} goal=${goal} due=${due} close=${close} />`)
