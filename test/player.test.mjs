import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { PLAYER_GONE, createTimer, elapsedOf, leftOf } from '../server/timer.mjs'
import { newlySeen, videosOf } from '../server/plan.mjs'

const MIN = 60_000, START = new Date(2026, 11, 27, 10).getTime()
/** A playlist of three videos of 10, 5 and 15 minutes, and a clock to watch it with. */
function open({ refs = true, settings = {} } = {}) {
  const c = { t: START }, store = createStore(openDb(':memory:'), { clock: () => c.t }), timer = createTimer(store); store.saveSettings(settings)
  const { id } = store.addGoal({ kind: 'playlist', title: 'Networks', items: [600, 300, 900].map((seconds, i) => ({ title: `V${i + 1}`, seconds, ref: refs ? `video-${i + 1}` : '' })) }), [a, b, d] = store.goal(id).items.map(i => i.id), topic = store.topics()[0].id
  const pass = seconds => { c.t += seconds * 1000 }, act = (action, input) => timer.act(action, input), start = more => act('start', { goal_id: id, topic_id: topic, ...more }).state
  /** Plays a video from one second to another at a speed, as the page would report it: every five seconds. */
  const play = (item_id, from, to, speed = 1) => { act('resume'); for (let at = from; at < to;) { const next = Math.min(to, at + 5 * speed); pass((next - at) / speed); act('watch', { item_id, from: Math.floor(at), to: Math.floor(next) }); at = next } return act('pause').state }
  return { c, store, timer, id, a, b, d, topic, pass, act, start, play, goal: () => store.goal(id), log: () => store.sessions({ from: '2026-12-01', to: '2027-12-31' }) }
}
const session = s => [s.focus_s, s.amount]

test('the clock waits for the video, runs while it plays, and stops with it', () => {
  const { start, act, pass, play, c, a, topic, goal, log } = open(); let s = start()
  assert.deepEqual([s.video, s.pausedAt, elapsedOf(s, c.t), s.topic_id], [{ item_id: a, at: 0 }, c.t, 0, topic])
  pass(8); s = act('resume').state; assert.deepEqual([elapsedOf(s, c.t), s.paused], [0, 0], 'loading is neither study nor lost time')
  play(a, 0, 120); pass(30); s = play(a, 120, 200); assert.deepEqual([elapsedOf(s, c.t) / 1000, s.watched.length, s.video], [200, 1, { item_id: a, at: 200 }])
  act('stop'); assert.deepEqual([log().map(session), log()[0].lost_s, log()[0].topics[0].id], [[[200, 200]], 30, topic]); assert.deepEqual([goal().plan.done, goal().next_video, goal().items.map(i => i.seen)], [200, { item_id: a, at: 200 }, [200, 0, 0]])
  assert.deepEqual(start().video, { item_id: a, at: 200 }, 'the next session begins where this one ended')
})

test('the page notices a moment later, and says so', () => {
  const { start, act, pass, c } = open(); start(); pass(10); let s = act('resume', { ago: 2000 }).state; assert.equal(elapsedOf(s, c.t), 2000)
  pass(15); s = act('pause', { ago: 5000 }).state; assert.equal(elapsedOf(s, c.t), 12_000); s = act('resume').state; pass(1); s = act('pause', { ago: 30_000 }).state; assert.equal(elapsedOf(s, c.t), 12_000, 'never from before it went on')
  for (const ago of [-1, 1.5, 90_000, 'x']) assert.throws(() => act('resume', { ago }), /moment ago/)
})

test('one video after the other, on one topic', () => {
  const { start, play, act, a, b, d, goal, log } = open(); start(); play(a, 0, 600); act('watch', { item_id: b, from: 0, to: 0 }); play(b, 0, 290); const s = act('watch', { item_id: d, from: 0, to: 0 }).state
  assert.deepEqual([s.video, s.watched.map(w => [w.item_id, w.from_s, w.to_s])], [{ item_id: d, at: 0 }, [[a, 0, 600], [b, 0, 290]]]); play(d, 0, 60); act('finish')
  assert.deepEqual(log().map(session), [[950, 960]], 'the last ten seconds of a video are not worth waiting for'); assert.deepEqual([goal().items.map(i => i.done), goal().next_video], [[true, true, false], { item_id: d, at: 60 }])
})

