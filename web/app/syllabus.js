// The syllabus: the subjects, a page for each with its topics, and one topic up close.
import { change, dateOf, duration, html, lastWords, number, percent, s, useData, useEffect, useRef, useState, whenOf } from './lib.js'
import { Button, Dialog, Empty, Field, Icon, Skyline, Status, Switch, ask, attempt, known, show, toast, useForm } from './ui.js'
import { Lines } from './charts.js'
import { pagesOf } from './focus.js'
import { daysIn, sort } from './session.js'
import { Sign } from './signs.js'
import { addTask } from './add.js'
import { PARTS, pick } from './topic.js'

const MEANS = { new: 'no notes yet', learning: 'notes not reviewed yet, or forgotten last time', fresh: 'well remembered', soon: 'its review is near', due: 'time to review', slipping: 'the next to be forgotten' }
const next = (t, today) => (t.paused ? 'left out' : !t.due ? '' : t.left <= 0 ? 'today' : t.left === 1 ? 'tomorrow' : dateOf(t.due, today))
const noted = t => t.status !== 'new', topicsIn = list => `${list.length} topic${s(list.length)}`
async function toToday(kind, t) { if (await pick(kind, { topic_id: t.id })) toast(`On today’s list: ${t.title}, ${PARTS[kind]}.`) }

/** What the colours mean, with how many of the topics have each. */
const Legend = ({ topics }) => html`<ul class="legend memory">${Object.entries(MEANS).map(([k, means]) => [k, means, topics.filter(t => t.status === k).length]).filter(([, , n]) => n).map(([k, means, n]) => html`<li key=${k} title=${means}><${Status} topic=${{ status: k }} /><b>${n}</b></li>`)}</ul>`

// ---- one subject

const TopicRow = ({ t, today }) => html`<tr class="topic" onClick=${() => openTopic(t.id)}>
  <td><button type="button" class="topic-name" aria-label=${`${t.title}, ${noted(t) ? known(t) : 'no notes yet'}`}><span class=${`status ${t.status}`} title=${noted(t) ? known(t) : 'No notes yet'}></span>${t.title}</button></td>
  <td>${t.lastDay && whenOf(t.lastDay, today)}</td><td>${next(t, today)}</td></tr>`

function Subject({ subject, today }) {
  const { topics } = subject, groups = [...Map.groupBy(topics, t => t.section)]
  return html`<p class="path"><a href="#/syllabus">Syllabus</a></p>
    <div class="subject-title"><${Sign} subject=${subject} size=${48} /><div><h1>${subject.name}</h1><p class="faint">${topicsIn(topics)}</p></div></div>
    <${Legend} topics=${topics} />
    ${topics.length > 0 && html`<table class="table topics"><thead><tr><th>Topic</th><th>Last reviewed</th><th>Next</th></tr></thead>
      ${groups.map(([name, list]) => html`<tbody key=${name}>${name && html`<tr class="section"><th colspan="3">${name}</th></tr>`}${list.map(t => html`<${TopicRow} key=${t.id} t=${t} today=${today} />`)}</tbody>`)}</table>`}
    <${AddTopics} subject=${subject} />`
}

function AddTopics({ subject }) {
  const [open, setOpen] = useState(false), [v, set, put] = useForm({ name: '', section: '' }), sections = [...new Set(subject.topics.filter(t => t.kind === 'topic').map(t => t.section).filter(Boolean))]
  if (!open) return html`<div class="row"><${Button} kind="quiet" icon="plus" onClick=${() => setOpen(true)}>Add topics<//><${Button} kind="quiet" icon="edit" onClick=${() => editSubject(subject)}>Change this subject<//></div>`
  return html`<form class="stack" onSubmit=${async e => { e.preventDefault(); if (await attempt('POST', '/topics', { subject_id: subject.id, ...v })) { put({ name: '' }); setOpen(false) } }}>
    <${Field} label="Topics" hint="One to a line"><textarea required autofocus rows="4" value=${v.name} onInput=${set('name')}></textarea><//>
    <${Field} label="Under the heading"><input list=${`sections${subject.id}`} maxlength="100" value=${v.section} onInput=${set('section')} /><datalist id=${`sections${subject.id}`}>${sections.map(x => html`<option value=${x} />`)}</datalist><//>
    <div class="row"><button class="btn main">Add</button><${Button} kind="quiet" onClick=${() => setOpen(false)}>Cancel<//></div></form>`
}

