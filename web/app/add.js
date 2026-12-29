// "Add task": which kind it is, what it comes from, which topic it covers. Then it is on today's list. New playlists and
// books are made here, too.
import { api, change, duration, html, number, useData, useEffect, useRef, useState } from './lib.js'
import { Button, Dialog, Icon, Num, attempt, failed, known, show } from './ui.js'
import { find } from './find.js'
import { Combo, QUESTION, TopicSearch, pick } from './topic.js'

const isLink = text => /^(https?:\/\/)?(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(text.trim()) || /^PL[\w-]{12,}$/.test(text.trim())
/** The subject a title names, if it names one: "Networking" and "Networks" begin alike. */
const COMMON = ['compu', 'syste', 'progr', 'engin', 'gener', 'desig'], starts = text => (text.toLowerCase().match(/[a-z]{5,}/g) ?? []).map(w => w.slice(0, 5)).filter(w => !COMMON.includes(w))
function subjectIn(title, subjects) {
  const said = new Set(starts(title)), score = s => (new RegExp(`\\b${(s.short || s.name).replace(/[^\w\s]/g, '\\$&')}\\b`, 'i').test(title) ? 5 : 0) + starts(s.name).filter(w => said.has(w)).length
  const best = subjects.map(s => [score(s), s.id]).sort((a, b) => b[0] - a[0])[0]
  return best?.[0] ? best[1] : null
}

/** A playlist, read from its link as soon as it is there. */
function Playlist({ url, subjects, onAdded, onByHand }) {
  const [p, set] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), button = useRef()
  useEffect(() => { let on = true; api('POST', '/playlist', { url }).then(p => on && set(p), e => on && setError(e.message)); return () => { on = false } }, [url])
  useEffect(() => { if (p) button.current?.focus() }, [p])
  if (error) return html`<div class="new-thing"><p>${error}</p><button type="button" class="linkish start" onClick=${onByHand}>Type its length instead</button></div>`
  if (!p) return html`<div class="new-thing"><p class="faint">Reading the playlist…</p></div>`
  async function add(e) {
    e.preventDefault(); setBusy(true)
    const subject_id = subjectIn(p.title, subjects), out = await attempt('POST', '/goals', { kind: 'playlist', title: p.title, author: p.author ?? '', url, source_id: p.id, subject_id, items: p.videos.map(v => ({ title: v.title, seconds: v.seconds, ref: v.id })) })
    setBusy(false); if (out) onAdded({ id: out.id, kind: 'playlist', title: p.title, subject_id })
  }
  return html`<form class="new-thing" onSubmit=${add}><p><b>${p.title}</b> <span class="faint">${p.videos.length} videos, ${duration(p.videos.reduce((n, v) => n + v.seconds, 0))}</span></p>${p.already && html`<p class="faint">You already have it as “${p.already}”.</p>`}
    <div class="row"><button ref=${button} class="btn main" disabled=${busy}>Add this playlist</button></div></form>`
}

/** A book by its pages, or a playlist by its hours when its link can't be read. */
function New({ kind, name, url = '', subjects, onAdded }) {
  const [title, setTitle] = useState(name), [n, setN] = useState(null), [subject, setSubject] = useState(() => subjectIn(name, subjects)), [busy, setBusy] = useState(false), form = useRef(), unit = kind === 'book' ? 'pages' : 'hours'
  useEffect(() => { form.current.querySelector(name ? 'input[type=number]' : 'input').focus() }, [])
  async function add(e) {
    e.preventDefault(); setBusy(true)
    try { const { id } = await change('POST', '/goals', { kind, title, url, subject_id: subject, total: kind === 'book' ? n : n * 3600 }); onAdded({ id, kind, title, subject_id: subject }) } catch (e) { failed(e) } finally { setBusy(false) }
  }
  return html`<form class="new-thing" ref=${form} onSubmit=${add}><label class="field"><span class="label">${kind === 'book' ? 'New book' : 'New playlist'}</span><input required maxlength="300" value=${title} onInput=${e => setTitle(e.target.value)} /></label>
    <div class="row"><${Num} required min=${1} max=${20000} value=${n} onChange=${setN} suffix=${unit} aria-label=${unit} /><select aria-label="Subject" value=${subject ?? ''} onChange=${e => setSubject(Number(e.target.value) || null)}><option value="">No subject</option>${subjects.map(s => html`<option key=${s.id} value=${s.id}>${s.name}</option>`)}</select><button class="btn main" disabled=${busy}>Add this ${kind}</button></div></form>`
}