test('study time is real time, and the playlist goes by the video', () => {
  const { start, play, act, a, log, goal } = open(); start(); play(a, 0, 300, 1.5); act('stop'); assert.deepEqual([log().map(session), goal().plan.remaining], [[[200, 300]], 1500])
})

test('skipping ahead is nothing watched, and watching again no progress', () => {
  const { start, play, act, a, d, log, goal } = open(); start(); play(a, 0, 100); play(a, 400, 450); act('stop'); assert.deepEqual([log().map(session), goal().next_video, goal().items[0].seen], [[[150, 150]], { item_id: a, at: 450 }, 150])
  start({ item_id: a }); play(a, 50, 150); act('stop'); assert.deepEqual([session(log()[0]), goal().items[0].seen], [[100, 50], 200]); assert.deepEqual(start({ item_id: d }).video, { item_id: d, at: 0 }, 'any video can be chosen')
})

test('when the page is gone the clock stops where it was last heard of', () => {
  const { start, act, play, pass, timer, c, a, log, goal } = open(); start(); act('resume'); pass(5); act('watch', { item_id: a, from: 0, to: 5 }); pass(PLAYER_GONE / 1000 - 1); assert.equal(timer.current().pausedAt, null)
  pass(2 * 3600); const s = timer.current(); assert.deepEqual([elapsedOf(s, c.t), s.away ?? null], [5000, null], 'no need to ask: nothing played')
  const { state, saved } = act('resume'); assert.deepEqual([saved, state.watched, leftOf(state, c.t) / MIN > 89], [null, [], true], 'too short to keep, and hours later it is another sitting'); play(a, 5, 200); act('stop'); assert.deepEqual([log().map(session), goal().next_video.at], [[[195, 195]], 200])
})

test('only the player speaks for the video, not another window that shows the clock', () => {
  const { start, act, pass, timer, c, a } = open(); start(); act('resume'); pass(5); act('watch', { item_id: a, from: 0, to: 5 }); pass(12); act('seen'); pass(12); let s = timer.current(); assert.deepEqual([elapsedOf(s, c.t), s.gone], [5000, true])
  s = act('resume').state; assert.deepEqual([s.gone, s.pausedAt], [undefined, null], 'it plays after all'); pass(5); act('watch', { item_id: a, from: 5, to: 10 }); pass(8)
  s = act('pause', { gone: true }).state; assert.equal(elapsedOf(s, c.t), 10_000, 'opened again: nothing has played since the last word')
})

test('every state is newer than the one before, so that a late answer is known as one', () => {
  const { start, act, play, a, timer } = open(); const seen = [start().rev, act('resume').state.rev, act('watch', { item_id: a, from: 0, to: 5 }).state.rev, act('pause').state.rev]; assert.deepEqual(seen, seen.toSorted((x, y) => x - y)); assert.equal(new Set(seen).size, 4); play(a, 5, 100); const last = timer.current().rev; assert.ok(act('finish').state.rev > last)
})

test('a long pause ends the sitting, with what was watched in it', () => {
  const { start, act, play, pass, a, log } = open(); start(); play(a, 0, 300); pass(3600); const { saved, state } = act('resume'); assert.ok(saved); assert.deepEqual([log().map(session), state.watched, state.video.at], [[[300, 300]], [], 300])
  play(a, 300, 400); act('stop'); assert.deepEqual(log().map(session), [[100, 100], [300, 300]])
})

test('back from the break, the block goes on with its video', () => {
  const { start, act, play, pass, c, a, b, log } = open({ settings: { focusMinutes: 10 } }); start(); play(a, 0, 600); let s = act('finish').state; assert.equal(s.phase, 'break'); pass(120)
  s = act('back', { minutes: 5 }).state; assert.deepEqual([Boolean(s.pausedAt), elapsedOf(s, c.t) / 1000, leftOf(s, c.t) / MIN], [true, 600, 5]); play(b, 0, 60); act('stop'); assert.deepEqual([log().map(session), log()[0].lost_s], [[[660, 660]], 120], 'one session, and nothing counted twice')
  s = start(); play(b, 60, 200); act('finish'); assert.deepEqual(act('start').state.video, { item_id: b, at: 200 }, 'after a break too')
})