function editSubject(subject) {
  return show(close => {
    const Form = () => {
      const [v, set] = useForm({ name: subject?.name ?? '' })
      const save = async () => { if (await attempt(subject ? 'PATCH' : 'POST', subject ? `/subjects/${subject.id}` : '/subjects', v)) close() }
      const away = async () => { if (await ask(`Delete ${subject.name}?`, { yes: 'Delete', danger: true, text: `Its ${topicsIn(subject.topics)} and everything known about how well you remember them are deleted too.${withNotes(subject.topics)} The hours you studied stay.` }) && await attempt('DELETE', `/subjects/${subject.id}`, null, 'Deleted.')) close() }
      return html`<${Dialog} title=${subject ? 'Change this subject' : 'Add a subject'} onClose=${close} onSubmit=${save} foot=${html`${subject && html`<${Button} kind="quiet first" icon="trash" onClick=${away}>Delete<//><${Button} kind="quiet" onClick=${async () => { if (await attempt('PATCH', `/subjects/${subject.id}`, { archived: !subject.archived })) close() }}>${subject.archived ? 'Bring back' : 'Put away'}<//>`}<button class="btn main">Save</button>`}>
        <${Field} label="Name"><input required autofocus maxlength="100" value=${v.name} onInput=${set('name')} /><//>${subject && !subject.archived && html`<p class="hint">Put a subject away and it no longer comes up for review. Nothing is lost.</p>`}<//>`
    }
    return html`<${Form} />`
  })
}

// ---- all of them

