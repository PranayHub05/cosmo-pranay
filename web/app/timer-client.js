// The page's half of the focus timer. The server keeps the truth; this shows it to the second, sounds the
// end, and does what only an open page can: keep the screen on, send a notification, play noise.
import { api, changed, clock, duration, inApp, phone, shared } from './lib.js'
import { failed, toast } from './ui.js'
import { chime, noise, wake } from './sound.js'

/** { state, left, elapsed }, new each second. The state is the server's; see server/timer.mjs. */
export const timer = shared({ state: null, left: 0, elapsed: 0, now: 0 })
let state = null, prefs = null, busy = false, beat = 0, playing = false

// Of several windows one does the talking, so nothing rings twice. When it closes, the next takes over.
let speaks = false
navigator.locks.request('cosmo-timer', () => { speaks = true; return new Promise(() => {}) })

new Worker('/app/ticker.js').onmessage = tick

let begun = null
/** Whether the block that runs was begun in this window. Only then its video starts by itself. */
export const begunHere = () => state != null && begun === state.id

/** The news from the server: every screen's data brings it along. */
export function follow(next, settings = prefs) {
  prefs = settings
  if (next && next.id === state?.id && next.rev < state.rev) next = state // an answer that a later one has overtaken
  if (JSON.stringify(next) !== JSON.stringify(state)) { state = next; timer.set({ ...timer.get(), state }) }
  tick(); keepScreen()
}

/** A distraction that is being typed. If the block ends before it is noted, it goes along. */
export const parked = { note: '' }

/** `byItself`: nobody pressed anything. If another browser was quicker there is nothing to complain about, and if Cosmo is gone the top of the page says so. */
export async function act(action, input = {}, byItself = false) {
  wake()
  busy = true
  try {
    const out = await api('POST', '/timer', { action, id: state?.id, ...(['finish', 'stop'].includes(action) && parked.note.trim() && { parked: parked.note }), ...input })
    if (['finish', 'stop'].includes(action)) parked.note = ''
    if (out.state?.phase === 'focus' && state?.phase !== 'focus') begun = out.state.id
    follow(out.state); changed()
    if (out.short) toast('That was under a minute, so nothing was saved.')
    if (out.saved?.most) toast(`One session can be ${duration(out.saved.most)} long at most, so that much of it was saved.`)
    return out
  } catch (e) { if (!byItself || (e.status && e.status !== 409)) failed(e); changed(); return null } finally { busy = false }
}

let typed = { at: 0, into: null }, tried = 0
addEventListener('input', e => { typed = { at: Date.now(), into: e.target } }, true)
/** What the timer does without being asked. Not in the middle of a sentence: the screen would change under it and the next keys land on the clock. */
function itself(action, input) {
  const now = Date.now()
  if ((document.activeElement === typed.into && now - typed.at < 20_000) || now - tried < 5000) return
  tried = now
  act(action, input, true)
}

const rung = new Set()
/** Once for each block, and not for something that was over long before this page opened. */
function ring(kind, text) {
  const key = `${kind}${state.id}`
  if (rung.has(key)) return
  rung.add(key)
  if (timer.get().left < -60_000 && kind !== 'warn') return
  if (phone && document.hidden) return // the phone rings then
  chime(prefs.chime, kind === 'warn' ? prefs.volume * 0.35 : prefs.volume)
  if (kind !== 'warn' && prefs.notify && globalThis.Notification?.permission === 'granted') {
    const n = new Notification(text, { tag: 'cosmo', silent: prefs.chime !== 'off' })
    n.onclick = () => { if (inApp) api('POST', '/front').catch(() => {}); else focus(); location.hash = '/'; n.close() }
  }
}

function tick() {
  const now = Date.now(), elapsed = state ? (state.pausedAt ?? now) - state.startedAt - (state.paused ?? 0) : 0, left = state ? state.length - elapsed : 0
  const was = timer.get()
  if (Math.ceil(left / 1000) !== Math.ceil(was.left / 1000) || (state?.pausedAt && now - was.now >= 1000)) timer.set({ state, left, elapsed, now })
  const shown = timer.get().left // the title changes with the clock on the page, not half a second before it
  const title = state ? `${state.pausedAt ? 'Paused' : shown < 0 ? '+' + clock(-shown) : clock(shown)} · ${state.phase === 'break' ? 'Break' : 'Focus'} · Cosmo` : 'Cosmo'
  if (document.title !== title) document.title = title
  const sound = prefs && speaks && state?.phase === 'focus' && !state.pausedAt ? prefs.noise : 'off'
  if (sound !== 'off' || playing) { playing = sound !== 'off'; noise(sound, prefs?.noiseVolume ?? 0) }
  if (!speaks || !state || !prefs || busy) return

  if (state.phase === 'break') { if (left <= 0) { ring('back', 'The break is over.'); if (prefs.autoFocus && left > -60_000) itself('start') } return }
  // After a sleep or a closed lid, this asks first: the server then wants to know whether you were studying.
  if (now - beat > 30_000) return void seen(now)
  if (state.pausedAt || state.away) return
  if (left <= 0) {
    // A video isn't cut off: the break comes when it ends or you pause it, see player.js.
    if (state.video) ring('done', `${duration(state.length / 1000)} done.${prefs.atZero === 'break' ? ' The break comes when the video ends, or when you pause it.' : ''}`)
    else if (prefs.atZero === 'break') { const text = `${duration(state.length / 1000)} done. Time for a break.`; ring('done', text); itself('finish', { atZero: true }) } else ring('done', `${duration(state.length / 1000)} done. The clock runs on until you stop it.`)
  } else if (prefs.warnMinutes && left <= prefs.warnMinutes * 60_000 && state.length > prefs.warnMinutes * 120_000) ring('warn')
}

async function seen(now) {
  beat = now; busy = true
  try { follow((await api('POST', '/timer', { action: 'seen', id: state.id })).state) } catch { changed() } finally { busy = false }
}

let lock = null
async function keepScreen() {
  const want = Boolean(prefs?.keepAwake && state?.phase === 'focus' && !state.pausedAt && !document.hidden)
  if (want === Boolean(lock) || !navigator.wakeLock) return
  if (!want) { lock.release(); lock = null; return }
  lock = {} // asked for
  try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null }) } catch { lock = null }
}
document.addEventListener('visibilitychange', keepScreen)

/** The running clock, redrawn each second. */
export const useTimer = () => timer.use()