test('what cannot be played here is watched by hand', () => {
  const { start, act, play, pass, a, log, goal } = open(); start(); let s = act('byhand').state; assert.deepEqual([s.video, s.pausedAt], [undefined, null]); pass(120); act('stop'); assert.deepEqual(log().map(session), [[120, 120]])
  start(); play(a, 120, 300); const out = act('byhand'); assert.ok(out.saved); pass(240); act('stop'); assert.deepEqual([log().map(session), goal().plan.done], [[[240, 240], [180, 180], [120, 120]], 540]); assert.throws(() => act('watch', { item_id: a, from: 0, to: 1 }), /No focus|No video/)
  const typed = open({ refs: false }); s = typed.start(); assert.deepEqual([s.video, s.pausedAt, typed.goal().next_video], [undefined, null, undefined], 'a playlist typed in by hand is as it was')
})

test('hours from before count as the first videos', () => {
  const { store, id, topic, goal, start, play, act, a, b, c } = open(); store.saveSession({ goal_id: id, topic_id: topic, started_at: c.t, focus_s: 700 }); assert.deepEqual([goal().items.map(i => [i.seen, i.done]), goal().next_video], [[[600, true], [100, false], [0, false]], { item_id: b, at: 100 }])
  start(); play(b, 100, 300); act('stop'); assert.deepEqual([goal().plan.done, goal().items.map(i => i.done)], [900, [true, true, false]], 'the hours fill what the player has not seen'); assert.equal(a, goal().items[0].id)
})

test('the last video finishes the playlist, and deleting a session takes its videos back', () => {
  const { store, id, start, play, act, a, b, d, goal, log } = open(); start(); play(a, 0, 575); play(b, 0, 290); play(d, 0, 860); act('stop'); assert.deepEqual([goal().status, goal().plan.remaining, goal().next_video], ['done', 0, null])
  assert.equal(start().video, undefined, 'nothing is left to play'); act('discard'); const { id: last } = log()[0]; store.saveSession({ focus_s: 60 }, last); assert.equal(goal().status, 'done', 'changing the hours does not unwatch anything')
  store.removeSession(last); assert.deepEqual([goal().status, goal().plan.done, goal().next_video, store.db.prepare('select count(*) n from watched').get().n], ['active', 0, { item_id: a, at: 0 }, 0])
  start(); play(a, 0, 100); act('stop'); store.saveSession({ goal_id: null }, log()[0].id); assert.equal(store.videos(id).items[0].seen, 0, 'a session that was about something else has no videos')
})

test('what was watched goes with an export', async () => {
  const one = open(); one.start(); one.play(one.a, 0, 250); one.act('stop'); const two = open(); await two.store.importAll(JSON.parse(JSON.stringify(one.store.exportAll())))
  assert.deepEqual(two.store.goal(one.id).next_video, { item_id: one.a, at: 250 })
})

test('stretches are taken as they are, or not at all', () => {
  const { start, act, a, store } = open(); start()
  for (const bad of [{ item_id: a, from: 5, to: 2 }, { item_id: a, from: -1, to: 2 }, { item_id: a, from: 0.5, to: 2 }, { item_id: a, from: 0, to: 1e9 }, { from: 0, to: 1 }]) assert.throws(() => act('watch', bad), /not a part of a video/)
  const s = store.saveSession({ goal_id: store.goals()[0].id, started_at: START, focus_s: 100, watched: [{ item_id: 999, from_s: 0, to_s: 50, at: 1 }] }); assert.equal(store.session(s.id).amount, 100, 'one of another playlist is not ours')
  const videos = [{ id: 1, seconds: 100 }], w = (from_s, to_s, at) => ({ id: at, item_id: 1, from_s, to_s, at }); assert.deepEqual([newlySeen(videos, [], [w(0, 40, 1), w(20, 60, 2)]), newlySeen(videos, [w(0, 60, 1)], [w(50, 96, 2)]), videosOf(videos, [w(0, 40, 1), w(10, 20, 2)], 40).next], [60, 40, { item_id: 1, at: 20 }], 'the latest stretch says where to go on')
})
