-- What Cosmo 1.3.0 writes. Made up by tools/sample.mjs.
CREATE TABLE settings(key text primary key, value text not null) strict;
CREATE TABLE subjects(
    id integer primary key, name text not null, short text not null default '',
    marks real, position integer not null default 0,
    archived integer not null default 0, created_at integer not null) strict;
CREATE TABLE goals(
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
    position integer not null default 0, created_at integer not null) strict;
CREATE TABLE goal_items(
    id integer primary key, goal_id integer not null references goals(id) on delete cascade,
    position integer not null, title text not null, seconds real,
    page_from integer, page_to integer, ref text not null default '',
    unique (goal_id, position)) strict;
CREATE TABLE sessions(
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
    created_at integer not null, todo_id integer references todos(id) on delete set null) strict;
CREATE TABLE session_topics(
    session_id integer not null references sessions(id) on delete cascade,
    topic_id integer not null references topics(id) on delete cascade,
    rating integer check (rating between 1 and 10), fresh integer not null default 0, seconds integer check (seconds >= 0), amount integer check (amount >= 0), correct integer check (correct >= 0),
    primary key (session_id, topic_id)) strict, without rowid;
CREATE TABLE marks(day text primary key, icon text not null, name text not null default '') strict;
CREATE TABLE "topics"(
    id integer primary key,
    subject_id integer not null references subjects(id) on delete cascade,
    section text not null default '', name text not null,
    notes text not null default '', link text not null default '',
    position integer not null default 0, paused integer not null default 0,
    created_at integer not null, bank text not null default '') strict;
CREATE TABLE attempts(
    id integer primary key, question integer not null,
    topic_id integer references topics(id) on delete set null,
    session_id integer references sessions(id) on delete set null,
    at integer not null, day text not null,
    seconds integer not null check (seconds >= 0),
    answer text not null, correct integer not null check (correct in (0, 1))) strict;
CREATE TABLE watched(
    id integer primary key,
    session_id integer not null references sessions(id) on delete cascade,
    item_id integer not null references goal_items(id) on delete cascade,
    from_s integer not null check (from_s >= 0), to_s integer not null check (to_s > from_s),
    at integer not null) strict;
CREATE TABLE tests(
    id integer primary key, at integer not null, day text not null, limit_s integer not null check (limit_s > 0),
    subjects text not null, -- their ids, as JSON
    ended_at integer, session_id integer references sessions(id) on delete set null) strict;
CREATE TABLE test_questions(
    test_id integer not null references tests(id) on delete cascade, position integer not null,
    question integer not null, answer text not null default '', seconds integer not null default 0 check (seconds >= 0), topic_id integer references topics(id) on delete set null,
    primary key (test_id, position)) strict, without rowid;
CREATE TABLE "todos"(
    id integer primary key, day text not null, position integer not null default 0,
    kind text not null check (kind in ('study', 'review', 'solve', 'other')),
    topic_id integer references topics(id) on delete cascade,
    goal_id integer references goals(id) on delete cascade,
    created_at integer not null) strict;
