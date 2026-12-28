// Reads a YouTube playlist: its title, and every video's title and length. No account, no watch history.
//
// Two ways in. By default it asks the same public endpoint youtube.com's own pages load from, which needs
// no key but is undocumented, so a change at YouTube can break it. With an API key in Settings it uses the
// official YouTube Data API instead.

const BROWSE = 'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false'
const API = 'https://www.googleapis.com/youtube/v3/'
const CLIENT = { clientName: 'WEB', clientVersion: '2.20261201.00.00', hl: 'en', gl: 'US' }
const MAX_PAGES = 60 // 100 videos a page: YouTube itself stops at 5,000
const TIMEOUT_MS = 15_000

/** A message fit to show as it is. */
export class PlaylistError extends Error {}

/** The playlist's id, from any link that carries one, or from the bare id. */
export function playlistId(text) {
  const s = String(text ?? '').trim()
  const bare = /^[A-Za-z0-9_-]{12,64}$/
  if (/^(PL|UU|OL|FL|LL|RD|EC)[A-Za-z0-9_-]{10,62}$/.test(s)) return s
  let url
  try { url = new URL(/^[a-z]+:\/\//i.test(s) ? s : 'https://' + s) } catch { return null }
  if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(url.hostname)) return null
  const id = url.searchParams.get('list')
  return id && bare.test(id) ? id : null
}

/** "1:02:03" or "45:10" in seconds; null for LIVE, SHORTS and the like. */
export function parseClock(text) {
  if (!/^\d{1,3}(:\d{2}){1,2}$/.test(text ?? '')) return null
  return text.split(':').reduce((n, part) => n * 60 + Number(part), 0)
}

/** ISO 8601, as the official API gives it: PT1H2M3S. */
export function parseIsoDuration(text) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text ?? '')
  return m ? (m[1] ?? 0) * 86400 + (m[2] ?? 0) * 3600 + (m[3] ?? 0) * 60 + Number(m[4] ?? 0) : null
}

export async function fetchPlaylist(link, { apiKey = '', fetch = globalThis.fetch } = {}) {
  const id = playlistId(link)
  if (!id) throw new PlaylistError("That doesn't look like a YouTube playlist link. It should contain “list=…”.")
  if (/^(LL|WL|RD)/.test(id)) throw new PlaylistError('Liked videos, Watch later and mixes belong to one account, so they can’t be read. Save the videos to a public or unlisted playlist first.')
  const { title, author, videos, skipped } = apiKey ? await official(id, apiKey, fetch) : await keyless(id, fetch)
  if (!videos.length) throw new PlaylistError('This playlist has no videos that can be watched.')
  return { id, url: `https://www.youtube.com/playlist?list=${id}`, title: title || 'YouTube playlist', author: author || '', videos, skipped, seconds: videos.reduce((n, v) => n + v.seconds, 0) }
}

async function request(fetch, url, init) {
  let r
  try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }) } catch (e) {
    throw new PlaylistError(e.name === 'TimeoutError' ? 'YouTube took too long to answer. Try again in a moment.' : 'Couldn’t reach YouTube. Check your internet connection.')
  }
  let body = null
  try { body = await r.json() } catch { /* an error page */ }
  return { status: r.status, body }
}

// ---- without a key

/** Every value stored under a key, anywhere inside: YouTube moves its lists around, the names stay longer. */
function all(node, key, out = []) {
  if (Array.isArray(node)) for (const v of node) all(v, key, out)
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) { if (k === key) out.push(v); all(v, key, out) }
  return out
}

const textOf = t => t?.simpleText ?? t?.content ?? t?.runs?.map(r => r.text).join('') ?? ''

