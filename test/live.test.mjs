// What the screens show stays current, without asking or drawing more often than it takes.
import { test } from 'node:test'
import assert from 'node:assert/strict'

// Just enough of a browser for components that show nothing.
const asked = [], said = path => { const q = asked.filter(q => q.path === '/api' + path).at(-1); return data => { q.answer({ ok: true, json: async () => data }); return settled() } }
const settled = () => new Promise(done => setTimeout(done, 150)), count = path => asked.filter(q => q.path === '/api' + path).length
Object.assign(globalThis, {
  BroadcastChannel: class { postMessage() {} }, addEventListener() {}, location: { hash: '' }, document: { hidden: false, addEventListener() {}, createTextNode: () => ({}) },
  fetch: (path, { method }) => new Promise(answer => { asked.push({ path, method, answer }) }),
})
const { api, html, refresh, render, shared, useData } = await import('../web/app/lib.js')
const place = () => ({ childNodes: [], firstChild: null, insertBefore() {}, removeChild() {} })

test('screens that open together ask once, and all get the answer', async () => {
  const got = [], Show = ({ n }) => { got[n] = useData('/one').data?.x; return null }
  for (const n of [0, 1, 2]) render(html`<${Show} n=${n} />`, place())
  await settled(); assert.equal(count('/one'), 1)
  await said('/one')({ x: 7 }); assert.deepEqual(got, [7, 7, 7])
  render(html`<${Show} n=${3} />`, place()); await settled()
  assert.equal(count('/one'), 2, 'opened later: it is asked again'); await said('/one')({ x: 8 }); assert.deepEqual(got, [8, 8, 8, 8])
  refresh(); refresh(); assert.equal(count('/one'), 4, 'a refresh always asks'); await said('/one')({ x: 9 })
})

test('an answer that was asked for before a change is not good enough after it', async () => {
  const got = [], Show = ({ n }) => { got[n] = useData('/two').data?.x; return null }, open = async n => { render(html`<${Show} n=${n} />`, place()); await settled() }
  await open(0); const old = said('/two')
  const change = api('POST', '/thing', {}); await open(1); assert.equal(count('/two'), 2, 'while it is being changed')
  await said('/thing')({}); await change; await open(2); assert.equal(count('/two'), 3, 'and once it has been')
  await said('/two')({ x: 'new' }); await old({ x: 'old' }); assert.deepEqual(got, ['new', 'new', 'new'])
})

test('who follows a part of a shared value is drawn again only when that part changes', async () => {
  const clock = shared({ state: 'a', left: 9 }), drawn = { part: [], all: [] }
  render(html`<${() => { drawn.part.push(clock.part(c => c.state)); return null }} />`, place()); render(html`<${() => { drawn.all.push(clock.use().left); return null }} />`, place())
  await settled(); for (const next of [{ left: 8 }, { left: 7 }, { state: 'b' }, { left: 6 }]) { clock.set({ ...clock.get(), ...next }); await settled() }
  assert.deepEqual(drawn, { part: ['a', 'b'], all: [9, 8, 7, 7, 6] })
})
