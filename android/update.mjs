// Newer versions on a phone. Cosmo looks for one soon after it opens and a few times a day, and fetches it where that costs nothing. Android installs it when you
// say so. What was fetched has to have the checksum that was published with it, and Android only takes what is signed with the same key.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isNewer } from '../server/version.mjs'
import about from '../package.json' with { type: 'json' }

const FROM = 'https://github.com/dan-gsh/cosmo/releases/latest/download/', FIRST = 20_000, EVERY = 6 * 3_600_000
const sumOf = bytes => createHash('sha256').update(bytes).digest('hex')

/** `free` says whether fetching costs nothing, `tell` hears of a version that is here and ready, or null when none is wanted any more. */
export function createUpdates({ folder, free, tell, log, version = about.version, from = FROM, fetch = globalThis.fetch }) {
  let ready = null, wanted = false, clocks = [], last = '', busy = null
  const fileOf = v => join(folder, `Cosmo-${v}.apk`)

  async function find(now) {
    const r = await fetch(`${from}latest-android.json`, { signal: AbortSignal.timeout(15_000) }); if (!r.ok) throw new Error(`GitHub answered ${r.status}`)
    const next = await r.json()
    for (const f of readdirSync(folder)) if (/^Cosmo-.+\.apk(\.part)?$/.test(f) && f !== `Cosmo-${next.version}.apk`) rmSync(join(folder, f), { force: true })
    if (!/^\d+\.\d+\.\d+$/.test(next.version) || !isNewer(next.version, version)) return
    const file = fileOf(next.version)
    if (!existsSync(file) || sumOf(readFileSync(file)) !== next.sha256) {
      if (!now && !await free()) return
      const got = await fetch(`${from}Cosmo.apk`, { signal: AbortSignal.timeout(15 * 60_000) }); if (!got.ok) throw new Error(`GitHub answered ${got.status}`)
      const bytes = Buffer.from(await got.arrayBuffer()); if (sumOf(bytes) !== next.sha256) throw new Error('it arrived damaged')
      writeFileSync(`${file}.part`, bytes); renameSync(`${file}.part`, file)
    }
    ready = next.version; if (wanted) tell(ready)
  }
  // No network, or GitHub has other things to do: the next look will do. The same trouble is written down once.
  const look = (now = false) => busy ??= find(now).catch(e => { const what = `No newer version could be fetched: ${e.message}`; if (what !== last) log(last = what) }).finally(() => { busy = null })

  return {
    get ready() { return wanted ? ready : null },
    get file() { return ready && fileOf(ready) },
    /** Whether new versions are wanted at all. */
    want(on) {
      if (on !== wanted) { wanted = on; clocks.forEach(clearInterval); clocks = on ? [setTimeout(() => look(), FIRST).unref(), setInterval(() => look(), EVERY).unref()] : [] }
      if (ready) tell(on ? ready : null)
    },
    /** Looks now. `now`: somebody asked for it, so it is fetched wherever they are. */
    look,
  }
}
