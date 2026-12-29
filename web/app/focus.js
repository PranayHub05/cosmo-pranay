// The running clock: one long countdown over your own forest, a short break, and how it went written down in between.
import { api, classes, clock, device, duration, html, inApp, lastWords, number, phone, render, timeOf, useData, useEffect, useRef, useState } from './lib.js'
import { Button, Icon, attempt, failed, typing } from './ui.js'
import { act, parked, timer } from './timer-client.js'
import { Strip, sort, writing } from './session.js'
import { PARTS, TopicButton, begin } from './topic.js'
import { end, toggle } from './player.js'

const patch = body => attempt('PATCH', '/settings', body)

/** Saves the block and asks how it went. */
async function stopFocus() {
  const out = await end('stop')
  if (out?.saved) writing.set({ session: await api('GET', `/sessions/${out.saved.id}`) })
}

/** "Galvin, pages 105–130, 317" */
export const pagesOf = m => `${m.title}, page${m.pages.length > 1 || m.pages[0][1] > m.pages[0][0] ? 's' : ''} ${m.pages.map(([a, b]) => (b > a ? `${a}–${b}` : a)).join(', ')}`

/** Where it comes from, with a way straight to it; for notes, the pages to explain to yourself. */
function Source({ part, goal, topic, here, again }) {
  const notes = topic?.link && html` · <a href=${topic.link} target="_blank" rel="noreferrer">Your notes</a>`, solve = part === 'solve' && html` · <a href=${topic?.questions ? `#/practice/${topic.subject_id}/${topic.id}` : !topic && again ? '#/practice/again' : '#/practice'}>Go to the questions</a>`
  if (part === 'review') { const read = (topic?.material ?? []).filter(m => m.pages.length).map(pagesOf); return html`<p class="faint">Notes${read.length ? ` and ${read.join('; ')}` : ''}${notes}</p>` }
  if (!goal) return html`<p class="faint">${PARTS[part]}${solve}${notes}</p>`
  const { kind, plan } = goal, far = kind === 'book' ? plan.nextAt && `from page ${plan.nextAt}` : kind === 'questions' ? `${number(plan.remaining)} left` : `${duration(plan.done)} of ${duration(goal.total)}`
  return html`<p class="faint"><a href=${`#/goal/${goal.id}`}>${goal.title}</a>${far && ` · ${far}`}${goal.url && !here && html` · <a href=${goal.url} target="_blank" rel="noreferrer">Open it</a>`}${solve}${notes}</p>`
}

const FULL = { on: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen() }

let small = null
/** A small window that stays on top of whatever you study in. The app has a window of its own for it, see desktop/main.mjs. */
async function popOut() {
  if (inApp && small && !small.closed) return small.focus()
  const w = small = inApp ? open('about:blank', 'cosmo-clock') : await documentPictureInPicture.requestWindow({ width: 300, height: 190 })
  for (const l of document.querySelectorAll('link[rel=stylesheet]')) w.document.head.append(Object.assign(l.cloneNode(), { href: l.href })) // a full address: the small window has none of its own
  const from = document.documentElement, to = w.document.documentElement
  to.dataset.theme = from.dataset.theme; to.className = from.className; to.style.cssText = from.style.cssText
  w.document.title = 'Cosmo'
  render(html`<${Mini} />`, w.document.body)
  w.addEventListener('pagehide', () => render(null, w.document.body))
}
function Mini() {
  const { state, left } = timer.use(), on = state?.phase === 'focus'
  if (!state) return html`<div class="mini"><p>Nothing is running.</p></div>`
  return html`<div class="mini"><p class="small">${on ? (state.pausedAt ? 'Paused' : 'Focus') : 'Break'}</p><p class="countdown">${left < 0 ? '+' : ''}${clock(Math.abs(left))}</p>
    ${on ? html`<div class="row"><${Button} icon=${state.pausedAt ? 'play' : 'pause'} onClick=${toggle}>${state.pausedAt ? 'Go on' : 'Pause'}<//><${Button} onClick=${() => act('distraction')}>Distracted${state.distractions.length ? ` ${state.distractions.length}` : ''}<//></div>` : html`<${Button} kind="main" onClick=${() => act('start')}>Start focus<//>`}</div>`
}

