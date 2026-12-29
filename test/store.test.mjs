import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MIGRATIONS, openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { agenda } from '../server/today.mjs'
import { addDays } from '../server/days.mjs'

const at = (d, h = 10, m = 0) => new Date(2026, 11, d, h, m).getTime()
function open(t = at(27)) {
  const c = { t }, store = createStore(openDb(':memory:'), { clock: () => c.t })
  return { store, c, subject: n => store.subjects().find(s => s.name === n), study: (d, minutes, over = {}) => store.saveSession({ started_at: at(d, 9), focus_s: minutes * 60, ...over }) }
}
const named = (store, name) => store.topics().find(t => t.title === name)

test('a book: its pages move it along and bring their topic back the next day, and it finishes itself', () => {
  const { store, c, subject, study } = open()
  const os = subject('Operating System').id, threads = named(store, 'Processes and threads').id
  const { id } = store.addGoal({ kind: 'book', title: 'Galvin', total: 60, subject_id: os, deadline: '2026-12-29', items: [{ title: 'Processes', page_from: 1 }, { title: 'Deadlocks', page_from: 31 }] })
  assert.deepEqual(store.goal(id).items.map(i => [i.title, i.page_from, i.page_to]), [['Processes', 1, 30], ['Deadlocks', 31, 60]])
  assert.deepEqual([store.goal(id).plan.quota, store.goal(id).last_topic, store.goals()[0].next], [20, null, 'Processes'])

  const a = study(27, 60, { goal_id: id, topic_id: threads, from_at: 1, to_at: 20 })
  assert.deepEqual((({ status, due, lastRating, reviews }) => [status, due, lastRating, reviews])(store.topic(threads)), ['learning', '2026-12-28', null, 0])
  c.t = at(28)
  study(28, 60, { goal_id: id, topic_id: threads, from_at: 25, to_at: 30, rating: 9 })
  assert.deepEqual(store.topic(threads).material, [{ goal_id: id, title: 'Galvin', kind: 'book', seconds: 7200, pages: [[1, 20], [25, 30]] }], 'what to go over before a review')
  study(28, 60, { goal_id: id, from_at: 21, to_at: 24 })
  assert.deepEqual([store.goal(id).last_topic, store.goals()[0].next], [threads, 'Deadlocks'])
  assert.equal(study(28, 30, { goal_id: id, from_at: 31, to_at: 60 }).finished, true)
  assert.deepEqual([store.goal(id).status, store.goal(id).finished_day], ['done', '2026-12-28'])
  store.removeSession(a.id)
  assert.equal(store.goal(id).status, 'active', 'pages 1-20 are unread again')
})

test('what comes back the next day: pages do, a lecture only once you say you made notes', () => {
  const { store, study } = open(at(28, 20)), list = store.addGoal({ kind: 'playlist', title: 'TOC', items: [{ title: 'a', seconds: 3600 }, { title: 'b', seconds: 3600 }] }).id, book = store.addGoal({ kind: 'book', title: 'B', total: 90 }).id
  const [a, b, c, d, e, f] = store.topics(), status = t => store.topic(t.id).status
  study(27, 30, { goal_id: list, topic_id: a.id }); assert.equal(status(a), 'new', 'only watched')
  study(27, 30, { goal_id: list, topic_id: b.id, fresh: true }); assert.equal(status(b), 'learning')
  study(28, 30, { goal_id: list, topic_id: c.id }); assert.equal(status(c), 'learning', 'as you said last time')
  study(28, 30, { goal_id: book, topic_id: d.id }); assert.equal(status(d), 'learning')
  study(28, 30, { topic_id: e.id }); assert.equal(status(e), 'new', 'a lecture from elsewhere has a last time of its own')
  study(28, 30, { topic_id: e.id, fresh: true }); study(28, 30, { topic_id: f.id }); assert.equal(status(f), 'learning')
})

