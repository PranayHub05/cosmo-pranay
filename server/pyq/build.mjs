// Makes the question bank from GATE Overflow's topic-wise books (PDF). The app does it by itself, see ../books.mjs. By hand, from the project's folder:
//   node --disable-warning=ExperimentalWarning server/pyq/build.mjs resources/*.pdf
// What you solved is not in this file, so it can be made again at any time.
import { globSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { availableParallelism, freemem } from 'node:os'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Worker } from 'node:worker_threads'
import { chapterOf, topicOf } from './topics.mjs'

/** Letters in the key that stand for no option: "prove which are true", two questions in one, pairs to match, and one whose options the book prints twice. (A list with letters but another kind of answer is several questions in one, too.) They are for you to mark, as written ones are. */
const UNCLEAR = new Set([595, 761, 83991, 523088])

/** The questions of one book, read in a thread of its own. It is let go of afterwards, with the few hundred MB it took. */
const readBook = (file, step) => new Promise((done, fail) => { const list = []; new Worker(new URL('reader.mjs', import.meta.url), { workerData: file }).on('message', q => { if (q) list.push(q); step?.(Boolean(q)) }).on('error', fail).on('exit', () => done(list)) })

/** What a book takes while it is read, in bytes. */
const EACH = 450e6
/** Reads the books, as many at once as the free memory allows (on a phone one after the other: Android ends an app that takes too much), and writes the bank to `out`. `step` is called for every page, and with true for every question. */
export async function build(files, out, { step } = {}) {
  const books = [], queue = files.entries(), reader = async () => { for (const [i, f] of queue) books[i] = await readBook(f, step) }
  await Promise.all(Array.from({ length: process.platform === 'android' ? 1 : Math.max(1, Math.min(files.length, Math.floor(freemem() / EACH), availableParallelism() - 1)) }, reader))
  mkdirSync(dirname(out), { recursive: true }); rmSync(out, { force: true })
  const db = new DatabaseSync(out)
  db.exec(`pragma journal_mode = off;
    create table questions(id integer primary key, topic text not null, exam text not null, year integer not null, paper text not null, number text not null,
      type text not null check (type in ('one', 'many', 'number', 'truth', 'written', 'void')), answer text not null, level integer not null, marks integer, options text not null, section text not null, words text not null, solution text not null) strict;
    create index questions_topic on questions(topic);
    create table pictures(question integer not null, part text not null, width integer not null, height integer not null, png blob not null, primary key (question, part)) strict, without rowid; begin`)
  const put = db.prepare('insert into questions values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'), draw = db.prepare('insert into pictures values (?, ?, ?, ?, ?)'), left = {}, seen = new Set(), odd = []
  for (const book of books) {
    // A question's chapter is what most of its neighbours are tagged with: some lack the tag.
    const chapters = new Map(); for (const [n, list] of Map.groupBy(book, q => q.number.split('.')[0])) { const votes = {}; for (const q of list) { const c = chapterOf(q.tags); if (c) votes[c] = (votes[c] ?? 0) + 1 } chapters.set(n, Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0]) }
    for (const q of book) {
      const skip = why => { (left[why] ??= []).push(q.heading) }, cut = q.heading.startsWith('GATE') ? -1 : q.heading.indexOf(':'), section = q.heading.slice(0, Math.max(cut, 0)).trim(), from = q.heading.slice(cut + 1), chapter = chapters.get(q.number.split('.')[0]), topic = chapter && topicOf({ chapter, section, text: q.text })
      const year = Number(/(?:19|20)\d\d/.exec(from)?.[0] ?? /(?:19|20)\d\d/.exec(q.tags[0] ?? '')?.[0])
      if (/practice/i.test(from) || !year) { skip('not from a paper'); continue }
      if (!topic) { skip('not in the CS syllabus'); continue }
      if (seen.has(q.id)) { skip('twice'); continue }
      seen.add(q.id)
      const other = /GATE\d{4} ([A-Z]{2})\b/.exec(from)?.[1], exam = `GATE ${other ?? (/\bIT\b/.test(from) ? 'IT' : /\bDA\b|DS&AI|Data Science/.test(from) ? 'DA' : /stat/i.test(from) ? 'ST' : 'CSE')}`, set = /Set[ -]?(\d)/.exec(from)?.[1], paper = [set && `Set ${set}`, /sample/i.test(from) && 'Sample paper'].filter(Boolean).join(', ')
      // "02,x, ISRO2015-35" is 02-x (another exam asked it again), and "1 4" is 14.
      const asked = /Question: ?(.+)$/.exec(from)?.[1] ?? /GA-?(\d+)/.exec(from)?.[1] ?? /\d{4}-(.+)$/.exec(from)?.[1] ?? /Q\. ?(\d+)/.exec(from)?.[1] ?? '', number = `${/\bGA\b/.test(from) ? 'GA ' : ''}${asked.replace(/\s*[,|.]\s*(ISRO|UGCNET|PGEE).*$/, '').replace(/(\d) (?=\d)/g, '$1').replace(/(\d)[, ]+(?=[a-z])/g, '$1-').trim()}`
      const key = q.key.replace(/\s+/g, '').replaceAll(',', ';'), letters = /^[A-E](;[A-E])*$/.test(key) && key.split(';').sort(), range = /^-?[\d.]+(:-?[\d.]+)?(;-?[\d.]+(:-?[\d.]+)?)*$/.test(key)
      const type = key === 'X' ? 'void' : UNCLEAR.has(q.id) || (!letters && q.letters) ? 'written' : letters ? (letters.length > 1 || q.tags.includes('multiple-selects') ? 'many' : 'one') : range ? 'number' : /^(true|false)$/i.test(key) ? 'truth' : 'written' // X: no option is right
      const marks = q.tags.includes('one-mark') || q.tags.includes('1-mark') ? 1 : q.tags.includes('two-marks') || q.tags.includes('2-marks') ? 2 : null
      const level = q.tags.includes('difficult') ? 3 : q.tags.includes('normal') ? 2 : q.tags.includes('easy') ? 1 : marks ?? 2 // the books' own word for it; newer questions have only their marks
      const choice = type === 'one' || type === 'many', whole = Boolean(q.pictures.whole), options = choice ? (whole ? (letters.includes('E') ? 'ABCDE' : 'ABCD') : q.letters) : ''
      if (q.letters.length > 5 && choice) odd.push(`${q.heading}: options up to ${q.letters.at(-1)}`)
      if (choice && !whole && letters.some(l => !q.letters.includes(l))) odd.push(`${q.heading}: the answer ${key} is not among ${q.letters}`)
      if (choice && whole) odd.push(`${q.heading}: in one piece`)
      put.run(q.id, topic, exam, year, paper, number, type, ['written', 'void'].includes(type) ? '' : letters ? letters.join(';') : range ? key : type === 'truth' ? key[0].toUpperCase() + key.slice(1).toLowerCase() : '', level, marks, options, section, q.text, q.solution)
      for (const [part, p] of Object.entries(q.pictures)) if (p) draw.run(q.id, part, p.width, p.height, p.png)
    }
  }
  db.exec('commit; vacuum'); db.close()
  return { size: seen.size, left, odd }
}

if (import.meta.main) {
  const files = process.argv.slice(2).flatMap(f => globSync(f)).sort(), out = 'pyq/questions.db', fresh = `${out}.new`
  if (!files.length) { console.error('Which books? For example: node server/pyq/build.mjs resources/*.pdf'); process.exit(1) }
  const { size, left, odd } = await build(files, fresh)
  for (const [why, list] of Object.entries(left)) console.log(`left out, ${why}: ${list.length}`, list.slice(0, 6))
  console.log(`worth a look: ${odd.length}`); console.log(odd.join('\n'))
  try { renameSync(fresh, out); console.log(`${size} questions in ${out}`) } catch { console.error(`${size} questions in ${fresh}. Cosmo has the old bank open: close it, then rename this one to ${out}.`) }
}
