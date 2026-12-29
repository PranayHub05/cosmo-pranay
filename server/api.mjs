// The web side: the API, the app's own files, and nothing else. It answers only this computer.
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { extname, join } from 'node:path'
import { UserError, need } from './errors.mjs'
import { publicSettings } from './settings.mjs'
import { PlaylistError, fetchPlaylist } from './youtube.mjs'
import { stats } from './stats.mjs'
import { agenda } from './today.mjs'
import { readCopy } from './copies.mjs'
import about from '../package.json' with { type: 'json' }

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const BIGGEST = 64 * 1024 * 1024 // an export of many years
const TYPES = { '': 'text/plain', '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.md': 'text/plain' }

/** The few files the page may load from outside web/. */
const LIBS = {
  'preact.mjs': 'preact/dist/preact.mjs', 'hooks.mjs': 'preact/hooks/dist/hooks.mjs', 'htm.mjs': 'htm/dist/htm.mjs', 'htm-preact.mjs': 'htm/preact/index.mjs',
  'next.woff2': '@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2',
  'mono.woff2': '@fontsource-variable/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-wght-normal.woff2',
}

/** `copies`, `books`, `version` and `desk` are there when Cosmo runs with files of its own: see main.mjs. */
export function routes({ store, forest, weather, timer, practice = null, mixed = null, books = null, copies = null, version = null, desk = null, phone = false, fetch = globalThis.fetch }) {
  const list = [], on = (method, path, work) => list.push({ method, path: new RegExp(`^/api${path.replace(':id', '(?<id>\\d{1,15})')}$`), work })
  const atDesk = () => { need(desk, 'Only the app can do that.', 409); return desk }
  const read = async (url, item) => fetchPlaylist(url, { apiKey: store.settings().youtubeKey, fetch, ...item })

  on('GET', '/ping', () => ({ app: 'cosmo' }))
  on('GET', '/today', () => ({ ...agenda(store, practice?.again()), settings: publicSettings(store.settings()), timer: timer.current(), minimum: store.minimum(), colour: forest.colour(), news: version?.news() ?? null, test: mixed?.running() ?? null }))
  on('POST', '/todos', ({ body }) => store.addTodo(body))
  on('POST', '/todos/order', ({ body }) => { need(Array.isArray(body.ids), 'Send your list in order.'); store.orderTodos(body.ids) })
  on('DELETE', '/todos/:id', ({ id }) => store.removeTodo(id))

  on('GET', '/goals', ({ query }) => store.goals(query.get('status') || undefined))
  on('POST', '/goals', ({ body }) => store.addGoal(body))
  on('POST', '/goals/order', ({ body }) => { need(Array.isArray(body.ids), 'Send the goals in order.'); store.orderGoals(body.ids) })
  on('GET', '/goals/:id', ({ id }) => store.goal(id))
  on('PATCH', '/goals/:id', ({ id, body }) => store.editGoal(id, body))
  on('DELETE', '/goals/:id', ({ id, query }) => store.removeGoal(id, { sessions: query.get('sessions') === '1' }))
  on('POST', '/goals/:id/refresh', async ({ id }) => {
    const g = store.goal(id)
    need(g.kind === 'playlist' && g.source_id, 'This goal has no playlist to read again.')
    return store.followPlaylist(id, (await read(g.source_id)).videos)
  })
  on('POST', '/playlist', async ({ body }) => { const p = await read(body.url); return { ...p, already: store.goals().find(g => g.source_id === p.id)?.title ?? null } })
  on('POST', '/estimate', ({ body }) => store.estimateGoal(body))

  on('GET', '/log', ({ query }) => store.log((query.get('days') ?? '').split(',').map(r => { const [a, b = a] = r.split('_'); return [a, b] })))
  /** Saves a session and says when its topic comes back. */
  function save(input, id) {
    const out = store.saveSession(input, id), done = store.session(out.id), topics = store.topics(), t = topics.find(t => t.id === done.topics[0]?.id)
    if (done.kind === 'review' && input.rating != null && !topics.some(t => t.due && !t.paused && !t.away && t.natural <= store.today())) forest.revisionsCleared()
    return { ...out, topic: t ? { id: t.id, title: t.title, due: t.paused ? null : t.due, left: t.left } : null }
  }
  on('POST', '/sessions', ({ body }) => save({ ...body, source: 'manual' }))
  on('GET', '/sessions/:id', ({ id }) => store.session(id))
  on('PATCH', '/sessions/:id', ({ id, body }) => save(body, id))
  on('DELETE', '/sessions/:id', ({ id }) => store.removeSession(id))

  on('GET', '/subjects', () => store.subjects())
  on('POST', '/subjects', ({ body }) => store.addSubject(body))
  on('PATCH', '/subjects/:id', ({ id, body }) => store.editSubject(id, body))
  on('DELETE', '/subjects/:id', ({ id }) => store.removeSubject(id))
  on('POST', '/topics', ({ body }) => ({ ids: store.addTopic(body) }))
  on('GET', '/topics/:id', ({ id }) => ({ ...store.topic(id), questions: practice?.count(id) ?? 0, worth: practice?.worth(id) ?? null }))
  on('PATCH', '/topics/:id', ({ id, body }) => store.editTopic(id, body))
  on('DELETE', '/topics/:id', ({ id }) => store.removeTopic(id))

  on('GET', '/practice', () => practice.overview())
  on('GET', '/practice/books', () => ({ ...books?.state(), choose: Boolean(desk) }))
  on('POST', '/practice/books', async ({ body }) => { if (!body.own) books.get(); else { const files = await atDesk().pick(); if (files) books.use(files) } return books.state() })
  on('GET', '/practice/again', () => practice.again())
  on('GET', '/practice/tests', () => mixed.overview())
  on('POST', '/practice/tests', ({ body }) => mixed.begin(body))
  on('GET', '/practice/tests/:id', ({ id }) => mixed.test(id))
  on('POST', '/practice/tests/:id', ({ id, body }) => mixed.answer(id, body))
  on('DELETE', '/practice/tests/:id', ({ id }) => mixed.cancel(id))
  on('POST', '/practice/tests/:id/end', ({ id }) => mixed.end(id))
  on('GET', '/practice/topics/:id', ({ id }) => practice.topic(id))
  on('GET', '/practice/questions/:id', ({ id }) => practice.question(id))
  on('POST', '/practice/questions/:id', ({ id, body }) => practice.attempt(id, body))

  on('GET', '/stats', ({ query }) => stats(store, practice?.bank ?? null, { subject: query.get('subject') ? Number(query.get('subject')) : null, days: Number(query.get('days') ?? 0) }))
  on('GET', '/settings', () => publicSettings(store.settings()))
  on('PATCH', '/settings', ({ body }) => { const now = store.saveSettings(body); if (body.theme) desk?.theme(now.theme); if (body.updates !== undefined) desk?.updates(now.updates); return publicSettings(now) })

  on('GET', '/timer', () => ({ state: timer.current() }))
  on('POST', '/timer', ({ body }) => timer.act(body.action, body))

  const page = query => forest.page({ goalId: query.has('goal') ? Number(query.get('goal')) : null, weekStart: { 0: 0, 6: 6 }[query.get('week')] ?? 1, trying: query.get('trying') === '1' })
  on('GET', '/forest', ({ query }) => page(query))
  on('GET', '/forest/config', () => ({ config: forest.config(), choices: forest.choices() }))
  on('PATCH', '/forest/config', async ({ body }) => { const config = forest.save(body); if (body.city !== undefined) { weather.now(config); await weather.settled() } return { config, choices: forest.choices() } })
  on('POST', '/forest/preset', ({ body }) => { forest.applyPreset(body.key); return { config: forest.config(), choices: forest.choices() } })
  on('POST', '/forest/restore', () => { forest.restoreDefaults(); return { config: forest.config(), choices: forest.choices() } })
  on('POST', '/forest/message', ({ body }) => { need(typeof body.text === 'string' && body.text.length < 500, 'That message is too long.'); return { answer: forest.message(body.text) } })

  on('GET', '/export', () => store.exportAll())
  /** What Export made, or one of the daily copies. */
  on('POST', '/import', async ({ body }) => {
    need(timer.current()?.phase !== 'focus', 'The clock is running. Stop it first, so that this block is saved, then import.', 409); need(!mixed?.running(), 'A mixed test is running. Hand it in first, then import.', 409)
    const data = Buffer.isBuffer(body) ? readCopy(body) : body, copy = copies?.before()
    let fitted; try { fitted = store.importAll(data) } catch (e) { copies?.after(copy, false); throw e }
    copies?.after(copy, true); await fitted; desk?.theme(store.settings().theme); desk?.updates(store.settings().updates)
  })
  on('POST', '/update', () => atDesk().restart())
  /** Somebody wants to know now. The app fetches what is new right away, if it may. */
  on('POST', '/update/check', async () => { need(version, 'Only Cosmo itself can do that.', 409); const found = await version.check(fetch), coming = Boolean(desk && found.latest && !found.ready && store.settings().updates); if (coming) desk.look(); return { ...found, coming } })
  on('POST', '/update/seen', () => version?.seen())
  on('GET', '/data', () => ({ version: about.version, app: Boolean(desk), ...(phone && { phone }), ...copies?.state() }))
  on('POST', '/data/open', ({ body }) => atDesk().open(body.what === 'copies' ? copies.folder() : copies.file))
  on('POST', '/data/copies', async () => { const to = await atDesk().choose(copies.folder()); if (to) copies.moveTo(to); return copies.state() })
  /** The page's colour, for what the app draws around it. */
  on('POST', '/paper', ({ body: { colour, dark } }) => { need(/^#[\da-f]{6}$/.test(colour), 'That is not a colour.'); desk?.paper?.({ colour, dark: Boolean(dark) }) })
  /** Everything as a file, or a picture the page made, for an app whose page can't save one itself. False if you thought better of it. */
  on('POST', '/save', async ({ body: { picture, name } }) => {
    if (picture === undefined) return { saved: await atDesk().save(`cosmo-${store.today()}.json`, JSON.stringify(store.exportAll())) }
    need(typeof picture === 'string' && typeof name === 'string' && /^[\w ]{1,60}\.png$/.test(name), 'That is not a picture.'); return { saved: await atDesk().save(name, Buffer.from(picture, 'base64')) }
  })
  on('POST', '/front', () => atDesk().front())
  /** A link to a file: a page may not open one, the app may. */
  on('POST', '/open', ({ body }) => atDesk().link(String(body.link ?? '')))
  return list
}

/** A daily copy is a file, all the rest is JSON. */
const COPY = 'application/vnd.sqlite3'
function readBody(req) {
  return new Promise((resolve, reject) => {
    const parts = []
    let size = 0
    req.on('data', d => { size += d.length; if (size > BIGGEST) parts.length = 0; else parts.push(d) }) // heard to the end, or the page would never see the answer
    req.on('error', reject)
    req.on('end', () => {
      if (size > BIGGEST) return reject(new UserError(`That file is too large: Cosmo takes up to ${BIGGEST / 1024 / 1024} MB.`, 413))
      if (req.headers['content-type'] === COPY) return resolve(Buffer.concat(parts))
      try { const body = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); need(body && typeof body === 'object', 'Expected an object.'); resolve(body) } catch (e) { reject(e instanceof UserError ? e : new UserError('That is not valid JSON.')) }
    })
  })
}

const YOUTUBE = 'https://www.youtube.com'
/** The page may run its own scripts and talk to its own server, and play videos in YouTube's player. The hash is of the import map in index.html, the one inline script. */
function policy(html) {
  const inline = [...html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
  // The forest sets styles on its own elements, which only 'unsafe-inline' allows.
  return ["default-src 'none'", `script-src 'self' ${YOUTUBE} ${inline.join(' ')}`, `frame-src ${YOUTUBE}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "worker-src 'self'", "manifest-src 'self'", "media-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"].join('; ')
}

function fileFor(path) {
  if (path === '/') return join(ROOT, 'web/index.html')
  if (path === '/LICENSE') return join(ROOT, 'LICENSE')
  if (!/^\/[\w\-./]+$/.test(path) || path.includes('..')) return null
  if (path.startsWith('/lib/')) return Object.hasOwn(LIBS, path.slice(5)) ? join(ROOT, 'node_modules', LIBS[path.slice(5)]) : null
  return join(ROOT, 'web', path)
}

function serveFile(req, res, path) {
  const file = fileFor(path)
  let info = null
  try { info = file && statSync(file) } catch { /* not there */ }
  if (!info?.isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found') }
  const tag = `"${info.mtimeMs.toString(36)}-${info.size.toString(36)}"`, headers = { etag: tag, 'cache-control': 'no-cache', 'content-type': `${TYPES[extname(file)] ?? 'application/octet-stream'}${/^(\.(html|css|m?js|json|svg|txt|md))?$/.test(extname(file)) ? '; charset=utf-8' : ''}` }
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, headers); return res.end() }
  const body = readFileSync(file)
  // YouTube plays only for pages that say where they are. That is as much as it learns: the address of Cosmo on this computer.
  if (path === '/') Object.assign(headers, { 'content-security-policy': policy(body.toString('utf8')), 'referrer-policy': 'strict-origin-when-cross-origin' })
  res.writeHead(200, headers)
  res.end(req.method === 'HEAD' ? undefined : body)
}

export function createWeb(parts) {
  const api = routes(parts)

  /** A question or one of its options, as printed. */
  function servePicture(res, id, part) {
    const png = parts.practice?.picture(Number(id), part)
    need(png, 'There is nothing here.', 404)
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=3600' }); res.end(png)
  }

  async function answer(req, res) {
    const { port } = req.socket.address(), host = req.headers.host ?? '', url = new URL(req.url, 'http://localhost')
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('cross-origin-resource-policy', 'same-origin')
    // Another site could point its own name at this computer, or send a form here: neither gets an answer.
    need([`localhost:${port}`, `127.0.0.1:${port}`].includes(host), 'Cosmo only answers on this computer.', 403)
    need(!parts.key || (req.headers.cookie ?? '').split(/; */).includes(`cosmo=${parts.key}`), 'Cosmo only answers its own window.', 403)
    const drawn = /^\/pyq\/(\d{1,9})-(q|[A-E]|whole)\.png$/.exec(url.pathname)
    if (drawn && req.method === 'GET') return servePicture(res, drawn[1], drawn[2])
    if (!url.pathname.startsWith('/api/')) { need(req.method === 'GET' || req.method === 'HEAD', 'Not possible.', 405); return serveFile(req, res, url.pathname) }
    need(['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site']) && [`http://${host}`, undefined].includes(req.headers.origin), 'Another site cannot use Cosmo.', 403)
    const found = api.map(r => ({ r, m: r.path.exec(url.pathname) })).filter(x => x.m), hit = found.find(x => x.r.method === req.method)
    need(hit, found.length ? 'Not possible.' : 'There is nothing here.', found.length ? 405 : 404)
    let body = {}
    if (req.method !== 'GET' && req.method !== 'DELETE') { need(/^application\/json\b/.test(req.headers['content-type'] ?? '') || (req.headers['content-type'] === COPY && url.pathname === '/api/import'), 'Send JSON.', 415); body = await readBody(req) }
    const out = await hit.r.work({ id: hit.m.groups?.id && Number(hit.m.groups.id), query: url.searchParams, body })
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(JSON.stringify(out ?? {}))
    if (req.method !== 'GET') parts.changed?.()
  }

  return createServer((req, res) => {
    answer(req, res).catch(e => {
      const known = e instanceof UserError || e instanceof PlaylistError
      if (!known) console.error(`${req.method} ${req.url}:`, e)
      if (res.headersSent) return res.destroy()
      res.writeHead(known ? e.status ?? 422 : 500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify({ error: known ? e.message : 'Something went wrong inside Cosmo. Its log says more.' }))
    })
  })
}
