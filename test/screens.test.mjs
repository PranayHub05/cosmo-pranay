// The screens are not built, so nothing would notice before Cosmo's window stays empty: a name one file takes from another, and that isn't there any more.
import { test } from 'node:test'
import assert from 'node:assert/strict'

globalThis.BroadcastChannel = class {} // the line between Cosmo's windows would keep the test from ending

// The page loads the first of them, the other two are fetched when they are needed.
for (const file of ['main.js', 'log.js', 'forest-settings.js']) test(`${file} finds everything it takes from other files`, async () => {
  const e = await import(`../web/app/${file}`).then(() => null, e => e)
  // All names are looked up first. Then it begins, and stops at the first thing that only a browser has.
  assert.ok(e === null || e instanceof ReferenceError, `${e?.name}: ${e?.message}`)
})