CREATE INDEX sessions_day on sessions(day);
CREATE INDEX sessions_goal on sessions(goal_id);
CREATE INDEX session_topics_topic on session_topics(topic_id);
CREATE INDEX topics_subject on topics(subject_id, position);
CREATE INDEX attempts_question on attempts(question, at);
CREATE INDEX attempts_topic on attempts(topic_id);
CREATE INDEX attempts_session on attempts(session_id);
CREATE INDEX watched_session on watched(session_id);
CREATE INDEX watched_item on watched(item_id);
CREATE INDEX todos_day on todos(day);
insert into settings(key, value) values ('app', '{"examDay":"2028-02-06","targetMinutes":210,"breakMinutes":7,"theme":"dark"}');
insert into settings(key, value) values ('timer', '{"id":1797132600000,"phase":"focus","todo_id":null,"kind":"study","goal_id":3,"topic_id":null,"note":"","startedAt":1797132600000,"length":5400000,"paused":0,"pausedAt":null,"lost":0,"distractions":[],"round":1,"seenAt":1797132600000,"rev":1}');
insert into settings(key, value) values ('forest', '{"environment":"aurora","timeOfDay":"night"}');
insert into settings(key, value) values ('fit', '{"method":"scale","weights":null,"scale":1.051,"n":3,"loss":{"before":0.28879425207049425,"after":0.2863210157685747},"seen":3,"at":1797132600000}');
insert into subjects(id, name, short, marks, position, archived, created_at) values (1, 'Engineering Mathematics', 'Maths', 13, 0, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (2, 'Digital Logic', 'Digital', null, 1, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (3, 'Computer Organization and Architecture', 'COA', null, 2, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (4, 'Programming and Data Structures', 'PDS', null, 3, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (5, 'Algorithms', 'Algo', null, 4, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (6, 'Theory of Computation', 'TOC', null, 5, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (7, 'Compiler Design', 'Compiler', null, 6, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (8, 'Operating System', 'OS', null, 7, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (9, 'Databases', 'DBMS', null, 8, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (10, 'Computer Networks', 'Networks', null, 9, 0, 1798547084238);
insert into subjects(id, name, short, marks, position, archived, created_at) values (11, 'General Aptitude', 'Aptitude', 15, 10, 0, 1798547084238);
insert into goals(id, kind, title, subject_id, total, speed, url, source_id, author, done_before, start_day, deadline, per_day, status, finished_day, in_forest, position, created_at) values (1, 'playlist', 'A course on networks', null, 2700, 1, '', '', '', 0, '2026-12-01', null, null, 'active', null, 1, 0, 1796095800000);
insert into goals(id, kind, title, subject_id, total, speed, url, source_id, author, done_before, start_day, deadline, per_day, status, finished_day, in_forest, position, created_at) values (2, 'book', 'A book on operating systems', null, 400, 1, '', '', 'Nobody', 0, '2026-12-01', null, null, 'active', null, 1, 1, 1796095800000);
insert into goals(id, kind, title, subject_id, total, speed, url, source_id, author, done_before, start_day, deadline, per_day, status, finished_day, in_forest, position, created_at) values (3, 'hours', 'Aptitude', null, 72000, 1, '', '', '', 0, '2026-12-01', null, null, 'active', null, 1, 2, 1796095800000);
insert into goals(id, kind, title, subject_id, total, speed, url, source_id, author, done_before, start_day, deadline, per_day, status, finished_day, in_forest, position, created_at) values (4, 'questions', 'Old papers', null, 300, 1, '', '', '', 0, '2026-12-01', null, null, 'active', null, 1, 3, 1796095800000);
insert into goal_items(id, goal_id, position, title, seconds, page_from, page_to, ref) values (1, 1, 1, 'Lecture 1', 900, null, null, 'made-up-1');
insert into goal_items(id, goal_id, position, title, seconds, page_from, page_to, ref) values (2, 1, 2, 'Lecture 2', 1200, null, null, 'made-up-2');
insert into goal_items(id, goal_id, position, title, seconds, page_from, page_to, ref) values (3, 1, 3, 'Lecture 3', 600, null, null, 'made-up-3');
insert into goal_items(id, goal_id, position, title, seconds, page_from, page_to, ref) values (4, 2, 1, 'Processes', null, 1, 119, '');
insert into goal_items(id, goal_id, position, title, seconds, page_from, page_to, ref) values (5, 2, 2, 'Memory', null, 120, 400, '');
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (1, 1, 10, 'playlist', 'timer', 1796095800000, 1796096700000, '2026-12-01', 900, 0, 1, 900, null, null, null, '- the doorbell', 1796096700000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (2, null, 8, '', 'timer', 1796178600000, 1796182200000, '2026-12-02', 3000, 0, 0, 0, null, null, null, 'A “quoted” note; it’s fine
over two lines', 1796182200000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (3, null, 8, 'review', 'timer', 1796182200000, 1796182200000, '2026-12-02', 1200, 0, 0, 0, null, null, null, '', 1796182200000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (4, null, 8, '', 'timer', 1796265000000, 1796268600000, '2026-12-03', 3000, 0, 0, 0, null, null, null, 'A “quoted” note; it’s fine
over two lines', 1796268600000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (5, null, 8, 'review', 'timer', 1796268600000, 1796268600000, '2026-12-03', 1200, 0, 0, 0, null, null, null, '', 1796268600000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (6, null, 8, '', 'timer', 1796783400000, 1796787000000, '2026-12-09', 3000, 0, 0, 0, null, null, null, 'A “quoted” note; it’s fine
over two lines', 1796787000000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (7, null, 8, 'review', 'timer', 1796787000000, 1796787000000, '2026-12-09', 1200, 0, 0, 0, null, null, null, '', 1796787000000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (8, null, 8, '', 'timer', 1796265000000, 1796268600000, '2026-12-03', 3000, 0, 0, 0, null, null, null, 'A “quoted” note; it’s fine
over two lines', 1796268600000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (9, null, 8, 'review', 'timer', 1796268600000, 1796268600000, '2026-12-03', 1200, 0, 0, 0, null, null, null, '', 1796268600000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (10, null, 8, '', 'timer', 1796351400000, 1796355000000, '2026-12-04', 3000, 0, 0, 0, null, null, null, 'A “quoted” note; it’s fine
over two lines', 1796355000000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (11, null, 8, 'review', 'timer', 1796355000000, 1796355000000, '2026-12-04', 1200, 0, 0, 0, null, null, null, '', 1796355000000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (12, null, 8, '', 'timer', 1796869800000, 1796873400000, '2026-12-10', 3000, 0, 0, 0, null, null, null, 'A “quoted” note; it’s fine
over two lines', 1796873400000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (13, 2, 8, 'book', 'manual', 1796952600000, 1796959800000, '2026-12-11', 6600, 0, 0, 24, null, 1, 24, '', 1796959800000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (14, 3, null, 'hours', 'manual', 1796956200000, 1796959800000, '2026-12-11', 3600, 0, 0, 3600, null, null, null, '', 1796959800000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (15, 4, 8, 'questions', 'timer', 1797045600000, 1797046200000, '2026-12-12', 540, 0, 0, 3, 2, null, null, '', 1797046200000, null);
insert into sessions(id, goal_id, subject_id, kind, source, started_at, ended_at, day, focus_s, lost_s, distractions, amount, correct, from_at, to_at, note, created_at, todo_id) values (16, null, null, 'questions', 'timer', 1797131700000, 1797132600000, '2026-12-13', 900, 0, 0, 2, 1, null, null, 'Mixed test', 1797132600000, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (1, 97, null, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (2, 76, null, 1, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (3, 76, 4, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (4, 76, null, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (5, 76, 8, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (6, 76, null, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (7, 76, 9, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (8, 80, null, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (9, 80, 2, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (10, 80, null, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (11, 80, 6, 0, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (12, 79, null, 1, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (13, 73, null, 1, null, null, null);
insert into session_topics(session_id, topic_id, rating, fresh, seconds, amount, correct) values (15, 76, null, 0, null, null, null);
insert into marks(day, icon, name) values ('2026-12-20', 'exam', 'Mock test');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (1, 1, 'Discrete Mathematics', 'Propositional logic', '', '', 0, 0, 1798547084238, 'Propositional logic');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (2, 1, 'Discrete Mathematics', 'First order logic', '', '', 1, 0, 1798547084238, 'First order logic');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (3, 1, 'Discrete Mathematics', 'Sets, relations and functions', '', '', 2, 0, 1798547084238, 'Sets, relations and functions');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (4, 1, 'Discrete Mathematics', 'Partial orders and lattices', '', '', 3, 0, 1798547084238, 'Partial orders and lattices');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (5, 1, 'Discrete Mathematics', 'Monoids and groups', '', '', 4, 0, 1798547084238, 'Monoids and groups');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (6, 1, 'Discrete Mathematics', 'Graphs: connectivity', '', '', 5, 0, 1798547084238, 'Graphs: connectivity');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (7, 1, 'Discrete Mathematics', 'Graphs: matching and colouring', '', '', 6, 0, 1798547084238, 'Graphs: matching and colouring');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (8, 1, 'Discrete Mathematics', 'Counting', '', '', 7, 0, 1798547084238, 'Counting');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (9, 1, 'Discrete Mathematics', 'Recurrence relations', '', '', 8, 0, 1798547084238, 'Recurrence relations');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (10, 1, 'Discrete Mathematics', 'Generating functions', '', '', 9, 0, 1798547084238, 'Generating functions');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (11, 1, 'Linear Algebra', 'Matrices and determinants', '', '', 10, 0, 1798547084238, 'Matrices and determinants');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (12, 1, 'Linear Algebra', 'Systems of linear equations', '', '', 11, 0, 1798547084238, 'Systems of linear equations');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (13, 1, 'Linear Algebra', 'Eigenvalues and eigenvectors', '', '', 12, 0, 1798547084238, 'Eigenvalues and eigenvectors');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (14, 1, 'Linear Algebra', 'LU decomposition', '', '', 13, 0, 1798547084238, 'LU decomposition');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (15, 1, 'Calculus', 'Limits, continuity and differentiability', '', '', 14, 0, 1798547084238, 'Limits, continuity and differentiability');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (16, 1, 'Calculus', 'Maxima and minima', '', '', 15, 0, 1798547084238, 'Maxima and minima');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (17, 1, 'Calculus', 'Mean value theorem', '', '', 16, 0, 1798547084238, 'Mean value theorem');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (18, 1, 'Calculus', 'Integration', '', '', 17, 0, 1798547084238, 'Integration');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (19, 1, 'Probability and Statistics', 'Random variables', '', '', 18, 0, 1798547084238, 'Random variables');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (20, 1, 'Probability and Statistics', 'Uniform, normal and exponential distributions', '', '', 19, 0, 1798547084238, 'Uniform, normal and exponential distributions');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (21, 1, 'Probability and Statistics', 'Poisson and binomial distributions', '', '', 20, 0, 1798547084238, 'Poisson and binomial distributions');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (22, 1, 'Probability and Statistics', 'Mean, median, mode and standard deviation', '', '', 21, 0, 1798547084238, 'Mean, median, mode and standard deviation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (23, 1, 'Probability and Statistics', 'Conditional probability and Bayes theorem', '', '', 22, 0, 1798547084238, 'Conditional probability and Bayes theorem');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (24, 2, '', 'Boolean algebra', '', '', 0, 0, 1798547084238, 'Boolean algebra');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (25, 2, '', 'Minimization: algebraic, Karnaugh map, tabular method', '', '', 1, 0, 1798547084238, 'Minimization: algebraic, Karnaugh map, tabular method');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (26, 2, '', 'Combinational circuits', '', '', 2, 0, 1798547084238, 'Combinational circuits');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (27, 2, '', 'Sequential circuits', '', '', 3, 0, 1798547084238, 'Sequential circuits');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (28, 2, '', 'Number representation and arithmetic: fixed point', '', '', 4, 0, 1798547084238, 'Number representation and arithmetic: fixed point');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (29, 2, '', 'Number representation and arithmetic: floating point', '', '', 5, 0, 1798547084238, 'Number representation and arithmetic: floating point');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (30, 3, '', 'Instruction set and addressing modes', '', '', 0, 0, 1798547084238, 'Instruction set and addressing modes');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (31, 3, '', 'Design of the ALU', '', '', 1, 0, 1798547084238, 'Design of the ALU');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (32, 3, '', 'Control unit: hardwired and microprogrammed', '', '', 2, 0, 1798547084238, 'Control unit: hardwired and microprogrammed');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (33, 3, '', 'Memory interfacing and hierarchy performance', '', '', 3, 0, 1798547084238, 'Memory interfacing and hierarchy performance');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (34, 3, '', 'Cache memory mapping', '', '', 4, 0, 1798547084238, 'Cache memory mapping');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (35, 3, '', 'I/O interface: interrupts and DMA', '', '', 5, 0, 1798547084238, 'I/O interface: interrupts and DMA');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (36, 3, '', 'Instruction pipelining', '', '', 6, 0, 1798547084238, 'Instruction pipelining');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (37, 3, '', 'Pipeline hazards', '', '', 7, 0, 1798547084238, 'Pipeline hazards');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (38, 4, '', 'Programming in C', '', '', 0, 0, 1798547084238, 'Programming in C');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (39, 4, '', 'Recursion', '', '', 1, 0, 1798547084238, 'Recursion');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (40, 4, '', 'Arrays', '', '', 2, 0, 1798547084238, 'Arrays');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (41, 4, '', 'Stacks and queues', '', '', 3, 0, 1798547084238, 'Stacks and queues');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (42, 4, '', 'Linked lists', '', '', 4, 0, 1798547084238, 'Linked lists');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (43, 4, '', 'Trees', '', '', 5, 0, 1798547084238, 'Trees');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (44, 4, '', 'Binary search trees', '', '', 6, 0, 1798547084238, 'Binary search trees');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (45, 4, '', 'Binary heaps', '', '', 7, 0, 1798547084238, 'Binary heaps');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (46, 4, '', 'Graphs', '', '', 8, 0, 1798547084238, 'Graphs');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (47, 5, '', 'Searching', '', '', 0, 0, 1798547084238, 'Searching');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (48, 5, '', 'Sorting', '', '', 1, 0, 1798547084238, 'Sorting');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (49, 5, '', 'Hashing', '', '', 2, 0, 1798547084238, 'Hashing');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (50, 5, '', 'Asymptotic worst case time and space complexity', '', '', 3, 0, 1798547084238, 'Asymptotic worst case time and space complexity');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (51, 5, '', 'Greedy algorithms', '', '', 4, 0, 1798547084238, 'Greedy algorithms');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (52, 5, '', 'Dynamic programming', '', '', 5, 0, 1798547084238, 'Dynamic programming');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (53, 5, '', 'Divide and conquer', '', '', 6, 0, 1798547084238, 'Divide and conquer');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (54, 5, '', 'Graph traversals', '', '', 7, 0, 1798547084238, 'Graph traversals');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (55, 5, '', 'Minimum spanning trees', '', '', 8, 0, 1798547084238, 'Minimum spanning trees');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (56, 5, '', 'Shortest paths', '', '', 9, 0, 1798547084238, 'Shortest paths');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (57, 6, '', 'Regular expressions and finite automata', '', '', 0, 0, 1798547084238, 'Regular expressions and finite automata');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (58, 6, '', 'Context-free grammars and push-down automata', '', '', 1, 0, 1798547084238, 'Context-free grammars and push-down automata');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (59, 6, '', 'Regular and context-free languages', '', '', 2, 0, 1798547084238, 'Regular and context-free languages');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (60, 6, '', 'Pumping lemma', '', '', 3, 0, 1798547084238, 'Pumping lemma');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (61, 6, '', 'Turing machines', '', '', 4, 0, 1798547084238, 'Turing machines');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (62, 6, '', 'Undecidability', '', '', 5, 0, 1798547084238, 'Undecidability');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (63, 7, '', 'Lexical analysis', '', '', 0, 0, 1798547084238, 'Lexical analysis');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (64, 7, '', 'Parsing', '', '', 1, 0, 1798547084238, 'Parsing');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (65, 7, '', 'Syntax-directed translation', '', '', 2, 0, 1798547084238, 'Syntax-directed translation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (66, 7, '', 'Runtime environments', '', '', 3, 0, 1798547084238, 'Runtime environments');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (67, 7, '', 'Intermediate code generation', '', '', 4, 0, 1798547084238, 'Intermediate code generation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (68, 7, '', 'Local optimisation', '', '', 5, 0, 1798547084238, 'Local optimisation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (69, 7, '', 'Data flow analysis: constant propagation', '', '', 6, 0, 1798547084238, 'Data flow analysis: constant propagation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (70, 7, '', 'Data flow analysis: liveness', '', '', 7, 0, 1798547084238, 'Data flow analysis: liveness');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (71, 7, '', 'Common subexpression elimination', '', '', 8, 0, 1798547084238, 'Common subexpression elimination');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (72, 8, '', 'System calls', '', '', 0, 0, 1798547084238, 'System calls');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (73, 8, '', 'Processes and threads', '', '', 1, 0, 1798547084238, 'Processes and threads');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (74, 8, '', 'Inter-process communication', '', '', 2, 0, 1798547084238, 'Inter-process communication');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (75, 8, '', 'Concurrency and synchronization', '', '', 3, 0, 1798547084238, 'Concurrency and synchronization');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (76, 8, '', 'Deadlock', '', '', 4, 0, 1798547084238, 'Deadlock');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (77, 8, '', 'CPU scheduling', '', '', 5, 0, 1798547084238, 'CPU scheduling');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (78, 8, '', 'I/O scheduling', '', '', 6, 0, 1798547084238, 'I/O scheduling');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (79, 8, '', 'Memory management', '', '', 7, 0, 1798547084238, 'Memory management');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (80, 8, '', 'Virtual memory', '', '', 8, 0, 1798547084238, 'Virtual memory');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (81, 8, '', 'File systems', '', '', 9, 0, 1798547084238, 'File systems');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (82, 9, '', 'ER model', '', '', 0, 0, 1798547084238, 'ER model');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (83, 9, '', 'Relational algebra', '', '', 1, 0, 1798547084238, 'Relational algebra');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (84, 9, '', 'Tuple calculus', '', '', 2, 0, 1798547084238, 'Tuple calculus');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (85, 9, '', 'SQL', '', '', 3, 0, 1798547084238, 'SQL');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (86, 9, '', 'Integrity constraints', '', '', 4, 0, 1798547084238, 'Integrity constraints');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (87, 9, '', 'Normal forms', '', '', 5, 0, 1798547084238, 'Normal forms');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (88, 9, '', 'File organization', '', '', 6, 0, 1798547084238, 'File organization');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (89, 9, '', 'Indexing: B and B+ trees', '', '', 7, 0, 1798547084238, 'Indexing: B and B+ trees');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (90, 9, '', 'Transactions', '', '', 8, 0, 1798547084238, 'Transactions');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (91, 9, '', 'Concurrency control', '', '', 9, 0, 1798547084238, 'Concurrency control');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (92, 10, '', 'Principles of layering', '', '', 0, 0, 1798547084238, 'Principles of layering');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (93, 10, '', 'Circuit, packet and virtual circuit switching', '', '', 1, 0, 1798547084238, 'Circuit, packet and virtual circuit switching');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (94, 10, '', 'Performance metrics', '', '', 2, 0, 1798547084238, 'Performance metrics');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (95, 10, '', 'Error detection', '', '', 3, 0, 1798547084238, 'Error detection');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (96, 10, '', 'Medium access control', '', '', 4, 0, 1798547084238, 'Medium access control');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (97, 10, '', 'Ethernet', '', '', 5, 0, 1798547084238, 'Ethernet');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (98, 10, '', 'Distance vector and link state routing', '', '', 6, 0, 1798547084238, 'Distance vector and link state routing');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (99, 10, '', 'IPv4 fragmentation', '', '', 7, 0, 1798547084238, 'IPv4 fragmentation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (100, 10, '', 'CIDR notation', '', '', 8, 0, 1798547084238, 'CIDR notation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (101, 10, '', 'Network address translation', '', '', 9, 0, 1798547084238, 'Network address translation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (102, 10, '', 'TCP flow control', '', '', 10, 0, 1798547084238, 'TCP flow control');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (103, 10, '', 'TCP congestion control', '', '', 11, 0, 1798547084238, 'TCP congestion control');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (104, 10, '', 'Socket API', '', '', 12, 0, 1798547084238, 'Socket API');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (105, 10, '', 'DNS and HTTP', '', '', 13, 0, 1798547084238, 'DNS and HTTP');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (106, 11, 'Verbal', 'English grammar', '', '', 0, 0, 1798547084238, 'English grammar');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (107, 11, 'Verbal', 'Vocabulary: words, idioms and phrases', '', '', 1, 0, 1798547084238, 'Vocabulary: words, idioms and phrases');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (108, 11, 'Verbal', 'Reading comprehension', '', '', 2, 0, 1798547084238, 'Reading comprehension');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (109, 11, 'Verbal', 'Narrative sequencing', '', '', 3, 0, 1798547084238, 'Narrative sequencing');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (110, 11, 'Quantitative', 'Data interpretation', '', '', 4, 0, 1798547084238, 'Data interpretation');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (111, 11, 'Quantitative', 'Ratios, percentages, powers, exponents and logarithms', '', '', 5, 0, 1798547084238, 'Ratios, percentages, powers, exponents and logarithms');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (112, 11, 'Quantitative', 'Permutations, combinations and series', '', '', 6, 0, 1798547084238, 'Permutations, combinations and series');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (113, 11, 'Quantitative', 'Mensuration and geometry', '', '', 7, 0, 1798547084238, 'Mensuration and geometry');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (114, 11, 'Quantitative', 'Elementary statistics and probability', '', '', 8, 0, 1798547084238, 'Elementary statistics and probability');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (115, 11, 'Analytical', 'Logic: deduction and induction', '', '', 9, 0, 1798547084238, 'Logic: deduction and induction');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (116, 11, 'Analytical', 'Analogy', '', '', 10, 0, 1798547084238, 'Analogy');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (117, 11, 'Analytical', 'Numerical relations and reasoning', '', '', 11, 0, 1798547084238, 'Numerical relations and reasoning');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (118, 11, 'Spatial', 'Transformation of shapes', '', '', 12, 0, 1798547084238, 'Transformation of shapes');
insert into topics(id, subject_id, section, name, notes, link, position, paused, created_at, bank) values (119, 11, 'Spatial', 'Paper folding, cutting and patterns', '', '', 13, 0, 1798547084238, 'Paper folding, cutting and patterns');
insert into attempts(id, question, topic_id, session_id, at, day, seconds, answer, correct) values (1, 9000001, 76, 15, 1797046200000, '2026-12-12', 95, 'B', 1);
insert into attempts(id, question, topic_id, session_id, at, day, seconds, answer, correct) values (2, 9000002, 76, 15, 1797046200000, '2026-12-12', 240, 'A;C', 0);
insert into attempts(id, question, topic_id, session_id, at, day, seconds, answer, correct) values (3, 9000003, 76, 15, 1797046200000, '2026-12-12', 205, '4.5', 1);
insert into attempts(id, question, topic_id, session_id, at, day, seconds, answer, correct) values (4, 9000004, 76, 16, 1797132600000, '2026-12-13', 300, 'B', 1);
insert into attempts(id, question, topic_id, session_id, at, day, seconds, answer, correct) values (5, 9000005, 76, 16, 1797132600000, '2026-12-13', 240, 'A', 0);
insert into watched(id, session_id, item_id, from_s, to_s, at) values (1, 1, 1, 0, 900, 1796096700000);
insert into tests(id, at, day, limit_s, subjects, ended_at, session_id) values (1, 1797131700000, '2026-12-13', 900, '[1,2]', 1797132600000, 16);
insert into test_questions(test_id, position, question, answer, seconds, topic_id) values (1, 1, 9000004, 'B', 300, null);
insert into test_questions(test_id, position, question, answer, seconds, topic_id) values (1, 2, 9000005, 'A', 240, null);
insert into test_questions(test_id, position, question, answer, seconds, topic_id) values (1, 3, 9000006, '', 20, null);
insert into todos(id, day, position, kind, topic_id, goal_id, created_at) values (1, '2026-12-13', 0, 'review', 76, null, 1797132600000);
insert into todos(id, day, position, kind, topic_id, goal_id, created_at) values (2, '2026-12-13', 1, 'study', null, 2, 1797132600000);
pragma user_version = 8;
