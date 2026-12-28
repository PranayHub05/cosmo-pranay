// Practice: a subject, a topic, its GATE questions, one at a time, with a clock that only counts up.
import { api, changed, classes, clock, go, html, number, percent, s, shared, useData, useEffect, useRef, useState, whenOf } from './lib.js'
import { Button, Choice, Empty, Icon, Meter, attempt, failed, typing } from './ui.js'
import { Sign } from './signs.js'

const LEVEL = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }
/** "GATE CSE 2021 Set 1, Q 52" */
const nameOf = q => `${q.exam} ${q.year}${q.paper ? ` ${q.paper}` : ''}${q.number ? `, Q ${q.number}` : ''}`
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0)

/** How the list is sorted and what it shows. It stays while the app is open. */
const view = shared({ sort: 'new', show: 'all' })
const SORTS = [['new', 'Newest'], ['old', 'Oldest'], ['easy', 'Easiest'], ['hard', 'Hardest']]
const SHOWS = [['all', 'All'], ['open', 'Not tried'], ['failed', 'Failed']]
const byYear = (a, b) => b.year - a.year, byLevel = (a, b) => a.level - b.level || (a.marks ?? 1.5) - (b.marks ?? 1.5)
const ORDER = { new: byYear, old: (a, b) => byYear(b, a), easy: (a, b) => byLevel(a, b) || byYear(a, b), hard: (a, b) => byLevel(b, a) || byYear(a, b) }
const arranged = (questions, { sort, show }) => questions.filter(q => show === 'all' || (show === 'open' ? !q.state : q.state === 'failed')).toSorted(ORDER[sort])
/** The questions you are going through, in the order they had when you began: one that is solved now doesn't slip out from under you. */
let run = { topic: null, ids: [] }

/** Solved, failed and still to come, as one bar. */
function Bar({ total, solved, failed }) {
  const part = n => ({ style: `width:${n / total * 100}%` })
  return html`<span class="tally" role="img" aria-label=${`${solved} solved, ${failed} failed, of ${total}`}><i class="solved" ...${part(solved)}></i><i class="failed" ...${part(failed)}></i></span>`
}
/** The same as "205 / 92"; the bar beside it says it in words. */
const Tally = ({ solved, failed }) => html`<span class="tally-text" aria-hidden="true" title=${`${solved} solved, ${failed} failed`}>${solved + failed > 0 && html`<span class=${solved ? 'solved' : ''}>${number(solved)}</span>/<span class=${failed ? 'failed' : ''}>${number(failed)}</span>`}</span>`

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

