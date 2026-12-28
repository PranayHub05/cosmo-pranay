# Changelog

All notable changes to Cosmo, the newest version first.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the numbers follow [Semantic Versioning](https://semver.org): new features raise the
second number, corrections the third.

## [Unreleased]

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

[Unreleased]: https://github.com/dan-gsh/cosmo/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/dan-gsh/cosmo/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/dan-gsh/cosmo/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/dan-gsh/cosmo/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/dan-gsh/cosmo/releases/tag/v1.0.0
