// Writing down how it went: after a block, for something already done, and to correct an earlier entry.
import { classes, dateOf, duration, html, lastWords, localDay, localTime, number, percent, s, shared, useData, useEffect, useRef, useState } from './lib.js'
import { Button, Choice, Dialog, Field, Num, Switch, Time, ask, attempt, show, toast, typing, useForm } from './ui.js'
import { PARTS, TopicButton } from './topic.js'

/** What is being written down on Today: a block just stopped, { session }, or a pick done without the clock, { todo }. */
export const writing = shared(null)

/** What a session or a pick is for its topic: its notes, its questions, something else, or a lecture (or a book). */
export const sort = x => (x.kind === 'review' ? 'review' : x.kind === 'questions' || x.kind === 'solve' ? 'solve' : x.kind === 'other' ? 'other' : 'study')

const backIn = c => (c.late ? 'before the exam' : daysIn(c.days))
export const daysIn = days => (days < 60 ? `${days} day${s(days)}` : days < 700 ? `${number(days / 30.4, days < 300 ? 1 : 0)} months` : `${number(days / 365, 1)} years`)
const GRADES = { 1: 'Forgot', 2: 'Hard', 3: 'Good', 4: 'Easy' }
/** Ten keys, in the four colours of what they mean. `choices` come with the topic: rating, grade, and days until it is back. */
export const Ten = ({ choices, value, onPick, days = true }) => html`<div class="scale">${Object.entries(Object.groupBy(choices, c => c.grade)).map(([grade, list]) => html`<div key=${grade} class=${`grade g${grade}`} style=${`flex:${list.length}`}>
  <div class="tens">${list.map(c => html`<button key=${c.rating} type="button" aria-pressed=${value === undefined ? null : value === c.rating} title=${days ? `${c.rating} of 10: back ${c.late ? '' : 'in '}${backIn(c)}` : `${c.rating} of 10`} onClick=${() => onPick(c.rating)}>${c.rating}</button>`)}</div>
  <span><b>${GRADES[grade]}</b>${days && ` ${backIn(list[0])}`}</span></div>`)}</div>`

/** How far a book got, or how the questions went. Left empty, only the time counts. */
function Covered({ part, goal, v, put, guess, first }) {
  useEffect(() => { if (first && goal?.kind === 'book' && v.from_at == null && goal.plan.nextAt) guess({ from_at: goal.plan.nextAt }) }, [goal?.id])
  if (part === 'solve') return html`<${Field} label="Solved"><${Num} value=${v.amount} max=${9999} onChange=${n => put({ amount: n })} autofocus=${first} /><//><${Field} label="Right"><${Num} value=${v.correct} max=${v.amount ?? 0} onChange=${n => put({ correct: n })} /><//>`
  if (goal?.kind === 'book') return html`<${Field} label="From page"><${Num} value=${v.from_at} min=${1} max=${goal.total} onChange=${n => put({ from_at: n })} /><//><${Field} label="To page"><${Num} value=${v.to_at} min=${v.from_at ?? 1} max=${goal.total} onChange=${n => put({ to_at: n })} autofocus=${first} suffix=${`of ${number(goal.total)}`} /><//>`
  return null
}

/** What each part can come from. */
const SOURCES = { study: ['playlist', 'book', 'hours'], solve: ['questions'], review: [], other: [] }
const KIND = { study: '', review: 'review', solve: 'questions', other: 'other' }

/** What is typed about a pick done without the clock is no session yet. It is kept here until it is saved or given up, also when the page is left or closed. */
const sameTodo = (a, b) => ['id', 'kind', 'goal_id'].every(k => (a?.[k] ?? null) === (b?.[k] ?? null))
const drafts = {
  of(todo) { try { const d = JSON.parse(localStorage.cosmoDraft); return sameTodo(d.todo, todo) ? { ...d.v, topic_id: todo.topic_id ?? d.v.topic_id } : null } catch { return null } },
  put(todo, v) { try { const { id, kind, goal_id = null } = todo; localStorage.cosmoDraft = JSON.stringify({ todo: { id, kind, goal_id }, v }) } catch { /* private window */ } },
  drop(todo) { if (this.of(todo)) delete localStorage.cosmoDraft },
}

/**
 * The form behind all of it. `session` is one to complete or correct, or a new one with only its goal or topic;
 * `todo` the pick it was for. The strip asks for the least: one key for notes, one tap after a lecture. `full` is everything.
 */
