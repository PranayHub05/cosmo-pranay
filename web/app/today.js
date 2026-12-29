// The one daily screen: pick, start, stop, rate. While the clock runs it takes the list's place.
import { amount, api, brief, classes, dateOf, duration, html, percent, phone, s, useData, useEffect, useRef, useState } from './lib.js'
import { Button, Dialog, Icon, attempt, show, typing } from './ui.js'
import { timer } from './timer-client.js'
import { Strip, writing } from './session.js'
import { Clock } from './focus.js'
import { Forest } from './forest.js'
import { Named } from './log.js'
import { addTask } from './add.js'
import { Schedule } from './schedule.js'
import { PARTS, askFor, begin } from './topic.js'

/** What a pick is: one of the three parts of a topic, or a book. */
const label = t => (t.kind === 'study' ? { book: 'Book', hours: 'Hours' }[t.goal?.kind] : null) ?? PARTS[t.kind]

/** Why the notes of a topic come up. */
const why = t => (t.status === 'learning' ? (!t.unseen ? 'forgotten last time' : t.lastDay ? 'new notes' : 'first review') : t.recall == null ? null : `${percent(t.recall)} remembered`)

/** What a pick is called, and the rest of what there is to know about it. */
function about(t) {
  const { topic, goal, kind } = t, did = t.about.join(', ')
  if (kind === 'review') return [topic.title, [topic.short, why(topic)]]
  if (kind === 'solve') return topic ? [topic.title, [topic.short, goal && `${goal.title}, ${amount('questions', goal.remaining)} left`]] : [goal.title, [did, `${amount('questions', goal.remaining)} left`]]
  if (!goal) return [topic.title, [topic.short]]
  return [goal.title, [did || topic?.title, goal.kind === 'book' ? goal.nextAt && `from page ${goal.nextAt}${goal.next ? `, ${goal.next}` : ''}` : `${duration(goal.done)} of ${duration(goal.total)}`]]
}

/** Written down without the clock: the topic first, if the pick doesn't say. */
async function already(t) { const topic_id = t.topic_id ?? await askFor(t.goal); if (topic_id !== undefined) writing.set({ todo: { ...t, topic_id } }) }