test('every topic has its lectures, its books, its notes and its questions', () => {
  const { store, study } = open(at(28, 20)), [t] = store.topics(), list = store.addGoal({ kind: 'playlist', title: 'DM', items: [{ title: 'a', seconds: 36000 }] }).id, book = store.addGoal({ kind: 'book', title: 'Rosen', total: 90 }).id
  const parts = () => (({ time, lectureDay, solved, solvedDay, marked, correct, status, lastRating, seconds }) => ({ time, lectureDay, solved, solvedDay, marked, correct, status, lastRating: lastRating ?? null, seconds }))(store.topic(t.id))
  assert.deepEqual(parts(), { time: { lecture: 0, book: 0, notes: 0, pyqs: 0 }, lectureDay: null, solved: 0, solvedDay: null, marked: 0, correct: 0, status: 'new', lastRating: null, seconds: 0 })
  study(26, 60, { goal_id: list, topic_id: t.id }); study(27, 30, { topic_id: t.id }); study(27, 30, { goal_id: book, topic_id: t.id, from_at: 1, to_at: 9, fresh: false })
  study(27, 45, { topic_id: t.id, kind: 'questions', amount: 12, correct: 6 }); study(28, 10, { topic_id: t.id, kind: 'questions', amount: 3 })
  assert.equal(parts().status, 'new', 'neither lectures nor questions are notes')
  study(28, 20, { topic_id: t.id, kind: 'review', rating: 8 })
  assert.deepEqual(parts(), { time: { lecture: 5400, book: 1800, notes: 1200, pyqs: 3300 }, lectureDay: '2026-12-27', solved: 15, solvedDay: '2026-12-28', marked: 12, correct: 6, status: 'fresh', lastRating: 8, seconds: 11700 })
  assert.deepEqual(store.topic(t.id).material.map(m => [m.title, m.seconds, m.pages]), [['DM', 3600, []], ['Rosen', 1800, [[1, 9]]]], 'where it was learned from')
})

test('one session, one topic, one rating: it sets the next review, and can be changed', () => {
  const { store, c, study } = open(at(28)), [t, other] = store.topics(), of = x => store.topic(x.id)
  const s = study(27, 25, { topic_id: t.id, kind: 'review', rating: 8 })
  assert.deepEqual([of(t).status, of(t).lastDay, of(t).lastRating, of(t).choices.length, of(t).left], ['fresh', '2026-12-27', 8, 10, 4])
  assert.ok(of(t).curve.length > 10)
  store.saveSession({ rating: 2 }, s.id)
  assert.deepEqual([of(t).status, of(t).due], ['learning', '2026-12-28'])
  store.saveSession({ note: 'only the note' }, s.id)
  assert.equal(of(t).lastRating, 2, 'an edit that says nothing about it leaves the rating')
  assert.deepEqual([store.session(s.id).kind, store.session(s.id).subject_id], ['review', t.subject_id])
  store.saveSession({ topic_id: other.id }, s.id)
  assert.deepEqual([of(t).status, of(other).lastRating], ['new', 2])
  c.t = at(30); study(30, 20, { topic_id: other.id, kind: 'review', rating: 1 })
  assert.equal(of(other).lapses, 1)
  store.editTopic(other.id, { paused: true })
  assert.equal(agenda(store).scheduled.notes.length, 0)
  store.removeSession(s.id)
  assert.equal(of(other).reviews, 1)
  assert.throws(() => study(28, 5, { topic_id: t.id, rating: 11 }), /whole number from 1 to 10/)
  assert.throws(() => study(28, 5, { rating: 5 }), /Choose the topic/)
  assert.throws(() => study(28, 5, { topic_id: 9999, rating: 5 }), /no longer exists/)
})

test('today’s list holds what you pick, and the schedule only offers', () => {
  const { store, c, study } = open(at(28)), os = store.subjects().find(s => s.short === 'OS'), [a, b] = os.topics, day = () => agenda(store), notes = () => day().scheduled.notes.map(t => t.id), books = () => day().scheduled.books.map(g => g.title)
  study(27, 60, { topic_id: a.id, fresh: true }); study(27, 60, { topic_id: b.id, fresh: true }); study(27, 60, { topic_id: os.topics[2].id, fresh: false })
  assert.deepEqual([day().list.length, day().topics.review.map(t => t.id), day().topics.started, notes()], [0, [a.id, b.id], [], [a.id, b.id]], 'one was only watched: nothing to review')
  const one = store.addTodo({ kind: 'review', topic_id: a.id })
  assert.equal(store.addTodo({ kind: 'review', topic_id: a.id }).id, one.id, 'picked twice is picked once')
  assert.deepEqual([day().list.map(t => [t.topic.title, t.done]), notes()], [[[a.title, false]], [b.id]])
  study(28, 20, { topic_id: a.id, kind: 'review', rating: 7, todo_id: one.id })
  assert.deepEqual([day().list.map(t => [t.done, t.seconds]), day().topics.review.map(t => t.id), day().topics.done.map(t => [t.id, t.rating]), day().done], [[[true, 1200]], [b.id], [[a.id, 7]], 1200])

  const book = store.addGoal({ kind: 'book', title: 'Galvin', total: 500, subject_id: os.id }).id, pyq = store.addGoal({ kind: 'questions', title: 'PYQs', total: 900 }).id
  assert.equal(store.addTodo({ kind: 'solve', topic_id: b.id }).goal_id, pyq, 'questions on a topic count towards the set')
  assert.equal(store.addTodo({ kind: 'study', goal_id: pyq }).kind, 'solve')
  const read = store.addTodo({ kind: 'study', goal_id: book })
  for (const t of [b, a, b]) study(28, 30, { goal_id: book, topic_id: t.id, todo_id: read.id, fresh: false })
  assert.deepEqual([day().list.find(t => t.id === read.id).about, day().list.find(t => t.id === read.id).goal.last_topic], [[b.title, a.title], b.id], 'what it was used for so far')
  store.sessions({ from: '2026-12-28', to: '2026-12-28' }).filter(s => s.todo_id === read.id).forEach(s => store.removeSession(s.id))
  assert.deepEqual(books(), [], 'it is on the list')
  store.orderTodos([read.id, one.id]); assert.equal(day().list[0].id, read.id)

  c.t = at(29)
  assert.deepEqual([day().list, books()], [[], ['Galvin']], 'a new day starts empty, with the book on the schedule again')
  store.addTodo({ kind: 'study', goal_id: book }); assert.deepEqual(books(), [])
  store.removeTodo(day().list[0].id); assert.equal(day().list.length, 0)
  assert.throws(() => store.addTodo({ kind: 'review', goal_id: book }), /topic to review/)
  assert.throws(() => store.addTodo({ kind: 'nap', topic_id: a.id }), /Choose a topic/)
  assert.throws(() => store.addTodo({ kind: 'study' }), /Choose a topic/)
})