function Entry({ session, todo, full, flush, onDone, onCancel, onDelete, title }) {
  const [draft] = useState(() => (todo && !session.id && !full ? drafts.of(todo) : null))
  const { id } = session, about = session.topics?.[0], start = session.started_at ?? null, seconds = session.focus_s ?? 3600, goals = useData('/goals').data ?? []
  const [v, , guess] = useForm({ part: sort(session), goal_id: session.goal_id ?? null, topic_id: about?.id ?? session.topic_id ?? null, focus_s: seconds, day: localDay(start ?? Date.now()), time: localTime(start ?? Date.now() - seconds * 1000), from_at: session.from_at ?? null, to_at: session.to_at ?? null,
    amount: session.kind === 'questions' && session.amount ? session.amount : null, correct: session.correct ?? null, note: session.note ?? '', rating: about?.rating ?? null, fresh: about?.fresh ?? null, ...draft })
  const [busy, setBusy] = useState(false), [noted, setNoted] = useState(Boolean(v.note) || v.part === 'other'), goal = useData(v.goal_id ? `/goals/${v.goal_id}` : null).data, mine = v.goal_id && goal?.id === v.goal_id ? goal : null
  const topic = useData(v.topic_id ? `/topics/${v.topic_id}` : null).data, known = topic?.id === v.topic_id ? topic : null, { part } = v
  const book = (mine?.kind ?? (v.goal_id === (session.goal_id ?? null) ? session.goal_kind ?? todo?.goal?.kind : null)) === 'book', main = useRef()
  const filled = useRef(Boolean(draft)), put = more => { filled.current = true; guess(more) }, set = name => x => put({ [name]: x?.target ? x.target.value : x })
  // During a break the strip goes when the next block begins. What you had filled in is saved all the same; `flush` does it beforehand, and says whether it worked.
  const keep = useRef(); keep.current = save
  if (flush) flush.current = async () => !filled.current || Boolean(await keep.current())
  useEffect(() => { main.current?.focus({ preventScroll: true }); return () => { if (id && !full && filled.current) keep.current() } }, [])
  // The same when the window closes. Nobody is there then to be told how it went.
  const last = useRef(); last.current = () => { if (id && !full && filled.current) lastWords('PATCH', `/sessions/${id}`, bodyOf(v)) }
  useEffect(() => { const leave = () => last.current(); addEventListener('pagehide', leave); return () => removeEventListener('pagehide', leave) }, [])
  useEffect(() => { if (todo && !id && !full && filled.current) drafts.put(todo, v) }, [v])

  function bodyOf(now) {
    const body = { kind: KIND[part], goal_id: now.goal_id, topic_id: now.topic_id, rating: now.topic_id && !['solve', 'other'].includes(part) ? now.rating : null, note: now.note }
    const fresh = now.fresh ?? (part === 'study' && book ? true : null) // pages come back the next day; a lecture does if you say so
    if (['solve', 'other'].includes(part)) body.fresh = false; else if (fresh != null) body.fresh = fresh
    if (full || !id) Object.assign(body, { focus_s: now.focus_s, started_at: full ? new Date(`${now.day}T${now.time}`).getTime() : Date.now() - now.focus_s * 1000 })
    if (full && start && localDay(start) === now.day && localTime(start) === now.time) delete body.started_at // the clock's own seconds stay unless you change the time
    if (todo) body.todo_id = todo.id
    if (book) Object.assign(body, now.from_at && now.to_at ? { from_at: now.from_at, to_at: now.to_at } : { from_at: null, to_at: null })
    if (part === 'solve') Object.assign(body, { amount: now.amount ?? 0, correct: now.correct })
    return body
  }
  async function save(more = {}) {
    const body = bodyOf({ ...v, ...more })
    filled.current = false; setBusy(true)
    const out = await attempt(id ? 'PATCH' : 'POST', id ? `/sessions/${id}` : '/sessions', body)
    setBusy(false)
    if (!out) { filled.current = true; return }
    if (todo && !id) drafts.drop(todo)
    said(out, part, body, id, session, todo)
    onDone?.(out)
    return out
  }

  /** No answer to how it went. A note is kept all the same. */
  function skip() {
    filled.current = false
    if (id && !full && v.note.trim() !== (session.note ?? '').trim()) attempt('PATCH', `/sessions/${id}`, { note: v.note })
    if (todo && !id) drafts.drop(todo)
    onCancel()
  }

  // Notes need one key and nothing else.
  const rate = n => { if (!busy && v.topic_id) save({ rating: n, fresh: false }) }, keys = useRef(); keys.current = rate
  useEffect(() => {
    if (part !== 'review' || full) return
    const f = e => { if (!typing(e) && !e.repeat && /^\d$/.test(e.key)) { e.preventDefault(); keys.current(Number(e.key) || 10) } }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [part, full])

  const time = html`<div class="field"><span class="label">Time</span><${Time} value=${v.focus_s} onChange=${set('focus_s')} /></div>`
  const covered = html`<${Covered} key=${mine?.id ?? part} part=${part} goal=${mine} v=${v} put=${put} guess=${guess} first=${!full || !id} />`
  const choices = known?.choices ?? Array.from({ length: 10 }, (_, i) => ({ rating: i + 1, grade: i < 3 ? 1 : i < 5 ? 2 : i < 8 ? 3 : 4, days: 1 })), once = part === 'review' && !full
  const note = noted ? html`<${Field} label="Note"><textarea rows="2" value=${v.note} maxlength="5000" onInput=${set('note')}></textarea><//>` : html`<button type="button" class="linkish small start" onClick=${() => setNoted(true)}>Add a note</button>`
  const recall = html`<fieldset class="rate"><legend>${part === 'review' ? 'How well did it come back?' : 'Explained it without looking? Rate that.'}</legend><${Ten} choices=${choices} value=${once ? undefined : v.rating} days=${part === 'review' && Boolean(known)} onPick=${n => (once ? rate(n) : put({ rating: v.rating === n ? null : n }))} /></fieldset>`
  const cancel = onCancel && html`<${Button} kind="quiet" onClick=${skip}>${full || !id ? 'Cancel' : 'Skip'}<//>`
  const pickTopic = html`<${TopicButton} value=${v.topic_id} goal=${mine ?? (part === 'solve' ? { kind: 'questions' } : null)} none=${part === 'solve' ? 'Mixed questions' : 'Choose a topic'} onChange=${set('topic_id')} />`

  if (full) {
    const from = goals.filter(g => SOURCES[part].includes(g.kind) && (g.status === 'active' || g.id === v.goal_id)), clear = { goal_id: null, from_at: null, to_at: null, amount: null, correct: null }
    return html`<${Dialog} title=${title} onClose=${onCancel} onSubmit=${() => save()} foot=${html`${onDelete && html`<${Button} kind="quiet first" icon="trash" onClick=${onDelete}>Delete<//>`}${cancel}<button class="btn main" disabled=${busy}>Save</button>`}>
      <${Choice} label="What it was" value=${part} onChange=${part => put({ part, ...clear })} options=${Object.entries(PARTS)} />
      <div class="fields">${SOURCES[part].length > 0 && html`<${Field} label="From"><select value=${v.goal_id ?? ''} onChange=${e => put({ ...clear, ...(part === 'solve' && { amount: v.amount, correct: v.correct }), goal_id: Number(e.target.value) || null })}><option value="">${part === 'solve' ? 'No set' : 'Somewhere else'}</option>${from.map(g => html`<option key=${g.id} value=${g.id}>${g.title}</option>`)}</select><//>`}
        <div class="field"><span class="label">Topic</span>${pickTopic}</div></div>
      <div class="fields">${time}<${Field} label="Day"><input type="date" value=${v.day} max=${localDay(Date.now())} onInput=${set('day')} /><//><${Field} label="Began at"><input type="time" value=${v.time} onInput=${set('time')} /><//></div>
      ${(part === 'solve' || book) && html`<div class="fields">${covered}</div>`}${v.topic_id && (part === 'review' || (v.rating && part === 'study')) && recall}
      ${['study', 'review'].includes(part) && v.topic_id && !v.rating && html`<${Switch} value=${v.fresh ?? book} onChange=${set('fresh')}>Made notes: review them the day after<//>`}<${Field} label="Note"><textarea rows="2" value=${v.note} maxlength="5000" onInput=${set('note')}></textarea><//><//>`
  }

  const head = html`<div class="after-head">${part === 'review' ? html`<h2>${known?.title ?? about?.title ?? todo?.topic?.title}</h2>` : pickTopic}<span class="faint">${[id && duration(seconds), mine?.title].filter(Boolean).join(' · ')}</span></div>`
  if (part === 'review') return html`<form class="strip" onSubmit=${e => e.preventDefault()}>${head}${!id && time}${recall}
    <div class="row spread">${note}<div class="row"><${Button} kind="quiet" title="Nothing to rate yet: the first review is tomorrow" onClick=${() => save({ rating: null, fresh: true })}>Only wrote new notes<//>${cancel}</div></div></form>`
  // After a lecture there is one thing to know. Where it stopped is no concern of Cosmo's.
  if (part === 'study' && !book) return html`<form class="strip" onSubmit=${e => { e.preventDefault(); save(v.topic_id ? { fresh: true } : {}) }}>${head}${!id && time}
    <div class="row spread">${note}<div class="row">${v.topic_id && html`<span class="ask-notes">Made notes?</span><${Button} disabled=${busy} onClick=${() => save({ fresh: false })}>No, only watched<//>`}<button ref=${main} class="btn main" disabled=${busy}>${v.topic_id ? 'Yes, review them tomorrow' : 'Save'}</button></div></div></form>`
  if (part === 'other') return html`<form class="strip" onSubmit=${e => { e.preventDefault(); save() }}>${head}${!id && time}${note}<div class="row end">${cancel}<button class="btn main" disabled=${busy}>Save</button></div></form>`
  return html`<form class="strip" onSubmit=${e => { e.preventDefault(); save() }}>${head}<div class="fields">${covered}${!id && time}</div>
    ${part === 'study' && v.topic_id && html`<${Switch} value=${v.fresh ?? true} onChange=${set('fresh')}>Review your notes on it tomorrow<//>`}
    <div class="row spread">${note}<div class="row">${cancel}<button class="btn main" disabled=${busy}>Save</button></div></div></form>`
}

/** One line on what was saved and what follows from it. */
function said(out, part, body, id, session, todo) {
  const { topic } = out, back = topic?.due && (topic.left === 1 ? 'tomorrow' : dateOf(topic.due))
  if (out.finished) return toast('That was all of it. Well done.')
  if (part === 'review' && body.rating) return toast(`${topic.title}: ${body.rating}/10. Back ${back}.`, { undo: async () => {
    if (await (id ? attempt('PATCH', `/sessions/${id}`, { rating: null }) : attempt('DELETE', `/sessions/${out.id}`))) writing.set(id ? { session } : { todo })
  } })
  if (part === 'solve' && body.correct != null && body.amount) return toast(`${body.correct} of ${body.amount} right, ${percent(body.correct / body.amount)}.`)
  toast(body.fresh && topic ? `Saved. ${topic.title} comes back ${back}.` : 'Saved.')
}

/** The strip: about a session just made, or a pick done without the clock. `each` is how long a review of yours usually takes. */
export function Strip({ session, todo, each = 1500, flush, onDone, plain }) {
  const draft = todo && { kind: todo.kind === 'solve' ? 'questions' : todo.kind, goal_id: todo.goal_id, topic_id: todo.topic_id, focus_s: todo.kind === 'review' ? Math.max(300, Math.round(each / 300) * 300) : 3600 }
  return html`<section class=${classes('after', plain && 'plain')} aria-label="How it went"><${Entry} key=${session?.id ?? `t${todo.id}`} session=${session ?? draft} todo=${todo} flush=${flush} onDone=${onDone} onCancel=${() => onDone(null)} /></section>`
}

/** Corrects a session in a dialog, or adds one to a day. */
export const openSession = (session = {}) => show(close => html`<${Entry} full title=${session.id ? 'Change this session' : 'Add time'} session=${session} onDone=${close} onCancel=${() => close(null)}
  onDelete=${session.id && (async () => { if (await ask('Delete this session?', { yes: 'Delete', text: 'Its time, its rating, and what it counted towards a book or playlist go with it.', danger: true }) && await attempt('DELETE', `/sessions/${session.id}`, null, 'Deleted.')) close(null) })} />`)

/** What a session covered, in a few words. */
export function coveredBy(x) {
  if (x.from_at != null) return `page${s(x.to_at - x.from_at + 1)} ${x.from_at}${x.to_at > x.from_at ? `–${x.to_at}` : ''}`
  if (x.kind === 'questions' && x.amount) return `${number(x.amount)} question${s(x.amount)}${x.correct != null ? `, ${number(x.correct)} right (${Math.round(x.correct / x.amount * 100)}%)` : ''}`
  if (x.kind === 'book' && x.amount) return `${number(x.amount)} page${s(x.amount)}`
  return ''
}
