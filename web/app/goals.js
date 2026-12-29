// Books, playlists, question sets and tasks: the page of one, changing it with a forecast beside, and how long all of them took.
import { addDays, amount, api, classes, clock, dateOf, daysBetween, duration, go, html, longDate, number, percent, s, useData, useEffect, useState } from './lib.js'
import { Button, Choice, Empty, Field, Icon, Meter, Num, Switch, Time, ask, attempt, toast, useForm, failed } from './ui.js'
import { Forest } from './forest.js'
import { readChapters } from './chapters.js'
import { SessionRow } from './log.js'
import { openSession } from './session.js'
import { begin, pick } from './topic.js'
import { play } from './player.js'

const videoAt = (goal, ref) => `https://www.youtube.com/watch?v=${ref}${goal.source_id ? `&list=${goal.source_id}` : ''}`

// ---- changing one

const TIMED = { playlist: true, hours: true }
const perHour = (kind, pace) => `${number(pace, 1)} ${kind === 'book' ? 'pages' : 'questions'} an hour`

function useEstimate(input) {
  const [out, set] = useState(null), key = JSON.stringify(input)
  useEffect(() => {
    if (!input) return set(null)
    let on = true
    const wait = setTimeout(() => api('POST', '/estimate', input).then(r => on && set(r)).catch(() => on && set(null)), 200)
    return () => { on = false; clearTimeout(wait) }
  }, [key])
  return out
}

/** Less than this many days between the end and the exam is worth a word. */
const CLOSE = 30

function Forecast({ kind, e, v, home }) {
  if (!e) return null
  const { exam, settings, today } = home, spare = exam && e.finish ? daysBetween(e.finish, exam.day) : null, range = e.hoursLow && Math.round(e.hoursLow) !== Math.round(e.hoursHigh), aDay = e.minutesADay * 60
  return html`<aside class="card forecast" aria-live="polite"><h2>${v.plan === 'by' ? html`${duration(aDay)} a day` : e.finish ? `Done ${dateOf(e.finish, today)}` : 'More than ten years'}</h2>
    <p>${v.plan === 'by' ? `on every study day until ${longDate(v.deadline)}.` : v.plan === 'day' ? `at ${duration(aDay)} of study a day.` : e.from === 'history' ? `if this goes as your earlier ones did${e.finishEarly && e.finishEarly !== e.finishLate ? `. Between ${dateOf(e.finishEarly, today)} and ${dateOf(e.finishLate, today)} is likely` : ''}.` : `if you give it ${duration(aDay)} a day, its share of your daily target.`}</p>
    <dl><dt>Study time</dt><dd>${number(e.hours, e.hours < 10 ? 1 : 0)} h${range && html` <small>(${Math.round(e.hoursLow)} to ${Math.round(e.hoursHigh)})</small>`}</dd>
      ${!TIMED[kind] && html`<dt>Pace</dt><dd>${perHour(kind, e.pace)}</dd>`}</dl>
    <p class="small faint">${TIMED[kind] ? `${v.speed !== 1 ? `Its length at ${number(v.speed, 2)}×` : 'Hours are hours'}: nothing to guess here.` : e.basis && e.paceIsYours ? `Your own pace, from ${e.basis.goals} earlier ${{ book: 'book', questions: 'question set' }[kind]}${s(e.basis.goals)}: ${amount(kind, e.basis.amount)} in ${number(e.basis.hours, 1)} h.` : 'An assumed pace. It becomes your own as soon as you log time.'}</p>
    ${spare !== null && spare < CLOSE && html`<p class="bad-text">${spare < 0 ? `That is ${-spare} day${s(-spare)} after ${exam.name}.` : spare === 0 ? `That is the day of ${exam.name}.` : `That leaves only ${spare} day${s(spare)} before ${exam.name}.`}</p>`}
    ${aDay > settings.targetMinutes * 60 && html`<p class="bad-text">That alone is more than your daily target of ${duration(settings.targetMinutes * 60)}.</p>`}</aside>`
}

