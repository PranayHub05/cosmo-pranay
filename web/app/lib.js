// What every screen uses: asking the server, staying up to date, moving between screens, and putting numbers into words.
import { html, render } from 'htm/preact'
import { useCallback, useEffect, useErrorBoundary, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'

export { html, render, useCallback, useEffect, useErrorBoundary, useLayoutEffect, useMemo, useRef, useState }

/** Whether this is a phone. In a browser `?phone` behind the address shows Cosmo as it is there. */
export const phone = navigator.userAgent.includes('CosmoPhone') || globalThis.location?.search === '?phone'
/** What Cosmo runs on, where a sentence has to name it. */
export const device = phone ? 'phone' : 'computer'
/** Whether this is an app's own window, and not a browser. */
export const inApp = /Electron\/|CosmoPhone/.test(navigator.userAgent)

// ---- the server

/** Counts up when something begins to be changed, and when it has been. */
let writes = 0

/** `body` is an object, or one of the daily copies as a file. */
export async function api(method, path, body) {
  let r
  if (method !== 'GET') writes++
  try {
    r = await fetch('/api' + path, method === 'GET' || method === 'DELETE' ? { method } : body instanceof Blob ? { method, headers: { 'content-type': 'application/vnd.sqlite3' }, body } : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  } catch { throw new Error(inApp ? 'One moment, Cosmo is starting again.' : 'Cosmo isn’t running any more. Start it again and this page goes on.') } finally { if (method !== 'GET') writes++ }
  const out = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(out.error ?? 'Something went wrong.'), { status: r.status })
  return out
}

/** What was typed and not saved yet, sent when the page is closed: it still arrives when the page is gone. Up to 60 KB. */
export const lastWords = (method, path, body) => { fetch('/api' + path, { method, keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {}) }

/** path -> what the server last said, and the components showing it */
const live = new Map()
let retry = 0

function load(path) {
  const e = live.get(path), turn = e.turn = (e.turn ?? 0) + 1
  e.asked = writes
  return api('GET', path).then(data => ({ data, error: null }), error => ({ error })).then(news => {
    if (e.turn !== turn) return // a later answer is on its way
    Object.assign(e, news); e.at = Date.now(); e.asked = null
    for (const draw of e.users) draw(n => n + 1)
    if (news.error && !news.error.status) retry ||= setTimeout(() => { retry = 0; refresh() }, 5000) // Cosmo was closed: look out for it
  })
}

/** Data from the server, kept current: it is asked again after every change. The old answer stays until the new one is here. */
export function useData(path) {
  const [, draw] = useState(0), kept = useRef()
  useEffect(() => {
    if (!path) return
    const e = live.get(path) ?? live.set(path, { users: new Set() }).get(path)
    e.users.add(draw)
    if (e.asked !== writes) load(path) // else the answer on its way will do: nothing was changed since it was asked for
    return () => e.users.delete(draw)
  }, [path])
  const e = path && live.get(path)
  if (e?.data) kept.current = e.data
  return { data: e?.data ?? kept.current, error: e?.error ?? null, stale: !e?.data, reload: () => path && load(path) }
}

export function refresh() {
  for (const [path, e] of live) if (e.users.size) load(path); else live.delete(path)
}

const windows = new BroadcastChannel('cosmo')
windows.onmessage = () => refresh()

/** Changes something, then brings everything on screen up to date, in Cosmo's other windows too. */
export async function change(method, path, body) { const out = await api(method, path, body); changed(); return out }
export function changed() { refresh(); windows.postMessage('changed') }

// A new day may have begun, or another window changed something, since this one was last looked at.
let away = 0
document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (Date.now() - away > 20_000) refresh() })

// ---- screens: #/goal/3 is ['goal', '3']

const parts = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
export function useRoute() {
  const [at, set] = useState(parts)
  useEffect(() => {
    const there = () => { set(parts()); scrollTo(0, 0) }
    addEventListener('hashchange', there)
    return () => removeEventListener('hashchange', there)
  }, [])
  return at
}
export const go = path => { location.hash = path }

