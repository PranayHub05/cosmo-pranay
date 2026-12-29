// The one data file: cosmo.db (SQLite, built into Node). Everything the app knows is in it.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { seedSyllabus } from './syllabus.mjs'

// Each entry upgrades the file by one version, and never changes once released. It may add what it likes, but whatever is there already has to stay as it is: that is
// compared afterwards. One that changes something on purpose is { sql, changes } and names it: 'marks.name' for a column, 'settings.forest' for a setting, 'marks' for a table.
export const MIGRATIONS = [
  `
  create table settings(key text primary key, value text not null) strict;

  create table subjects(
    id integer primary key, name text not null, short text not null default '',
    marks real, position integer not null default 0,
    archived integer not null default 0, created_at integer not null) strict;

  -- What gets revised: a syllabus topic, or a stretch of pages read in a book.
  create table topics(
    id integer primary key,
    subject_id integer not null references subjects(id) on delete cascade,
    section text not null default '', name text not null,
    kind text not null default 'topic' check (kind in ('topic', 'reading')),
    -- For a reading: where it came from. An empty name shows as its pages or videos.
    goal_id integer references goals(id) on delete cascade,
    item_id integer references goal_items(id) on delete set null,
    page_from integer, page_to integer,
    notes text not null default '', link text not null default '',
    position integer not null default 0, paused integer not null default 0,
    created_at integer not null) strict;
  create index topics_subject on topics(subject_id, position);

  -- total is in the goal's own unit: seconds of video, pages, questions, or seconds of study.
  create table goals(
    id integer primary key,
    kind text not null check (kind in ('playlist', 'book', 'questions', 'hours')),
    title text not null,
    subject_id integer references subjects(id) on delete set null,
    total real not null check (total > 0),
    speed real not null default 1 check (speed > 0),
    url text not null default '', source_id text not null default '', author text not null default '',
    -- done_before: videos, pages, questions or seconds finished before the goal was added here.
    done_before real not null default 0,
    start_day text not null, deadline text, per_day real,
    status text not null default 'active' check (status in ('active', 'done', 'archived')),
    finished_day text, in_forest integer not null default 1,
    revise integer not null default 0, -- schedule what is read or watched for revision
    position integer not null default 0, created_at integer not null) strict;

  -- A playlist's videos or a book's chapters, in order.
  create table goal_items(
    id integer primary key, goal_id integer not null references goals(id) on delete cascade,
    position integer not null, title text not null, seconds real,
    page_from integer, page_to integer, ref text not null default '',
    unique (goal_id, position)) strict;

  create table sessions(
    id integer primary key,
    goal_id integer references goals(id) on delete set null,
    subject_id integer references subjects(id) on delete set null,
    kind text not null default '', -- the goal's kind, kept so amounts still mean something without it
    source text not null check (source in ('timer', 'manual')),
    started_at integer not null, ended_at integer not null, day text not null,
    focus_s integer not null check (focus_s >= 0),
    lost_s integer not null default 0,
    distractions integer not null default 0,
    amount real not null default 0, correct integer,
    from_at integer, to_at integer, note text not null default '',
    created_at integer not null) strict;
  create index sessions_day on sessions(day);
  create index sessions_goal on sessions(goal_id);

  -- What a session covered. A rating here is a recall made while studying.
  create table session_topics(
    session_id integer not null references sessions(id) on delete cascade,
    topic_id integer not null references topics(id) on delete cascade,
    rating integer check (rating between 1 and 10),
    primary key (session_id, topic_id)) strict, without rowid;
  create index session_topics_topic on session_topics(topic_id);

  -- One recall of one topic on the Revise screen, rated 1-10.
  create table reviews(
    id integer primary key, topic_id integer not null references topics(id) on delete cascade,
    at integer not null, day text not null,
    rating integer not null check (rating between 1 and 10),
    seconds integer not null default 0) strict;
  create index reviews_topic on reviews(topic_id, at);
  create index reviews_day on reviews(day);

  create table marks(day text primary key, icon text not null, name text not null default '') strict;
  `,
  `
  -- Everything hangs off a syllabus topic now: what was read of a book becomes one too, and keeps its history.
  create table topics2(
    id integer primary key,
    subject_id integer not null references subjects(id) on delete cascade,
    section text not null default '', name text not null,
    notes text not null default '', link text not null default '',
    position integer not null default 0, paused integer not null default 0,
    created_at integer not null) strict;
  insert into topics2 select t.id, t.subject_id, case t.kind when 'reading' then coalesce(g.title, '') else t.section end,
    case when t.name <> '' then t.name else case g.kind when 'playlist' then 'Video ' else 'Page ' end || t.page_from || case when t.page_to > t.page_from then '–' || t.page_to else '' end end,
    t.notes, t.link, t.position, t.paused, t.created_at from topics t left join goals g on g.id = t.goal_id;
  drop table topics;
  alter table topics2 rename to topics;
  create index topics_subject on topics(subject_id, position);
  alter table goals drop column revise;

  -- What you picked to do on a day. A session says which of them it was for.
  create table todos(
    id integer primary key, day text not null, position integer not null default 0,
    kind text not null check (kind in ('study', 'review', 'solve')),
    topic_id integer references topics(id) on delete cascade,
    goal_id integer references goals(id) on delete cascade,
    created_at integer not null) strict;
  create index todos_day on todos(day);
  alter table sessions add column todo_id integer references todos(id) on delete set null;

  -- fresh: something new was learned of the topic, so it is reviewed the next day.
  alter table session_topics add column fresh integer not null default 0;
  update session_topics set fresh = 1 where rating is null;

  -- A review is a session of kind 'review' that ended in a rating.
  create temp table shift as select coalesce(max(id), 0) n from sessions;
  insert into sessions(id, subject_id, kind, source, started_at, ended_at, day, focus_s, created_at)
    select r.id + (select n from shift), t.subject_id, 'review', 'manual', r.at - r.seconds * 1000, r.at, r.day, r.seconds, r.at from reviews r join topics t on t.id = r.topic_id;
  insert into session_topics(session_id, topic_id, rating) select id + (select n from shift), topic_id, rating from reviews;
  drop table shift;
  drop table reviews;
  `,
  `
  -- A playlist only counts hours: what was watched before it was added is in seconds too, and no session says which videos.
  update goals set done_before = (select coalesce(sum(i.seconds), 0) from goal_items i where i.goal_id = goals.id and i.position <= goals.done_before)
    where kind = 'playlist' and exists (select 1 from goal_items i where i.goal_id = goals.id);
  update sessions set from_at = null, to_at = null where kind = 'playlist';
  `,
  `
  -- What the question bank calls a topic: its name in the syllabus, whatever you rename it to.
  alter table topics add column bank text not null default '';
  update topics set bank = name;

  -- Every try at a question of the bank. The bank is a file of its own, and question is the number it has there.
  create table attempts(
    id integer primary key, question integer not null,
    topic_id integer references topics(id) on delete set null,
    session_id integer references sessions(id) on delete set null,
    at integer not null, day text not null,
    seconds integer not null check (seconds >= 0),
    answer text not null, correct integer not null check (correct in (0, 1))) strict;
  create index attempts_question on attempts(question, at);
  create index attempts_topic on attempts(topic_id);
  create index attempts_session on attempts(session_id);
  `,
  `
  -- The stretches of a playlist's videos that were watched here, in seconds of the video. They go with their session; at is when they ended.
  create table watched(
    id integer primary key,
    session_id integer not null references sessions(id) on delete cascade,
    item_id integer not null references goal_items(id) on delete cascade,
    from_s integer not null check (from_s >= 0), to_s integer not null check (to_s > from_s),
    at integer not null) strict;
  create index watched_session on watched(session_id);
  create index watched_item on watched(item_id);
  `,
  `
  -- Mixed tests: the subjects that were ticked, how long it may take, and each question with what was said to it. Once a test is over its answers are tries like all others.
  create table tests(
    id integer primary key, at integer not null, day text not null, limit_s integer not null check (limit_s > 0),
    subjects text not null, -- their ids, as JSON
    ended_at integer, session_id integer references sessions(id) on delete set null) strict;
  create table test_questions(
    test_id integer not null references tests(id) on delete cascade, position integer not null,
    question integer not null, answer text not null default '', seconds integer not null default 0 check (seconds >= 0),
    primary key (test_id, position)) strict, without rowid;
  `,
  `
  -- Questions of several topics in one session, as in a mixed test: each topic has a share of it, the seconds spent on its questions and how they went.
  -- Without seconds a row is what the session itself is about: it has all that the shares leave over.
  alter table session_topics add column seconds integer check (seconds >= 0);
  alter table session_topics add column amount integer check (amount >= 0);
  alter table session_topics add column correct integer check (correct >= 0);
  alter table test_questions add column topic_id integer references topics(id) on delete set null;
  update test_questions set topic_id = (select a.topic_id from tests t join attempts a on a.session_id = t.session_id where t.id = test_questions.test_id and a.question = test_questions.question);

  -- What was solved so far gets its shares too, from its tries.
  insert into session_topics(session_id, topic_id, seconds, amount, correct)
    with parts as (select a.session_id, a.topic_id, sum(min(a.seconds, 1800)) seconds, count(*) amount, sum(a.correct) correct from attempts a join sessions s on s.id = a.session_id and s.kind = 'questions'
      where a.topic_id is not null and not exists (select 1 from session_topics st where st.session_id = a.session_id and st.topic_id = a.topic_id) group by a.session_id, a.topic_id)
    select p.session_id, p.topic_id, cast(p.seconds * min(1.0, 1.0 * s.focus_s / max(1, (select sum(seconds) from parts o where o.session_id = p.session_id))) as integer), p.amount, p.correct from parts p join sessions s on s.id = p.session_id;
  `,
  `
  -- A pick may be something else you do for a topic. A list of kinds can't be added to, so the table is built anew with the same picks in it.
  create table todos2(
    id integer primary key, day text not null, position integer not null default 0,
    kind text not null check (kind in ('study', 'review', 'solve', 'other')),
    topic_id integer references topics(id) on delete cascade,
    goal_id integer references goals(id) on delete cascade,
    created_at integer not null) strict;
  insert into todos2 select id, day, position, kind, topic_id, goal_id, created_at from todos;
  drop table todos;
  alter table todos2 rename to todos;
  create index todos_day on todos(day);
  `,
]