function SubjectRow({ subject, today }) {
  const { topics } = subject, due = topics.filter(t => !t.paused && t.due && t.natural <= today).length
  return html`<li class="subject"><a class="subject-head" href=${`#/syllabus/${subject.id}`}><${Sign} subject=${subject} />
    <span class="subject-name"><b>${subject.name}</b><small>${topicsIn(topics)}</small></span><${Skyline} topics=${topics} /><span class="subject-due">${due ? html`<b>${due}</b> due` : ''}</span><${Icon} name="right" /></a></li>`
}

export function Syllabus({ at: [id] }) {
  const { data } = useData('/subjects'), today = useData('/today').data?.today, [away, setAway] = useState(false)
  if (!data || !today) return null
  if (id) { const subject = data.find(x => x.id === Number(id)); return subject ? html`<${Subject} key=${id} subject=${subject} today=${today} />` : html`<${Empty} title="That subject no longer exists"><p><a href="#/syllabus">All subjects</a></p><//>` }
  const live = data.filter(x => !x.archived), put = data.filter(x => x.archived), all = live.flatMap(x => x.topics), rows = list => html`<ul class="subjects">${list.map(x => html`<${SubjectRow} key=${x.id} subject=${x} today=${today} />`)}</ul>`
  return html`<div class="head"><div><h1>Syllabus</h1><p>${topicsIn(all)}</p></div></div>
    <${Legend} topics=${all} />
    ${rows(live)}
    <div class="row"><${Button} icon="plus" onClick=${() => editSubject()}>Add a subject<//>${put.length > 0 && html`<${Button} kind="quiet" onClick=${() => setAway(!away)}>${away ? 'Hide' : 'Show'} ${put.length} put away<//>`}</div>
    ${away && rows(put)}`
}

// ---- one topic

const Curve = ({ topic, retention }) => {
  const { curve } = topic, a = curve[0][0], b = curve.at(-1)[0], at = Date.now(), step = (b - a) / 4
  const low = Math.min(0.5, Math.floor(Math.min(...curve.map(p => p[1])) * 10) / 10)
  return html`<${Lines} height=${190} label=${`How well you remember ${topic.title}, over time`} series=${[{ key: 'one', name: 'Recall', points: curve }]} low=${low} now=${at} format=${v => percent(v)} line=${{ value: retention, name: ['review', `at ${percent(retention)}`] }}
    dots=${topic.history.filter(h => h.rating != null).map(h => [h.at, 1])} tip=${x => [[dateOf(new Date(x).toISOString().slice(0, 10)), x > at ? 'if you leave it' : '']]} xTicks=${[0, 1, 2, 3, 4].map(i => { const x = a + step * i; return [x, dateOf(new Date(x).toISOString().slice(0, 10))] })} />`
}

/** Written here, and gone for good with the topic. */
const wrote = t => Boolean(t.notes || t.link)
const withNotes = topics => { const n = topics.filter(wrote).length; return n ? ` So are the notes and links you wrote in ${n === topics.length ? (n === 1 ? 'it' : 'them') : `${n} of them`}.` : '' }

/** Saved with the button, a moment after the last key, and when it is left or the window closes: what is typed here is never lost. `gone` says that the topic was deleted. */
function Notes({ topic, gone, written }) {
  const [v, set] = useForm({ notes: topic.notes, link: topic.link, name: topic.name }), differs = k => v[k].trim() !== topic[k], same = !['notes', 'link', 'name'].some(differs)
  written.current = Boolean(v.notes.trim() || v.link.trim())
  // The notes go by themselves: a link that isn't one yet must not hold them up.
  const rest = useRef(); rest.current = () => (gone.current ? [] : ['notes', 'link', 'name'].filter(k => differs(k) && (k !== 'name' || v.name.trim())).map(k => ({ [k]: v[k] })))
  useEffect(() => {
    const leave = () => { for (const x of rest.current()) lastWords('PATCH', `/topics/${topic.id}`, x) }
    addEventListener('pagehide', leave)
    return () => { removeEventListener('pagehide', leave); for (const x of rest.current()) attempt('PATCH', `/topics/${topic.id}`, x) }
  }, [])
  useEffect(() => {
    if (!differs('notes')) return
    const wait = setTimeout(() => change('PATCH', `/topics/${topic.id}`, { notes: v.notes }).catch(() => {}), 1000) // if it fails now, it is saved on leaving
    return () => clearTimeout(wait)
  }, [v.notes])
  return html`<form class="stack" onSubmit=${e => { e.preventDefault(); attempt('PATCH', `/topics/${topic.id}`, v, 'Saved.') }}>
    <${Field} label="Name"><input maxlength="200" value=${v.name} placeholder=${topic.title} onInput=${set('name')} /><//>
    <${Field} label="Notes" hint="Formulas, traps, the one example that makes it click. Or link to them where you keep them."><textarea rows="5" maxlength="20000" value=${v.notes} onInput=${set('notes')}></textarea><//>
    <${Field} label="Link to your notes"><input value=${v.link} placeholder="https://… or obsidian://…" onInput=${set('link')} /><//>
    ${!same && html`<div class="row"><button class="btn main">Save</button></div>`}</form>`
}

/** What it was learned from: hours of a playlist, pages of a book. */
const Material = ({ list }) => html`<p class="small faint">${list.map((m, i) => html`${i > 0 && ', '}<a href=${`#/goal/${m.goal_id}`}>${m.pages.length ? pagesOf(m) : m.title}</a>`)}</p>`

function Topic({ id, close }) {
  const gone = useRef(false), written = useRef(false), { data: t, error } = useData(`/topics/${id}`), day = useData('/today').data
  if (error || !t || !day) return html`<${Dialog} title="Topic" onClose=${close}>${error && html`<p>${error.message}</p>`}<//>`
  const { today, exam, settings } = day
  const remove = async () => { if (await ask(`Delete “${t.title}”?`, { yes: 'Delete', danger: true, text: `What is known about how well you remember it goes too.${written.current || wrote(t) ? ' So do the notes and the link you wrote in it.' : ''} The hours you studied stay.` })) { gone.current = true; if (await attempt('DELETE', `/topics/${id}`, null, 'Deleted.')) close(); else gone.current = false } }
  // Its time first, then how it stands. What was done without the clock may have none.
  const part = (kind, name, seconds, any, lines, more) => html`<section><h3>${name}</h3><p class="much">${seconds || any ? duration(seconds) : 'None yet'}</p>${lines.filter(Boolean).map(x => html`<p class="small faint">${x}</p>`)}${more}<${Button} icon="plus" aria-label=${`Put ${name} on today’s list`} onClick=${() => { close(); kind === 'book' ? addTask({ kind, topic_id: t.id }) : toToday(kind, t) }}>Today<//></section>`
  const { time } = t, from = book => t.material.filter(m => (m.kind === 'book') === book), last = d => d && `the last one ${whenOf(d, today)}`
  return html`<${Dialog} wide title=${t.title} onClose=${close} foot=${html`<${Button} kind="quiet first" icon="trash" onClick=${remove}>Delete<//>`}>
    <p class="faint">${[t.subject, t.section].filter(Boolean).join(', ')}</p>
    <div class="four">
      ${part('study', 'Lectures', time.lecture, t.lectureDay, [last(t.lectureDay)], from(false).length > 0 && html`<${Material} list=${from(false)} />`)}
      ${part('book', 'Book', time.book, t.bookDay, [last(t.bookDay)], from(true).length > 0 && html`<${Material} list=${from(true)} />`)}
      ${part('review', 'Notes', time.notes, noted(t), [noted(t) && html`<span class=${`status ${t.status}`}>${known(t)}${t.status !== 'learning' && t.recall != null ? ' remembered' : ''}</span>`, t.lastDay && `reviewed ${whenOf(t.lastDay, today)}, ${t.lastRating}/10`, t.due && `next ${next(t, today)}${t.due < t.natural && exam ? `, fresh for ${exam.name}` : ''}`, t.reviews > 1 && `${t.reviews} reviews${t.lapses ? `, forgotten ${t.lapses} time${s(t.lapses)}` : ''}`, t.strength && `falls to 90% ${daysIn(Math.max(1, Math.round(t.strength)))} after a review`])}
      ${part('solve', 'PYQs', time.pyqs, t.solved, [t.solved > 0 && `${t.marked ? `${percent(t.correct / t.marked)} right, ` : ''}${number(t.solved)} solved, the last ${whenOf(t.solvedDay, today)}`, t.worth && `about ${number(t.worth.marks, 1)} mark${s(Number(t.worth.marks.toFixed(1)))} a paper, in ${t.worth.in === t.worth.of ? 'all' : `${t.worth.in} of the`} ${t.worth.of} since 2014`], t.questions > 0 && html`<p class="small"><a href=${`#/practice/${t.subject_id}/${t.id}`}>${number(t.questions)} to practise</a></p>`)}
    </div>
    ${t.curve.length > 1 && html`<${Curve} topic=${t} retention=${settings.retention} />`}
    ${t.lapses >= 4 && html`<p class="notice">You have forgotten this ${t.lapses} times. Another review rarely helps then: study it afresh, from another source if you can.</p>`}
    <${Notes} key=${t.id} topic=${t} gone=${gone} written=${written} />
    <${Switch} value=${Boolean(t.paused)} onChange=${on => attempt('PATCH', `/topics/${id}`, { paused: on })}>Leave its notes out of review<//>
    ${t.history.length > 0 && html`<details><summary>Everything you did for it</summary><ul class="entries">${t.history.toReversed().map((h, i) => html`<li key=${i} class="entry"><span class="when">${dateOf(h.day, today)}</span><div>${h.kind === 'book' ? 'Book' : PARTS[sort(h)]}${h.note && html`<p class="small note">${h.note}</p>`}</div><span class="took">${h.rating ? html`<b>${h.rating}/10</b> ` : ''}${h.seconds > 0 && duration(h.seconds)}</span></li>`)}</ul></details>`}<//>`
}
const openTopic = id => show(close => html`<${Topic} id=${id} close=${close} />`)