/** The videos on one page of the answer, in the layout of today or the one before it. */
export function readVideos(body) {
  const out = []
  for (const v of all(body, 'lockupViewModel')) {
    if (v.contentType && v.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') continue
    const clock = all(v, 'thumbnailBadgeViewModel').map(b => parseClock(b.text)).find(s => s != null)
    out.push({ id: v.contentId, title: textOf(v.metadata?.lockupMetadataViewModel?.title), seconds: clock ?? null })
  }
  for (const v of all(body, 'playlistVideoRenderer')) {
    out.push({ id: v.videoId, title: textOf(v.title), seconds: Number(v.lengthSeconds) || parseClock(textOf(v.lengthText)) })
  }
  return out
}

const nextToken = body => all(all(body, 'continuationItemViewModel'), 'token')[0]
  ?? all(all(body, 'playlistVideoListRenderer'), 'token')[0] ?? all(body.onResponseReceivedActions ?? [], 'token')[0]

async function keyless(id, fetch) {
  const ask = body => request(fetch, BROWSE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ context: { client: CLIENT }, ...body }) })
  let { status, body } = await ask({ browseId: 'VL' + id })
  if (status !== 200 || !body) throw new PlaylistError(`YouTube refused the request (${status}). Try again later, or add a YouTube API key in Settings.`)
  const alert = all(body, 'alertRenderer').find(a => a.type === 'ERROR')
  if (alert) { console.warn(`YouTube about a playlist: ${textOf(alert.text)}`); throw new PlaylistError('YouTube doesn’t show this playlist: it doesn’t exist, or it is private. If it is yours, make it unlisted.') }
  const title = all(body, 'playlistMetadataRenderer')[0]?.title, author = textOf(all(body, 'playlistHeaderRenderer')[0]?.ownerText)
  const seen = new Map()
  for (let page = 0; page < MAX_PAGES; page++) {
    for (const v of readVideos(body)) if (v.id && !seen.has(v.id)) seen.set(v.id, v)
    const token = nextToken(body)
    if (!token) break
    ;({ status, body } = await ask({ continuation: token }))
    if (status !== 200 || !body) throw new PlaylistError('YouTube stopped answering partway through the playlist. Try again in a moment.')
  }
  if (!seen.size && !title) throw new PlaylistError('YouTube answered in a form Cosmo doesn’t know. Add a YouTube API key in Settings, or enter the hours by hand.')
  return split({ title, author, videos: [...seen.values()] })
}

// ---- with a key

async function official(id, key, fetch) {
  const get = async (path, params) => {
    // The key goes in a header, so it never ends up in a URL that something might log.
    const { status, body } = await request(fetch, `${API}${path}?${new URLSearchParams(params)}`, { headers: { 'x-goog-api-key': key } })
    if (status === 404) throw new PlaylistError('YouTube says this playlist doesn’t exist, or it is private.')
    if (status !== 200) { console.warn(`YouTube’s API answered ${status}: ${body?.error?.message}`); throw new PlaylistError(`YouTube’s API refused the request (${status}). Check the key in Settings. If it is right, it may have been used too often today.`) }
    return body
  }
  const about = (await get('playlists', { part: 'snippet', id })).items?.[0]?.snippet
  if (!about) throw new PlaylistError('YouTube says this playlist doesn’t exist, or it is private.')
  const videos = []
  let pageToken
  for (let page = 0; page < MAX_PAGES * 2; page++) {
    const list = await get('playlistItems', { part: 'snippet,contentDetails', maxResults: '50', playlistId: id, ...(pageToken && { pageToken }) })
    const ids = list.items.map(i => i.contentDetails.videoId)
    const lengths = new Map((await get('videos', { part: 'contentDetails', id: ids.join(',') })).items.map(v => [v.id, parseIsoDuration(v.contentDetails.duration)]))
    for (const i of list.items) videos.push({ id: i.contentDetails.videoId, title: i.snippet.title, seconds: lengths.get(i.contentDetails.videoId) ?? null })
    pageToken = list.nextPageToken
    if (!pageToken) break
  }
  return split({ title: about.title, author: about.channelTitle, videos })
}

/** Deleted, private and upcoming videos have no length: they are counted, not planned. */
const split = ({ title, author, videos }) => ({ title, author, videos: videos.filter(v => v.seconds > 0), skipped: videos.filter(v => !(v.seconds > 0)).length })