/** What must never get less when a file is brought up to date. A table that a version didn't have yet counts as empty. */
function recordOf(db) {
  const n = (from, what = 'count(*)') => { try { return db.prepare(`select ${what} n from ${from}`).get().n ?? 0 } catch { return 0 } }
  return { sessions: n('sessions'), 'seconds of study': n('sessions', 'sum(focus_s)'), ratings: n('session_topics where rating is not null'), tries: n('attempts'), tests: n('tests'), topics: n('topics'), 'books and playlists': n('goals') }
}

/** The first Cosmo that others got had taken so many steps. Those before it changed as they liked. */
const FIRST_RELEASED = 5
const quoted = name => `"${name.replaceAll('"', '""')}"`
const columnsOf = (db, table) => db.prepare('select name, pk from pragma_table_info(?, ?)').all(table, 'main')

/** Sets aside what is in the file. The answer compares it with what is there later, and names the first things that are gone or have another value. New rows, columns and tables are welcome. */
function remember(db) {
  const tables = db.prepare("select name from main.sqlite_master where type = 'table' and name not like 'sqlite_%'").all().map(({ name }, i) => ({ name, columns: columnsOf(db, name), aside: `temp.was_${i}` }))
  for (const t of tables) db.exec(`create temp table ${t.aside.slice(5)} as select * from main.${quoted(t.name)}`)
  return {
    lost(changes) {
      const may = new Set(changes), out = [], count = sql => db.prepare(`select count(*) n from ${sql}`).get().n
      for (const { name, columns, aside } of tables) {
        if (may.has(name)) continue
        const now = new Set(columnsOf(db, name).map(c => c.name)), key = columns.filter(c => c.pk).map(c => c.name)
        if (!now.size || key.some(k => !now.has(k))) { out.push(name); continue }
        const both = `${aside} w left join main.${quoted(name)} n on ${key.map(k => `w.${quoted(k)} = n.${quoted(k)}`).join(' and ')}`, gone = `n.${quoted(key[0])} is null`
        if (name === 'settings') { for (const s of db.prepare(`select w.key from ${both} where ${gone} or w.value is not n.value`).all()) if (!may.has(`settings.${s.key}`)) out.push(`settings.${s.key}`); continue }
        if (count(`${both} where ${gone}`)) out.push(`rows of ${name}`)
        for (const c of columns) if (!c.pk && !may.has(`${name}.${c.name}`) && (!now.has(c.name) || count(`${both} where not (${gone}) and w.${quoted(c.name)} is not n.${quoted(c.name)}`))) out.push(`${name}.${c.name}`)
      }
      return out
    },
    forget() { for (const t of tables) db.exec(`drop table ${t.aside}`) },
  }
}

