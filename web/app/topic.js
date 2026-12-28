// Which topic is it? A search bar over the syllabus, asked before the clock starts on a lecture, a book or a set of
// questions, and wherever a topic can be put right.
import { change, classes, html, useData, useEffect, useRef, useState } from './lib.js'
import { Dialog, Icon, attempt, failed, show } from './ui.js'
import { act } from './timer-client.js'
import { find } from './find.js'

/** The three things to do for a topic, in the order they are done. */
export const PARTS = { study: 'Lecture', review: 'Notes', solve: 'PYQs' }

/** Puts something on today's list. */
export const pick = (kind, { topic_id = null, goal_id = null }) => attempt('POST', '/todos', { kind, topic_id, goal_id })

const topicsOf = subjects => subjects.filter(s => !s.archived).flatMap(s => s.topics.map(t => ({ ...t, subject: s.name, short: s.short || s.name })))
/** The topics that fit what was typed, the best first, and of those that fit as well the ones in `subject`. */
const search = (topics, typed, subject) => find(topics, typed, t => ({ name: t.title, terms: t.terms, more: `${t.subject} ${t.short} ${t.section}`, near: t.subject_id === subject }))

const SHOWN = 7
/** Before anything is typed: the topic of last time, and those that follow it in the syllabus. */
function ahead(topics, last, subject) {
  const own = topics.filter(t => t.subject_id === (last?.subject_id ?? subject))
  return [...(last ? [last] : []), ...own.slice(last ? own.findIndex(t => t.id === last.id) + 1 : 0)].slice(0, SHOWN)
}

/** A field with what it finds under it: type, arrow keys, Enter. `rows(said)` are the things to choose from, and `first` the one Enter takes before anything is typed. */
export function Combo({ label, placeholder, rows, first = 0, onTyped }) {
  const [typed, setTyped] = useState(''), [at, setAt] = useState(null), field = useRef(), said = typed.trim(), list = rows(said), on = at ?? (said ? 0 : first)
  useEffect(() => { field.current.focus() }, [])
  const key = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.length) setAt((on + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length) }
    else if (e.key === 'Enter') { e.preventDefault(); list[on]?.take(); setAt(null) }
  }
  return html`<input ref=${field} autofocus type="text" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="ask-list" aria-activedescendant=${on >= 0 ? `ask-${on}` : null} aria-label=${label} placeholder=${placeholder} value=${typed} onKeyDown=${key} onInput=${e => { setTyped(e.target.value); setAt(null); onTyped?.(e.target.value) }} />
    <ul class="found" id="ask-list" role="listbox">${list.map((r, i) => html`<li key=${r.key} id=${`ask-${i}`} role="option" aria-selected=${i === on} class=${classes(i === on && 'at')} onMouseMove=${() => i !== on && setAt(i)}>
      <button type="button" tabindex="-1" class="found-name" onClick=${() => { r.take(); setAt(null) }}>${r.plain ? html`<span>${r.name}</span>` : html`<b>${r.name}</b>`}${r.short && html`<small>${r.short}</small>`}</button>${r.tag && html`<small class="tag">${r.tag}</small>`}</li>`)}</ul>`
}

/** A search bar over the syllabus. Before anything is typed it offers `offer`, topics as [id, a word about it], or else the topic of last time and those after it. */
export function TopicSearch({ label, last: lastId, was = 'last time', subject, none, first: offer, onPick }) {
  const { data } = useData('/subjects'), [making, setMaking] = useState(null), subjects = (data ?? []).filter(s => !s.archived), topics = topicsOf(subjects), last = topics.find(t => t.id === lastId), row = (t, tag) => ({ key: t.id, name: t.title, short: t.short, tag, take: () => onPick(t.id) })
  async function make(id) { try { onPick((await change('POST', '/topics', { subject_id: id, name: making })).ids[0]) } catch (e) { failed(e) } }
  const rows = said => {
    if (!data) return []
    if (making) return subjects.toSorted((a, b) => (b.id === subject) - (a.id === subject)).map(s => ({ key: `s${s.id}`, name: s.name, take: () => make(s.id) }))
    if (said) return [...search(topics, said, subject).slice(0, SHOWN).map(t => row(t)), { key: 'add', name: `Add “${said}” as a new topic`, plain: true, take: () => setMaking(said) }]
    if (offer) return offer.map(([id, tag]) => [topics.find(t => t.id === id), tag]).filter(([t]) => t).slice(0, SHOWN).map(([t, tag]) => row(t, tag))
    return [...ahead(topics, last, subject).map(t => row(t, t === last && was)), ...(none ? [{ key: 'none', name: none, plain: true, take: () => onPick(null) }] : [])]
  }
  return html`${making && html`<p>Which subject is “${making}” in?</p>`}<${Combo} label=${label} placeholder="Type a topic: deadlock, tlb, 3nf…" rows=${rows} first=${last || offer || making ? 0 : -1} onTyped=${() => setMaking(null)} />`
}

const Ask = ({ title, note, close, ...search }) => html`<${Dialog} class="ask" title=${title} onClose=${() => close()}>${note && html`<p class="faint">${note}</p>`}<${TopicSearch} label=${title} ...${search} onPick=${close} /><//>`
/** Asks for a topic. Comes back with its id, with null for none of them, or with undefined when it was closed. */
const askTopic = options => show(close => html`<${Ask} ...${options} close=${close} />`)

export const QUESTION = { playlist: 'Which topic is the lecture about?', book: 'Which topic are you reading about?', questions: 'Which topic are the questions about?', hours: 'Which topic is it about?' }
/** What it may be about instead of a topic. A lecture and a book always count for one. */
const NONE = { questions: 'Mixed questions', hours: 'Without a topic' }
/** Asks which topic a playlist, a book or a set of questions is used for. */
export const askFor = (goal, now) => askTopic({ title: QUESTION[goal?.kind ?? 'playlist'], note: goal?.title, last: now ?? goal?.last_topic, was: now == null ? undefined : 'now', subject: goal?.subject_id, none: NONE[goal?.kind] })

/** Starts the clock on a pick, once it is known which topic it is about. A playlist goes on where it was, or with the video asked for. */
export async function begin(t, item_id) {
  const topic_id = t.topic_id ?? await askFor(t.goal)
  return topic_id === undefined ? null : act('start', { todo_id: t.id, topic_id, item_id })
}

/** Picks something and starts on it at once: which topic, if that isn't said, and the clock runs. It is on today's list then, too. */
export async function startOn(kind, { goal, topic_id: known, ...ask }) {
  const topic_id = known ?? await (goal ? askFor(goal) : askTopic(ask)), t = topic_id !== undefined && await pick(kind, goal ? { goal_id: goal.id } : { topic_id })
  if (t) act('start', { todo_id: t.id, topic_id })
}
/** A lecture that is in no playlist here. `last` is the topic of the one before it. */
export const lecture = last => startOn('study', { title: QUESTION.playlist, note: 'From anywhere: a class, a single video, another site.', last })

/** The topic something is about. A tap asks for another. */
export function TopicButton({ value, goal, none = 'Choose a topic', onChange, class: name }) {
  const t = (useData('/subjects').data ?? []).flatMap(s => s.topics).find(t => t.id === value)
  const other = async () => { const to = await askFor(goal, value); if (to !== undefined && to !== value) onChange(to) }
  return html`<button type="button" class=${classes('topic-button', name)} title="Choose another topic" onClick=${other}><span>${t?.title ?? none}</span><${Icon} name="down" size=${14} /></button>`
}