function Distraction({ onClose }) {
  const [note, say] = useState(''), setNote = x => { parked.note = x; say(x) }
  // Left before it was noted: it is noted then.
  useEffect(() => {
    const leave = () => { if (parked.note.trim()) lastWords('POST', '/timer', { action: 'distraction', note: parked.note, id: timer.get().state?.id }) }
    addEventListener('pagehide', leave)
    return () => { removeEventListener('pagehide', leave); const { note } = parked; parked.note = ''; if (note.trim()) act('distraction', { note }) }
  }, [])
  return html`<form class="joined" onSubmit=${e => { e.preventDefault(); if (!note.trim()) act('distraction', { note }); onClose() }}>
    <input autofocus maxlength="300" ref=${el => el?.focus()} placeholder="What was it? Park it here for later" value=${note} onInput=${e => setNote(e.target.value)} onKeyDown=${e => { if (e.key === 'Escape') { setNote(''); onClose() } }} aria-label="What distracted you" /><button class="btn">Note it</button></form>`
}

function Away({ state }) {
  const { from, to } = state.away
  return html`<div class="notice" role="alert"><p><b>Cosmo was closed, or the ${device} asleep, from ${timeOf(from)} to ${timeOf(to)}.</b> Were you studying?</p>
    <div class="row centre"><${Button} kind="main" onClick=${() => act('away', { studied: true })}>Yes, count it<//><${Button} onClick=${() => act('away', {})}>No, go on from now<//><${Button} onClick=${async () => { const out = await act('away', { stop: true }); if (out?.saved) writing.set({ session: await api('GET', `/sessions/${out.saved.id}`) }) }}>No, I stopped at ${timeOf(from)}<//></div></div>`
}

const NOISES = [['off', 'No noise'], ['brown', 'Brown noise'], ['pink', 'Pink noise'], ['white', 'White noise']]

