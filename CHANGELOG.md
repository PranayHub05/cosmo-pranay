# Changelog

All notable changes to Cosmo, the newest version first.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the numbers follow [Semantic Versioning](https://semver.org): new features raise the
second number, corrections the third.

## [Unreleased]

## [1.3.0] - 2026-12-29

### Added

- **Cosmo for Android:** the same Cosmo as an app for phones with Android 11 or newer, `Cosmo.apk`. The clock goes on while the screen is off, shows the time left as a notification, and rings when a block or a break
  is over. The phone and the computer each keep a record of their own: Export and Import move it over.
- **Questions in a narrow window:** the lines are wrapped anew, so that they can be read on a phone. A tap shows the question as it is printed.
- **By touch:** hold a pick on today’s list to move it, and tap a graph for its numbers.
- **The questions** can also be taken over from another Cosmo of yours: choose its `questions.db` instead of the books.
- **Practice:** a button at the top left of a question leads back to all questions, when you are done solving.
- **Mixed tests:** Cancel test gives a running test up. Nothing of it is kept, neither your answers nor the time.
- **Topics** have four times now: lectures, book, notes and PYQs. Books have their own, and the time of notes and PYQs is shown too. Stats shows the four apart as well.
- **Add task** has Other: anything else you do for a topic. If it is a lecture outside YouTube it counts as lecture time, otherwise it only shows in the topic’s history.
- **A day’s sessions** say which topics the questions of a mixed test or block were on, and how long each took.

### Changed

- **Subjects:** each one’s icon has a soft colour of its own.
- **A mixed test** stops a lecture, book or notes that run on the clock, and saves them. Go on with them after the test.
- **After a book** Cosmo asks for the pages, and no longer for a rating. Only notes are rated from 1 to 10. Ratings you gave stay.

### Removed

- **The Lecture button** on Today, and its key `l`. A lecture from anywhere is under Add task, Other.

### Fixed

- **Mixed tests and mixed questions:** each topic gets the time and the results of its own questions. They went to no topic before. What you solved so far gets its time, too.
- **PYQs with the clock on:** a question of another topic takes its time to that topic.
- **Practice during a mixed test** no longer shortens the test’s time.
- **Pages:** if one can’t be shown, it says so, and the others and the forest stay as they are.
- **A topic’s memory graph** no longer writes dates over each other in a narrow window.
- Project: Windows and Android are packed from the same code, and only go out together. `test/phone.test.mjs` and a simulated phone on GitHub try the Android side.
- Project: `test/tracking.test.mjs` goes through every way to study, and checks that all times add up.

## [1.2.2] - 2026-12-29

### Changed

- **Reviews** get at least half of your daily target, however much you studied lately.
- **Look for new videos** also takes over a video’s new length.

### Fixed

- **Preparation score:** a question left open on the screen no longer pulls it down. For your pace, each counts for 10 minutes at most.
- **Reviews** no longer shrink to one a day when reviews are all you still do, as in the weeks before the exam.
- **Coming days** of a question set or a book you use now and then: a question every few days, instead of “0 questions” on every one.
- **Playlists:** how far you are stays right when you move a session to another playlist and back, change an earlier one, or delete one.
- **Finished sets and books** are taken up again when you raise their total, and finished when you lower it to what you have done.
- Project: a block begun in the break with something new takes nothing over from the one before.
- Project: the installer’s test waits for each page to appear.

## [1.2.1] - 2026-12-29

### Changed

- **Speed:** Today, Stats and the forest open faster, also after years of study, and the screens redraw only what changed. Thanks to PranayHub05.
- **Import** waits until the clock and a mixed test are over, so that neither is lost.
- **Look for new videos** now follows the playlist on YouTube: new titles, another order, and videos that are gone. A video you have watched some of always stays.
- **Chapters of a book:** Cosmo shows how it reads each line before you save. “45-60” is page 45, “1,024” is page 1024, and for “Chapter 12” it asks for the page.
- **Deleting a topic or a subject** says so when notes and links you wrote go with it.
- **The exam date** can be up to ten years away, and a book can’t end before the page you have read to.

### Fixed

- **Your data:** if the data file is missing or empty, Cosmo no longer begins with a blank one. It offers to go on from the newest copy, and copies that hold more than there is now are kept.
- **Notes** you typed are kept when you close a topic, leave the page or close Cosmo before saving. That goes for notes after a block, for “Already did”, and for a distraction still being typed.
- **Practice after a mixed test** counts for its topic again, instead of for the test.
- **The clock:** deleting the book, playlist or topic it runs on no longer jams it. The block is saved without it.
- **10 more minutes** keeps a time you corrected in the break, and adds to it.
- **Long blocks:** one of more than 16 hours could never be ended. It is saved with 16 now.
- **The computer’s clock:** setting it back during a block no longer takes study time away.
- **Mixed tests** whose time ends while the questions are missing wait for them, instead of counting nothing.
- **Crashes:** a block can’t be saved twice, and an answer in Practice can’t lose its result but keep its time.
- **Numbers in Practice:** “5,0” is read as 5, not 50. An answer that is a whole number has to be exact.
- **Practice during a mixed test:** a question you try there as well keeps the result from Practice.
- **When the day begins:** changing it also moves your list and your questions to the right day.
- **Changing a session** to another question set keeps how many you solved and got right.
- **Stats:** 90 days and a year are exactly that long.
- **Memory:** “remembered” no longer reads too high when the computer’s clock was set back.
- **Copies:** those made before an import no longer pile up, and Settings says so when no copy can be made.
- **Messages** about damaged files, imports, YouTube and the weather are in plain words. An imported file with impossible dates or numbers is refused.
- **Downloaded books** that arrive damaged are noticed.
- **Small windows:** a subject’s page shows its last column.
- Project: the tests cover all of this, and those for updates take one file of each layout.

## [1.2.0] - 2026-12-28

### Added

- **Repair:** if a version of Cosmo can’t open, it looks for a newer one and offers to install it.
- **Terms and conditions:** in plain words, on the website. The installer asks you to accept them.

### Changed

- **The installer** asks for the folder, and whether you want shortcuts on the desktop and in the start menu. Updates still ask nothing and keep what you chose.
- **Your data:** after an update, Cosmo compares everything you had entered, value by value. If anything was changed by mistake, the update of the data is undone.

## [1.1.1] - 2026-12-28

### Added

- **Check for updates:** a button at the bottom of Settings looks for a newer version right away.

### Changed

- **Settings:** the version, the owner and the licence have a section of their own, About Cosmo, instead of the small print.

## [1.1.0] - 2026-12-28

### Added

- **Updates:** Cosmo fetches new versions by itself and installs them when you close it. A quiet line on Today says when one is ready, and what is new. You can switch this off in Settings.
- **Import** takes files that an older version of Cosmo exported.
- **Questions come back:** every question you try returns on its day, as your notes do. One you got wrong is back the next day, an easy one after two months. Today says how many there are to solve again. What you skip moves on, so there is never more than one day’s worth.
- **Incorrect:** beside Newest, Oldest, Easiest and Hardest, a topic’s questions now have a list of those you got wrong and haven’t solved since, with the day each one comes back.
- **Mixed test:** tick all subjects or some of them, set the number of questions and the time, and solve them against the clock. Nothing is given away before the end. Then you see how many were right and can go through them.
- **Practice** has a section at the left, with PYQs and Mixed test, that slides open and shut.
- Project: a front page with pictures. The manual moved to INSTALL.md.
- Project: this changelog. Releases take their text from it, and the website shows the version.
- Project: AGENTS.md, so that friends can propose changes. GitHub tests every pull request.
- Project: tests that notice when a released step of the data file was changed, or when a screen no longer opens.

### Changed

- **Your data:** before a new version changes the data file, Cosmo keeps a copy of it. The change goes through completely or not at all, however many versions you skip.
- **Practice:** Incorrect takes the place of “Failed”, which only showed such questions.
- Project: whatever is tried out from the source has data, a port and a name of its own, apart from an installed Cosmo.

### Fixed

- Project: installing the packages no longer changes package-lock.json.
- Project: a test of the download no longer fails now and then on a busy computer.

## [1.0.0] - 2026-12-28

The first version.

### Added

- **Today:** your list for the day, and below it suggestions: notes you are about to forget, the next lecture, today’s pages, and questions.
- **The clock:** blocks of 90 minutes, a bell, then a short break. A small clock can stay on top of your other windows.
- **Playlists:** YouTube lectures play inside Cosmo. The clock runs only while the video does, and next time it goes on at the second where you stopped.
- **Notes:** say from 1 to 10 how well they came back, and Cosmo works out when you should see them again.
- **Books:** which pages to read today, and the day you will be done.
- **Practice:** 3,795 GATE questions from 1987 to 2026, taken from GATE Overflow’s free books on your own computer.
- **Syllabus:** every subject and topic, coloured by how well you remember it.
- **Stats:** a preparation score that is counted low on purpose, and the numbers behind it.
- **The forest:** a tree for every day you study, animals for your streaks, and a calendar of the year.
- **Your data:** plain files on your computer, with a copy for each of the last 14 days.

[Unreleased]: https://github.com/dan-gsh/cosmo/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/dan-gsh/cosmo/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/dan-gsh/cosmo/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/dan-gsh/cosmo/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/dan-gsh/cosmo/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/dan-gsh/cosmo/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/dan-gsh/cosmo/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/dan-gsh/cosmo/releases/tag/v1.0.0