function Pick({ t, n, day, ...row }) {
  const to = t.kind === 'solve' && t.topic ? `practice/${t.topic.subject_id}/${t.topic.id}` : t.goal && t.kind !== 'review' && `goal/${t.goal.id}`, [name, more] = about(t), rows = more.filter(Boolean).join(' · '), { last } = t, unrated = t.kind === 'review' && last && last.rating == null && !last.fresh
  return html`<li class=${classes('pick', t.done && 'done')} ...${row}>
    <span class="nth" aria-hidden="true">${n < 10 ? n : ''}</span><${Button} icon=${t.done ? 'check' : 'play'} kind=${classes('go', !t.done && 'main')} title=${`${t.done ? 'Go on with it' : 'Start the clock'}${n < 10 ? ` (${n})` : ''}`} aria-label=${`Start: ${name}`} onClick=${() => begin(t)} />
    <div class="pick-name">${to ? html`<a href=${`#/${to}`} draggable=${false}>${name}</a>` : html`<b>${name}</b>`}${rows && html`<small>${rows}</small>`}</div>
    <span class=${`kind ${t.kind}`}>${label(t)}</span>
    <span class="took">${t.done ? html`${last?.rating ? html`<b>${last.rating}/10</b> ` : last?.correct != null && last.amount ? html`<b>${percent(last.correct / last.amount)}</b> ` : ''}${duration(t.seconds)}` : ''}</span>
    <span class="pick-acts">${unrated ? html`<${Button} kind="quiet" onClick=${async () => writing.set({ session: await api('GET', `/sessions/${last.id}`) })}>Rate it<//>` : !t.done && html`<${Button} kind="quiet" icon="check" title="Already did it: write it down without the clock" aria-label=${`Already did: ${name}`} onClick=${() => already(t)} />`}
      <${Button} kind="quiet" icon="close" title="Take it off today's list" aria-label=${`Take off the list: ${name}`} onClick=${() => attempt('DELETE', `/todos/${t.id}`)} /></span></li>`
}

/** Whether a finger is what points here. */
const coarse = matchMedia('(pointer: coarse)').matches
/** Rows dragged into another order. */
function useOrder(list) {
  const [order, setOrder] = useState(null), held = useRef(null), known = new Map(list.map(t => [t.id, t])), ids = (order ?? list.map(t => t.id)).filter(id => known.has(id))
  const drag = id => ({
    draggable: true, 'data-held': held.current === id || null,
    onDragStart: e => { held.current = id; e.dataTransfer.effectAllowed = 'move'; setOrder(ids) },
    onDragOver: e => { if (held.current == null) return; e.preventDefault(); if (held.current !== id) { const rest = ids.filter(x => x !== held.current); rest.splice(ids.indexOf(id), 0, held.current); setOrder(rest) } },
    onDrop: e => e.preventDefault(),
    onDragEnd: async () => { held.current = null; await attempt('POST', '/todos/order', { ids }); setOrder(null) },
  })
  // A finger holds a row for a moment, then moves it. Before that it only scrolls.
  const finger = useRef(null), letGo = () => { clearTimeout(finger.current?.wait); finger.current = null }
  const touch = id => ({
    onTouchStart: e => { letGo(); if (e.touches.length > 1 || ids.length < 2) return; const f = finger.current = { y: e.touches[0].clientY, wait: setTimeout(() => { f.holds = true; held.current = id; navigator.vibrate?.(15); setOrder(ids) }, 350) } },
    onTouchMove: e => {
      const f = finger.current, { clientY: y } = e.touches[0]; if (!f) return
      if (!f.holds) { if (Math.abs(y - f.y) > 8) letGo(); return }
      e.preventDefault(); const at = [...e.currentTarget.parentNode.children].findIndex(li => { const r = li.getBoundingClientRect(); return y >= r.top && y < r.bottom })
      if (at >= 0 && ids[at] !== id) { const rest = ids.filter(x => x !== id); rest.splice(at, 0, id); setOrder(rest) }
    },
    onTouchEnd: async e => { const f = finger.current; letGo(); if (!f?.holds) return; e.preventDefault(); held.current = null; await attempt('POST', '/todos/order', { ids }); setOrder(null) },
    onTouchCancel: () => { letGo(); held.current = null; setOrder(null) }, onContextMenu: e => { if (finger.current) e.preventDefault() },
  })
  return { list: ids.map(id => known.get(id)), drag: id => ({ ...(!coarse && drag(id)), ...touch(id), 'data-held': held.current === id || null }) }
}

/** Which topics are new today, and which are to be reviewed. */
function Which({ close }) {
  const { today, topics: { started, review, done, later } } = useData('/today').data, row = (t, what, mark) => html`<li class="entry coming" key=${t.id}><div>${mark && html`<${Icon} name="check" size=${15} /> `}<${Named} title=${t.title} subject=${t.subject} /></div><span class="faint">${what}</span></li>`
  return html`<${Dialog} title="Today’s topics" onClose=${close}>
    <section><h3 class="new-count">New</h3>${started.length ? html`<ul class="entries">${started.map(t => row(t, duration(t.seconds)))}</ul>` : html`<p class="faint">None yet. A topic is new on the day of its first lecture or reading.</p>`}</section>
    <section><h3 class="review-count">Review</h3>${review.length + done.length ? html`<ul class="entries">${review.map(t => row(t, why(t)))}${done.map(t => row(t, t.rating && `${t.rating}/10`, true))}</ul>` : html`<p class="faint">No notes to review today.</p>`}</section>
    ${later.length > 0 && html`<details><summary>${later.length} more to review on the next days</summary><ul class="entries">${later.map(t => row(t, dateOf(t.due, today)))}</ul></details>`}<//>`
}