function Running({ settings, state, left, elapsed, again }) {
  const [asking, setAsking] = useState(false), part = sort(state), goal = useData(state.goal_id ? `/goals/${state.goal_id}` : null).data, topic = useData(state.topic_id ? `/topics/${state.topic_id}` : null).data
  const paused = Boolean(state.pausedAt), over = left < 0
  const quiet = settings.noise === 'off', video = Boolean(state.video)
  const keys = useRef(); keys.current = { ' ': toggle, d: () => setAsking(true), f: FULL.on, n: () => patch({ noise: quiet ? 'brown' : 'off' }), '+': () => act('adjust', { minutes: 5 }), '=': () => act('adjust', { minutes: 5 }), '-': () => act('adjust', { minutes: -5 }) }
  useEffect(() => {
    const f = e => { if (typing(e) || e.repeat || (e.key === ' ' && e.target.closest?.('button, a, summary'))) return; const go = keys.current[e.key.toLowerCase()]; if (go) { e.preventDefault(); go() } }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [])
  return html`<div class=${classes('stack running-card', video && 'with-video')}>
    <div class="about">${part === 'review' ? html`<h1>${topic?.title ?? ' '}</h1>` : html`<${TopicButton} class="title" value=${state.topic_id} goal=${goal ?? (part === 'solve' ? { kind: 'questions' } : null)} none=${part === 'solve' ? 'Mixed questions' : 'Which topic?'} onChange=${id => act('set', { topic_id: id })} />`}
      <${Source} part=${part} goal=${state.goal_id && goal} topic=${topic} here=${video} again=${again} /></div>
    <p class=${classes('countdown', paused && 'paused')} role="timer" aria-label=${`${duration(Math.abs(left) / 1000)} ${over ? 'over' : 'left'}`}>${over ? '+' : ''}${clock(Math.abs(left))}</p>
    <span class="progress" aria-hidden="true"><i style=${`width:${Math.min(100, elapsed / state.length * 100)}%`}></i></span>
    <p class="said">${video && paused && !elapsed ? 'The clock runs while the video plays.' : paused ? html`Paused for ${clock(Date.now() - state.pausedAt)}` : over ? `${duration(state.length / 1000)} done. ${video && settings.atZero === 'break' ? 'The break comes when the video ends, or when you pause it.' : 'Go on as long as you like.'}` : `Until ${timeOf(Date.now() + left)}, then ${settings.atZero === 'break' ? `a ${settings.breakMinutes} minute break` : 'the clock runs on'}`}</p>
    ${state.away && html`<${Away} state=${state} />`}
    <div class="row centre acts"><${Button} kind="big main" icon=${paused ? 'play' : 'pause'} onClick=${toggle}>${paused ? 'Go on' : 'Pause'}<//>
      <${Button} kind="big" title="Saves this block and starts the break" onClick=${() => end('finish')}>Take the break<//>
      <${Button} kind="big quiet" title="Saves this block, without a break" onClick=${stopFocus}>Stop<//></div>
    <div class="row centre tools">
      <${Button} kind="quiet" title="Five minutes less (−)" onClick=${() => act('adjust', { minutes: -5 })}>−5 min<//><${Button} kind="quiet" title="Five minutes more (+)" onClick=${() => act('adjust', { minutes: 5 })}>+5 min<//>
      <${Button} kind="quiet" icon="bell" title="Something pulled you away (D)" onClick=${() => setAsking(true)}>Distracted${state.distractions.length > 0 && html` <span class="count">${state.distractions.length}</span>`}<//>
      <label class="row noise"><${Icon} name=${quiet ? 'mute' : 'sound'} /><select aria-label="Background noise (N)" title="Background noise (N)" value=${settings.noise} onChange=${e => patch({ noise: e.target.value })}>${NOISES.map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select></label>
      ${!phone && (inApp || 'documentPictureInPicture' in window) && html`<${Button} kind="quiet" icon="window" title="Keep a small clock on top of other windows" aria-label="Small clock on top" onClick=${() => popOut().catch(failed)} />`}
      ${!phone && html`<${Button} kind="quiet" icon="full" title="Full screen (F)" aria-label="Full screen" onClick=${FULL.on} />`}
    </div>
    ${asking && html`<${Distraction} onClose=${() => setAsking(false)} />`}
  </div>`
}

function Break({ state, left, each, next }) {
  const [written, setWritten] = useState(null), { data } = useData(state.session_id ? `/sessions/${state.session_id}` : null), over = left <= 0
  // Notes are done once they are rated: what comes next is the next pick then.
  const rated = state.kind === 'review' && data?.id === state.session_id && Boolean(data.topics[0]?.rating || data.topics[0]?.fresh), first = rated ? next[0] : null, others = next.filter(t => t !== first)
  const flush = useRef(null), start = async t => { if (!flush.current || await flush.current()) t ? begin(t) : act('start') } // what was filled in below is saved first
  return html`<div class="stack running-card on-break">
    <div class="row centre"><h1>${over ? 'The break is over' : state.long ? 'A longer break' : 'Break'}</h1><p class="countdown">${over ? '+' : ''}${clock(Math.abs(left))}</p></div>
    <p>${over ? 'Ready when you are.' : `Back at ${timeOf(Date.now() + left)}. Stand up, look far away, drink something.`}</p>
    <div class="row centre">${(!rated || first) && html`<${Button} kind="big main" icon="play" onClick=${() => start(first)}>${first ? `Start ${first.name}` : over ? 'Start the next block' : 'Skip the break'}<//>`}
      ${over ? null : html`<${Button} kind="big" title="Not done yet: the block goes on as if there had been no break" onClick=${() => act('back', { minutes: 10 })}>10 more minutes<//>`}
      <${Button} kind="big quiet" title="Ends the break: pick something else, or be done for now" onClick=${() => act('stop')}>Back to the list<//></div>
    ${others.length > 0 && html`<div class="row centre next"><span class="faint">Or start</span>${others.map(t => html`<button key=${t.id} type="button" class="offer" title="Start the clock on it" onClick=${() => start(t)}><b>${t.name}</b> <small>${t.label}</small></button>`)}</div>`}
    ${data && data.id === state.session_id && (written === data.id ? html`<p class="faint"><${Icon} name="check" size=${15} /> ${duration(data.focus_s)} written down. <button type="button" class="linkish" onClick=${() => setWritten(null)}>Change it</button></p>`
      : html`<${Strip} plain session=${data} each=${each} flush=${flush} onDone=${() => setWritten(data.id)} />`)}
  </div>`
}

/** Takes the place of today's list while a block or a break runs. */
export function Clock({ day, next }) {
  const { state, left, elapsed } = timer.use()
  return html`<table class="focus on"><tbody><tr><td>${state.phase === 'break' ? html`<${Break} state=${state} left=${left} each=${day.each} next=${next} />` : html`<${Running} settings=${day.settings} state=${state} left=${left} elapsed=${elapsed} again=${day.scheduled.again?.count > 0} />`}</td></tr></tbody></table>`
}
