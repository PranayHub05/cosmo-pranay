// Practice: a subject, a topic, its GATE questions, one at a time, with a clock that only counts up. The section at the left leads to mixed tests: mixed.js.
import { api, changed, classes, clock, device, go, html, number, percent, phone, s, shared, useData, useEffect, useRef, useState, whenOf } from './lib.js'
import { Button, Choice, Empty, Icon, Meter, attempt, failed, typing } from './ui.js'
import { Sign } from './signs.js'
import { Above, Body, LEVEL, choosing, kindOf, letterOf, nameOf, numberOf, reveal } from './question.js'
import { Framed } from './side.js'
import { Setup, Test } from './mixed.js'

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0)

/** How the list is sorted and what it shows. It stays while the app is open. */
const view = shared({ sort: 'new', show: 'all' })
const SORTS = [['new', 'Newest'], ['old', 'Oldest'], ['easy', 'Easiest'], ['hard', 'Hardest'], ['wrong', 'Incorrect', 'What you got wrong and haven’t solved since']]
const SHOWS = [['all', 'All'], ['open', 'Not tried']]
const byYear = (a, b) => b.year - a.year, byLevel = (a, b) => a.level - b.level || (a.marks ?? 1.5) - (b.marks ?? 1.5)
const ORDER = { new: byYear, old: (a, b) => byYear(b, a), easy: (a, b) => byLevel(a, b) || byYear(a, b), hard: (a, b) => byLevel(b, a) || byYear(a, b), wrong: (a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : byYear(a, b)) }
const arranged = (questions, { sort, show }) => questions.filter(q => (sort === 'wrong' ? q.state === 'failed' : show === 'all' || !q.state)).toSorted(ORDER[sort])
/** The questions you are going through, in the order they had when you began: one that is solved now doesn't slip out from under you. */
let run = { topic: null, ids: [] }
/** You came to a question some other way than through its list: these are the ones around it. */
const among = (topic, id, ids) => { if (run.topic !== topic || !run.ids.includes(id)) run = { topic, ids: ids.includes(id) ? ids : [id, ...ids] } }

/** Solved, failed and still to come, as one bar. */
function Bar({ total, solved, failed }) {
  const part = n => ({ style: `width:${n / total * 100}%` })
  return html`<span class="tally" role="img" aria-label=${`${solved} solved, ${failed} incorrect, of ${total}`}><i class="solved" ...${part(solved)}></i><i class="failed" ...${part(failed)}></i></span>`
}
/** The same as "205 / 92"; the bar beside it says it in words. */
const Tally = ({ solved, failed }) => html`<span class="tally-text" aria-hidden="true" title=${`${solved} solved, ${failed} incorrect`}>${solved + failed > 0 && html`<span class=${solved ? 'solved' : ''}>${number(solved)}</span>/<span class=${failed ? 'failed' : ''}>${number(failed)}</span>`}</span>`

/** A subject, with its sign, or a topic. */
function Row({ to, name, note, sign, ...of }) {
  return html`<li class="subject"><a class=${classes('subject-head practice', sign && 'signed')} href=${to}>${sign && html`<${Sign} subject=${sign} />`}<span class="subject-name"><b>${name}</b><small>${note}</small></span><${Tally} ...${of} /><${Bar} ...${of} /><${Icon} name="right" /></a></li>`
}

const Path = ({ children }) => html`<p class="path"><a href="#/practice">Practice</a>${children}</p>`

function Subjects({ data }) {
  const all = [...Map.groupBy(data.topics, t => t.subject_id).values()], total = of => list => sum(list, t => t[of])
  return html`<div class="head"><div><h1>Practice</h1><p>${number(data.size)} GATE questions, ${data.years.join(' to ')}.</p></div></div>
    <ul class="subjects">${all.map(list => html`<${Row} key=${list[0].subject_id} to=${`#/practice/${list[0].subject_id}`} sign=${list[0]} name=${list[0].subject} note=${`${number(total('total')(list))} questions`} total=${total('total')(list)} solved=${total('solved')(list)} failed=${total('failed')(list)} />`)}</ul>`
}