test('the notes to pick from come with their memory, the most forgotten first', () => {
  const { store, study } = open(at(28, 20)), [a, b, c] = store.topics(), ago = (t, days, rating) => store.saveSession({ topic_id: t.id, kind: 'review', rating, started_at: at(28, 20) - days * 86_400_000, focus_s: 1500 })
  ago(a, 30, 8); ago(b, 60, 8); study(27, 60, { topic_id: c.id, fresh: true })
  const day = agenda(store), of = day.scheduled.notes
  assert.deepEqual(of.map(t => t.title), [b, a, c].map(t => t.title))
  assert.ok(of.every((t, i) => !i || t.memory.recall >= of[i - 1].memory.recall)); assert.deepEqual(of.map(t => t.memory.guess), [false, false, true])
  assert.equal(of[0].memory.recall, of[0].recall)
})

test('more notes due than a day holds: some get another day', () => {
  const { store } = open(at(28, 20)), topics = store.topics().slice(0, 9)
  store.saveSettings({ targetMinutes: 210 })
  for (const t of topics) store.saveSession({ topic_id: t.id, kind: 'review', rating: 7, started_at: at(10), focus_s: 1500 })
  const day = agenda(store)
  assert.deepEqual([day.scheduled.notes.length, day.topics.review.length, day.topics.later.length], [4, 4, 5])
  assert.ok(day.topics.later.every(t => t.due > '2026-12-28'), 'and the day window can say which')
})

test('which topics are new today, to be reviewed, reviewed, and up later', () => {
  const { store, study } = open(at(28, 20)), [a, b, c, d] = store.topics(), of = k => agenda(store).topics[k].map(t => t.title)
  study(27, 60, { topic_id: a.id, fresh: true }); study(28, 20, { topic_id: c.id, kind: 'questions', amount: 3, correct: 1 })
  assert.deepEqual([of('started'), of('review')], [[], [a.title]], 'questions alone start nothing')
  study(28, 30, { topic_id: b.id, fresh: true }); study(28, 45, { topic_id: b.id }); study(28, 45, { topic_id: a.id, fresh: false })
  assert.deepEqual([of('started'), agenda(store).topics.started[0].seconds], [[b.title], 75 * 60], 'new on the day of its first lecture, and only then')
  study(28, 20, { topic_id: a.id, kind: 'review' })
  assert.deepEqual([of('review'), of('done')], [[a.title], []], 'not rated: still to do')
  study(28, 20, { topic_id: a.id, kind: 'review', rating: 2 })
  assert.deepEqual([of('review'), agenda(store).topics.done.map(t => [t.title, t.rating])], [[], [[a.title, 2]]])
  study(28, 50, { topic_id: d.id, goal_id: store.addGoal({ kind: 'book', title: 'Rosen', total: 100 }).id, from_at: 1, to_at: 9, rating: 8 })
  assert.deepEqual([of('started'), of('done')], [[b.title, d.title], [a.title, d.title]], 'read for the first time and explained at once is both')
})

