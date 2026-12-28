// The one data file: cosmo.db (SQLite, built into Node). Everything the app knows is in it.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { seedSyllabus } from './syllabus.mjs'

// Each entry upgrades the file by one version, and never changes once released.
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
]

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('pragma foreign_keys = off; pragma journal_mode = wal; pragma synchronous = full; pragma busy_timeout = 3000') // off while tables are rebuilt
  const at = db.prepare('pragma user_version').get().user_version
  if (at > MIGRATIONS.length) throw new Error(`${file} was written by a newer version of Cosmo. Update the app to open it.`)
  for (let v = at; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v])
      if (v === 0) seedSyllabus(db)
      if (db.prepare('pragma foreign_key_check').all().length) throw new Error(`${file} could not be upgraded. It is unchanged.`)
      db.exec(`pragma user_version = ${v + 1}`)
    })
  }
  db.exec('pragma foreign_keys = on')
  return db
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

/** One copy of the data file a day, the last two weeks of them. */
export function backup(db, dir, day) {
  const file = join(dir, `cosmo-${day}.db`)
  if (existsSync(file)) return null
  copyTo(db, file)
  for (const f of [...copiesIn(dir).slice(0, -BACKUPS_KEPT), ...readdirSync(dir).filter(f => /^cosmo-[\d-]{10}\.db\.part$/.test(f))]) rmSync(join(dir, f))
  return file
}