function Topics({ data, subject }) {
  const list = data.topics.filter(t => t.subject_id === subject)
  if (!list.length) return html`<${Empty} title="No questions here"><p><a href="#/practice">All subjects</a></p><//>`
  return html`<${Path} /><div class="subject-title"><${Sign} subject=${list[0]} size=${48} /><div><h1>${list[0].subject}</h1><p class="faint">${number(sum(list, t => t.total))} questions in ${list.length} topic${s(list.length)}</p></div></div>
    <ul class="subjects">${list.map(t => html`<${Row} key=${t.id} to=${`#/practice/${subject}/${t.id}`} name=${t.title} total=${t.total} solved=${t.solved} failed=${t.failed}
      note=${[`${number(t.total)} question${s(t.total)}`, t.tries > 0 && `${percent(t.correct / t.tries)} right`, t.day && `last ${whenOf(t.day, data.today)}`].filter(Boolean).join(' · ')} />`)}</ul>`
}

const STATES = { solved: ['check', 'Solved'], failed: ['close', 'Incorrect'] }
function List({ topic, subject }) {
  const { data, error } = useData(`/practice/topics/${topic}`), v = view.use()
  if (error) return html`<${Empty} title=${error.message}><p><a href="#/practice">All subjects</a></p><//>`
  if (!data) return null
  if (!data.questions.length) return html`<${Empty} title=${`No questions on ${data.title}`}><p>GATE has not asked about it so far. <a href=${`#/practice/${subject}`}>${data.subject}</a></p><//>`
  const list = arranged(data.questions, v), tried = data.questions.filter(q => q.state).length, wrong = v.sort === 'wrong', first = list.find(q => !q.state) ?? list.find(q => q.state === 'failed') ?? list[0], open = q => { run = { topic, ids: list.map(q => q.id) }; go(`/practice/${subject}/${topic}/${q.id}`) }
  return html`<${Path}> · <a href=${`#/practice/${subject}`}>${data.subject}</a><//>
    <div class="head"><div><h1>${data.title}</h1><p>${number(data.questions.length)} question${s(data.questions.length)}${tried ? `, ${number(tried)} tried` : ''}${wrong && list.length ? `, ${number(list.length)} incorrect` : ''}.</p></div>
      ${first && html`<${Button} kind="main big" icon="play" onClick=${() => open(first)}>${tried ? 'Go on' : 'Start'}<//>`}</div>
    <div class="row spread"><${Choice} label="Sort by" value=${v.sort} options=${SORTS} onChange=${sort => view.set({ ...v, sort })} />${!wrong && html`<${Choice} label="Show" value=${v.show} options=${SHOWS} onChange=${show => view.set({ ...v, show })} />`}</div>
    ${list.length ? html`<ol class=${classes('questions', wrong && 'wrong-ones')}>${list.map(q => html`<li key=${q.id}><a href=${`#/practice/${subject}/${topic}/${q.id}`} onClick=${e => { e.preventDefault(); open(q) }}>
        <span class=${classes('state', q.state)} title=${STATES[q.state]?.[1] ?? 'Not tried yet'}>${q.state && html`<${Icon} name=${STATES[q.state][0]} size=${15} />`}</span>
        <span class="which">${nameOf(q)}</span><span class="faint">${q.type === 'written' ? 'Written' : q.marks ? `${q.marks} mark${s(q.marks)}` : ''}</span><span class=${`level l${q.level}`}>${LEVEL[q.level]}</span>
        <span class="figure faint">${wrong ? q.back && `back ${whenOf(q.back, data.today)}` : q.seconds != null ? clock(q.seconds * 1000) : ''}</span></a></li>`)}</ol>` : html`<p class="faint">${wrong ? 'Nothing here is incorrect.' : 'You have tried them all.'}</p>`}`
}

// ---- one question

/** Seconds spent looking at it. A hidden page and a sleeping computer don't count. */
function useSeconds(running) {
  const [seconds, set] = useState(0), total = useRef(0)
  useEffect(() => {
    if (!running) return
    let last = performance.now()
    const tick = setInterval(() => { const now = performance.now(); if (!document.hidden) { total.current += Math.min(now - last, 2000); set(Math.round(total.current / 1000)) } last = now }, 250)
    return () => clearInterval(tick)
  }, [running])
  return seconds
}

/** `last` is what the button after the last question says. */
function Question({ q, onNext, onBack, onList, last = 'Back to the list' }) {
  const [said, say] = useState(''), [result, setResult] = useState(null), [busy, setBusy] = useState(false), seconds = useSeconds(!result), { type } = q, written = type === 'written'
  const ready = said.trim() !== '' && (type !== 'number' || Number.isFinite(numberOf(said)))
  const choose = l => { if (!result) say(choosing(q, said, l)) }
  async function check() {
    if (!ready || busy || result) return
    setBusy(true); const out = await attempt('POST', `/practice/questions/${q.id}`, { answer: said.trim(), seconds }); setBusy(false)
    if (out) setResult(out)
  }
  const keys = useRef(), on = onNext ?? onList
  keys.current = e => {
    const letter = letterOf(q, e.key)
    if (letter) choose(letter)
    else if (e.key === 'Enter' && !e.target.closest?.('a, button:not(.option)')) result ? on() : check()
    else if (e.key === 'ArrowRight') onNext?.()
    else if (e.key === 'ArrowLeft') onBack?.()
    else return
    e.preventDefault()
  }
  useEffect(() => { const f = e => { if (!typing(e) && !e.repeat) keys.current(e) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  const field = useRef()
  useEffect(() => { field.current?.focus() }, [])

  const rights = result && { correct: result.correct, letters: written ? [result.correct && 'Solved'] : result.answer.split(';') }
  const how = link => html`<a href=${link} target="_blank" rel="noreferrer" onClick=${e => e.currentTarget.blur()}>How it is solved</a>`
  return html`<article class="question">
    <div class="question-head"><p><b>${nameOf(q)}</b><span class="faint">${kindOf(q)}</span></p><span class=${`level l${q.level}`}>${LEVEL[q.level]}</span>
      <span class="stopwatch" role="timer" aria-label="Time on this question">${clock(seconds * 1000)}</span></div>
    <${Body} q=${q} said=${said} say=${type === 'number' ? say : choose} rights=${rights} enter=${() => (result ? on() : check())} field=${field} />
    <div class="question-foot">
      ${result ? html`<p class=${result.correct ? 'right' : 'wrong'} role="status"><${Icon} name=${result.correct ? 'check' : 'close'} /><span><b>${written ? said : result.correct ? 'Right' : 'Not right'}</b>${result.correct ? `, in ${clock(result.seconds * 1000)}.` : written ? '.' : `. The answer is ${reveal(type, result.answer)}.`}</span></p>${how(result.solution)}`
        : html`${written && how(q.solution)}${q.last && html`<p class="faint">${q.state === 'solved' ? 'Solved' : 'Incorrect'} last time, in ${clock(q.last.seconds * 1000)}.</p>`}`}
      <span class="row">${onBack && html`<${Button} kind="quiet" icon="left" title="The question before (←)" aria-label="The question before" onClick=${onBack} />`}
        ${result ? html`<${Button} kind="main big" onClick=${on}>${onNext ? 'Next question' : last}<//>` : html`${onNext && html`<${Button} kind="quiet" title="Leave it for now (→)" onClick=${onNext}>Skip<//>`}<${Button} kind="main big" disabled=${!ready || busy} onClick=${check}>${written ? 'Save' : 'Check'}<//>`}</span></div></article>`
}

/** A question as it was when it came up: an answer given now doesn't change it. */
function useQuestion(id) {
  const { data, error } = useData(id ? `/practice/questions/${id}` : null), q = useRef(null)
  if (data?.id === id && q.current?.id !== id) q.current = data
  return { q: q.current?.id === id ? q.current : null, error }
}

function Solve({ id, topic, subject }) {
  const { data: list } = useData(`/practice/topics/${topic}`), { q, error } = useQuestion(id)
  if (error) return html`<${Empty} title=${error.message}><p><a href=${`#/practice/${subject}/${topic}`}>Back to the list</a></p><//>`
  if (!list || !q) return null
  among(topic, id, arranged(list.questions, { ...view.get(), show: 'all' }).map(q => q.id))
  const at = run.ids.indexOf(id), to = n => run.ids[n] && (() => go(`/practice/${subject}/${topic}/${run.ids[n]}`))
  return html`<${Above} to=${`#/practice/${subject}/${topic}`} back="All questions"><${Path}> · <a href=${`#/practice/${subject}`}>${list.subject}</a> · <a href=${`#/practice/${subject}/${topic}`}>${list.title}</a> <span class="faint">· ${at + 1} of ${run.ids.length}</span><//><//>
    <${Question} key=${id} q=${q} onNext=${to(at + 1)} onBack=${to(at - 1)} onList=${() => go(`/practice/${subject}/${topic}`)} />`
}

/** Today's questions that come back, one after the other, whatever they are about. Which topic it is isn't said, as in the exam. */
function Again({ id }) {
  const { data, error } = useData('/practice/again'), { q, error: gone } = useQuestion(id), ids = data?.questions.map(x => x.id)
  useEffect(() => { if (!id && ids?.length) { run = { topic: 'again', ids }; location.replace(`#/practice/again/${ids[0]}`) } }, [id, ids?.join()])
  if (error || gone) return html`<${Empty} title=${(error ?? gone).message}><p><a href="#/">Back to today</a></p><//>`
  if (!id && ids && !ids.length) return html`<${Empty} title="Nothing to solve again today"><p>Every question you try comes back one day, the ones you got wrong soonest. <a href="#/">Back to today</a></p><//>`
  if (!ids || !q) return null
  among('again', id, ids)
  const at = run.ids.indexOf(id), to = n => run.ids[n] && (() => go(`/practice/again/${run.ids[n]}`))
  return html`<${Above} to="#/" back="Back to today"><${Path}> <span class="faint"> · To solve again · ${at + 1} of ${run.ids.length}</span><//><//><${Question} key=${id} q=${q} onNext=${to(at + 1)} onBack=${to(at - 1)} onList=${() => go('/')} last="Back to today" />`
}

/** The questions are GATE Overflow's, so Cosmo doesn't bring them along: it gets the books from them and cuts the questions out here. */
function Books() {
  const { data: b, reload } = useData('/practice/books'), busy = b?.step === 'getting' || b?.step === 'reading', was = useRef(false)
  useEffect(() => { if (busy) { was.current = true; const t = setInterval(reload, 500); return () => clearInterval(t) } if (was.current) { was.current = false; changed() } }, [busy])
  if (!b) return null
  const begin = own => api('POST', '/practice/books', { own }).then(reload, failed), mb = n => number(n / 1e6), files = b.choose && html` Have them already? <button type="button" class="linkish" onClick=${() => begin(true)}>Choose the files</button>`
  return html`<div class="head"><div><h1>Practice</h1><p>3,795 GATE questions from 1987 to 2026, by subject and topic.</p></div></div>
    <div class="card stack books">
      ${busy ? html`<p role="status"><b>${b.step === 'getting' ? 'Getting the books' : 'Cutting out the questions'}</b><span class="faint"> · ${b.step === 'getting' ? `${mb(b.done)} of ${mb(b.of)} MB` : b.questions ? `${number(b.questions)} so far` : 'going through the pages'}</span></p><${Meter} value=${b.done / b.of} label="How far it is" /><p class="faint">You can go on using Cosmo meanwhile.${phone ? ' Keep it open until this is done.' : ''}</p>`
        : html`<p>They come from <a href=${b.page} target="_blank" rel="noreferrer">GATE Overflow’s three free books</a>. Cosmo downloads them (${mb(b.size)} MB), cuts the questions out on your ${device}, and deletes the books again.</p>
          ${b.step === 'failed' && html`<p class="notice" role="alert">${b.error}</p>`}
          <div class="row"><${Button} kind="main big" onClick=${() => begin(false)}>${b.step === 'failed' ? 'Try again' : 'Get the questions'}<//></div>
          <p class="faint">It takes a few minutes, once.${files}${phone && b.choose ? ' You can also take questions.db from the Cosmo on your computer.' : ''}</p>`}</div>`
}

export function Practice({ at }) {
  const [first, second, third] = at, own = first === 'test' || first === 'again', [subject, topic, id] = own ? [] : at.map(Number), { data } = useData(own || id ? null : '/practice')
  if (first === 'again') return html`<${Again} id=${Number(second) || null} />`
  if (first === 'test' && second) return html`<${Test} key=${second} id=${Number(second)} at=${Number(third) || null} />`
  if (id) return html`<${Solve} subject=${subject} topic=${topic} id=${id} />`
  if (first === 'test') return html`<${Framed} here="test"><${Setup} /><//>`
  return html`<${Framed} here="pyqs">${topic ? html`<${List} key=${topic} subject=${subject} topic=${topic} />` : !data ? null : !data.size ? html`<${Books} />` : subject ? html`<${Topics} data=${data} subject=${subject} />` : html`<${Subjects} data=${data} />`}<//>`
}