test('the day you aim for goes to notes first, then to lectures and books by the time they still take', () => {
  const { store, study } = open(at(28)), [os, networks] = ['OS', 'Networks'].map(n => store.subjects().find(s => s.short === n)), day = () => agenda(store).scheduled, hours = () => day().lectures.map(g => [g.title, g.short, g.seconds / 3600])
  store.saveSettings({ targetMinutes: 240 })
  assert.deepEqual(day(), { lectures: [], notes: [], books: [], again: null }, 'nothing to schedule')
  const tcp = store.addGoal({ kind: 'playlist', title: 'TCP', subject_id: networks.id, total: 30 * 3600 }).id
  assert.deepEqual(hours(), [['TCP', 'Networks', 4]], 'one playlist gets all of it')
  study(27, 60, { topic_id: os.topics[0].id, fresh: true })
  assert.deepEqual([hours()[0][2].toFixed(2), day().notes.map(t => t.short)], ['3.58', ['OS']], 'less the time for a review')
  store.addGoal({ kind: 'playlist', title: 'IP', subject_id: networks.id, total: 10 * 3600 })
  assert.deepEqual(hours().map(h => h[2].toFixed(2)), ['2.67', '0.92'], 'three times as much left, three times the share')
  const book = store.addGoal({ kind: 'book', title: 'Galvin', total: 300, subject_id: os.id, per_day: 12 }).id
  assert.deepEqual(day().books.map(g => [g.title, g.from, g.to]), [['Galvin', 1, 12]], 'a plan of its own is kept')
  assert.ok(hours()[0][2] < 2.6)
  study(28, 40, { goal_id: book, topic_id: os.topics[1].id, from_at: 1, to_at: 5 })
  assert.deepEqual(day().books.map(g => [g.from, g.to]), [[6, 12]], 'the rest of today')
  study(28, 60, { goal_id: book, topic_id: os.topics[1].id, from_at: 6, to_at: 12 })
  study(28, 200, { goal_id: tcp, topic_id: networks.topics[0].id })
  assert.deepEqual([day().books, hours().map(h => h[0])], [[], ['IP']], 'done for today')
  store.saveSettings({ studyDays: [true, false, true, true, true, true, true] })
  assert.deepEqual([hours(), day().books.map(g => g.from)], [[['TCP', 'Networks', 0], ['IP', 'Networks', 0]], [null]], 'on a day off they are there, but nothing is due')
  assert.equal(agenda(store).last_solved, null); study(28, 30, { topic_id: os.topics[2].id, kind: 'questions', amount: 5, correct: 3 }); assert.equal(agenda(store).last_solved, os.topics[2].id)
})

test('a playlist counts hours, whatever was watched, and new videos make it longer', () => {
  const { store, study } = open(), videos = [600, 1200, 1800].map((seconds, i) => ({ id: `v${i}`, title: `L${i + 1}`, seconds })), topic = store.topics()[3].id
  const { id } = store.addGoal({ kind: 'playlist', title: 'TOC', items: videos, speed: 1.5, done_before: 600, deadline: addDays('2026-12-27', 2) }), done = () => store.goal(id).plan.done
  assert.deepEqual([store.goal(id).total, done(), store.goals()[0].next], [3600, 600, null])
  study(27, 10, { goal_id: id, topic_id: topic, from_at: 2, to_at: 3 })
  assert.deepEqual([done(), store.goal(id).sessions[0].from_at, store.goal(id).last_topic], [1500, null, topic], 'ten minutes at 1.5x is fifteen of video')
  assert.deepEqual(store.followPlaylist(id, [...videos, { id: 'v3', title: 'L4', seconds: 60 }]), { added: 1, removed: 0, changed: 0 })
  assert.deepEqual(store.goal(id).items.map(i => [i.position, i.title]), [[1, 'L1'], [2, 'L2'], [3, 'L3'], [4, 'L4']])
  assert.equal(store.goal(id).total, 3660)
})

test('a playlist follows YouTube: its order, its titles, and what is gone from it, unless it was watched', () => {
  const { store, study } = open(), video = (n, title = `L${n}`) => ({ id: `v${n}`, title, seconds: 600 * n }), { id } = store.addGoal({ kind: 'playlist', title: 'OS', items: [1, 2, 3, 4].map(n => video(n)) }), ids = store.goal(id).items.map(i => i.id), now = () => store.goal(id).items.map(i => i.title)
  study(27, 10, { goal_id: id, watched: [{ item_id: ids[1], from_s: 0, to_s: 300, at: 1 }] })
  assert.deepEqual(store.followPlaylist(id, [video(4), video(3, 'Threads'), video(5)]), { added: 1, removed: 1, changed: 0 })
  assert.deepEqual([now(), store.goal(id).total, store.goal(id).items.map(i => i.position)], [['L2', 'L4', 'Threads', 'L5'], 600 * (2 + 4 + 3 + 5), [1, 2, 3, 4]], 'the second was begun, the first never')
  assert.deepEqual([store.goal(id).items[1].id, store.goal(id).plan.done], [ids[3], 300])
  assert.deepEqual(store.followPlaylist(id, [video(4), video(3, 'Threads'), video(5)]), { added: 0, removed: 0, changed: 0 }); assert.throws(() => study(27, 9, { goal_id: id, watched: [{ item_id: 'x', from_s: 0, to_s: 3, at: 1 }] }), /not a part of a video/)
})

