import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUFFERING, ENDED, PAUSED, PLAYING, watching } from '../web/app/watching.js'

/** A player as YouTube's script shows it: the true time comes every `news` milliseconds, and is guessed in between, by up to a second. */
function open({ news = 250, look = 250 } = {}) {
  const log = [], on = [], stretches = new Map(); let t = 0, at = 0, rate = 1, is = -1, known = { at: 0, t: 0 }, running = null, counted = 0
  const w = watching({
    started(x) { assert.equal(running, null, 'started twice'); running = x; log.push('start') },
    stopped(x) { assert.notEqual(running, null, 'stopped twice'); assert.ok(x >= running, 'stopped before it started'); counted += x - running; on.push([running, x]); running = null; log.push('stop') },
    stretch(a, b) { stretches.set(a, b) },
  })
  const shown = () => is === PLAYING ? known.at + Math.min((t - known.t) / 1000 * rate, 1) : at
  const seen = () => w.look({ at: shown(), is, rate, now: t }), tell = () => { known = { at, t } }
  const player = {
    /** For so many seconds in a state. The bar runs only if it `moves`. */
    during(seconds, state, moves = state === PLAYING) {
      is = state; tell(); seen()
      for (const end = t + seconds * 1000; t < end;) { t += 50; if (moves) at += 0.05 * rate; if (t % news === 0) tell(); if (t % look === 0) seen() }
      return player
    },
    play: seconds => player.during(seconds, PLAYING), pause: seconds => player.during(seconds, PAUSED), load: seconds => player.during(seconds, BUFFERING),
    /** Another place in the video. */
    to(second) { at = second; tell(); return player },
    speed(x) { rate = x; return player },
    /** Over at this second, though the playlist may give another length. */
    end(length, listed = length) { is = ENDED; at = length; tell(); seen(); w.end(listed, t); return player },
    another(second = 0) { w.open(t); at = second; is = -1; tell(); return player },
    asleep(seconds) { t += seconds * 1000; tell(); return player },
    stop() { w.stop(t); return player },
    /** Seconds counted so far, and what was watched. */
    get counted() { return (counted + (running == null ? 0 : t - running)) / 1000 }, get watched() { return [...stretches].map(([a, b]) => [Math.floor(a), Math.round(b)]) }, log, w,
  }
  return player
}
const near = (a, b, by, text) => assert.ok(Math.abs(a - b) <= by, `${text}: ${a.toFixed(2)}, not ${b}`)

test('the clock runs while the bar does', () => {
  const p = open().load(4).play(60).pause(100).play(30).stop(); near(p.counted, 90, 0.5, 'counted'); assert.deepEqual([p.watched, p.log], [[[0, 90]], ['start', 'stop', 'start', 'stop']])
})

test('from the second it is opened at, and on into the next video', () => {
  const p = open().another(125).load(2).play(20).end(145).another(300).load(1).play(10).stop(); near(p.counted, 30, 0.5, 'counted'); assert.deepEqual(p.watched, [[125, 145], [300, 310]])
  const q = open().play(598).end(598, 600); assert.deepEqual(q.watched, [[0, 600]], 'the end is the end, whatever length the playlist gives')
})

test('faster and slower', () => {
  for (const rate of [0.25, 0.75, 1.5, 2]) { const p = open().speed(rate).play(100).stop(); near(p.counted, 100, 0.5, `counted at ${rate}`); assert.deepEqual(p.watched, [[0, 100 * rate]]) }
  const p = open().play(40).speed(2).play(40).stop(); near(p.counted, 80, 0.5, 'counted'); assert.deepEqual([p.watched, p.log.length], [[[0, 120]], 2])
})

test('going somewhere else in the video is not watching it', () => {
  const p = open().play(30).to(300).load(1.5).play(30).to(10).load(0.5).play(20).stop(); near(p.counted, 80, 1, 'counted'); assert.deepEqual(p.watched, [[0, 30], [300, 330], [10, 30]])
  const q = open().play(30).pause(60).to(80).pause(5).play(10).stop(); near(q.counted, 40, 0.5, 'counted'); assert.deepEqual(q.watched, [[0, 30], [80, 90]], 'nor is it after a pause, however long')
  const r = open().play(30).to(35).play(30).to(60).play(10).stop(); near(r.counted, 70, 1, 'counted'); assert.deepEqual(r.watched, [[0, 30], [35, 65], [60, 70]], 'five seconds with the arrow keys')
  const s = open().play(30).to(600).end(600); assert.deepEqual(s.watched, [[0, 30]], 'to its end')
})

test('loading and advertisements count for nothing, whatever they are called', () => {
  for (const [name, state] of [['loading', BUFFERING], ['not begun', -1], ['playing', PLAYING]]) {
    const p = open().during(20, state, false).play(60).during(15, state, false).play(60).stop(); near(p.counted, 120, 1.5, `counted with an advertisement that says it is ${name}`)
    assert.deepEqual(p.watched, [[0, 120]]); assert.ok(p.log.length <= 6, `${name}: ${p.log}`)
  }
  // With a word from YouTube only once a second, its script guesses the time in between: the bar seems to start again and again.
  const q = open({ news: 1000 }).during(60, PLAYING, false); near(q.counted, 0, 0.01, 'counted in a minute of advertisements'); assert.deepEqual([q.watched, q.log], [[], ['start', 'stop']]); near(q.play(60).stop().counted, 60, 1, 'counted after them'); assert.deepEqual(q.watched, [[0, 60]])
  const r = open().play(60).load(10); assert.equal(r.w.runs, false); near(r.counted, 60, 0.5, 'the clock stands still while it loads')
  const p = open(); for (let i = 0; i < 10; i++) p.play(20).load(2); near(p.stop().counted, 200, 5, 'counted with ten short stops'); assert.deepEqual(p.watched, [[0, 200]])
})

test('in a tab in the background, where everything comes late', () => {
  for (const news of [1000, 2000, 5000]) for (const rate of [1, 2]) { const p = open({ news, look: 1000 }).speed(rate).play(120).stop(); near(p.counted, 120, news / 1000 + 0.5, `counted at ${rate} with news every ${news} ms`); near(p.watched[0][1], 120 * rate, news / 1000 * rate, 'watched'); assert.equal(p.watched.length, 1) }
})

test('a computer that slept has not studied', () => {
  const p = open().play(60).asleep(3600).play(60).stop(); near(p.counted, 120, 0.5, 'counted'); assert.deepEqual(p.watched, [[0, 120]])
})

test('a video over before it began, or stopped without a start', () => {
  const p = open().end(600).another().stop(); assert.deepEqual([p.watched, p.log, p.counted], [[], [], 0])
})
