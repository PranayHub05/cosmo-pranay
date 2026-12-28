// What today holds, as the scheduler worked it out: the notes you are closest to forgetting, and today's part of the lectures
// and books. A tap asks for the topic, if it isn't said yet, and starts the clock.
import { duration, go, html, percent } from './lib.js'
import { Icon } from './ui.js'
import { QUESTION, startOn } from './topic.js'
import { act } from './timer-client.js'

/** How a memory rose and fell until now, and on from here. The lowest point it shows is the same for all, unless one is lower still. */
const LOW = 0.6
function Curve({ past, left, recall, guess }) {
  const from = past[0][0], to = left.at(-1)[0], low = Math.min(LOW, ...[...past, ...left].map(p => p[1])) - 0.03, x = d => (d - from) / (to - from) * 100, y = r => (1 - r) / (1 - low) * 100
  const line = points => points.map(([d, r], i) => `${i ? 'L' : 'M'}${x(d).toFixed(2)} ${y(r).toFixed(2)}`).join('')
  return html`<span class=${guess ? 'curve guess' : 'curve'} aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="under" d=${`${line(past)}V100H0Z`} /><path class="past" d=${line(past)} /><path class="ahead" d=${line(left)} /></svg><i style=${`left:${x(0)}%;top:${y(recall)}%`}></i></span>`
}

/** The notes you are closest to forgetting. Those after them take their place once they are on the list. */
const Notes = ({ t }) => html`<button type="button" class=${`task notes ${t.status}`} title="Start the clock on it" onClick=${() => startOn('review', { topic_id: t.id })}>
  <span class="task-top"><${Icon} name="note" size=${16} />Notes<b>${t.memory.guess ? 'new notes' : percent(t.memory.recall)}</b></span><span class="task-name">${t.title}</span><span class="task-note">${t.subject}</span><${Curve} ...${t.memory} /></button>`

/** Something to do besides notes, with today's part of it marked on the whole: `done`, then `now`, of `total`. */
const Task = ({ icon, kind, much, title, note, done, now, total, onClick }) => html`<button type="button" class="task" title="Start the clock on it" onClick=${onClick}>
  <span class="task-top"><${Icon} name=${icon} size=${16} />${kind}<b>${much}</b></span><span class="task-name">${title}</span>${note && html`<span class="task-note">${note}</span>`}
  ${total > 0 && html`<span class="part-of" aria-hidden="true"><i style=${`width:${done / total * 100}%`}></i><b style=${`width:${Math.max(3, now / total * 100)}%`}></b></span>`}</button>`

/** Questions you tried before and that are due: the clock starts, and the first of them comes up. */
async function solveAgain() { if (await act('start', { kind: 'solve' })) go('/practice/again') }

export function Schedule({ day }) {
  const { lectures, notes, books, again } = day.scheduled
  return html`<section class="scheduled"><header><h2>Pick task from scheduled list</h2><span class="faint">from FSRS data</span></header>
    <div class="tasks">${notes.length > 0 && html`<${Notes} t=${notes[0]} />`}
      ${lectures.map(g => html`<${Task} key=${g.id} icon="playlist" kind="Lecture" much=${g.seconds > 0 && duration(g.seconds)} title=${g.title} note=${g.short} done=${g.done} now=${g.seconds * g.speed} total=${g.total} onClick=${() => startOn('study', { goal: g })} />`)}
      ${books.map(g => html`<${Task} key=${g.id} icon="book" kind="Book" much=${g.from && (g.to > g.from ? `pages ${g.from}–${g.to}` : `page ${g.from}`)} title=${g.title} note=${g.short} done=${g.done} now=${g.from ? g.to - g.from + 1 : 0} total=${g.total} onClick=${() => startOn('study', { goal: g })} />`)}
      ${again?.count > 0 && html`<${Task} icon="questions" kind="PYQs" much=${duration(again.seconds)} title=${`${again.count} to solve again`} note=${again.wrong > 0 && `${again.wrong < again.count ? again.wrong : again.count > 1 ? 'All' : 'Was'} incorrect last time`} onClick=${solveAgain} />`}
      <${Task} icon="questions" kind="PYQs" title="Choose a topic" onClick=${() => startOn('solve', { title: QUESTION.questions, last: day.last_solved })} />
    </div></section>`
}