test('how far a playlist is stays right when its sessions are moved, changed or deleted', async () => {
  const { store } = open(at(27, 20)), list = n => store.addGoal({ kind: 'playlist', title: n, items: ['one', 'two'].map(v => ({ id: n + v, title: v, seconds: 1000 })) }).id, [a, b] = ['A', 'B'].map(list), video = store.goal(a).items[0].id, done = () => [a, b].map(id => store.goal(id).plan.done)
  const watch = (hour, ...parts) => store.saveSession({ goal_id: a, started_at: at(27, hour), focus_s: 600, watched: parts.map(([from_s, to_s], i) => ({ item_id: video, from_s, to_s, at: at(27, hour) + i })) }).id
  const twice = watch(8, [0, 300], [0, 300]); assert.deepEqual(done(), [300, 0]); store.saveSession({ goal_id: b }, twice); assert.deepEqual(done(), [0, 600], 'there it is ten minutes of something')
  store.saveSession({ goal_id: null }, twice); store.saveSession({ goal_id: a }, twice); assert.deepEqual([done(), store.goal(a).items[0].seen], [[300, 0], 300], 'and back: what was watched twice counts once')
  store.saveSession({ goal_id: b }, twice); const copy = open(at(27, 20)).store; await copy.importAll(JSON.parse(JSON.stringify(store.exportAll()))); copy.saveSession({ goal_id: a }, twice); assert.equal(copy.goal(a).plan.done, 300); store.removeSession(twice)
  const first = watch(9, [0, 600]), again = watch(11, [0, 300]), later = watch(13, [600, 800]); assert.deepEqual(done(), [800, 0])
  store.saveSession({ note: 'the second law' }, first); assert.deepEqual(done(), [800, 0], 'a note changes nothing'); store.removeSession(first); assert.deepEqual([done(), store.session(again).amount], [[500, 0], 300], 'what was seen again still was seen')
  store.saveSession({ focus_s: 60 }, later); assert.deepEqual(done(), [500, 0], 'the video says how far you are, not the clock')
})

test('a video that got shorter or longer on YouTube counts as it is now', () => {
  const { store } = open(), video = (n, seconds) => ({ id: `v${n}`, title: `L${n}`, seconds }), { id } = store.addGoal({ kind: 'playlist', title: 'P', items: [video(1, 1000), video(2, 1000)] }), [one, two] = store.goal(id).items.map(i => i.id), now = () => { const g = store.goal(id); return [g.total, g.plan.done, g.status] }
  store.saveSession({ goal_id: id, started_at: at(27, 8), focus_s: 1000, watched: [{ item_id: one, from_s: 0, to_s: 1000, at: at(27, 9) }] }); assert.deepEqual(now(), [2000, 1000, 'active'])
  assert.deepEqual(store.followPlaylist(id, [video(1, 400), video(2, 1000)]), { added: 0, removed: 0, changed: 1 }); assert.deepEqual(now(), [1400, 400, 'active'])
  store.saveSession({ goal_id: id, started_at: at(27, 10), focus_s: 1000, watched: [{ item_id: two, from_s: 0, to_s: 1000, at: at(27, 11) }] }); assert.deepEqual(now(), [1400, 1400, 'done'])
  store.followPlaylist(id, [video(1, 400), video(2, 1600)]); assert.deepEqual(now(), [2000, 1400, 'active'], 'there is something to watch again')
})

test('another total finishes a set, or leaves something to do again', () => {
  const { store, study } = open(), { id } = store.addGoal({ kind: 'questions', title: 'PYQ', total: 20 }), now = () => { const g = store.goal(id); return [g.status, g.finished_day, g.plan.remaining] }
  study(27, 60, { goal_id: id, amount: 20, correct: 10 }); assert.deepEqual(now(), ['done', '2026-12-27', 0])
  store.editGoal(id, { total: 100 }); assert.deepEqual([now(), store.goals('active').length], [['active', null, 80], 1]); store.editGoal(id, { total: 20 }); assert.deepEqual(now(), ['done', '2026-12-27', 0])
  store.editGoal(id, { status: 'active' }); store.editGoal(id, { title: 'PYQs' }); assert.equal(now()[0], 'active', 'you took it up again'); store.editGoal(id, { total: 50, status: 'done' }); store.editGoal(id, { total: 60 }); assert.equal(now()[0], 'done', 'and called it finished')
})

test('a day that begins at another hour moves all that was done around it', () => {
  const { store, c } = open(at(27, 1)), topic = store.topics()[0].id; assert.equal(store.today(), '2026-12-26')
  const todo = store.addTodo({ kind: 'review', topic_id: topic }); store.saveSession({ started_at: c.t - 600_000, focus_s: 600, topic_id: topic }); store.db.prepare("insert into attempts(question, topic_id, at, day, seconds, answer, correct) values (1, ?, ?, '2026-12-26', 9, 'A', 1)").run(topic, c.t)
  store.saveSettings({ rollover: 0 })
  assert.deepEqual([store.today(), store.todos().map(t => t.id), store.sessions({ from: '2026-12-27', to: '2026-12-27' }).length, store.db.prepare('select day from attempts').get().day], ['2026-12-27', [todo.id], 1, '2026-12-27'])
})