/** The copies made before an update that are kept, the latest ones. */
const UPDATE_COPIES_KEPT = 5

/**
 * Every step a data file has missed, in order, however many versions it is behind. A copy goes into the folder `keep` first. It is all or nothing: if a step
 * fails, or something were missing or different afterwards that no step had named, the file stays as it was. `steps` is only another list in the tests.
 */
export function bringUpToDate(db, { keep = null, steps = MIGRATIONS, upTo = steps.length } = {}) {
  const versionOf = () => db.prepare('pragma user_version').get().user_version, from = versionOf(), copy = keep && from > 0 && from < upTo ? join(keep, `before-update-${new Date().toISOString().replace(/[:.]/g, '-')}.db`) : null
  if (from > steps.length) throw new Error('Your data was written by a newer version of Cosmo. Update the app to open it.')
  if (from >= upTo) return
  if (copy) try { copyTo(db, copy) } catch (e) { if (isDamage(e)) throw e; throw new Error(`Cosmo couldn’t keep a copy of your data before the update, so it changed nothing (${e.message}).`, { cause: e }) }
  try {
    transaction(db, () => {
      if (versionOf() !== from) return // another Cosmo was quicker
      const before = recordOf(db)
      let was = null; const changes = []
      for (let v = from; v < upTo; v++) {
        if (from > 0 && !was && v >= FIRST_RELEASED) was = remember(db)
        db.exec(steps[v].sql ?? steps[v]); changes.push(...steps[v].changes ?? []); if (v === 0) seedSyllabus(db)
      }
      if (db.prepare('pragma foreign_key_check').all().length) throw new Error('something in it leads nowhere')
      const after = recordOf(db), less = Object.keys(before).filter(k => after[k] < before[k])
      if (less.length) throw new Error(`fewer ${less.join(' and ')} than before`)
      const lost = was?.lost(changes) ?? []
      if (lost.length) throw new Error(`not as it was: ${lost.slice(0, 5).join(', ')}`)
      was?.forget()
      db.exec(`pragma user_version = ${upTo}`)
    })
  } catch (e) {
    // Cosmo may try this again and again: one copy of what it couldn't bring up to date is enough.
    const kept = copy && join(keep, 'not-updated.db'); if (copy) try { renameSync(copy, kept) } catch { /* it keeps the name it has */ }
    if (isDamage(e)) throw e
    throw new Error(`Your data could not be brought up to date (${e.message}). It is as it was before.${copy ? ` There is a copy too: ${existsSync(copy) ? copy : kept}` : ''}`, { cause: e })
  }
  if (copy) for (const f of readdirSync(keep).filter(f => /^before-update-.+\.db$/.test(f)).sort().slice(0, -UPDATE_COPIES_KEPT)) rmSync(join(keep, f), { force: true })
}