const STATES = { solved: ['check', 'Solved'], failed: ['close', 'Failed'] }
function List({ topic, subject }) {
  const { data, error } = useData(`/practice/topics/${topic}`), v = view.use()
  if (error) return html`<${Empty} title=${error.message}><p><a href="#/practice">All subjects</a></p><//>`
  if (!data) return null
  if (!data.questions.length) return html`<${Empty} title=${`No questions on ${data.title}`}><p>GATE has not asked about it so far. <a href=${`#/practice/${subject}`}>${data.subject}</a></p><//>`
  const list = arranged(data.questions, v), tried = data.questions.filter(q => q.state).length, first = list.find(q => !q.state) ?? list.find(q => q.state === 'failed') ?? list[0], open = q => { run = { topic, ids: list.map(q => q.id) }; go(`/practice/${subject}/${topic}/${q.id}`) }
  return html`<${Path}> · <a href=${`#/practice/${subject}`}>${data.subject}</a><//>
    <div class="head"><div><h1>${data.title}</h1><p>${number(data.questions.length)} question${s(data.questions.length)}${tried ? `, ${number(tried)} tried` : ''}.</p></div>
      ${first && html`<${Button} kind="main big" icon="play" onClick=${() => open(first)}>${tried ? 'Go on' : 'Start'}<//>`}</div>
    <div class="row spread"><${Choice} label="Sort by" value=${v.sort} options=${SORTS} onChange=${sort => view.set({ ...v, sort })} /><${Choice} label="Show" value=${v.show} options=${SHOWS} onChange=${show => view.set({ ...v, show })} /></div>
    ${list.length ? html`<ol class="questions">${list.map(q => html`<li key=${q.id}><a href=${`#/practice/${subject}/${topic}/${q.id}`} onClick=${e => { e.preventDefault(); open(q) }}>
        <span class=${classes('state', q.state)} title=${STATES[q.state]?.[1] ?? 'Not tried yet'}>${q.state && html`<${Icon} name=${STATES[q.state][0]} size=${15} />`}</span>
        <span class="which">${nameOf(q)}</span><span class="faint">${q.type === 'written' ? 'Written' : q.marks ? `${q.marks} mark${s(q.marks)}` : ''}</span><span class=${`level l${q.level}`}>${LEVEL[q.level]}</span>
        <span class="figure faint">${q.seconds != null ? clock(q.seconds * 1000) : ''}</span></a></li>`)}</ol>` : html`<p class="faint">${v.show === 'failed' ? 'None of them failed.' : 'You have tried them all.'}</p>`}`
}

// ---- one question

/** Seconds spent looking at it. A hidden page and a sleeping computer don't count. */
function useSeconds(running) {
  const [ms, set] = useState(0), total = useRef(0)
  useEffect(() => {
    if (!running) return
    let last = performance.now()
    const tick = setInterval(() => { const now = performance.now(); if (!document.hidden) { total.current += Math.min(now - last, 2000); set(total.current) } last = now }, 250)
    return () => clearInterval(tick)
  }, [running])
  return ms
}

/** The pictures have 2.5 pixels to a point of print. So wide, the book's small print is as large as the rest of the page. */
const SCALE = 0.68
const Printed = ({ id, part, size, alt = '' }) => html`<img class=${classes('printed', part.length > 1 || part === 'q' ? 'stem' : '')} src=${`/pyq/${id}-${part}.png`} width=${Math.round(size.width * SCALE)} height=${Math.round(size.height * SCALE)} alt=${alt} draggable=${false} />`

const spoken = { one: '', many: 'one or more are right', number: 'type a number', truth: 'true or false', written: 'mark it yourself' }
/** What there is to choose from when it isn't printed. */
const CHOICES = { truth: ['True', 'False'], written: ['Solved', 'Failed'] }
const reveal = (type, answer) => (type === 'number' ? answer.split(';').map(r => { const [a, b = a] = r.split(':'); return Number(a) === Number(b) ? a : `${a} to ${b}` }).join(' or ') : answer.split(';').join(', '))

function Question({ q, onNext, onBack, onList }) {
  const [said, say] = useState(''), [result, setResult] = useState(null), [busy, setBusy] = useState(false), ms = useSeconds(!result), { type, pictures } = q, written = type === 'written'
  const letters = CHOICES[type] ?? [...q.options], chosen = said ? said.split(';') : [], ready = said.trim() !== '' && (type !== 'number' || Number.isFinite(Number(said)))
  const choose = l => { if (!result) say(type === 'many' ? (chosen.includes(l) ? chosen.filter(x => x !== l) : [...chosen, l]).sort().join(';') : l) }
  async function check() {
    if (!ready || busy || result) return
    setBusy(true); const out = await attempt('POST', `/practice/questions/${q.id}`, { answer: said.trim(), seconds: Math.round(ms / 1000) }); setBusy(false)
    if (out) setResult(out)
  }
  const keys = useRef(), on = onNext ?? onList
  keys.current = e => {
    const at = 'abcde'.indexOf(e.key.toLowerCase()), n = at >= 0 ? at : Number(e.key) - 1
    if (letters[n] && e.key !== ' ') choose(letters[n])
    else if (e.key === 'Enter' && !e.target.closest?.('a, button:not(.option)')) result ? on() : check()
    else if (e.key === 'ArrowRight') onNext?.()
    else if (e.key === 'ArrowLeft') onBack?.()
    else return
    e.preventDefault()
  }
  useEffect(() => { const f = e => { if (!typing(e) && !e.repeat) keys.current(e) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  const field = useRef()
  useEffect(() => { field.current?.focus() }, [])

  const rights = written ? [result?.correct && 'Solved'] : result?.answer.split(';') ?? [], mark = l => classes('option', chosen.includes(l) && 'on', result && (rights.includes(l) ? 'right' : chosen.includes(l) && 'wrong'))
  const how = link => html`<a href=${link} target="_blank" rel="noreferrer" onClick=${e => e.currentTarget.blur()}>How it is solved</a>`
  return html`<article class="question">
    <div class="question-head"><p><b>${nameOf(q)}</b><span class="faint">${[q.marks && `${q.marks} mark${s(q.marks)}`, spoken[type]].filter(Boolean).map(x => ` · ${x}`).join('')}</span></p><span class=${`level l${q.level}`}>${LEVEL[q.level]}</span>
      <span class="stopwatch" role="timer" aria-label="Time on this question">${clock(ms)}</span></div>
    ${pictures.whole ? html`<${Printed} id=${q.id} part="whole" size=${pictures.whole} alt=${q.words} />` : html`<${Printed} id=${q.id} part="q" size=${pictures.q} alt=${q.words} />`}
    ${type === 'number' ? html`<form class="row" onSubmit=${e => { e.preventDefault(); result ? on() : check() }}><input ref=${field} class=${classes('number', result && (result.correct ? 'right' : 'wrong'))} inputmode="decimal" autocomplete="off" aria-label="Your answer" placeholder="Your answer" value=${said} readonly=${Boolean(result)} onInput=${e => say(e.target.value)} /></form>`
      : html`<div class=${classes('options', (pictures.whole || CHOICES[type]) && 'short')} role="group" aria-label="Options">${letters.map(l => html`<button key=${l} type="button" class=${mark(l)} aria-pressed=${chosen.includes(l)} disabled=${Boolean(result)} onClick=${() => choose(l)}><span class="letter">${l}</span>${pictures[l] && html`<${Printed} id=${q.id} part=${l} size=${pictures[l]} alt="" />`}</button>`)}</div>`}
    <div class="question-foot">
      ${result ? html`<p class=${result.correct ? 'right' : 'wrong'} role="status"><${Icon} name=${result.correct ? 'check' : 'close'} /><span><b>${written ? said : result.correct ? 'Right' : 'Not right'}</b>${result.correct ? `, in ${clock(result.seconds * 1000)}.` : written ? '.' : `. The answer is ${reveal(type, result.answer)}.`}</span></p>${how(result.solution)}`
        : html`${written && how(q.solution)}${q.last && html`<p class="faint">${q.state === 'solved' ? 'Solved' : 'Failed'} before, in ${clock(q.last.seconds * 1000)}.</p>`}`}
      <span class="row">${onBack && html`<${Button} kind="quiet" icon="left" title="The question before (←)" aria-label="The question before" onClick=${onBack} />`}
        ${result ? html`<${Button} kind="main big" onClick=${on}>${onNext ? 'Next question' : 'Back to the list'}<//>` : html`${onNext && html`<${Button} kind="quiet" title="Leave it for now (→)" onClick=${onNext}>Skip<//>`}<${Button} kind="main big" disabled=${!ready || busy} onClick=${check}>${written ? 'Save' : 'Check'}<//>`}</span></div></article>`
}

function Solve({ id, topic, subject }) {
  const { data: list } = useData(`/practice/topics/${topic}`), { data, error } = useData(`/practice/questions/${id}`), q = useRef(null)
  if (error) return html`<${Empty} title=${error.message}><p><a href=${`#/practice/${subject}/${topic}`}>Back to the list</a></p><//>`
  if (data?.id === id && q.current?.id !== id) q.current = data // as it was when it came up: an answer given now doesn't change it
  if (!list || q.current?.id !== id) return null
  if (run.topic !== topic || !run.ids.includes(id)) run = { topic, ids: arranged(list.questions, { ...view.get(), show: 'all' }).map(q => q.id) }
  const at = run.ids.indexOf(id), to = n => at >= 0 && run.ids[n] && (() => go(`/practice/${subject}/${topic}/${run.ids[n]}`))
  return html`<${Path}> · <a href=${`#/practice/${subject}`}>${list.subject}</a> · <a href=${`#/practice/${subject}/${topic}`}>${list.title}</a> ${at >= 0 && html`<span class="faint">· ${at + 1} of ${run.ids.length}</span>`}<//>
    <${Question} key=${id} q=${q.current} onNext=${to(at + 1)} onBack=${to(at - 1)} onList=${() => go(`/practice/${subject}/${topic}`)} />`
}

/** The questions are GATE Overflow's, so Cosmo doesn't bring them along: it gets the books from them and cuts the questions out here. */
function Books() {
  const { data: b, reload } = useData('/practice/books'), busy = b?.step === 'getting' || b?.step === 'reading', was = useRef(false)
  useEffect(() => { if (busy) { was.current = true; const t = setInterval(reload, 500); return () => clearInterval(t) } if (was.current) { was.current = false; changed() } }, [busy])
  if (!b) return null
  const begin = own => api('POST', '/practice/books', { own }).then(reload, failed), mb = n => number(n / 1e6), files = b.choose && html` Have them already? <button type="button" class="linkish" onClick=${() => begin(true)}>Choose the files</button>`
  return html`<div class="head"><div><h1>Practice</h1><p>3,795 GATE questions from 1987 to 2026, by subject and topic.</p></div></div>
    <div class="card stack books">
      ${busy ? html`<p role="status"><b>${b.step === 'getting' ? 'Getting the books' : 'Cutting out the questions'}</b><span class="faint"> · ${b.step === 'getting' ? `${mb(b.done)} of ${mb(b.of)} MB` : b.questions ? `${number(b.questions)} so far` : 'going through the pages'}</span></p><${Meter} value=${b.done / b.of} label="How far it is" /><p class="faint">You can go on using Cosmo meanwhile.</p>`
        : html`<p>They come from <a href=${b.page} target="_blank" rel="noreferrer">GATE Overflow’s three free books</a>. Cosmo downloads them (${mb(b.size)} MB), cuts the questions out on your computer, and deletes the books again.</p>
          ${b.step === 'failed' && html`<p class="notice" role="alert">${b.error}</p>`}
          <div class="row"><${Button} kind="main big" onClick=${() => begin(false)}>${b.step === 'failed' ? 'Try again' : 'Get the questions'}<//></div>
          <p class="faint">It takes a few minutes, once.${files}</p>`}</div>`
}

export function Practice({ at }) {
  const [subject, topic, id] = at.map(Number), { data } = useData(id ? null : '/practice')
  if (id) return html`<${Solve} subject=${subject} topic=${topic} id=${id} />`
  if (topic) return html`<${List} key=${topic} subject=${subject} topic=${topic} />`
  if (!data) return null
  if (!data.size) return html`<${Books} />`
  return subject ? html`<${Topics} data=${data} subject=${subject} />` : html`<${Subjects} data=${data} />`
}
