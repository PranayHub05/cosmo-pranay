# Working on Cosmo

For the agent that works on Cosmo, and for whoever tells it what to do. Cosmo is a study tracker for GATE Computer Science, an app for Windows and Android by dan-gsh.
[README.md](README.md) shows what it is for, [INSTALL.md](INSTALL.md) explains every part of it and lists what each file does.

## Proposing a change

1. Bring your fork up to date before you begin (**Sync fork** on GitHub). Changes built on an old Cosmo are the ones that clash.
2. One change per pull request, and a small one.
3. Try it on localhost and show it to the person you work for. Then open the pull request to `main` of `dan-gsh/cosmo`.
4. Say in it, in plain words, what is new for a student and how you tried it. Add a picture if a screen looks different now.

dan-gsh looks at every pull request, fits it to the others and decides what goes in. To make that easy:

- Change only the lines you need. No formatter, no renaming, no tidying up beside it.
- Leave the version number, `CHANGELOG.md`, `site/` and `docs/` alone. They are done when a version comes out.
- Leave `web/forest` and `web/forest-art` alone: they are Memory Forest's own files. `web/app/forest.js` is the place to adapt it.
- A new package only if nothing else will do, and say why.

## In dan-gsh's own project

Working for dan-gsh in the project itself, two more things hold:

- **No push until dan-gsh says so.** No commit goes to GitHub, no tag, no release, and nothing to the website. Build and test it here, show it on localhost, and stop there.
- **Every change goes into [CHANGELOG.md](CHANGELOG.md) as soon as it is made,** under `## [Unreleased]`, in the order it was made: one line each under Added, Changed,
  Deprecated, Removed, Fixed or Security, in words a student understands. What only concerns the project begins with `Project:`.

When dan-gsh releases, that part gets its number and date, and a new, empty Unreleased begins. **A new version** in [INSTALL.md](INSTALL.md) has the steps.

## Running and testing it

You need Node.js 24 or newer. There is no build step: the browser gets the files of `web/` as they are.

    npm ci           not npm install, which rewrites package-lock.json for no reason
    npm run demo     http://localhost:4848, with a made-up year of study. Look at every change here, in light and dark, in a large window and as narrow as a phone
    npm test         has to pass. New rules in server/ get a test of their own
    npm start        the app itself from the source, with data of its own in the folder data/

Practice is empty until you press **Get the questions** there, once.

The person you work for may study with an installed Cosmo. Keep away from it: from `AppData\Roaming\Cosmo`, `AppData\Local\Programs\cosmo`, `Documents\Cosmo backups`
and port 4747. Don't run an installer to test something, and don't run `tools/try-installer.ps1`. GitHub does that with every pull request.

Windows and Android are packed from the same `server/` and `web/`. `desktop/` and `android/` are only the windows around them. What is new works in both: by mouse, keys and touch, and nothing in
`server/` or `web/` relies on one of them. Where a phone has to differ, `phone` in `web/app/lib.js` says that it is one, and `/?phone` behind the address shows it in a browser.

## What must never get in

- Questions, solutions or pages of GATE Overflow or any book, not in a test or a picture either. Every Cosmo gets the books from GATE Overflow itself. Make up your own.
- Anyone's study data or names, and no password, key, token or other secret, not even one that is only for trying. They stay outside the project, or are secrets on GitHub.
- A change to a step of `MIGRATIONS` in `server/db.mjs` that is there already. Everyone's study record has been through it.
- Anything that sends what a student enters to someone else.

## When you change what is stored

People skip versions: somebody with 1.1 may get 2.5 next. Their data takes every step in between, in order, and nothing may get lost on the way.

- Anything new or different in the data file is a new step at the end of `MIGRATIONS`. It turns what is there into what the new Cosmo expects, for a file that is full. Never rely on
  a file being new, and never throw away what a student entered.
- A step may add whatever it likes. Whatever is there already is compared afterwards, value by value, and if anything differs the update is undone. A step that restructures on
  purpose is `{ sql, changes: ['marks.name'] }` and names all it changes. It needs a test that shows old values from `test/data` and what they became.
- What is replaced or removed stays beside the new form for one version, and is deleted in a later one.
- `test/data` has a made-up data file of every version that was released, and `test/upgrade.test.mjs` takes each of them to today. Those tests pass, or the change isn't done.
- A setting that is new gets a default in `server/settings.mjs`. One that changes its meaning gets a new name.
- `name`, `appId`, `productName`, `publish` and `nsis` in `package.json` stay as they are, and so does the project's address on GitHub. Every Cosmo out there looks for updates there.

## How Cosmo should feel

- **Calm and short.** A name and one or two facts are enough for a screen. The rest is one click away. If you aren't sure something is needed, leave it out.
- **The student decides.** Cosmo suggests. It never fills the day by itself, never nags, and nothing piles up as overdue.
- **Numbers, not verdicts.** What was measured, and how much it rests on. The same graphs for everyone. No praise, no alarm, no hype.
- **Never flattering.** The preparation score is rather too low than too high.
- **Plain words** in everything a student reads, and short sentences.
- What a student types or decides is written down at once and never lost.

What Cosmo works out happens in `server/`, where the tests are. `web/app/` only shows it.