/** Which playlist or book: one you have, or a new one. */
function Source({ kind, onPick }) {
  const goals = (useData('/goals?status=active').data ?? []).filter(g => g.kind === kind && g.plan.remaining > 0), subjects = (useData('/subjects').data ?? []).filter(x => !x.archived), [making, setMaking] = useState(null)
  if (making?.url && !making.byHand) return html`<${Playlist} url=${making.url} subjects=${subjects} onAdded=${onPick} onByHand=${() => setMaking({ ...making, byHand: true })} />`
  if (making) return html`<${New} kind=${kind} name=${making.name ?? ''} url=${making.url} subjects=${subjects} onAdded=${onPick} />`
  const left = g => (kind === 'book' ? `${number(g.plan.remaining)} pages left` : `${duration(g.plan.remaining)} left`), book = kind === 'book'
  const rows = said => [...(said ? find(goals, said, g => ({ name: g.title, more: g.author })) : goals).slice(0, 7).map(g => ({ key: g.id, name: g.title, tag: left(g), take: () => onPick(g) })),
    ...(said ? [{ key: 'new', name: `Add “${said}” as a new ${kind}`, plain: true, take: () => setMaking({ name: said }) }] : [])]
  return html`<${Combo} label=${book ? 'Which book?' : 'Which playlist?'} placeholder=${book ? 'Choose one, or type the name of a new book' : 'Choose one, or paste the link of a new playlist'} rows=${rows} onTyped=${text => isLink(text) && setMaking({ url: text.trim() })} />`
}

const KINDS = [['playlist', 'Playlist', 'playlist'], ['review', 'Notes', 'note'], ['book', 'Book', 'book'], ['solve', 'PYQs', 'questions'], ['other', 'Other', 'hours']]
const ASKS = { playlist: QUESTION.playlist, book: 'Which topic does it cover?', review: 'Notes on which topic?', solve: QUESTION.questions, other: 'Which topic is it for?' }

/** `kind` and `topic_id` are given where they are known already: then only the book or the playlist is asked for. */
function Adding({ close, kind: asked = null, topic_id: about = null }) {
  const [kind, setKind] = useState(asked), [goal, setGoal] = useState(null), [other, setOther] = useState(null), day = useData('/today').data, sourced = kind === 'playlist' || kind === 'book'
  const choose = k => { setKind(k); setGoal(null); setOther(null) }, add = async (topic_id, from = goal) => { if (await pick(sourced ? 'study' : kind, { topic_id, goal_id: from?.id ?? null })) close() }
  // Something else for a topic: a lecture from anywhere is one all the same.
  const put = async kind => { if (await pick(kind, { topic_id: other })) close() }, topics = (useData('/subjects').data ?? []).flatMap(s => s.topics)
  const digit = e => { const k = !/^(INPUT|SELECT)$/.test(e.target.tagName) && KINDS[Number(e.key) - 1]; if (k) { e.preventDefault(); choose(k[0]) } }
  // Notes are offered as the scheduler has them in line: today's, then those of the next days.
  const inLine = [...(day?.scheduled.notes ?? []), ...(day?.topics.later ?? [])].map(t => [t.id, known(t).toLowerCase()])
  return html`<${Dialog} class="ask" title=${about == null ? 'Add task' : 'Which book?'} onClose=${close}><div class="adding-task" onKeyDown=${about == null ? digit : null}>
    ${about == null && html`<div class="kinds" role="radiogroup" aria-label="What kind of task">${KINDS.map(([k, name, icon], i) => html`<button key=${k} type="button" role="radio" aria-checked=${k === kind} autofocus=${i === 0} title=${`${name} (${i + 1})`} onClick=${() => choose(k)}><${Icon} name=${icon} size=${22} />${name}</button>`)}</div>`}
    ${sourced && !goal && html`<${Source} key=${kind} kind=${kind} onPick=${g => (about != null ? add(about, g) : setGoal(g))} />`}
    ${sourced && goal && html`<p class="chosen"><b>${goal.title}</b><button type="button" class="linkish" onClick=${() => setGoal(null)}>Change</button></p>`}
    ${other && html`<p class="chosen"><b>${topics.find(t => t.id === other)?.title}</b><button type="button" class="linkish" onClick=${() => setOther(null)}>Change</button></p>
      <p class="asks">Is it a lecture outside YouTube?</p><div class="row"><${Button} kind="main" autofocus onClick=${() => put('study')}>Yes, a lecture<//><${Button} onClick=${() => put('other')}>No, something else<//></div>
      <p class="hint">A lecture counts as the topic’s lecture time. Anything else only shows in the topic’s history.</p>`}
    ${kind && (!sourced || goal) && !other && html`<p class="asks">${ASKS[kind]}</p><${TopicSearch} key=${`${kind}${goal?.id}`} label=${ASKS[kind]} subject=${goal?.subject_id} last=${kind === 'solve' ? day?.last_solved : kind === 'other' ? day?.last_lecture : goal?.last_topic} first=${kind === 'review' && inLine.length ? inLine : null} onPick=${id => (kind === 'other' ? setOther(id) : add(id))} />`}</div><//>`
}
export const addTask = known => show(close => html`<${Adding} close=${close} ...${known} />`)
