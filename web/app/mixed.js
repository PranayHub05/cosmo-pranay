// A mixed test: tick subjects, set how many questions and how long, and answer them against the clock. The questions, your answers and the time are kept by
// Cosmo's program (server/mixed.mjs), so a test survives a closed window, and what is right gets here only when it is over.
import { api, changed, classes, clock, duration, go, html, number, s, useData, useEffect, useRef, useState, whenOf } from './lib.js'
import { Button, Empty, Field, Icon, Num, ask, attempt, closeAll, failed, toast, typing } from './ui.js'
import { settle } from './player.js'
import { sort } from './session.js'
import { PARTS } from './topic.js'
import { Sign } from './signs.js'
import { Above, Body, LEVEL, choosing, kindOf, letterOf, nameOf, reveal } from './question.js'
import { Framed } from './side.js'

/** The exam: 65 questions in three hours. */
const EXAM = { count: 65, minutes: 180 }

// ---- choosing

export function Setup() {
  const { data } = useData('/practice/tests'), [mine, set] = useState(null), [busy, setBusy] = useState(false)
  if (!data) return null
  const head = html`<div class="head"><div><h1>Mixed test</h1><p>${data.last ? html`<a href=${`#/practice/test/${data.last.id}`}>${data.last.right} of ${data.last.count} right</a> in the last one, ${whenOf(data.last.day, data.today)}.` : 'Questions from several subjects, against the clock.'}</p></div></div>`
  if (!data.subjects.length) return html`${head}<${Empty} title="There are no questions yet"><p>Get them first, under <a href="#/practice">PYQs</a>.</p><//>`
  if (data.running) return html`${head}<div class="notice"><p>A test is running.</p><div class="row"><${Button} kind="main big" icon="play" onClick=${() => go(`/practice/test/${data.running}`)}>Go on with it<//></div></div>`
  const v = mine ?? data.chosen, put = more => set({ ...v, ...more }), ticked = new Set(v.subjects), all = ticked.size === data.subjects.length, there = data.subjects.filter(x => ticked.has(x.id)).reduce((n, x) => n + x.total, 0)
  const flip = id => put({ subjects: data.subjects.map(x => x.id).filter(x => ticked.has(x) !== (x === id)) }), ready = ticked.size > 0 && v.count >= 1 && v.minutes >= 1
  const start = async e => { e.preventDefault(); if (!ready || busy) return; setBusy(true); await settle(); const out = await attempt('POST', '/practice/tests', { subjects: v.subjects, count: v.count, minutes: v.minutes }); setBusy(false); if (!out) return; if (out.saved) toast(`${out.saved.kind === 'book' ? 'Book' : PARTS[sort(out.saved)]} stopped, and ${duration(out.saved.focus_s)} saved. Go on with it after the test.`); go(`/practice/test/${out.id}`) }
  return html`${head}<form class="setup" onSubmit=${start}>
    <fieldset class="choose" aria-label="Subjects">
      <label class="all"><input type="checkbox" checked=${all} ref=${el => { if (el) el.indeterminate = ticked.size > 0 && !all }} onChange=${() => put({ subjects: all ? [] : data.subjects.map(x => x.id) })} /><b>All subjects</b></label>
      ${data.subjects.map(x => html`<label key=${x.id}><input type="checkbox" checked=${ticked.has(x.id)} onChange=${() => flip(x.id)} /><${Sign} subject=${x} size=${26} /><span>${x.name}</span><span class="faint">${number(x.total)}</span></label>`)}</fieldset>
    <div class="amounts"><${Field} label="Questions"><${Num} value=${v.count} min=${1} max=${100} width=${3} onChange=${count => put({ count })} /><//><${Field} label="Time"><${Num} value=${v.minutes} min=${1} max=${300} width=${3} suffix="min" onChange=${minutes => put({ minutes })} /><//></div>
    <p class="faint">${!ticked.size ? 'Tick at least one subject.' : v.count > there ? `There are only ${number(there)} questions on that.` : v.count >= 1 ? `The exam gives ${duration(Math.max(1, Math.round(v.count * EXAM.minutes / EXAM.count)) * 60)} for ${v.count} question${s(v.count)}.` : 'How many questions?'}</p>
    <div class="row"><button class="btn main big" disabled=${!ready || busy}><${Icon} name="play" /><span>Start the test</span></button></div></form>`
}

// ---- answering

/** The question you were on, for when you come back to it from another page. */
let place = { test: null, i: 0 }

