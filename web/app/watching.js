// What a progress bar says about watching: when it runs, and which stretches of the video were played. It has neither a player
// nor a clock of its own, so that every case can be tried without them (test/watching.test.mjs).

/** What YouTube calls the states of a player. */
export const ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3
/** The bar may stand still for so long, in milliseconds, before the clock does too: a video that loads, or an advertisement. Nothing is counted for it, as the clock is stopped at the moment the bar was. */
const STILL = 3000
/** How often a stretch is told while it goes on. The server takes the page for closed after 20 seconds without a word. */
const EVERY = 5000
/** Between two messages from YouTube its script guesses the time, up to a second ahead. So a bar that came no further than this may not be running at all. */
const GUESS = 1.2
/** A step longer than what can have been played, by more than this many seconds, is you going somewhere else in the video. */
const JUMP = 2

/**
 * `tell` hears of it: `started(since)` and `stopped(since)`, with the moment it happened, and `stretch(from, to)` in seconds of
 * the video. A stretch is told again and again while it goes on, always from where it began.
 */
export function watching(tell) {
  let from = null, high = 0, moved = 0 // the stretch: where it began, how far it came, and when it last did
  let runs = false, since = 0, began = 0, wary = false // the clock: since when, where the bar was then, and whether the last start was none
  let looked = null, was = null, can = 0, told = 0 // the last look, how far the bar can have come since it moved, and when the stretch was last told

  const stretch = now => { if (from != null) { told = now; tell.stretch(from, high) } }
  const place = at => { from = null; high = at; can = 0; wary = false }
  function stop(now, still = false) {
    if (!runs) return
    runs = false
    if (still && high - began <= GUESS) { high = began; wary = true; return tell.stopped(since) } // it never ran
    stretch(now); tell.stopped(moved)
  }

  return {
    get runs() { return runs },
    /** What is being watched, from where to where; null before anything was played. */
    get stretch() { return from == null ? null : [from, high] },
    /** Another video is on its way. */
    open(now) { stop(now); from = null; looked = null },
    /** The bar is `at` this second, in this state and at this speed. To be called a few times a second. */
    look({ at, is, rate, now }) {
      if (looked == null) { if (is === PLAYING) { place(at); looked = now; was = is } return }
      if (was === PLAYING) can += (now - looked) / 1000 * rate
      looked = now; was = is
      const step = at - high, then = now - step / rate * 1000 // when it moved off, to be here now
      if (step > can + JUMP || step < -JUMP) { stop(now); place(at) }
      else if (step > 0 && (runs || (is === PLAYING && step > (wary ? GUESS : 0)))) {
        if (then - moved > 1000) stop(now) // it stood still for a moment
        if (!runs) { runs = true; since = then; began = high; told = now; tell.started(then) }
        from ??= high; high = at; moved = now; can = 0
      }
      if (is === PAUSED || is === ENDED) stop(now)
      else if (runs && now - moved > STILL) stop(now, true)
      else if (runs && now - told > EVERY) stretch(now)
    },
    /** Whatever the bar does, the clock stops: you pressed Stop, or the page closes. */
    stop,
    /** The video is over: what was played of it goes up to its end. */
    end(length, now) { stop(now); if (from != null) { high = Math.max(high, length); stretch(now); from = null } },
  }
}
