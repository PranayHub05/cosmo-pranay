// The focus timer's rules. They live here rather than in the page, so a reload, a second tab or a crash
// loses nothing: the page only draws this state and sends what you pressed.
//
// A block on a playlist whose videos can be played here follows the player: it begins paused, runs while the video does, and
// `video` is where that is. The page reports each stretch of it that was watched, and the stretches are saved with the session.
import { need } from './errors.mjs'
import { LONGEST_SESSION } from './store.mjs'

const MIN = 60_000
/** A pause or an overrun this long means you left the desk. It ends the sitting instead of counting as lost time. */
export const SITTING_OVER = 30 * MIN
/** No page has shown the timer for this long: the computer slept or the tab was closed, so ask what to count. */
export const UNSEEN = 3 * MIN
/** A player reports every few seconds. Without a word from it for this long the page is gone, and the video with it. */
export const PLAYER_GONE = 20_000
/** The page notices a moment later that a video started or stopped, and says how long ago that was: up to this. */
const AGO = 60_000
/** Shorter than this is a false start. */
const LEAST = MIN
/** The computer's clock may be put right by a moment. Further back than this, it was set back. */
const SET_BACK = 1000

/** A test has a clock of its own, and only one thing is timed at once. */
const TESTING = 'A mixed test is running. Hand it in or cancel it first.'

/** Time focused so far. */
export const elapsedOf = (s, now) => (s.pausedAt ?? now) - s.startedAt - (s.paused ?? 0)
/** Time left; below zero once it has run over. */
export const leftOf = (s, now) => s.length - elapsedOf(s, now)

