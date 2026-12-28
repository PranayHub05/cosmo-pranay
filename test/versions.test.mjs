import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { routes } from '../server/api.mjs'
import { createStore } from '../server/store.mjs'
import { createVersion, isNewer } from '../server/version.mjs'

test('which version comes after which', () => {
  assert.deepEqual([['1.10.0', '1.9.9'], ['2.0.0', '1.99.0'], ['1.1.0', '1.1.0'], ['1.1.0', '1.1.1'], ['1.0.0', '2.5.0']].map(([a, b]) => isNewer(a, b)), [true, true, false, false, false])
})

test('Cosmo says once that it is new, and only to somebody who had an older one', () => {
  const store = createStore(openDb(':memory:')), open = (version, first = false) => createVersion(store, { version, first })
  assert.equal(open('1.1.0', true).news(), null, 'the first Cosmo somebody has')
  assert.equal(open('1.1.0').news(), null); const v = open('2.5.0'); assert.deepEqual(v.news(), { updated: '2.5.0' })
  assert.deepEqual(open('2.5.0').news(), { updated: '2.5.0' }, 'until it was read'); v.seen(); assert.deepEqual([v.news(), open('2.5.0').news()], [null, null])
  assert.equal(open('1.1.0').news(), null, 'going back is no news'); assert.equal(open('2.5.0').news(), null, 'nor is coming back to what it had seen'); assert.deepEqual(open('2.5.1').news(), { updated: '2.5.1' })
})

test('whoever comes from 1.0.0, which kept no version, hears of it too', () => { assert.deepEqual(createVersion(createStore(openDb(':memory:')), { version: '1.1.0', first: false }).news(), { updated: '1.1.0' }) })

test('a version that is ready comes before everything else, until it isn’t wanted any more', () => {
  const v = createVersion(createStore(openDb(':memory:')), { version: '1.1.0', first: false }); v.ready('1.2.0'); assert.deepEqual(v.news(), { ready: '1.2.0' }); v.ready(null); assert.deepEqual(v.news(), { updated: '1.1.0' })
})

test('asked for a newer version, Cosmo says which one there is, and fetches it only if it may', async () => {
  const store = createStore(openDb(':memory:')), version = createVersion(store, { version: '1.1.0', first: true }), looked = []
  const ask = (answer, desk = null) => routes({ store, version, desk, fetch: async () => answer() }).find(r => r.method === 'POST' && r.path.test('/api/update/check')).work({ body: {} })
  const says = v => () => new Response(`version: ${v}\nfiles:\n  - url: Cosmo-Setup.exe\n`), desk = { look() { looked.push(1) } }, none = { latest: null, ready: false, coming: false }
  assert.deepEqual([await ask(says('1.1.0'), desk), await ask(says('1.0.0'), desk), looked.length], [none, none, 0], 'nothing newer')
  assert.deepEqual([await ask(says('1.2.0'), desk), looked.length], [{ latest: '1.2.0', ready: false, coming: true }, 1])
  assert.deepEqual(await ask(says('1.2.0')), { latest: '1.2.0', ready: false, coming: false }, 'only the app fetches')
  version.ready('1.2.0'); assert.deepEqual([await ask(says('1.2.0'), desk), looked.length], [{ latest: '1.2.0', ready: true, coming: false }, 1], 'it is here already')
  version.ready(null); store.saveSettings({ updates: false }); assert.deepEqual([await ask(says('1.2.0'), desk), looked.length], [{ latest: '1.2.0', ready: false, coming: false }, 1], 'switched off')
  for (const bad of [() => { throw new Error('no network') }, () => ({ ok: true, text: async () => { throw new Error('cut off') } }), () => new Response('Not found', { status: 404 }), () => new Response('<html>')]) await assert.rejects(ask(bad), { status: 502 })
})