test('a book doesn’t end before the page you have read to, and questions stay solved when they are from another set', () => {
  const { store, study } = open(), book = store.addGoal({ kind: 'book', title: 'Galvin', total: 100 }).id, sets = ['A', 'B'].map(title => store.addGoal({ kind: 'questions', title, total: 50 }).id)
  study(27, 30, { goal_id: book, from_at: 1, to_at: 40 }); assert.throws(() => store.editGoal(book, { total: 39 }), /up to page 40/); store.editGoal(book, { total: 40 })
  const { id } = study(27, 30, { goal_id: sets[0], amount: 10, correct: 7 }), row = () => (({ goal_id, amount, correct, kind }) => [goal_id, amount, correct, kind])(store.session(id))
  store.saveSession({ goal_id: sets[1] }, id); assert.deepEqual(row(), [sets[1], 10, 7, 'questions']); store.saveSession({ goal_id: null, kind: 'questions' }, id); assert.deepEqual(row(), [null, 10, 7, 'questions'])
  store.saveSession({ goal_id: book }, id); assert.deepEqual(row(), [book, 0, null, 'book']); assert.throws(() => store.orderGoals(['x']), /put in order/)
})

test('questions and plain hours', () => {
  const { store, study } = open()
  const pyq = store.addGoal({ kind: 'questions', title: 'PYQ', total: 100, per_day: 25 }).id
  study(27, 60, { goal_id: pyq, amount: 20, correct: 15 })
  assert.deepEqual([store.goal(pyq).plan.leftToday, store.goal(pyq).plan.done], [5, 20])
  assert.throws(() => study(27, 60, { goal_id: pyq, amount: 5, correct: 6 }), /More questions were right/)
  const lab = store.addGoal({ kind: 'hours', title: 'Mocks', total: 7200 }).id
  study(27, 90, { goal_id: lab })
  assert.equal(store.goal(lab).plan.remaining, 1800)
  assert.equal(study(27, 30, { goal_id: lab }).finished, true)
})

test('bad input is refused with a reason, and changes nothing', () => {
  const { store, study } = open()
  const { id } = store.addGoal({ kind: 'book', title: 'B', total: 10 })
  for (const [work, re] of [
    [() => store.addGoal({ kind: 'book', title: 'x', total: 1.5 }), /pages/], [() => store.addGoal({ kind: 'book', title: ' ', total: 5 }), /name/],
    [() => store.addGoal({ kind: 'book', title: 'x', total: 5, start_day: '2027-01-02', deadline: '2027-01-01' }), /before the start/],
    [() => store.addGoal({ kind: 'film', title: 'x', total: 5 }), /playlist, a book/], [() => store.addGoal({ kind: 'book', title: 'x', total: 5, url: 'javascript:alert(1)' }), /https/],
    [() => study(27, 60, { goal_id: id, from_at: 5, to_at: 3 }), /before the first/], [() => study(27, 60, { goal_id: id, from_at: 5, to_at: 30 }), /1 to 10/],
    [() => study(29, 60), /future/], [() => study(27, 0), /how long/], [() => store.saveSettings({ retention: 2 }), /retention/], [() => store.saveSettings({ nope: 1 }), /no setting/],
    [() => store.editGoal(99, { title: 'x' }), /no longer exists/],
  ]) assert.throws(work, re)
  assert.equal(store.goals().length, 1)
  assert.equal(store.rows().sessions.length, 0)
})

test('changing when the day starts moves what was logged after midnight', () => {
  const { store } = open(at(28))
  const { id } = store.saveSession({ started_at: at(28, 1), focus_s: 1800 })
  assert.equal(store.sessions({ from: '2026-12-01', to: '2026-12-31' })[0].day, '2026-12-27')
  store.saveSettings({ rollover: 0 })
  assert.deepEqual(store.sessions({ from: '2026-12-01', to: '2026-12-31' }).map(s => [s.id, s.day]), [[id, '2026-12-28']])
})

