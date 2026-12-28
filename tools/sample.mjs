// A made-up data file of this version of Cosmo, with something in every table: node tools/sample.mjs. Every release leaves one in test/data, and every later
// Cosmo has to open all of them (test/upgrade.test.mjs). So somebody who comes back after many versions finds everything where it was.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { createTimer } from '../server/timer.mjs'
import about from '../package.json' with { type: 'json' }

const file = new URL(`../test/data/${about.version}.sql`, import.meta.url)
if (existsSync(file)) { console.error(`There is one of ${about.version} already, and what a released version wrote doesn't change any more. Raise the number in package.json first.`); process.exit(1) }

const HOUR = 3_600_000, c = { t: new Date(2026, 11, 1, 9).getTime() }, db = openDb(':memory:'), store = createStore(db, { clock: () => c.t }), timer = createTimer(store)
const topic = name => store.topics().find(t => t.title === name).id, day = n => { c.t = new Date(2026, 11, n, 9).getTime() }

store.saveSettings({ examDay: '2028-02-06', targetMinutes: 210, breakMinutes: 7, theme: 'dark' })
const { id: playlist } = store.addGoal({ kind: 'playlist', title: 'A course on networks', items: [900, 1200, 600].map((seconds, i) => ({ title: `Lecture ${i + 1}`, seconds, ref: `made-up-${i + 1}` })) })
const { id: book } = store.addGoal({ kind: 'book', title: 'A book on operating systems', author: 'Nobody', total: 400, items: [{ title: 'Processes', page_from: 1 }, { title: 'Memory', page_from: 120 }] })
const { id: hours } = store.addGoal({ kind: 'hours', title: 'Aptitude', total: 20 * 3600 }), { id: set } = store.addGoal({ kind: 'questions', title: 'Old papers', total: 300 })

/** A block with the clock, on a video as the page would report it. */
day(1); timer.act('start', { goal_id: playlist, topic_id: topic('Ethernet') }); timer.act('resume')
for (let at = 0; at < 900; at += 5) { c.t += 5000; timer.act('watch', { item_id: store.goal(playlist).items[0].id, from: at, to: at + 5 }) }
timer.act('distraction', { note: 'the doorbell' }); timer.act('stop')
for (const [n, name, rating] of [[2, 'Deadlock', 4], [3, 'Deadlock', 8], [9, 'Deadlock', 9], [3, 'Virtual memory', 2], [4, 'Virtual memory', 6], [10, 'Paging', null]]) {
  day(n); const id = store.topics().find(t => t.title === name)?.id ?? topic('Memory management')
  store.saveSession({ topic_id: id, fresh: rating == null || n === 2, kind: 'study', source: 'timer', started_at: c.t - HOUR, ended_at: c.t, focus_s: 3000, note: 'A “quoted” note; it’s fine\nover two lines' })
  if (rating != null) store.saveSession({ topic_id: id, kind: 'review', rating, source: 'timer', started_at: c.t, ended_at: c.t, focus_s: 1200 })
}
day(11); store.saveSession({ goal_id: book, topic_id: topic('Processes and threads'), from_at: 1, to_at: 24, source: 'manual', started_at: c.t - 2 * HOUR, ended_at: c.t, focus_s: 6600 })
store.saveSession({ goal_id: hours, source: 'manual', started_at: c.t - HOUR, ended_at: c.t, focus_s: 3600 })
/** Tries at questions with numbers of their own: none of them exists. */
day(12); const sitting = store.saveSession({ goal_id: set, topic_id: topic('Deadlock'), kind: 'questions', amount: 3, correct: 2, source: 'timer', started_at: c.t - 600_000, ended_at: c.t, focus_s: 540 }).id
const put = db.prepare('insert into attempts(question, topic_id, session_id, at, day, seconds, answer, correct) values (?, ?, ?, ?, ?, ?, ?, ?)')
for (const [question, seconds, answer, correct] of [[9_000_001, 95, 'B', 1], [9_000_002, 240, 'A;C', 0], [9_000_003, 205, '4.5', 1]]) put.run(question, topic('Deadlock'), sitting, c.t, '2026-12-12', seconds, answer, correct)
/** A mixed test of three such questions, one of them left out. */
day(13); const tested = store.saveSession({ kind: 'questions', amount: 2, correct: 1, source: 'timer', started_at: c.t - 900_000, ended_at: c.t, focus_s: 900, note: 'Mixed test' }).id, two = store.subjects().slice(0, 2).map(s => s.id)
const test = db.prepare('insert into tests(at, day, limit_s, subjects, ended_at, session_id) values (?, ?, ?, ?, ?, ?)').run(c.t - 900_000, '2026-12-13', 900, JSON.stringify(two), c.t, tested).lastInsertRowid
for (const [i, [question, answer, seconds, correct]] of [[9_000_004, 'B', 300, 1], [9_000_005, 'A', 240, 0], [9_000_006, '', 20]].entries()) {
  db.prepare('insert into test_questions(test_id, position, question, answer, seconds) values (?, ?, ?, ?, ?)').run(test, i + 1, question, answer, seconds)
  if (answer) put.run(question, topic('Deadlock'), tested, c.t, '2026-12-13', seconds, answer, correct)
}
store.addTodo({ kind: 'review', topic_id: topic('Deadlock') }); store.addTodo({ kind: 'study', goal_id: book })
store.mark('2026-12-20', 'exam', 'Mock test'); store.write('forest', { environment: 'aurora', timeOfDay: 'night' }); await store.refit(true); await store.settled()
timer.act('start', { goal_id: hours }) // it was closed in the middle of a block

const quote = v => (v === null ? 'null' : typeof v === 'number' || typeof v === 'bigint' ? String(v) : `'${String(v).replaceAll("'", "''")}'`)
const parts = db.prepare("select type, name, sql from sqlite_master where sql is not null and name not like 'sqlite_%' order by type <> 'table', rowid").all(), out = [`-- What Cosmo ${about.version} writes. Made up by tools/sample.mjs.`, ...parts.map(p => `${p.sql};`)]
for (const { name } of parts.filter(p => p.type === 'table')) for (const row of db.prepare(`select * from ${name}`).all()) out.push(`insert into ${name}(${Object.keys(row).join(', ')}) values (${Object.values(row).map(quote).join(', ')});`)
out.push(`pragma user_version = ${db.prepare('pragma user_version').get().user_version};`)
mkdirSync(new URL('.', file), { recursive: true }); writeFileSync(file, out.join('\n') + '\n')
console.log(`test/data/${about.version}.sql:`, parts.filter(p => p.type === 'table').map(p => `${p.name} ${db.prepare(`select count(*) n from ${p.name}`).get().n}`).join(', '))
