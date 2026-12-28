# Working on Cosmo

For the agent that works on Cosmo, and for whoever tells it what to do. Cosmo is a study tracker for GATE Computer Science, a Windows app by dan-gsh.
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

You work for dan-gsh, in the project itself? Then **A new version** in [INSTALL.md](INSTALL.md) says how a change goes out: localhost first, and nothing is pushed before dan-gsh is satisfied.

## Running and testing it

You need Node.js 24 or newer. There is no build step: the browser gets the files of `web/` as they are.

    npm ci           not npm install, which rewrites package-lock.json for no reason
    npm run demo     http://localhost:4848, with a made-up year of study. Look at every change here, in light and dark, in a small and a large window
    npm test         has to pass. New rules in server/ get a test of their own
    npm start        the app itself from the source, with data of its own in the folder data/

Practice is empty until you press **Get the questions** there, once.

The person you work for may study with an installed Cosmo. Keep away from it: from `AppData\Roaming\Cosmo`, `AppData\Local\Programs\cosmo`, `Documents\Cosmo backups`
and port 4747. Don't run an installer to test something, and don't run `tools/try-installer.ps1`. GitHub does that with every pull request.

## What must never get in

- Questions, solutions or pages of GATE Overflow or any book, not in a test or a picture either. Every Cosmo gets the books from GATE Overflow itself. Make up your own.
- Anyone's study data, names, keys or passwords.
- A change to a step of `MIGRATIONS` in `server/db.mjs` that is there already. Everyone's study record has been through it. Add a new step at the end, and a test that brings an old file up to date.
- Anything that sends what a student enters to someone else.

## How Cosmo should feel

- **Calm and short.** A name and one or two facts are enough for a screen. The rest is one click away. If you aren't sure something is needed, leave it out.
- **The student decides.** Cosmo suggests. It never fills the day by itself, never nags, and nothing piles up as overdue.
- **Numbers, not verdicts.** What was measured, and how much it rests on. The same graphs for everyone. No praise, no alarm, no hype.
- **Never flattering.** The preparation score is rather too low than too high.
- **Plain words** in everything a student reads, and short sentences.
- What a student types or decides is written down at once and never lost.

What Cosmo works out happens in `server/`, where the tests are. `web/app/` only shows it.
