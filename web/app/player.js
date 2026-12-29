// The videos of a playlist, played below the timer: the clock follows their progress bar, wherever you press a button. The player
// has a place of its own in the page (index.html), so that it plays on while you look at another screen. Nothing is asked of
// YouTube before a video is opened.
import { api, change, classes, duration, html, phone, useData, useEffect, useRef, useRoute, useState } from './lib.js'
import { Button } from './ui.js'
import { act, begunHere, follow, timer } from './timer-client.js'
import { ENDED, PAUSED, PLAYING, watching } from './watching.js'

const SCRIPT = 'https://www.youtube.com/iframe_api', PATIENCE = 15_000
/** Why there is nothing to see. YouTube gives the same answer for a video that is gone and for one that may only be watched there. */
const AWAY = 'YouTube can’t be reached.', REFUSED = 'YouTube won’t play this video here: its owner doesn’t allow it, or it was deleted.', TROUBLE = 'YouTube can’t play this video at the moment.'
const WHY = { 100: REFUSED, 101: REFUSED, 150: REFUSED }

let script = null
/** YouTube's own player, fetched once. */
const youtube = () => script ??= new Promise((yes, no) => {
  if (window.YT?.Player) return yes()
  window.onYouTubeIframeAPIReady = yes
  const s = Object.assign(document.createElement('script'), { src: SCRIPT }), fail = () => { if (window.YT?.Player) return; script = null; s.remove(); no(new Error(AWAY)) }
  s.onerror = fail; setTimeout(fail, PATIENCE)
  document.head.append(s)
})

const running = () => timer.get().state
/** The player in this window, if it has one. */
let live = null
/** Pause and go on. With a video here it is the video that does, and the clock with it. */
export const toggle = () => (live ? live.toggle() : act(running()?.pausedAt ? 'resume' : 'pause'))
/** Stops the video, and waits until the last of it is written down. */
export const settle = async () => { await live?.settle() }
/** Ends the block, once that is done. */
export async function end(action) { await settle(); return act(action) }
/** Goes to another video of the playlist, if that is what is playing here. */
export const play = (goalId, video) => { const here = live && running()?.goal_id === goalId; if (here) live.open(video); return Boolean(here) }

