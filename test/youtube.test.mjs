import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playlistId, parseClock, parseIsoDuration, fetchPlaylist, PlaylistError } from '../server/youtube.mjs'

const PL = 'PLBlnK6fEyqRiVhbXDGLXDk_OQAeuVcp2O'

test('a playlist id comes out of any kind of link, and nothing else', () => {
  for (const link of [PL, `https://www.youtube.com/playlist?list=${PL}`, `https://www.youtube.com/watch?v=vBURTt97EkA&list=${PL}&index=2`, `youtu.be/vBURTt97EkA?list=${PL}`, ` https://m.youtube.com/playlist?list=${PL}&si=abc `]) assert.equal(playlistId(link), PL, link)
  for (const bad of ['', 'hello', 'https://www.youtube.com/watch?v=vBURTt97EkA', `https://evil.example/playlist?list=${PL}`, `https://notyoutube.com/?list=${PL}`, null]) assert.equal(playlistId(bad), null, String(bad))
})

test('lengths are read in both formats', () => {
  assert.deepEqual(['0:45', '16:45', '1:02:03', 'LIVE', '', undefined].map(parseClock), [45, 1005, 3723, null, null, null])
  assert.deepEqual(['PT16M45S', 'PT1H2M3S', 'P1DT1S', 'PT0S', 'x'].map(parseIsoDuration), [1005, 3723, 86401, 0, null])
})

const lockup = (id, title, badge) => ({ lockupViewModel: { contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO', metadata: { lockupMetadataViewModel: { title: { content: title } } }, contentImage: { overlays: [{ thumbnailBadgeViewModel: { text: badge } }] } } })
const more = token => ({ continuationItemViewModel: { continuationCommand: { innertubeCommand: { continuationCommand: { token } } } } })
const answers = list => { const asked = []; return { asked, fetch: async (url, init) => { asked.push({ url, init, body: init.body && JSON.parse(init.body) }); const a = list.shift(); return { status: a.status ?? 200, json: async () => a.body ?? a } } } }

test('every page is read, repeats and unwatchable videos are left out', async () => {
  const { fetch, asked } = answers([
    { metadata: { playlistMetadataRenderer: { title: 'OS' } }, contents: [lockup('a', 'One', '10:00'), lockup('b', 'Two', '20:00'), more('T1')] },
    { onResponseReceivedActions: [lockup('b', 'Two', '20:00'), lockup('c', '[Private video]', undefined), { playlistVideoRenderer: { videoId: 'd', title: { runs: [{ text: 'Four' }] }, lengthSeconds: '90' } }] },
  ])
  const p = await fetchPlaylist(PL, { fetch })
  assert.deepEqual([p.title, p.seconds, p.skipped, p.videos.map(v => v.title)], ['OS', 1890, 1, ['One', 'Two', 'Four']])
  assert.equal(asked[1].body.continuation, 'T1')
})

test('what goes wrong is said plainly', async () => {
  const says = (list, re, link = PL) => assert.rejects(fetchPlaylist(link, { fetch: answers(list).fetch }), e => e instanceof PlaylistError && re.test(e.message))
  await says([], /list=/, 'https://example.com')
  await says([], /one account/, 'https://www.youtube.com/playlist?list=RDabcdefghijkl')
  await says([{ alerts: [{ alertRenderer: { type: 'ERROR', text: { runs: [{ text: 'The playlist does not exist.' }] } } }] }], /does not exist/)
  await says([{ status: 429, body: {} }], /429/)
  await says([{ something: 'new' }], /API key/)
  await assert.rejects(fetchPlaylist(PL, { fetch: async () => { throw new TypeError('fetch failed') } }), /internet connection/)
})

test('with a key the official API is asked, and the key stays out of the URL', async () => {
  const { fetch, asked } = answers([
    { items: [{ snippet: { title: 'TOC', channelTitle: 'Neso' } }] },
    { items: [{ contentDetails: { videoId: 'a' }, snippet: { title: 'One' } }] },
    { items: [{ id: 'a', contentDetails: { duration: 'PT5M' } }] },
  ])
  const p = await fetchPlaylist(PL, { fetch, apiKey: 'test-key' })
  assert.deepEqual([p.title, p.author, p.seconds], ['TOC', 'Neso', 300])
  assert.ok(asked.every(a => !a.url.includes('test-key') && a.init.headers['x-goog-api-key'] === 'test-key'))
})