test('export and import give back the same data, without the API key', async () => {
  const { store, subject, study } = open()
  const { id } = store.addGoal({ kind: 'book', title: 'Galvin', total: 60, subject_id: subject('Operating System').id })
  study(27, 60, { goal_id: id, from_at: 1, to_at: 20 })
  study(27, 20, { topic_id: subject('Algorithms').topics[0].id, kind: 'review', rating: 8, todo_id: store.addTodo({ kind: 'review', topic_id: subject('Algorithms').topics[0].id }).id })
  store.mark('2027-02-06', 'exam', 'GATE')
  store.saveSettings({ youtubeKey: 'test-key', retention: 0.92 })
  const file = JSON.parse(JSON.stringify(store.exportAll()))
  assert.ok(!JSON.stringify(file).includes('test-key'))
  const other = open().store
  await other.importAll(file)
  const strip = ({ exported, ...rest }) => rest
  assert.deepEqual(strip(JSON.parse(JSON.stringify(other.exportAll()))), strip(file))
  assert.deepEqual([other.goal(id).plan.done, other.todos().map(t => t.done)], [20, [true]])
  assert.throws(() => other.importAll({ ...file, sessions: [{ id: 1, evil: 2 }] }), /does not know/)
  const { error } = console; console.error = () => {}; assert.throws(() => other.importAll({ ...file, session_topics: [{ session_id: 77, topic_id: 1 }] }), e => /couldn’t be read/.test(e.message) && !/constraint/i.test(e.message)); console.error = error
  const with1 = (table, more) => ({ ...file, [table]: file[table].map((r, i) => (i ? r : { ...r, ...more })) })
  for (const [table, more, why] of [['sessions', { day: '2026-02-31' }, /date/], ['goals', { start_day: 'banana' }, /date/], ['sessions', { lost_s: -600 }, /numbers/], ['sessions', { amount: -50 }, /numbers/], ['sessions', { focus_s: 1e12 }, /numbers/], ['sessions', { ended_at: 5 }, /numbers/], ['subjects', { marks: 999 }, /numbers/]]) assert.throws(() => other.importAll(with1(table, more)), why, `${table} ${JSON.stringify(more)}`)
  assert.equal(other.goal(id).plan.done, 20, 'a bad file leaves everything as it was')
})

test('the memory model is fitted in the background as ratings come in', async () => {
  const { store, c, subject } = open(at(1))
  const topics = subject('Computer Networks').topics
  for (const [i, days] of [0, 5, 9, 14].entries()) { c.t = at(1) + days * 86400e3; for (const t of topics) store.saveSession({ topic_id: t.id, kind: 'review', rating: i && t.position % 2 ? 2 : 7, started_at: c.t - 600_000, focus_s: 600 }) }
  await store.settled(); await store.refit(true)
  const m = store.memory()
  assert.ok(m.n > 30 && m.method !== 'default' && m.scale < 1, `${m.method} ${m.scale} from ${m.n}`)
  assert.ok(m.curves.yours[7] < m.curves.average[7])
})

test('a session can be changed without dragging along what no longer fits', () => {
  const { store, study } = open()
  const book = store.addGoal({ kind: 'book', title: 'Galvin', total: 100 }).id, hours = store.addGoal({ kind: 'hours', title: 'Aptitude', total: 36000 }).id
  const list = store.addGoal({ kind: 'playlist', title: 'Compilers', speed: 2, items: [{ title: 'a', seconds: 7200 }, { title: 'b', seconds: 7200 }] }).id
  const s = study(27, 60, { goal_id: book, from_at: 1, to_at: 20 }), row = () => store.sessions({ from: '2026-12-01', to: '2026-12-31' }).find(x => x.id === s.id)
  store.saveSession({ goal_id: hours }, s.id)
  assert.deepEqual([row().amount, row().from_at, store.goal(book).plan.done, store.goal(hours).plan.done], [3600, null, 0, 3600])
  store.saveSession({ goal_id: list }, s.id)
  assert.equal(row().amount, 7200)
  store.saveSession({ focus_s: 1800 }, s.id)
  assert.deepEqual([row().amount, row().ended_at - row().started_at], [3600, 1800e3])
  store.saveSession({ started_at: at(26, 15) }, s.id)
  assert.deepEqual([row().day, row().ended_at], ['2026-12-26', at(26, 15, 30)])
})

// Everyone's study record goes through these steps when Cosmo is updated, and nobody's goes through one twice. So what a step does is fixed for good.
// Changed something? Undo it, and add a new step at the end of MIGRATIONS. A new step gets its line here.
const STEPS = ['fcdf37ea86b06340', '722f1a9f21c4da5f', 'e11a79c12c4e721a', 'adcecce4ffd57cf9', '9ff002cc5b01297c', '88ae2b5fa2c822c2', 'ba742a0e08637bdf', '1cd71af095ae2008']
test('the steps that bring a data file up to date never change', () => {
  assert.deepEqual(MIGRATIONS.map(step => createHash('sha256').update(step.sql ? JSON.stringify(step) : step).digest('hex').slice(0, 16)), STEPS)
})