/** SQLite's own numbers for a file it can't make sense of, and for one that another program is writing to. */
const DAMAGED = [11, 26], BUSY = [5, 6], isDamage = e => DAMAGED.includes(e.errcode & 0xff)

/** Opens a data file, and brings one of an older Cosmo up to date: see bringUpToDate. */
export function openDb(file, more = {}) {
  if (file !== ':memory:') makeFolder(dirname(file))
  const db = new DatabaseSync(file)
  try {
    db.exec('pragma busy_timeout = 3000; pragma foreign_keys = off; pragma journal_mode = wal; pragma synchronous = full') // off while tables are rebuilt
    bringUpToDate(db, more)
    db.exec('pragma foreign_keys = on')
  } catch (e) {
    db.close()
    if (isDamage(e)) throw new Error('Your data file is damaged, and Cosmo can’t read it. It was left as it is.', { cause: e })
    if (BUSY.includes(e.errcode & 0xff)) throw new Error('Another program is using your data file. Close it, then open Cosmo again.', { cause: e })
    throw e
  }
  return db
}

export function makeFolder(dir) {
  try { mkdirSync(dir, { recursive: true }) } catch (e) { throw ['EEXIST', 'ENOTDIR'].includes(e.code) ? new Error(`Cosmo needs a folder at ${dir}, but there is a file with that name.`, { cause: e }) : e }
}