/** `alive`: since when the app has been there without a break, if it stays there while nobody looks at it, as on a phone whose screen is off. Then not being seen is no gap. */
export function createTimer(store, { alive = null } = {}) {
  const now = () => store.now()
  /** Counted, so that a page never takes an answer that comes late for news. */
  const put = s => { const next = s && { ...s, rev: (store.read('timer')?.rev ?? 0) + 1 }; store.write('timer', next); return next }
  const minutes = (v, name, most = 480) => { need(typeof v === 'number' && v >= 1 && v <= most, `The ${name} can be from 1 to ${most} minutes.`); return Math.round(v * MIN) }

  /** Somebody set the computer's clock back: the block moves with it, so that what was studied until the page last showed it is still studied. */
  function setBack(s) {
    const last = s && Math.max(s.startedAt, s.pausedAt ?? 0, s.seenAt ?? 0, s.resumedAt ?? 0), by = s ? last - now() : 0
    if (by <= SET_BACK) return s
    const move = s => s && { ...s, startedAt: s.startedAt - by, ...Object.fromEntries(['pausedAt', 'seenAt', 'resumedAt'].filter(k => s[k]).map(k => [k, s[k] - by])), ...(s.away && { away: { from: s.away.from - by, to: s.away.to - by } }),
      ...(s.distractions && { distractions: s.distractions.map(d => ({ ...d, at: d.at - by })) }), ...(s.watched && { watched: s.watched.map(w => ({ ...w, at: w.at - by })) }), ...(s.goesOn && { goesOn: { ...s.goesOn, at: s.goesOn.at - by } }), ...(s.back && { back: move(s.back) }) }
    return put(move(s))
  }

  /** The state now. A break nobody came back from is over by itself. */
  function current() {
    const s = setBack(store.read('timer'))
    if (s?.phase === 'break' && now() - s.startedAt - s.length >= SITTING_OVER) return put(null)
    if (s?.phase === 'focus' && s.video && !s.pausedAt && now() - s.seenAt > PLAYER_GONE) return put({ ...s, pausedAt: s.seenAt, gone: true })
    return s
  }

  /** What a block is about. A pick from today's list says it, but for the topic of a lecture, a book or a set of questions; what isn't given stays as it was in `old`. */
  function what(input, old) {
    if (input.todo_id != null) {
      const { id, kind, goal_id, topic_id } = store.todo(input.todo_id)
      if (topic_id == null && input.topic_id != null) store.topicExists(input.topic_id)
      return { todo_id: id, kind, goal_id, topic_id: topic_id ?? input.topic_id ?? null, note: '' }
    }
    const { todo_id = null, kind = 'study', goal_id = null, topic_id = null } = old ?? {}, now = { todo_id, kind, goal_id, topic_id }
    for (const k of ['kind', 'goal_id', 'topic_id']) if (input[k] !== undefined) now[k] = input[k]
    if (now.goal_id != null) store.goalExists(now.goal_id) // it may have been deleted
    if (now.topic_id != null) store.topicExists(now.topic_id)
    return { ...now, note: input.note ?? '' }
  }

  function begin(input, old, more = {}) {
    const t = now(), s = store.settings(), about = what(input, old), video = videoFor(about, input.item_id)
    return put({ id: t, phase: 'focus', ...about, startedAt: t, length: minutes(input.minutes ?? s.focusMinutes, 'focus time'), paused: 0, pausedAt: video ? t : null, lost: 0, distractions: [], round: 1, seenAt: t, ...(video && { video, watched: [] }), ...more })
  }

  /** The video a block begins with: the one asked for, or where the playlist goes on. Null if there is nothing to play. */
  function videoFor({ kind, goal_id: goalId }, itemId = null) {
    const list = kind === 'study' && goalId != null && store.videos(goalId), asked = list && itemId != null && list.items.find(i => i.id === itemId && i.ref)
    return list ? (asked ? list.from(asked) : list.next) : null
  }

  const written = id => { try { return store.session(id) } catch { return null } } // it may have been deleted meanwhile

  /** Notes that have been rated, or were only written, are done: the next pick on the list follows them. */
  function afterReview({ kind, session_id }) {
    const how = kind === 'review' && written(session_id)?.topics[0]
    if (!how || !(how.rating || how.fresh)) return null
    const next = store.todos().find(t => !t.done)
    need(next, 'That review is done, and nothing else is left on your list.', 409)
    return { todo_id: next.id }
  }

  /** The topic of the block after a break: the same, as you may have put it right in the break. */
  const sameTopic = s => { const w = written(s.session_id); return w ? w.topics[0]?.id ?? null : s.topic_id }

  /** Writes the block down as a session, unless it was a false start. One taken up again after its break goes on in the session it has. */
  function save(s, end) {
    const focus = end - s.startedAt - s.paused, old = s.goesOn && written(s.goesOn.id), clock = Math.round(focus / 1000)
    if (focus < LEAST) return null
    // You may have corrected its time in the break: only what the clock counted since then is added.
    const time = Math.max(0, old && s.goesOn.clock != null ? old.focus_s + clock - s.goesOn.clock : clock), most = time > LONGEST_SESSION
    const parked = s.distractions.filter(d => !old || d.at > s.goesOn.at).map(d => d.note).filter(Boolean).map(n => `- ${n}`)
    const took = { ended_at: end, focus_s: most ? LONGEST_SESSION : time, lost_s: Math.min(86_400, Math.round((s.paused + s.lost) / 1000)), distractions: s.distractions.length, note: [old ? old.note : s.note, ...parked].filter(Boolean).join('\n') }
    if (s.watched) took.watched = s.watched
    if (old && old.started_at > end) took.started_at = s.startedAt // the computer's clock was set back since
    const saved = old ? store.saveSession(took, old.id) : store.saveSession({ goal_id: s.goal_id, topic_id: s.topic_id, todo_id: s.todo_id, kind: { review: 'review', solve: 'questions', other: 'other' }[s.kind], source: 'timer', started_at: s.startedAt, ...took })
    if (s.kind === 'solve') store.takeIn(saved.id, s.startedAt, end)
    return { ...saved, clock, ...(most && { most: LONGEST_SESSION }) }
  }

  /** Time away from the desk: lost if it was short, the end of the sitting if it wasn't. */
  function leave(s, from, to) {
    const { gone, ...rest } = s, back = { ...rest, pausedAt: null, away: null, seenAt: now(), resumedAt: to }
    // Until the video plays for the first time nothing has begun, so there is nothing to lose either.
    if (s.video && from === s.startedAt && !s.paused) return { state: put({ ...back, startedAt: to }) }
    if (to - from < SITTING_OVER) return { state: put({ ...back, paused: s.paused + to - from }) }
    const saved = save(s, from), left = Math.max(MIN, s.length - (from - s.startedAt - s.paused))
    return { state: put({ ...back, id: now(), startedAt: s.away ? now() : to, length: left, paused: 0, lost: 0, distractions: [], note: '', round: 1, goesOn: null, ...(s.watched && { watched: [] }) }), saved }
  }

  const actions = {
    start(input, s) {
      need(s?.phase !== 'focus', 'A session is already running.', 409); need(!store.testing(), TESTING, 409)
      const over = s ? Math.max(0, now() - s.startedAt - s.length) : 0, picked = ['todo_id', 'kind', 'goal_id', 'topic_id'].some(k => input[k] !== undefined)
      // The same as before the break, or something else: then nothing of the block before goes along.
      return { state: begin(s && !picked ? { ...input, ...afterReview(s) } : input, s && !picked ? { ...s, topic_id: sameTopic(s) } : null, s && { round: s.round + 1, lost: over }) }
    },
    /** `gone`: the page was opened again, so nothing has played since the player was last heard of. */
    pause({ ago = 0, gone = false }, s) { focusing(s); return { state: s.pausedAt ? s : put({ ...s, pausedAt: gone && s.video ? s.seenAt : Math.max(s.resumedAt ?? s.startedAt, now() - since(ago)) }) } },
    resume({ ago = 0 }, s) { focusing(s); return s.pausedAt ? leave(s, s.pausedAt, Math.max(s.pausedAt, now() - since(ago))) : { state: s } },
    /** The player is at `to` of a video, and played from `from` until there: nothing, if they are the same. */
    watch({ item_id: itemId, from, to }, s) {
      focusing(s); need(s.video, 'No video belongs to this block.', 409)
      need([itemId, from, to].every(n => Number.isInteger(n) && n >= 0) && from <= to && to < 100_000, 'That is not a part of a video.')
      const video = { item_id: itemId, at: to }, last = s.watched.at(-1)
      if (from === to) return { state: put({ ...s, video, seenAt: now() }) }
      const goesOn = last?.item_id === itemId && from >= last.from_s && from <= last.to_s && to >= last.to_s
      return { state: put({ ...s, video, seenAt: now(), watched: [...(goesOn ? s.watched.slice(0, -1) : s.watched), { item_id: itemId, from_s: goesOn ? last.from_s : from, to_s: to, at: now() }] }) }
    },
    /** The video can't be played here: from now on the clock is worked by hand, as for any other block. What the player saw until then is a session of its own. */
    byhand(_, s) {
      focusing(s)
      const { video, watched = [], ...rest } = s, end = s.pausedAt ?? now(), saved = watched.length ? save(s, end) : null, fresh = { startedAt: now(), resumedAt: now(), length: Math.max(MIN, s.length - elapsedOf(s, end)), paused: 0, pausedAt: null, seenAt: now() }
      return { state: put({ ...rest, ...fresh, ...(saved && { id: now(), lost: 0, distractions: [], note: '', goesOn: null }) }), saved }
    },
    /** Five minutes more, or less; never less than what has passed. */
    adjust({ minutes: by }, s) {
      need(s && typeof by === 'number' && Math.abs(by) <= 240, 'Nothing is running.')
      return { state: put({ ...s, length: Math.max(elapsedOf(s, now()) + MIN, s.length + by * MIN) }) }
    },
    distraction({ note = '' }, s) { focusing(s); need(typeof note === 'string' && note.length <= 300, 'Keep it to a line.'); return { state: put({ ...s, distractions: [...s.distractions, { at: now(), note: note.trim() }] }) } },
    /** Changes what is being studied while it runs. */
    set(input, s) { need(s, 'Nothing is running.'); return { state: put({ ...s, ...what(input, s), note: input.note ?? s.note ?? '' }) } },

    /** The block is done: written down, and the break begins. `atZero` when the countdown ran out by itself. */
    finish({ atZero = false }, s) {
      focusing(s)
      const { breakMinutes, longBreakMinutes, longBreakEvery } = store.settings(), zero = s.startedAt + s.paused + s.length
      // A tab in the background can be late: what ran out by itself ended when it ran out.
      const end = s.pausedAt ?? (atZero ? Math.min(now(), zero) : now()), saved = save(s, end)
      if (!saved) return { state: put(null), saved, short: true }
      const long = longBreakEvery > 0 && s.round % longBreakEvery === 0
      return { saved, state: put({ id: now(), phase: 'break', startedAt: atZero ? end : now(), length: (long ? longBreakMinutes : breakMinutes) * MIN, long, round: s.round, todo_id: s.todo_id, kind: s.kind, goal_id: s.goal_id, topic_id: s.topic_id, session_id: saved.id, clock: saved.clock, back: s }) }
    },
    /** "I'm not done": the block goes on as if the break never began, with whatever was written down about it. */
    back({ minutes: more = 10 }, s) {
      need(s?.phase === 'break' && s.back, 'There is no block to go back to.', 409); need(!store.testing(), TESTING, 409)
      // A video stopped for the break: it goes on when it plays again.
      const was = { ...s.back, id: now(), goesOn: { id: s.session_id, at: s.startedAt, clock: s.clock }, pausedAt: s.back.video ? s.startedAt : null, away: null, seenAt: now() }
      return { state: put({ ...was, length: Math.max(was.length, elapsedOf(was, now()) + minutes(more, 'extra time')) }) }
    },
    /** Done for now. */
    stop(_, s) {
      need(s, 'Nothing is running.', 409)
      const saved = s.phase === 'focus' ? save(s, s.pausedAt ?? now()) : null
      return { state: put(null), saved, short: s.phase === 'focus' && !saved }
    },
    discard(_, s) { focusing(s); return { state: put(null) } },

    /** A page is showing the timer. After a gap it asks instead of assuming. */
    seen(_, s) {
      if (s?.phase !== 'focus' || s.video) return { state: s } // a player speaks for itself
      const gap = !s.pausedAt && !s.away && now() - s.seenAt > UNSEEN && !(alive != null && s.seenAt >= alive)
      return { state: put({ ...s, seenAt: now(), ...(gap && { away: { from: s.seenAt, to: now() } }) }) }
    },
    /** The answer to that: `studied` counts it, otherwise it was time away. `stop` ends the session where it was last seen. */
    away({ studied = false, stop = false }, s) {
      focusing(s)
      need(s.away, 'That was already answered.', 409)
      if (stop) { const saved = save(s, s.away.from); return { state: put(null), saved, short: !saved } }
      return studied ? { state: put({ ...s, away: null, seenAt: now() }) } : leave(s, s.away.from, s.away.to)
    },
  }
  const focusing = s => need(s?.phase === 'focus', 'No focus session is running.', 409)
  const since = ago => { need(Number.isInteger(ago) && ago >= 0 && ago <= AGO, 'That is not a moment ago.'); return ago }

  /** What was being typed about a distraction when the block ended. */
  const withParked = (s, { parked }) => (s?.phase === 'focus' && typeof parked === 'string' && parked.trim() ? { ...s, distractions: [...s.distractions, { at: now(), note: parked.trim().slice(0, 300) }] } : s)

  /** `id` is the block the button belonged to: a second tab can't end the next one by mistake. The session and the clock are written together, or neither. */
  const act = (action, input = {}) => store.together(() => {
    const s = current()
    need(Object.hasOwn(actions, action), 'Unknown timer action.')
    need(input.id == null || input.id === s?.id, 'That block has already ended.', 409)
    return actions[action](input, withParked(s, input))
  })

  return {
    current, act,
    /** The time is up, and perhaps no page is open that would notice: the break begins, or after it the next block, if you have it so. A video ends by itself. */
    due() {
      const s = current(), { atZero, autoFocus } = store.settings()
      if (!s || s.pausedAt || s.away || s.video || leftOf(s, now()) > 0) return
      if (s.phase === 'focus' && atZero === 'break') act('finish', { id: s.id, atZero: true })
      else if (s.phase === 'break' && autoFocus && leftOf(s, now()) > -MIN) act('start', { id: s.id })
    },
    /** What there is to show where the page isn't, such as beside the phone's own clock. `ends` is when it reaches zero, `left` what remains of one that stands still. */
    face() {
      const s = current(); if (!s) return null
      const { atZero, chime, keepAwake } = store.settings(), name = (table, column, id) => id != null && store.db.prepare(`select ${column} name from ${table} where id = ?`).get(id)?.name, on = s.phase === 'focus', paused = Boolean(s.pausedAt || s.away)
      return { id: s.id, phase: s.phase, about: name('topics', 'name', s.topic_id) || name('goals', 'title', s.goal_id) || '', paused, ends: paused ? null : s.startedAt + (s.paused ?? 0) + s.length, left: paused ? leftOf(s, s.pausedAt ?? s.away.from) : null,
        video: Boolean(s.video), goesOn: on && atZero === 'overtime', chime: chime !== 'off', awake: on && !paused && keepAwake }
    },
    /** Questions answered in the break made its session longer. That is no correction of yours: if the block goes on, the break counts, and they are in it. */
    longer(id, seconds) { const s = store.read('timer'); if (s?.phase === 'break' && s.session_id === id && s.clock != null) put({ ...s, clock: s.clock + seconds }) },
  }
}