/** One question at a time. What you say is saved at once, and the time you spend on each of them with it. */
function Running({ t, onOver }) {
  const qs = t.questions, [i, setI] = useState(() => (place.test === t.id ? place.i : Math.max(0, qs.findIndex(q => !q.said)))), [said, setSaid] = useState(() => qs.map(q => q.said ?? '')), [left, setLeft] = useState(t.ends - t.now), [lost, setLost] = useState(false)
  const until = useRef(Date.now() + t.ends - t.now), soon = useRef(), spent = useRef(qs.map(q => (q.seconds ?? 0) * 1000)), unsaved = useRef(new Set()), over = useRef(false), now = useRef({}); now.current = { i, said }; place = { test: t.id, i }
  const what = k => ({ position: qs[k].position, answer: now.current.said[k], seconds: Math.round(spent.current[k] / 1000) })
  const send = async k => {
    unsaved.current.add(k)
    try { await api('POST', `/practice/tests/${t.id}`, what(k)); unsaved.current.delete(k); if (!unsaved.current.size) setLost(false) } catch (e) { if (e.status) unsaved.current.delete(k); else setLost(true) } // Cosmo is starting again: it is tried once more below
  }
  const save = () => Promise.all([...new Set([now.current.i, ...unsaved.current])].map(send))
  async function end() {
    if (over.current) return
    over.current = true; closeAll()
    for (;; await new Promise(r => setTimeout(r, 1500))) { // until Cosmo is there and has all you said
      await save(); if (unsaved.current.size && Date.now() < until.current) continue
      try { onOver(await api('POST', `/practice/tests/${t.id}/end`, {})); return changed() } catch (e) { if (e.status) { failed(e); return onOver(null) } }
    }
  }
  useEffect(() => {
    let last = performance.now(), n = 0
    const tick = setInterval(() => {
      const at = performance.now(); if (!document.hidden) spent.current[now.current.i] += Math.min(at - last, 2000); last = at; setLeft(Math.round((until.current - Date.now()) / 1000) * 1000)
      if (Date.now() >= until.current) end(); else if (++n % 12 === 0 && unsaved.current.size) save()
    }, 250)
    // The window closes. A beacon still arrives when the page is gone.
    const leave = () => { if (!over.current) for (const k of new Set([now.current.i, ...unsaved.current])) navigator.sendBeacon(`/api/practice/tests/${t.id}`, new Blob([JSON.stringify(what(k))], { type: 'application/json' })) }
    addEventListener('pagehide', leave)
    return () => { clearInterval(tick); removeEventListener('pagehide', leave); if (!over.current) save() }
  }, [])
  const q = qs[i], to = k => { if (k >= 0 && k < qs.length) { send(i); setI(k); scrollTo(0, 0) } }, open = said.filter(x => !x.trim()).length
  const say = x => { const next = said.with(i, x); setSaid(next); now.current.said = next; clearTimeout(soon.current); if (q.type === 'number') soon.current = setTimeout(send, 400, i); else send(i) }
  const hand = async () => { const left = until.current - Date.now(); if (await ask('Hand in the test?', { yes: 'Hand in', no: 'Go on', text: open ? `${open} question${open === 1 ? ' has' : 's have'} no answer yet.` : `There ${left < 90_000 ? 'is a minute' : `are ${duration(left / 1000)}`} left.` })) end() }
  const cancel = async () => {
    const given = qs.length - open
    if (!await ask('Cancel the test?', { yes: 'Cancel the test', no: 'Go on', danger: true, text: `Nothing of it is kept${given ? `: not your ${given === 1 ? 'answer' : `${given} answers`}, and not the time` : ''}.` }) || over.current) return
    over.current = true; clearTimeout(soon.current)
    if (await attempt('DELETE', `/practice/tests/${t.id}`, null, 'The test is cancelled.')) onOver(null); else over.current = false
  }
  const keys = useRef(); keys.current = e => {
    const letter = q.gone ? null : letterOf(q, e.key)
    if (letter) say(choosing(q, said[i], letter, true)); else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !e.target.closest?.('a, button:not(.option)'))) to(i + 1); else if (e.key === 'ArrowLeft') to(i - 1); else return
    e.preventDefault()
  }
  useEffect(() => { const f = e => { if (!typing(e) && !e.repeat && !document.querySelector('dialog[open]')) keys.current(e) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  const field = useRef(); useEffect(() => { field.current?.focus() }, [i])
  return html`<article class="question"><div class="question-head"><p><b>Question ${i + 1}</b><span class="faint"> of ${qs.length}${kindOf(q)}</span></p>
      <span class="stopwatch" role="timer" aria-label="Time left">${clock(Math.max(0, left))}</span><span class="row"><${Button} kind="quiet" onClick=${cancel}>Cancel test<//><${Button} onClick=${hand}>Hand in<//></span></div>
    ${q.gone ? html`<p class="faint">This question is not in your books any more.</p>` : html`<${Body} key=${q.id} q=${q} said=${said[i]} say=${q.type === 'number' ? say : l => say(choosing(q, said[i], l, true))} field=${field} enter=${() => to(i + 1)} />`}
    <div class="test-foot"><${Button} icon="left" title="The question before (←)" aria-label="The question before" disabled=${i === 0} onClick=${() => to(i - 1)} />
      <ol class="numbers" aria-label="All questions">${qs.map((x, k) => html`<li key=${k}><button type="button" class=${classes(said[k].trim() && 'given')} aria-current=${k === i ? 'step' : null} aria-label=${`Question ${k + 1}, ${said[k].trim() ? 'answered' : 'no answer yet'}`} onClick=${() => to(k)}>${k + 1}</button></li>`)}</ol>
      ${i + 1 < qs.length ? html`<${Button} kind="main big" onClick=${() => to(i + 1)}>Next<//>` : html`<${Button} kind="main big" onClick=${hand}>Hand in<//>`}</div>
    ${lost && html`<p class="faint" role="status">Your last answer is not saved yet. Cosmo tries again.</p>`}</article>`
}

// ---- looking back

const STATES = { solved: ['check', 'Right'], failed: ['close', 'Not right'], open: [null, 'Not answered'] }
function Result({ t }) {
  return html`<div class="head"><div><h1>${t.right} of ${t.count} right</h1><p>It took ${duration(t.took)} of ${duration(t.minutes * 60)}.${t.answered < t.count && ` ${t.count - t.answered} not answered.`}</p></div><${Button} icon="shuffle" onClick=${() => go('/practice/test')}>Another test<//></div>
    <ol class="questions tested">${t.questions.map(q => (q.gone ? null : html`<li key=${q.position}><a href=${`#/practice/test/${t.id}/${q.position}`}><span class=${classes('state', q.state)} title=${STATES[q.state][1]}>${STATES[q.state][0] && html`<${Icon} name=${STATES[q.state][0]} size=${15} />`}</span>
      <span class="which">${q.topic}<small>${nameOf(q)}</small></span><span class=${`level l${q.level}`}>${LEVEL[q.level]}</span><span class="figure faint">${q.seconds ? clock(q.seconds * 1000) : ''}</span></a></li>`))}</ol>`
}

/** One question of a test that is over: what you said, what is right, and how it is solved. */
function Look({ t, at }) {
  const list = t.questions.filter(q => !q.gone), i = list.findIndex(q => q.position === at), q = list[i], to = k => list[k] && (() => go(`/practice/test/${t.id}/${list[k].position}`)), back = to(i - 1), next = to(i + 1), home = () => go(`/practice/test/${t.id}`)
  const keys = useRef(); keys.current = e => { if (e.key === 'ArrowRight') next?.(); else if (e.key === 'ArrowLeft') back?.(); else if (e.key === 'Enter' && !e.target.closest?.('a, button')) (next ?? home)(); else return; e.preventDefault() }
  useEffect(() => { const f = e => { if (!e.repeat) keys.current(e) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  if (!q) return html`<${Empty} title="That question is not in the test"><p><a href=${`#/practice/test/${t.id}`}>Back to the test</a></p><//>`
  const right = q.state === 'solved'
  return html`<${Above} to=${`#/practice/test/${t.id}`} back="Back to the test"><p class="path"><a href="#/practice/test">Mixed test</a> · <a href=${`#/practice/test/${t.id}`}>${t.right} of ${t.count} right</a> <span class="faint">· ${i + 1} of ${list.length}</span></p><//>
    <article class="question"><div class="question-head"><p><b>${nameOf(q)}</b><span class="faint">${kindOf(q)} · ${q.topic}</span></p><span class=${`level l${q.level}`}>${LEVEL[q.level]}</span><span class="stopwatch" aria-label="Your time">${clock(q.seconds * 1000)}</span></div>
      <${Body} key=${q.id} q=${q} said=${q.said} rights=${{ correct: right, letters: q.answer.split(';') }} />
      <div class="question-foot"><p class=${right ? 'right' : q.said ? 'wrong' : 'faint'}>${STATES[q.state][0] && html`<${Icon} name=${STATES[q.state][0]} />`}<span><b>${STATES[q.state][1]}</b>${right ? '.' : `. The answer is ${reveal(q.type, q.answer)}.`}</span></p><a href=${q.solution} target="_blank" rel="noreferrer">How it is solved</a>
        <span class="row">${back && html`<${Button} kind="quiet" icon="left" title="The question before (←)" aria-label="The question before" onClick=${back} />`}<${Button} kind="main big" onClick=${next ?? home}>${next ? 'Next' : 'Back to the test'}<//></span></div></article>`
}

export function Test({ id, at }) {
  const [t, set] = useState(null), [error, setError] = useState(null)
  useEffect(() => { const get = () => api('GET', `/practice/tests/${id}`).then(set, e => (e.status ? setError(e) : setTimeout(get, 1500))); get() }, [])
  if (error) return html`<${Framed} here="test"><${Empty} title=${error.message}><p><a href="#/practice/test">Begin another</a></p><//><//>`
  if (!t) return null
  if (!t.over) return html`<${Running} t=${t} onOver=${out => (out ? (set(out), scrollTo(0, 0)) : location.replace('#/practice/test'))} />`
  return at ? html`<${Look} t=${t} at=${at} />` : html`<${Framed} here="test"><${Result} t=${t} /><//>`
}
