// The frame every screen sits in: the bar on top, and which screen is open.
import { api, classes, clock, html, inApp, refresh, render, useData, useEffect, useErrorBoundary, useRoute, useState } from './lib.js'
import { Empty, Icon, Overlays, failed, toast } from './ui.js'
import { setLook } from './theme.js'
import { follow, useTimer } from './timer-client.js'
import { Player } from './player.js'
import { Today } from './today.js'
import { Change, GoalPage } from './goals.js'
import { Practice } from './practice.js'
import { Syllabus } from './syllabus.js'
import { Stats } from './stats.js'
import { Settings } from './settings.js'

/** name in the address -> the screen, and whether it is one the forest lays itself out on */
const SCREENS = {
  '': { screen: Today, forest: true }, goal: { screen: GoalPage, forest: true }, edit: { screen: Change }, practice: { screen: Practice }, syllabus: { screen: Syllabus }, stats: { screen: Stats }, settings: { screen: Settings },
}

function Clock() {
  const { state, left } = useTimer()
  if (!state) return null
  const paused = Boolean(state.pausedAt), what = state.phase === 'break' ? 'Break' : paused ? 'Paused' : 'Focus'
  return html`<a class=${classes('running', (paused || state.phase === 'break') && 'calm')} href="#/" aria-label=${`${what}, ${clock(Math.abs(left))}`}><small>${what}</small>${left < 0 ? '+' : ''}${clock(Math.abs(left))}</a>`
}

/** The time left in a mixed test, while you look at something else. A few seconds after the end the program has closed it, see server/mixed.mjs. */
function TestClock({ id, ends }) {
  const [now, tick] = useState(Date.now()), over = now > ends + 4000
  useEffect(() => { const t = setInterval(() => tick(Date.now()), 500); return () => clearInterval(t) }, [])
  useEffect(() => { if (over) { toast('Your test is over. How it went is under Mixed test.'); refresh() } }, [over])
  return html`<a class="running" href=${`#/practice/test/${id}`} aria-label=${`Mixed test, ${clock(Math.max(0, ends - now))} left`}><small>Test</small>${clock(Math.max(0, ends - now))}</a>`
}

function Bar() {
  const [at = '', kind, id] = useRoute(), { data, error } = useData('/today'), test = data?.test
  useEffect(() => { if (data) { setLook({ theme: data.settings.theme, scene: data.colour }); follow(data.timer, data.settings) } }, [data])
  const tab = (path, names, text) => html`<a href=${`#/${path}`} aria-current=${names.includes(at) ? 'page' : null}>${text}</a>`
  return html`<div class="bar">
    <a class="brand" href="#/"><img src="/app/icon.svg" alt="" /><span>Cosmo</span></a>
    <nav aria-label="Main">${tab('', [''], 'Today')}${tab('practice', ['practice'], 'Practice')}${tab('syllabus', ['syllabus'], 'Syllabus')}${tab('stats', ['stats', 'goal', 'edit'], 'Stats')}</nav>
    <div class="side">${test && !(at === 'practice' && kind === 'test' && Number(id) === test.id) && html`<${TestClock} ...${test} />`}${at !== '' && html`<${Clock} />`}<a class="btn quiet only-icon" href="#/settings" title="Settings" aria-label="Settings" aria-current=${at === 'settings' ? 'page' : null}><${Icon} name="gear" /></a></div>
  </div>${error && html`<p class="lost" role="alert">${error.message}</p>`}`
}

/** One screen. If it can't be drawn it says so itself, and the others are none the worse for it. */
function Screen({ screen, at }) {
  const [broken] = useErrorBoundary(e => console.error('This page could not be drawn:', e))
  if (broken) return html`<${Empty} title="This page can’t be shown"><p>Nothing you entered is lost. Close Cosmo and open it again: often only a part of it is still from before an update.</p><p><a href="#/">Go to today</a></p><//>`
  return html`<${screen} at=${at} />`
}

function Page({ forest }) {
  const [name = '', ...rest] = useRoute(), s = SCREENS[name]
  if (!s) return forest ? null : html`<${Empty} title="There is no such page"><p><a href="#/">Go to today</a></p><//>`
  return Boolean(s.forest) === forest ? html`<${Screen} key=${name === 'goal' ? `${name}${rest[0]}` : name} screen=${s.screen} at=${rest} />` : null
}

// A page may not open files. For a link to your notes on this computer the app does it.
if (inApp) addEventListener('click', e => { const a = e.target.closest?.('a[href^="file:"]'); if (a) { e.preventDefault(); api('POST', '/open', { link: a.href }).catch(failed) } })

render(html`<${Bar} />`, document.getElementById('bar'))
render(html`<${Page} forest=${true} />`, document.getElementById('page'))
render(html`<${Page} forest=${false} />`, document.getElementById('screen'))
render(html`<${Player} />`, document.getElementById('player'))
render(html`<${Overlays} />`, document.getElementById('over'))
