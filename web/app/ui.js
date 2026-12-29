// The small pieces screens are made of.
import { change, classes, go, html, percent, shared, useEffect, useLayoutEffect, useRef, useState } from './lib.js'

const PATHS = {
  panel: 'M4 5h16v14H4zM9.5 5v14', shuffle: 'M4 7h3.5l9 10H20M4 17h3.5l2.4-2.7M14 9.8L16.5 7H20M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5',
  play: 'M7 4.5v15l12-7.5z', pause: 'M8 5v14M16 5v14', stop: 'M6 6h12v12H6z', check: 'M4.5 12.5l5 5 10-11', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18',
  playlist: 'M4 6h16M4 11h9M4 16h9M16.5 12.5v7l5-3.5z', book: 'M5 4.5h11a3 3 0 013 3v12H8a3 3 0 01-3-3zM5 16.5a3 3 0 013-3h11', questions: 'M4 6.5l1.5 1.5L8.5 5M4 13l1.5 1.5 3-3M4 19.5L5.5 21l3-3M12 7h8M12 13.5h8M12 20h8',
  hours: 'M12 21a8.5 8.5 0 100-17 8.5 8.5 0 000 17zM12 8v5l3.5 2', edit: 'M4 20l1-4L16.5 4.5l3 3L8 19z', trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13', link: 'M10 14l9-9M13 5h6v6M18 14v5H5V6h5',
  down: 'M6 9l6 6 6-6', right: 'M9 6l6 6-6 6', left: 'M15 6l-6 6 6 6', gear: 'M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', window: 'M4 5h16v14H4zM12 12h8v7h-8z', sound: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11', mute: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5', bell: 'M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15zM10 21h4',
  note: 'M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 9h7M8.5 12.5h4', more: 'M6 12h.01M12 12h.01M18 12h.01', archive: 'M4 5h16v4H4zM5.5 9v10.5h13V9M10 13h4',
}
export const Icon = ({ name, size = 18 }) => html`<svg class="icon" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true"><path d=${PATHS[name]} /></svg>`

export const Button = ({ icon, kind = '', children, busy, ...rest }) => html`<button type="button" class=${classes('btn', kind, icon && !children && 'only-icon')} disabled=${busy || rest.disabled} ...${rest}>${icon && html`<${Icon} name=${icon} />`}${children && html`<span>${children}</span>`}</button>`

// ---- dialogs, questions and short messages, drawn over whatever screen is open

const open = shared([]), notes = shared([])
let count = 0

/** Shows a dialog; `make(close)` returns what is in it. Resolves with whatever it was closed with. */
export function show(make) {
  return new Promise(resolve => {
    const id = ++count, close = value => { open.set(list => list.filter(d => d.id !== id)); resolve(value) }
    open.set(list => [...list, { id, make, close }])
  })
}

export const closeAll = () => { for (const d of open.get()) d.close() }
/** The phone's Back: first out of a dialog, then back a page, and from Today out of Cosmo. */
window.cosmoBack = () => {
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1); if (dialog) { dialog.dispatchEvent(new Event('cancel', { cancelable: true })); return 'done' }
  return /^#?\/?$/.test(location.hash) ? 'out' : 'back'
}
/** The phone's Back: first out of a dialog, then back a page, and from Today out of Cosmo. */
window.cosmoBack = () => {
  const dialog = [...document.querySelectorAll('dialog[open]')].at(-1); if (dialog) { dialog.dispatchEvent(new Event('cancel', { cancelable: true })); return 'done' }
  return /^#?\/?$/.test(location.hash) ? 'out' : 'back'
}
// A link in a dialog, or the browser's own Back, leads away from it.
addEventListener('hashchange', closeAll)