/** Puts the player into `place` and has the clock follow it. `on` is what the screen knows: the goal, its video and the next one. */
function connect(place, on, show) {
  const now = () => performance.now(), ticker = new Worker('/app/ticker.js')
  let yt = null, closed = false, ending = false, plays = begunHere(), speed = on.goal.speed, paused = 0, ours = 0, sent = Promise.resolve()

  /** One after the other: a pause never overtakes the start before it. */
  const send = f => { ours++; sent = sent.then(f).catch(() => {}).finally(() => { ours-- }) }
  const tell = (action, since) => send(() => act(action, { ago: Math.min(60_000, Math.max(0, Math.round(now() - since))) }, true))
  const part = (from, to, video = on.video) => ({ action: 'watch', id: running()?.id, item_id: video.id, from: Math.min(Math.floor(from), Math.round(to)), to: Math.round(to) })
  /** What was played of a video. If one of these is lost, the next one says it again. */
  const report = (...a) => { const body = part(...a); send(async () => follow((await api('POST', '/timer', { ...body, id: running()?.id })).state)) }
  const watch = watching({ started: t => tell('resume', t), stopped: t => tell('pause', t), stretch: report })

  /** YouTube goes on answering for the video before, until the new one is there. */
  const there = () => Boolean(yt?.getVideoUrl?.()?.includes(on.video.ref))
  /** The time is over, and the break waits for the video. */
  const due = () => on.atZero === 'break' && running()?.phase === 'focus' && timer.get().left <= 0
  const takeBreak = () => { if (!ending) end('finish') }

  function look() {
    if (!there()) return watch.stop(now())
    const is = yt.getPlayerState(), t = now(), s = running()
    watch.look({ at: yt.getCurrentTime() ?? 0, is, rate: yt.getPlaybackRate() || 1, now: t })
    if (is !== PAUSED) paused = t
    else if (due() && t - paused > 1500) return takeBreak() // not at once: a video also stops for a moment when you go somewhere else in it
    // The clock was stopped or started somewhere else. It runs again when the bar does.
    if (!ours && s?.phase === 'focus' && Boolean(s.pausedAt) === watch.runs) {
      if (!s.pausedAt) { tell('pause', t); yt.playVideo() }
      else if (s.gone) tell('resume', t) // Cosmo heard nothing from here for a while, yet the video plays
      else yt.pauseVideo()
    }
  }
  /** Where a video goes on: where it was left today, or before. */
  const placeIn = v => { const to = running()?.watched?.findLast(w => w.item_id === v.id)?.to_s ?? v.at ?? 0; return to < v.seconds * 0.95 ? to : 0 }
  /** The next video comes into the player there is, so that a full screen stays one. */
  function open(video, at = placeIn(video)) {
    watch.open(now()); on.video = video; show(video.id)
    yt[plays ? 'loadVideoById' : 'cueVideoById']({ videoId: video.ref, startSeconds: at }); plays = true
    report(at, at)
  }
  function ended() {
    look(); if (!there()) return
    watch.end(on.video.seconds, now()); on.finished.add(on.video.id)
    if (due()) takeBreak(); else if (on.next && running()?.phase === 'focus') open(on.next)
  }

  const events = {
    /** Once the server has answered: another window may have played on since this one last heard of it. */
    onReady() { send(() => { const { item_id: id, at } = running()?.video ?? {}; if (!closed && id != null) open(on.goal.items.find(v => v.id === id) ?? on.video, at) }) },
    onStateChange({ data }) { if (data === ENDED) return ended(); if (data === PLAYING && yt.getPlaybackRate() !== speed) yt.setPlaybackRate(speed); look() },
    /** A speed you choose is kept for the playlist. While a video loads it is only the player that starts over. */
    onPlaybackRateChange({ data }) { if (data === speed || !(watch.runs || yt.getPlayerState() === PAUSED)) return; speed = data; change('PATCH', `/goals/${on.goal.id}`, { speed }).catch(() => {}) },
    onError({ data }) { watch.stop(now()); show(on.video.id, WHY[data] ?? TROUBLE) },
  }
  const unreachable = () => { if (!closed && !yt?.loadVideoById) show(on.video.id, AWAY) }
  const load = () => youtube().then(() => {
    if (closed) return
    yt = new YT.Player(place.appendChild(document.createElement('div')), { width: '100%', height: '100%', playerVars: { rel: 0, playsinline: 1, origin: location.origin }, events })
    setTimeout(unreachable, PATIENCE)
  }, unreachable)

  const here = live = {
    open: video => yt?.loadVideoById && open(video),
    again() { show(on.video.id); if (yt?.loadVideoById) return open(on.video); yt?.destroy?.(); place.replaceChildren(); load() },
    toggle() { if (on.why) act('byhand'); else if (!yt?.playVideo) plays = true; else if (running()?.pausedAt) yt.playVideo(); else yt.pauseVideo() },
    async settle() { ending = true; look(); yt?.pauseVideo?.(); watch.stop(now()); await sent },
  }
  /** What was played since the last report must still get through when the page closes. Of a closed tab that is only what it sends as it goes out of sight. */
  const leave = e => { if (e.type === 'pagehide' || document.hidden) { if (phone) yt?.pauseVideo?.(); look(); // nobody watches a phone that is off
    if (watch.stretch) navigator.sendBeacon('/api/timer', new Blob([JSON.stringify(part(...watch.stretch))], { type: 'application/json' })) } }
  addEventListener('pagehide', leave); document.addEventListener('visibilitychange', leave); ticker.onmessage = look
  if (!running().pausedAt) send(() => act('pause', { gone: true }, true)) // the page was opened again while the clock ran
  if (plays) place.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  load()
  return () => { closed = true; ticker.terminate(); removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', leave); if (live === here) live = null; yt?.destroy?.() }
}

function Video({ goal, atZero }) {
  const place = useRef(), on = useRef({ finished: new Set() }).current, state = timer.part(t => t.state), [shown, show] = useState({ id: state.video.item_id, why: null })
  const items = goal.items.filter(v => v.ref), i = items.findIndex(v => v.id === shown.id), video = items[i] ?? on.video, { why } = shown
  /** The next in line that isn't finished: after this one, or else from the start. */
  const next = [...items.slice(i + 1), ...items.slice(0, Math.max(i, 0))].find(v => !v.done && !on.finished.has(v.id))
  Object.assign(on, { goal, atZero, video, next, why })
  useEffect(() => connect(place.current, on, (id, why = null) => show({ id, why })), [])
  const byHand = () => act('byhand'), skip = next && html`<${Button} kind=${why ? '' : 'quiet'} onClick=${() => live?.open(next)}>Next video<//>`
  return html`<div class="video" hidden=${Boolean(why)} ref=${place}></div>
    ${why && html`<div class="notice" role="alert"><p><b>${video.title}</b></p><p>${why} ${why === AWAY ? 'The clock can run by hand meanwhile.' : 'You can try it on YouTube and let the clock run by hand.'}</p><div class="row">
      ${why !== REFUSED && html`<${Button} kind="main" onClick=${() => live?.again()}>Try again<//>`}${why !== AWAY && html`<a class=${classes('btn', why === REFUSED && 'main')} href=${`https://www.youtube.com/watch?v=${video.ref}${goal.source_id ? `&list=${goal.source_id}` : ''}`} target="_blank" rel="noreferrer" onClick=${byHand}>Watch it on YouTube</a>`}
      ${why !== AWAY && skip}<${Button} kind="quiet" onClick=${byHand}>Only the clock<//></div></div>`}
    <p class="video-line"><span>Video ${i + 1} of ${items.length}</span>${next ? html`<span class="video-next">Next: ${next.title}, ${duration(next.seconds)}</span>${!why && skip}` : html`<span>The last one</span>`}</p>`
}

/** Of several windows only one plays, first of all the one you pressed play in. When it is closed, the next takes over. False once it is certain to be another. */
function useOnlyOne(wanted) {
  const [mine, setMine] = useState(null)
  useEffect(() => {
    if (!wanted) return
    let free; const gone = new AbortController()
    const ask = setTimeout(() => navigator.locks.request('cosmo-player', { signal: gone.signal }, () => { setMine(true); return new Promise(yes => { free = yes }) }).catch(() => {}), begunHere() ? 0 : 400), other = setTimeout(() => setMine(m => m ?? false), 1500)
    return () => { clearTimeout(ask); clearTimeout(other); setMine(null); free ? free() : gone.abort() }
  }, [wanted])
  return mine
}

export function Player() {
  const [screen = ''] = useRoute(), state = timer.part(t => t.state), on = state?.phase === 'focus' && Boolean(state.video), mine = useOnlyOne(on), goal = useData(on ? `/goals/${state.goal_id}` : null).data, settings = useData('/today').data?.settings
  if (!on || !settings || goal?.id !== state.goal_id || !goal.items.some(v => v.id === state.video.item_id)) return null
  if (!mine) return mine === false && screen === '' ? html`<section class="player"><p class="faint">The video is in another window of Cosmo.</p></section>` : null
  return html`<section class=${classes('player', screen !== '' && 'corner')} aria-label="Video"><${Video} key=${state.goal_id} goal=${goal} atZero=${settings.atZero} /></section>`
}
