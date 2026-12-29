// Tries the Android app on a simulated phone, as somebody uses it: node tools/try-apk.mjs <an older CosmoTry.apk> <this one>. GitHub does that, see release.yml.
// It works through the page, which only Cosmo Try lets anybody look into.
import { execFileSync } from 'node:child_process'
import about from '../package.json' with { type: 'json' }

const [older, newer] = process.argv.slice(2), APP = 'io.github.dan_gsh.cosmo.trial', MAIN = `${APP}/io.github.dan_gsh.cosmo.Main`, sleep = ms => new Promise(r => setTimeout(r, ms))
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e8 }).trim(), shell = (...a) => adb('shell', ...a)
const check = (what, ok, more = '') => { if (!ok) { console.log(`NOT SO: ${what} ${more}`); console.log(adb('logcat', '-d', '-s', 'Cosmo:*', 'AndroidRuntime:*', 'chromium:*').split('\n').slice(-60).join('\n')); process.exit(1) } console.log(`ok: ${what}`) }
const until = async (f, seconds = 60) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(500)) { const v = await Promise.resolve().then(f).catch(() => null); if (v) return v } return null }

let page = null
/** Opens Cosmo and looks into its page. */
async function open() {
  shell('am', 'start', '-W', '-n', MAIN)
  page = await until(async () => {
    const pid = shell('pidof', APP).split(' ')[0]; adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`)
    const target = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(t => t.url.startsWith('http://localhost:')); if (!target) return null
    const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail }); return { ws, url: target.url }
  }, 90)
  check('it opens', page); check('and shows Today', await until(() => run('return document.querySelector(".day-head") !== null || document.querySelector(".running-card") !== null')))
}
let n = 0
const run = code => new Promise((done, fail) => { const id = ++n, hear = e => { const m = JSON.parse(e.data); if (m.id !== id) return; page.ws.removeEventListener('message', hear); m.result?.exceptionDetails ? fail(new Error(JSON.stringify(m.result.exceptionDetails))) : done(m.result?.result?.value) }; page.ws.addEventListener('message', hear); page.ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true } })); setTimeout(fail, 15_000, new Error('The page does not answer')) })
const api = (method, path, body) => run(`const r = await fetch('/api${path}', { method: '${method}'${body ? `, headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))}` : ''} }); return { status: r.status, body: await r.json() }`)
const close = () => { page?.ws.close(); shell('am', 'force-stop', APP) }
const notices = () => shell('dumpsys', 'notification', '--noredact')

adb('install', older); shell('pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS'); await open()
check('Node has all it needs', (await api('GET', '/data')).body.phone === true)
const zone = shell('getprop', 'persist.sys.timezone') || 'GMT'; check(`it knows where the phone is (${zone})`, (await api('GET', '/today')).body.today === new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(Date.now() - 4 * 3_600_000))
const port = new URL(page.url).port; adb('forward', 'tcp:9334', `tcp:${port}`); check('nobody but its own window gets an answer', (await fetch('http://127.0.0.1:9334/api/today', { headers: { host: `localhost:${port}` } })).status === 403)
const topic = (await api('GET', '/subjects')).body[0].topics[0]; await api('POST', '/sessions', { topic_id: topic.id, kind: 'review', rating: 8, focus_s: 1500, started_at: Date.now() - 7_200_000 })
check('the daily copy is among the documents', await until(() => /cosmo-\d{4}-\d\d-\d\d\.db/.test(shell('ls', '"/sdcard/Documents/Cosmo Try backups"')), 10))

await api('PATCH', '/settings', { focusMinutes: 1, breakMinutes: 5 }); await api('POST', '/timer', { action: 'start', kind: 'study', topic_id: topic.id })
check('a notification shows the clock', await until(() => notices().includes(`Focus · ${topic.title}`), 15)); shell('input', 'keyevent', 'KEYCODE_SLEEP')
check('with the screen off it rings when the time is up', await until(() => notices().includes('Your block is done'), 90)); check('and the block is written down', await until(async () => (await api('GET', '/timer')).body.state?.phase === 'break', 15))
shell('input', 'keyevent', 'KEYCODE_WAKEUP'); shell('wm', 'dismiss-keyguard'); await api('POST', '/timer', { action: 'stop' }); check('without a clock there is no notification', await until(() => !notices().includes('Focus ·') && !notices().includes('|Break'), 15))
const day = (await api('GET', '/today')).body, log = async () => (await api('GET', `/log?days=${day.today}`)).body.sessions.map(s => [s.id, s.focus_s, s.topics[0]?.rating]); const before = await log(); check('both are there', before.length === 2, JSON.stringify(before))
check('FSRS learns on the phone too', (await api('GET', '/stats?days=0')).status === 200)
close(); await open(); check('after Android ended it everything is still there', JSON.stringify(await log()) === JSON.stringify(before))

close(); adb('install', '-r', newer); await open(); check('an update goes over it', (await api('GET', '/data')).body.version === about.version); check('with everything in it', JSON.stringify(await log()) === JSON.stringify(before)); check('and Cosmo says that it is new', (await api('GET', '/today')).body.news?.updated === about.version)
close(); process.exit(0)