test('a file from the first version is upgraded with its history', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cosmo-')), file = join(dir, 'cosmo.db')
  try {
    const old = new DatabaseSync(file)
    old.exec(`pragma foreign_keys = on; ${MIGRATIONS[0]}; pragma user_version = 1;
      insert into subjects(id, name, short, created_at) values (1, 'Operating System', 'OS', 0);
      insert into goals(id, kind, title, subject_id, total, start_day, revise, created_at) values (1, 'book', 'Galvin', 1, 100, '2026-12-01', 1, 0);
      insert into goal_items(id, goal_id, position, title, page_from, page_to) values (1, 1, 1, 'Processes', 1, 100);
      insert into topics(id, subject_id, name, created_at) values (1, 1, 'Deadlock', 0);
      insert into topics(id, subject_id, name, kind, goal_id, item_id, page_from, page_to, created_at) values (2, 1, 'Processes', 'reading', 1, 1, 1, 20, 0), (3, 1, '', 'reading', 1, null, 21, 30, 0);
      insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, amount, from_at, to_at, created_at) values (5, 1, 1, 'book', 'timer', ${at(20, 9)}, ${at(20, 10)}, '2026-12-20', 3600, 20, 1, 20, 0);
      insert into session_topics(session_id, topic_id, rating) values (5, 2, null), (5, 3, 6);
      insert into reviews(id, topic_id, at, day, rating, seconds) values (1, 2, ${at(24)}, '2026-12-24', 8, 300), (2, 1, ${at(25)}, '2026-12-25', 4, 0);
      insert into goals(id, kind, title, subject_id, total, done_before, start_day, created_at) values (2, 'playlist', 'Lectures', 1, 9000, 1, '2026-12-01', 0);
      insert into goal_items(goal_id, position, title, seconds) values (2, 1, 'a', 3000), (2, 2, 'b', 2400), (2, 3, 'c', 3600);
      insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, amount, from_at, to_at, created_at) values (4, 2, 1, 'playlist', 'timer', ${at(19, 9)}, ${at(19, 10)}, '2026-12-19', 2000, 2400, 2, 2, 0);`)
    old.close()
    const db = openDb(file), store = createStore(db, { clock: () => at(27) }), of = id => { const t = store.topic(id); return [t.title, t.section, t.lastRating, t.reviews] }
    assert.deepEqual([1, 2, 3].map(of), [['Deadlock', '', 4, 1], ['Processes', 'Galvin', 8, 1], ['Page 21–30', 'Galvin', 6, 1]])
    assert.deepEqual(store.rows().sessions.map(s => [s.id, s.kind, s.focus_s, s.goal_id]), [[4, 'playlist', 2000, 2], [5, 'book', 3600, 1], [6, 'review', 300, null], [7, 'review', 0, null]])
    assert.deepEqual([store.goal(1).plan.done, store.subjects()[0].seconds, db.prepare('pragma foreign_key_check').all().length], [20, 5900, 0])
    assert.deepEqual([store.goal(2).done_before, store.goal(2).plan.done, store.goal(2).sessions[0].from_at], [3000, 5400, null], 'a playlist counts hours from now on')
    db.close()
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('the log of some days: sessions, and what comes up', () => {
  const { store, study } = open(at(27, 20)), t = named(store, 'Deadlock')
  study(27, 60); study(27, 5, { topic_id: t.id, kind: 'review', rating: 8 })
  const { due } = store.topic(t.id), d = store.log([['2026-12-27', '2026-12-27']])
  assert.deepEqual([d.sessions.map(s => [s.kind, s.topics.map(x => [x.title, x.rating])]), d.due], [[['review', [['Deadlock', 8]]], ['', []]], []])
  const later = store.log([['2026-12-01', '2026-12-20'], [due, due]])
  assert.deepEqual([later.sessions, later.due.map(d => [d.id, d.title, d.status, d.due])], [[], [[t.id, 'Deadlock', 'fresh', due]]])
})

test('each session comes with its own topics, also one from an older Cosmo with several', () => {
  const { store, study } = open(at(28)), [a, b, c] = store.topics(), one = study(26, 30, { topic_id: b.id, rating: 7 }).id, two = study(27, 30, { topic_id: c.id }).id, none = study(27, 20).id
  for (const [t, rating] of [[a.id, 4], [c.id, null]]) store.db.prepare('insert into session_topics(session_id, topic_id, rating) values (?, ?, ?)').run(one, t, rating)
  const about = x => [x.id, x.topics.map(t => [t.id, t.rating])], first = [one, [[a.id, 4], [b.id, 7], [c.id, null]]]
  assert.deepEqual(store.sessions({ from: '2026-12-26', to: '2026-12-27' }).map(about).sort((x, y) => x[0] - y[0]), [first, [two, [[c.id, null]]], [none, []]])
  assert.deepEqual([about(store.session(one)), store.sessions({ from: '2026-12-27', to: '2026-12-27' }).length], [first, 2])
})