export function Dialog({ title, onClose, wide, children, foot, onSubmit, class: name }) {
  const ref = useRef(), untouched = useRef(null) // where the focus went by itself
  useEffect(() => { ref.current.showModal(); untouched.current = document.activeElement }, [])
  useEffect(() => { // some forms get their first field only once their data is there
    const first = ref.current.querySelector('[autofocus]')
    if (first && untouched.current && untouched.current === document.activeElement) { first.focus(); untouched.current = null }
  })
  const inside = html`<header><h2>${title}</h2><button type="button" class="btn quiet only-icon" aria-label="Close" onClick=${() => onClose()}><${Icon} name="close" /></button></header>
    <div class="dialog-body">${children}</div>${foot && html`<footer>${foot}</footer>`}`
  return html`<dialog ref=${ref} class=${classes(wide && 'wide', name)} aria-label=${title} onCancel=${e => { if (e.target === ref.current) { e.preventDefault(); onClose() } }}>
    ${onSubmit ? html`<form onSubmit=${e => { e.preventDefault(); onSubmit(e) }}>${inside}</form>` : html`<div class="form">${inside}</div>`}
  </dialog>`
}

/** Asks before doing something that can't be taken back. */
export const ask = (question, { yes = 'Yes', no = 'Cancel', text = '', danger = false } = {}) => show(close => html`<${Dialog} title=${question} onClose=${() => close(false)} onSubmit=${() => close(true)}
  foot=${html`<${Button} kind="quiet" onClick=${() => close(false)}>${no}<//><button class=${classes('btn', danger ? 'danger' : 'main')} autofocus>${yes}</button>`}>${text && html`<p>${text}</p>`}<//>`).then(Boolean)

/** A line at the bottom of the screen that goes away by itself. */
export function toast(text, { undo, bad } = {}) {
  const id = ++count, drop = () => notes.set(list => list.filter(n => n.id !== id))
  notes.set(list => [...list.slice(-2), { id, text, undo, bad, drop }])
  setTimeout(drop, bad ? 9000 : undo ? 8000 : 4500)
}
export const failed = e => toast(e.message, { bad: true })

/** Runs a change and says so if it didn't work. Resolves to its answer, or null. */
export async function attempt(method, path, body, done) {
  try { const out = await change(method, path, body); if (done) toast(done); return out } catch (e) { failed(e); return null }
}

export function Overlays() {
  const dialogs = open.use()
  useLayoutEffect(() => {
    const page = document.documentElement
    if (!dialogs.length) page.classList.remove('held', 'barred')
    else if (!page.classList.contains('held')) page.classList.add('held', ...(page.scrollHeight > page.clientHeight ? ['barred'] : []))
  }, [dialogs.length])
  return html`${dialogs.map(d => html`<${Box} key=${d.id} d=${d} />`)}
    <div id="toasts" role="status" popover="manual" ref=${useOnTop(notes.use().length + open.get().length)}>${notes.get().map(n => html`<div key=${n.id} class=${classes('toast', n.bad && 'bad')}><span>${n.text}</span>${n.undo && html`<button type="button" onClick=${() => { n.drop(); n.undo() }}>Undo</button>`}</div>`)}</div>`
}
const Box = ({ d }) => d.make(d.close)
/** A popover opened after a dialog lies above it; an ordinary element would be hidden behind. */
function useOnTop(changes) {
  const ref = useRef()
  useEffect(() => { const el = ref.current; if (el.matches(':popover-open')) el.hidePopover(); if (notes.get().length) el.showPopover() }, [changes])
  return ref
}

// ---- fields

export const Field = ({ label, hint, children, class: name }) => html`<label class=${classes('field', name)}><span class="label">${label}</span>${children}${hint && html`<span class="hint">${hint}</span>`}</label>`

/** One of a few, all in view. */
export const Choice = ({ value, options, onChange, label, class: name }) => html`<div class=${classes('choice', name)} role="radiogroup" aria-label=${label}>
  ${options.map(([v, text, tip]) => html`<button key=${v} type="button" role="radio" aria-checked=${v === value} title=${tip} onClick=${() => onChange(v)}>${text}</button>`)}</div>`

export const Switch = ({ value, onChange, children, disabled }) => html`<label class=${classes('switch', disabled && 'off')}><input type="checkbox" role="switch" checked=${value} disabled=${disabled} onChange=${e => onChange(e.target.checked)} /><i></i><span>${children}</span></label>`

export function Num({ value, onChange, min = 0, max, step = 1, suffix, width = 5, autofocus, ...rest }) {
  const ref = useRef()
  useEffect(() => { if (autofocus) ref.current.focus() }, []) // the browser's own autofocus works only once a page
  return html`<span class="num"><input ref=${ref} type="number" inputmode="decimal" style=${`width:${width + 2.5}ch`} value=${value ?? ''} min=${min} max=${max} step=${step} onInput=${e => onChange(e.target.value === '' ? null : Number(e.target.value))} ...${rest} />${suffix && html`<span>${suffix}</span>`}</span>`
}

/** Hours and minutes for a number of seconds. */
export function Time({ value, onChange, ...rest }) {
  const m = Math.round((value ?? 0) / 60), put = (h, min) => onChange(Math.max(0, (h ?? 0) * 60 + (min ?? 0)) * 60)
  return html`<span class="time"><${Num} value=${Math.floor(m / 60)} max="999" width=${3} suffix="h" aria-label="Hours" onChange=${h => put(h, m % 60)} ...${rest} /><${Num} value=${m % 60} max="59" width=${2} suffix="min" aria-label="Minutes" onChange=${min => put(Math.floor(m / 60), min)} /></span>`
}

export const Meter = ({ value, label, tone }) => html`<span class=${classes('meter', tone)} role="img" aria-label=${label}><i style=${`width:${Math.max(0, Math.min(1, value || 0)) * 100}%`}></i></span>`

export const Empty = ({ title, children }) => html`<div class="empty"><h2>${title}</h2>${children}</div>`

/** Holds a form's values. `set('name')` makes a handler for a field; `put` changes several at once. */
export function useForm(start) {
  const [v, put] = useState(start)
  const merge = more => put(old => ({ ...old, ...(typeof more === 'function' ? more(old) : more) }))
  return [v, name => x => merge({ [name]: x?.target ? x.target.value : x }), merge]
}

/** True when keys belong to a field being typed in, not to shortcuts. */
export const typing = e => e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable || document.querySelector('dialog[open]') !== null

// ---- memory: always a colour and a word or a height, never a colour alone

const STATUS = { new: 'No notes', learning: 'First review', fresh: 'Fresh', soon: 'Fading', due: 'Due', slipping: 'Slipping' }
export const Status = ({ topic }) => html`<span class=${`status ${topic.status}`}>${topic.paused ? 'Paused' : STATUS[topic.status]}</span>`
/** How well the notes of a topic are known: in words while that isn't a matter of percent. */
export const known = t => (t.status === 'learning' ? (!t.unseen ? 'Forgotten' : t.lastDay ? 'New notes' : STATUS.learning) : t.recall != null ? percent(t.recall) : STATUS[t.status])

/** Every topic as a bar: as tall as it is remembered, in its colour. */
export function Skyline({ topics }) {
  const counts = Object.keys(STATUS).map(k => [k, topics.filter(t => t.status === k).length]).filter(x => x[1])
  return html`<span class="skyline" role="img" aria-label=${counts.map(([k, n]) => `${n} ${STATUS[k].toLowerCase()}`).join(', ')}>
    ${topics.map(t => html`<i key=${t.id} class=${t.status} title=${`${t.title}: ${t.status === 'new' ? 'not started' : `${Math.round(t.recall * 100)}% likely remembered`}`} style=${`height:${t.status === 'new' ? 3 : Math.max(1, Math.round(((t.recall - 0.4) / 0.6) * 8)) * 3}px`}></i>`)}</span>`
}