function Head({ day }) {
  const { exam, topics: { started, review }, done, target } = day
  return html`<header class="day-head"><p>${exam && exam.days >= 0 ? html`<strong>${exam.days || 'Today'}</strong> ${exam.days ? `day${s(exam.days)} to ${exam.name}` : `is ${exam.name}. Good luck!`}` : ''}</p>
    <button type="button" class="counts" title="Which topics?" onClick=${() => show(close => html`<${Which} close=${close} />`)}><span class=${started.length ? 'new-count' : 'zero-count'}>${started.length} <small>new</small></span><span class=${review.length ? 'review-count' : 'zero-count'}>${review.length} <small>to review</small></span></button>
    <p class="hours" title="Studied today, of your daily target">${brief(done)} <span class="faint">of ${brief(target)}</span></p>
    <span class="progress" aria-hidden="true"><i style=${`width:${Math.min(100, done / target * 100)}%`}></i></span></header>`
}

const CHANGES = 'https://github.com/dan-gsh/cosmo/blob/main/CHANGELOG.md'
/** One quiet line about Cosmo itself: a newer version is ready, or this one is new. It is gone once you have dealt with it. */
function News({ ready, updated }) {
  const seen = () => attempt('POST', '/update/seen'), what = html`<a href=${CHANGES} target="_blank" rel="noreferrer" onClick=${updated && seen}>What’s new</a>`
  return html`<p class="news" role="status">${ready ? html`<span><b>Cosmo ${ready} is ready.</b>${!phone && ' It installs when you close Cosmo.'}</span>${what}<${Button} kind="quiet" onClick=${() => attempt('POST', '/update')}>${phone ? 'Install' : 'Restart now'}<//>`
    : html`<span>Cosmo is now ${updated}.</span>${what}<${Button} kind="quiet" icon="close" title="Close" aria-label="Close" onClick=${seen} />`}</p>`
}

export function Today() {
  const { data: day } = useData('/today'), state = timer.part(t => t.state), now = writing.use(), { list, drag } = useOrder(day?.list ?? [])
  const keys = useRef()
  keys.current = e => {
    if (state || now) return
    const t = /^[1-9]$/.test(e.key) && list[Number(e.key) - 1]
    if (t) begin(t)
    else if (e.key === 'a' || e.key === '/') addTask()
    else return
    e.preventDefault()
  }
  useEffect(() => { const f = e => { if (!typing(e) && !e.repeat) keys.current(e) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  useEffect(() => { if (state) writing.set(null) }, [Boolean(state)]) // a new block began: what was filled in is saved by now
  if (!day) return null
  if (state) return html`<${Clock} day=${day} next=${list.filter(t => !t.done && t.id !== state.todo_id).map(t => ({ ...t, name: about(t)[0], label: label(t) }))} />${day.settings.focusForest && html`<${Forest} key="behind" backdrop />`}`
  const first = !list.length && !day.scheduled.lectures.length && !day.scheduled.books.length && !day.topics.review.length && !day.done
  return html`<table class="day"><tbody><tr><td>
      ${day.news && !day.test && html`<${News} ...${day.news} />`}<${Head} day=${day} />
      ${now && html`<${Strip} key=${now.session?.id ?? `t${now.todo.id}`} ...${now} each=${day.each} onDone=${() => writing.set(null)} />`}
      ${list.length > 0 && html`<ol class="picks">${list.map((t, i) => html`<${Pick} key=${t.id} t=${t} n=${i + 1} day=${day} ...${drag(t.id)} />`)}</ol>`}
      ${first ? html`<p class="first">What will you study? Add a task: a YouTube playlist, a book, notes to go through or questions on a topic. A lecture from anywhere else is under Other.</p>` : !list.length && html`<p class="first">Nothing picked for today yet.</p>`}
      <div class="row centre"><${Button} icon="plus" title="Put something on today’s list (a)" onClick=${() => addTask()}>Add task<//></div><${Schedule} day=${day} />
    </td></tr></tbody></table>
    <${Forest} key="under" />`
}