export function Change({ at: [id] }) {
  const home = useData('/today').data, { data, error } = useData(`/goals/${Number(id)}`)
  if (error) return html`<${Empty} title=${error.message}><p><a href="#/">Go to today</a></p><//>`
  return home && data ? html`<${Editor} old=${data} home=${home} />` : null
}

function Editor({ old, home }) {
  const subjects = useData('/subjects').data ?? [], { kind } = old
  const [v, set, put] = useForm({
    title: old.title, author: old.author, subject_id: old.subject_id, url: old.url, total: old.total, speed: old.speed, done_before: old.done_before,
    plan: old.per_day ? 'day' : old.deadline ? 'by' : 'none', deadline: old.deadline ?? addDays(home.today, 30), per_day: old.per_day ?? { playlist: 3600, book: 20, questions: 20, hours: 3600 }[kind],
    chapters: (kind === 'book' ? old.items : []).map(i => `${i.title}, ${i.page_from}`).join('\n'),
  })
  const [asWas] = useState(v.chapters.trim()), [busy, setBusy] = useState(false), total = old.plan.remaining + (v.total ?? 0) - old.total
  const plan = { per_day: v.plan === 'day' ? v.per_day : null, deadline: v.plan === 'by' ? v.deadline || null : null }
  const e = useEstimate(total > 0 && (v.plan !== 'by' || v.deadline > home.today) ? { kind, total, speed: v.speed, except: old.id, ...plan } : null)

  async function save() {
    const body = { title: v.title, author: v.author, subject_id: v.subject_id, url: v.url, total: v.total, speed: v.speed, done_before: v.done_before ?? 0, ...plan }
    if (kind === 'book') {
      body.items = readChapters(v.chapters)
      const lost = body.items.find(c => c.page_from == null)
      if (lost) return failed(new Error(`Which page does “${lost.title}” start on? Write it after the title.`))
    }
    setBusy(true)
    const out = await attempt('PATCH', `/goals/${old.id}`, body, 'Saved.')
    setBusy(false)
    if (out) go(`/goal/${old.id}`)
  }

  const noun = { playlist: 'Videos', book: 'Pages', questions: 'Questions', hours: 'Hours' }[kind]
  return html`<div class="head"><h1>Change “${old.title}”</h1></div>
    <form class="goal-form" onSubmit=${x => { x.preventDefault(); save() }}>
      <div class="stack">
        <${Field} label=${kind === 'book' ? 'Book' : 'Name'}><input required maxlength="300" value=${v.title} onInput=${set('title')} /><//>
        <div class="fields">
          ${kind === 'book' && html`<${Field} label="Author"><input maxlength="200" value=${v.author} onInput=${set('author')} /><//>`}
          <${Field} label="Subject"><select value=${v.subject_id ?? ''} onChange=${x => put({ subject_id: Number(x.target.value) || null })}><option value="">No subject</option>${subjects.filter(x => !x.archived || x.id === v.subject_id).map(x => html`<option key=${x.id} value=${x.id}>${x.name}</option>`)}</select><//>
          ${kind === 'book' && html`<${Field} label="Pages"><${Num} required value=${v.total} min=${1} max=${20000} onChange=${set('total')} /><//>`}
          ${kind === 'questions' && html`<${Field} label="Questions"><${Num} required value=${v.total} min=${1} max=${100000} onChange=${set('total')} /><//>`}
          ${kind === 'hours' && html`<div class="field"><span class="label">Hours needed</span><${Time} value=${v.total} onChange=${set('total')} /></div>`}
          ${kind === 'playlist' && html`<${Field} label="Playback speed"><${Num} value=${v.speed} min=${0.25} max=${4} step=${0.05} suffix="×" onChange=${set('speed')} /><//>`}
          ${TIMED[kind] ? html`<div class="field"><span class="label">${kind === 'playlist' ? 'Already watched' : 'Already done'}</span><${Time} value=${v.done_before} onChange=${set('done_before')} /></div>` : html`<${Field} label=${kind === 'book' ? 'Already read to page' : 'Already solved'}><${Num} value=${v.done_before || null} max=${(v.total ?? 1) - 1} onChange=${n => put({ done_before: n ?? 0 })} /><//>`}
        </div>
        ${kind === 'book' && html`<${Field} label="Chapters" hint="One to a line, with the page it starts on. Today then names the chapter you are in. You can leave this empty."><textarea rows="5" value=${v.chapters} onInput=${set('chapters')} placeholder=${'Processes, 105\nThreads, 159\nCPU scheduling, 199'}></textarea><//>`}
        ${kind === 'book' && v.chapters.trim() !== asWas && html`<div><p class="hint">This is how Cosmo reads it:</p><ul class="understood">${readChapters(v.chapters).map((c, i) => html`<li key=${i}>${c.title}, ${c.page_from ? `page ${c.page_from}` : html`<span class="bad-text">which page?</span>`}</li>`)}</ul></div>`}
        <div class="field"><span class="label">Plan</span><${Choice} label="Plan" value=${v.plan} onChange=${set('plan')} options=${[['by', 'Finish by a date'], ['day', 'So much a day'], ['none', 'No plan']]} />
          ${v.plan === 'by' && html`<input class="date" type="date" aria-label="Finish by" required value=${v.deadline} onInput=${set('deadline')} />`}
          ${v.plan === 'day' && (TIMED[kind] ? html`<${Time} value=${v.per_day} onChange=${set('per_day')} />` : html`<${Num} required value=${v.per_day} min=${1} suffix=${`${noun.toLowerCase()} a day`} onChange=${set('per_day')} />`)}
          <span class="hint">${v.plan === 'by' ? 'What is left is spread evenly over your study days, and again whenever you fall behind or get ahead. It is a guide: today’s list stays yours.' : v.plan === 'day' ? 'The finish date moves with how you do.' : 'Log time when you like. The finish date is guessed from your pace.'}</span></div>
        <div class="row"><button class="btn main" disabled=${busy}>Save</button><a class="btn quiet" href=${`#/goal/${old.id}`}>Cancel</a></div>
      </div>
      <${Forecast} kind=${kind} e=${e} v=${v} home=${home} />
    </form>`
}

// ---- the page of one

const finishOf = (plan, today) => (plan.finish ? dateOf(plan.finish, today) : { stalled: 'no pace: nothing logged for two weeks', done: 'done' }[plan.finishFrom] ?? 'known after three study days')



function Plan({ goal, today }) {
  const [all, setAll] = useState(false), { schedule, kind } = goal, rows = all ? schedule : schedule.slice(0, 7)
  if (!schedule.length) return html`<section class="card"><h2>Coming days</h2><p class="faint">${goal.plan.finishFrom === 'stalled' ? 'Nothing was logged in the last two weeks, so there is no pace to plan by.' : 'Give it a date or an amount a day, or log a few sessions, and its days appear here.'} <a href=${`#/edit/${goal.id}`}>Change the plan</a></p></section>`
  const what = d => (d.from != null ? `Page${s(d.to - d.from + 1)} ${d.from}${d.to > d.from ? `–${d.to}` : ''}` : amount(kind, d.amount))
  return html`<section class="card"><h2>Coming days</h2><div class="scroll"><table class="table"><tbody>${rows.map(d => html`<tr key=${d.day}><td class="day-cell">${d.day === today ? html`<b>Today</b>` : dateOf(d.day, today)}</td>
      <td>${what(d)}${d.titles?.length > 0 && html`<p class="small faint">${d.titles.slice(0, 4).join(' · ')}${d.titles.length > 4 ? ` and ${d.titles.length - 4} more` : ''}</p>`}</td></tr>`)}</tbody></table></div>
    ${schedule.length > 7 && html`<button type="button" class="linkish" onClick=${() => setAll(!all)}>${all ? 'Show only this week' : `Show all ${schedule.length} days`}</button>`}</section>`
}

/** The videos of a playlist with what was watched of each. A click plays one of them below the timer, from where it was left. */
function Videos({ goal }) {
  const { items, next_video: next } = goal, here = goal.status === 'active' && next !== undefined
  async function watch(v) {
    if (play(goal.id, v)) return go('/')
    const t = await pick('study', { goal_id: goal.id })
    if (t && await begin({ ...t, goal }, v.id)) go('/')
  }
  /** A long list opens where you are in it. */
  const toIt = e => { const list = e.currentTarget.querySelector('ol'), row = list.querySelector('.at'); if (row) list.scrollTop = row.offsetTop - list.offsetTop - 120 }
  return html`<details class="card items" onToggle=${toIt}><summary><h2>Videos</h2><span class="faint">${items.some(v => v.done) ? `${items.filter(v => v.done).length} of ${items.length} watched` : items.length}</span></summary><ol class="parts">${items.map(v => {
    const name = `${v.position}. ${v.title}`
    return html`<li key=${v.id} class=${classes(v.done && 'done', next?.item_id === v.id && 'at')}>${here && v.ref ? html`<button type="button" class="video-pick" title=${v.at ? `Play it from ${clock(v.at * 1000)}` : 'Play it'} onClick=${() => watch(v)}><${Icon} name="play" size=${15} /><span>${name}</span></button>` : v.ref ? html`<a href=${videoAt(goal, v.ref)} target="_blank" rel="noreferrer">${name}</a>` : html`<span>${name}</span>`}
      <span class="figure">${v.seen > 0 && !v.done && `${duration(v.seen)} of `}${duration(v.seconds)}</span>${v.done && html`<${Icon} name="check" size=${16} />`}</li>` })}</ol></details>`
}

/** The chapters of a book with what was read of each. */
function Chapters({ goal }) {
  const { items, plan } = goal, read = i => plan.covered.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, i.page_to) - Math.max(a, i.page_from) + 1), 0) / (i.page_to - i.page_from + 1)
  return html`<details class="card items"><summary><h2>Chapters</h2><span class="faint">${items.filter(i => read(i) >= 1).length} of ${items.length} read</span></summary><ol class="parts">${items.map(i => html`<li key=${i.id} class=${read(i) >= 1 && 'done'}><span>${i.position}. ${i.title}</span>
    <span class="figure">${read(i) > 0 && read(i) < 1 && `${percent(read(i))} of `}pages ${i.page_from}–${i.page_to}</span>${read(i) >= 1 && html`<${Icon} name="check" size=${16} />`}</li>`)}</ol></details>`
}

function Sessions({ goal }) {
  const [all, setAll] = useState(false), list = all ? goal.sessions : goal.sessions.slice(0, 6)
  return html`<section class="card"><div class="row spread"><h2>Sessions</h2><${Button} icon="plus" onClick=${() => openSession({ goal_id: goal.id, subject_id: goal.subject_id })}>Add time<//></div>
    ${list.length ? html`<ul class="entries">${list.map(x => html`<${SessionRow} key=${x.id} x=${x} withDay within=${goal} />`)}</ul>` : html`<p class="faint">Nothing yet. Start the timer, or log time you already spent.</p>`}
    ${goal.sessions.length > 6 && html`<button type="button" class="linkish" onClick=${() => setAll(!all)}>${all ? 'Show fewer' : `Show all ${goal.sessions.length} sessions`}</button>`}</section>`
}

/** What a goal's numbers come to, in rows of a label and a value. */
function facts(goal, today) {
  const { plan, kind, sessions } = goal, solved = sessions.filter(x => x.correct != null), left = plan.leftToday, days = sessions.map(x => x.day).sort(), first = days[0], last = days.at(-1)
  return [
    ...(goal.status === 'active' ? [['Today', plan.quota > 0 ? (left > 0 ? `${amount(kind, left)}${TIMED[kind] ? '' : `, about ${duration(plan.leftTodaySeconds)}`}` : `done: ${amount(kind, plan.doneToday)}`) : plan.doneToday > 0 ? amount(kind, plan.doneToday) : plan.off ? 'a day off' : 'nothing planned'],
    ['Left', `${amount(kind, plan.remaining)}${!plan.remaining || kind === 'hours' || (kind === 'playlist' && goal.speed === 1) ? '' : kind === 'playlist' ? `, ${duration(plan.secondsNeeded)} at ${number(goal.speed, 2)}×` : `, about ${duration(plan.secondsNeeded)} of study`}`],
    ['Finish', html`${finishOf(plan, today)}${goal.deadline && plan.finishFrom !== 'done' ? html` <span class="faint">(${plan.behind ? `${plan.behind} day${s(plan.behind)} after` : 'in time for'} ${dateOf(goal.deadline, today)})</span>` : ''}`]] : [['Done', amount(kind, plan.done)], first && ['Studied', first === last ? dateOf(first, today) : `${dateOf(first, today)} to ${dateOf(last, today)}`]]),
    ['Time spent', `${duration(plan.spent)}${sessions.length ? ` in ${sessions.length} session${s(sessions.length)}` : ''}`],
    !TIMED[kind] && plan.paceIsYours && ['Pace', perHour(kind, plan.pace)],
    solved.length > 0 && ['Right', percent(solved.reduce((n, x) => n + x.correct, 0) / Math.max(1, solved.reduce((n, x) => n + x.amount, 0)))],
  ].filter(Boolean)
}

export function GoalPage({ at: [id] }) {
  const { data: g, error } = useData(`/goals/${Number(id)}`), today = useData('/today').data?.today, [busy, setBusy] = useState(false)
  if (error) return html`<${Empty} title=${error.message}><p><a href="#/">Go to today</a></p><//>`
  if (!g || !today) return null
  const { plan } = g, next = plan.nextAt ? `page ${plan.nextAt} of ${g.total}` : null, patch = (body, done) => attempt('PATCH', `/goals/${g.id}`, body, done)
  const rows = facts(g, today), add = async start => { const t = await pick('study', { goal_id: g.id }); if (!t) return; if (!start) return toast(`${g.title} is on today’s list.`); if (await begin({ ...t, goal: g })) go('/') }
  async function newVideos() {
    setBusy(true)
    const out = await attempt('POST', `/goals/${g.id}/refresh`)
    setBusy(false)
    if (out) toast([out.added && `${out.added} new video${s(out.added)}.`, out.removed && `${out.removed} that ${out.removed === 1 ? 'is' : 'are'} no longer in the playlist taken out.`, out.changed && `${out.changed} ${out.changed === 1 ? 'has' : 'have'} another length now.`].filter(Boolean).join(' ') || 'There is nothing new in the playlist.')
  }
  async function remove() {
    const time = plan.spent > 0, sure = await ask(`Delete “${g.title}”?`, { yes: 'Delete', danger: true, text: time ? `The ${duration(plan.spent)} you logged on it stay in your record and your forest.` : 'Nothing was logged on it yet.' })
    if (sure) { go('/'); attempt('DELETE', `/goals/${g.id}`, null, 'Deleted.') }
  }
  return html`<h3>${g.title}</h3>
    <p class="description">${[g.author, g.status === 'done' ? `Finished ${dateOf(g.finished_day, today)}` : g.status === 'archived' ? 'Archived' : next && `Next: ${next}`].filter(Boolean).join(' · ')}</p>
    <table class="today"><tbody>${rows.map(([name, value], i) => html`<tr key=${name}><td>${name}</td><td>${value}</td>${i === 0 && html`<td class="go" rowspan=${rows.length}><div class="stack">
      ${g.status === 'active' ? html`<${Button} kind="main big" icon="play" onClick=${() => add(true)}>Start<//><${Button} onClick=${() => add(false)}>Put on today<//>` : html`<${Button} kind="main" onClick=${() => patch({ status: 'active' }, 'It is offered again on Today.')}>Take it up again<//>`}
      <${Meter} value=${plan.done / g.total} label=${`${percent(plan.done / g.total)} done`} /><span class="small">${percent(plan.done / g.total)} of ${amount(g.kind, g.total)}</span></div></td>`}</tr>`)}</tbody></table>
    <${Forest} key=${g.id} goal=${g.id} />
    <div class="goal-more">
      ${g.status === 'active' && html`<${Plan} goal=${g} today=${today} />`}${g.items.length > 0 && html`<${g.kind === 'playlist' ? Videos : Chapters} goal=${g} />`}<${Sessions} goal=${g} />
      <div class="row acts-row">
        <a class="btn quiet" href=${`#/edit/${g.id}`}><${Icon} name="edit" />Change</a>
        ${g.kind === 'playlist' && g.source_id && html`<${Button} kind="quiet" icon="playlist" busy=${busy} onClick=${newVideos}>${busy ? 'Looking…' : 'Look for new videos'}<//>`}
        ${g.status === 'active' && html`<${Button} kind="quiet" icon="check" onClick=${() => patch({ status: 'done' }, 'Finished. You find it under Stats.')}>Call it finished<//>`}
        ${g.status !== 'archived' && html`<${Button} kind="quiet" icon="archive" onClick=${() => patch({ status: 'archived' }, 'Archived. You find it under Stats.')}>Archive<//>`}
        <${Button} kind="quiet" icon="trash" onClick=${remove}>Delete<//>
        <${Switch} value=${Boolean(g.in_forest)} onChange=${on => patch({ in_forest: on })}>Grows in the forest<//>
      </div>
    </div>`
}

// ---- all of them

const MARK = '–'
/** What an hour gets through: pages, questions, or video at the speed it is played. */
const anHour = ({ kind, plan }) => (kind === 'hours' ? MARK : kind === 'playlist' ? `${number(plan.pace / 3600, 2)}×` : plan.paceIsYours ? amount(kind, plan.pace) : MARK)

/** Everything studied from, of all subjects or one: what is left, how fast it goes, and when it will be done. */
export function Sources({ today, subject }) {
  const goals = (useData('/goals').data ?? []).filter(g => subject == null || g.subject_id === subject), active = goals.filter(g => g.status === 'active' && g.plan.remaining > 0), past = goals.filter(g => !active.includes(g)), date = day => (day ? dateOf(day, today) : MARK)
  const name = g => html`<a href=${`#/goal/${g.id}`}>${g.title}</a>`
  return html`<h2>Playlists and books</h2><section class="card sources"><p class="small faint">Done: the likeliest day, going by the last 8 weeks, and between which days it falls 8 times in 10.</p>
    <div class="scroll"><table class="table"><thead><tr><th>Under way</th><th class="right">Left</th><th class="right">An hour</th><th class="right">A week</th><th class="right">Done</th><th class="right">Between</th></tr></thead><tbody>
      ${active.map(g => html`<tr key=${g.id}><td>${name(g)}</td><td class="right">${amount(g.kind, g.plan.remaining)}</td><td class="right">${anHour(g)}</td><td class="right">${g.plan.weekly ? amount(g.kind, g.plan.weekly) : MARK}</td><td class="right">${date(g.plan.finish)}</td><td class="right">${g.plan.finishEarly ? `${date(g.plan.finishEarly)} – ${date(g.plan.finishLate)}` : MARK}</td></tr>`)}</tbody></table></div>
    <details><summary>Finished: ${past.length}</summary><div class="scroll"><table class="table"><thead><tr><th>Finished</th><th class="right">Done</th><th class="right">An hour</th><th class="right">Time spent</th><th class="right">On</th></tr></thead><tbody>${past.map(g => html`<tr key=${g.id}><td>${name(g)}</td><td class="right">${amount(g.kind, g.plan.done)}</td><td class="right">${anHour(g)}</td><td class="right">${duration(g.plan.spent)}</td><td class="right">${date(g.finished_day)}</td></tr>`)}</tbody></table></div></details></section>`
}