/** A value several places share, without passing it down. */
export function shared(value) {
  const users = new Set()
  return {
    get: () => value,
    set(next) { value = typeof next === 'function' ? next(value) : next; for (const draw of users) draw(n => n + 1) },
    use() { const [, draw] = useState(0); useEffect(() => { users.add(draw); return () => users.delete(draw) }, []); return value },
    /** Only a part of it: the component is drawn again when that changes, and not with the rest. */
    part(of) {
      const [, draw] = useState(0), shown = useRef(); shown.current = of(value)
      useEffect(() => { const look = () => { if (of(value) !== shown.current) draw(n => n + 1) }; users.add(look); return () => users.delete(look) }, [])
      return shown.current
    },
  }
}

// ---- days, as the server writes them: "2026-12-27"

const DAY = 86_400_000
export const dayNumber = day => Math.round(Date.parse(day + 'T00:00:00Z') / DAY)
export const addDays = (day, n) => new Date((dayNumber(day) + n) * DAY).toISOString().slice(0, 10)
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a)
const pad = n => String(n).padStart(2, '0')
export const localDay = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const localTime = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }

const LOCALE = /^en\b/.test(navigator.language) ? navigator.language : 'en-GB'
const dates = new Map()
const format = (options, day) => (dates.get(options) ?? dates.set(options, new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', ...JSON.parse(options) })).get(options)).format(dayNumber(day) * DAY)
export const locale = LOCALE
export const weekdayName = (n, style = 'short') => new Intl.DateTimeFormat(LOCALE, { weekday: style, timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + n)) // 1 January 2023 was a Sunday
/** The first day of the week where you are: 0 Sunday, 1 Monday, 6 Saturday. */
export const firstWeekday = (() => { try { const l = new Intl.Locale(navigator.language); return (l.getWeekInfo?.() ?? l.weekInfo).firstDay % 7 } catch { return 1 } })()

/** "6 Feb", with the year only when it isn't this one's or the next few months'. */
export function dateOf(day, today = localDay(Date.now())) {
  return format(Math.abs(daysBetween(today, day)) > 300 ? '{"day":"numeric","month":"short","year":"numeric"}' : '{"day":"numeric","month":"short"}', day)
}
export const longDate = day => format('{"weekday":"long","day":"numeric","month":"long"}', day)
export function whenOf(day, today) {
  const n = daysBetween(today, day)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  return n > 0 ? `in ${n} days` : `${-n} days ago`
}
export const timeOf = ms => new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit' }).format(ms)

// ---- amounts

export const s = n => (n === 1 ? '' : 's')
export const number = (n, digits = 0) => n.toLocaleString(LOCALE, { maximumFractionDigits: digits })
export const percent = (x, digits = 0) => (x == null ? '–' : `${number(x * 100, digits)}%`)

/** "1 h 20 min" */
export function duration(seconds) {
  const m = Math.round(seconds / 60), h = Math.floor(m / 60)
  if (seconds > 0 && !m) return 'under a minute'
  if (h >= 100) return `${number(h)} h`
  return h ? (m % 60 ? `${h} h ${m % 60} min` : `${h} h`) : `${m} min`
}
/** "1 h 05", where it only has to be seen at a glance */
export const brief = seconds => duration(seconds).replace(/h (\d+) min$/, (_, m) => `h ${m.padStart(2, '0')}`)
/** "1:20:05", or "20:05" */
export function clock(ms) {
  const t = Math.max(0, Math.round(ms / 1000)), h = Math.floor(t / 3600)
  return h ? `${h}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)}` : `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}

/** An amount in a goal's own unit. */
export function amount(kind, n) {
  if (kind === 'book') return `${number(Math.round(n))} page${s(Math.round(n))}`
  if (kind === 'questions') return `${number(Math.round(n))} question${s(Math.round(n))}`
  return duration(n)
}
export const KINDS = { playlist: 'YouTube playlist', book: 'Book', questions: 'Questions', hours: 'Hours' }

export const classes = (...list) => list.filter(Boolean).join(' ')