export function transaction(db, work) {
  if (db.isTransaction) return work()
  db.exec('begin immediate')
  try {
    const out = work()
    db.exec('commit')
    return out
  } catch (e) {
    db.exec('rollback')
    throw e
  }
}

const BACKUPS_KEPT = 14

/** The daily copies in a folder, oldest first. Nothing else there is Cosmo's to touch. */
export const copiesIn = dir => readdirSync(dir).filter(f => /^cosmo-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort()

/** The data file as it is now, whole and on its own. It gets its name last: a copy that was cut short must not pass for one. */
export function copyTo(db, file) {
  const unfinished = `${file}.part`
  mkdirSync(dirname(file), { recursive: true }); rmSync(unfinished, { force: true })
  db.prepare('vacuum into ?').run(unfinished); renameSync(unfinished, file)
}

/** How much somebody entered: nothing in a new Cosmo, whose subjects and topics come with it. */
function entriesIn(db) {
  const n = from => { try { return db.prepare(`select count(*) n from ${from}`).get().n } catch { return 0 } }
  return ['sessions', 'goals', 'attempts', 'marks', "topics where notes <> '' or link <> ''"].reduce((sum, t) => sum + n(t), 0)
}
/** The same for a copy, which is only looked at. One that can't be read holds nothing. */
export function entriesOf(file) {
  const url = pathToFileURL(file); let db
  try { db = new DatabaseSync(url.host ? file : `${url}?immutable=1`, { readOnly: true }); db.prepare('select 1 from subjects').get(); return entriesIn(db) } catch { return 0 } finally { db?.close() }
}

/** One copy of the data file a day, the last two weeks of them. An older one that holds more than there is now stays: something may have been lost. */
export function backup(db, dir, day) {
  const file = join(dir, `cosmo-${day}.db`)
  if (existsSync(file)) return null
  copyTo(db, file)
  const now = entriesIn(db)
  for (const f of [...copiesIn(dir).slice(0, -BACKUPS_KEPT).filter(f => entriesOf(join(dir, f)) <= now), ...readdirSync(dir).filter(f => /^cosmo-[\d-]{10}\.db\.part$/.test(f))]) rmSync(join(dir, f))
  return file
}
