// Which Cosmo this is, and the one quiet line there is to say about it: a newer one is ready, or this one is new to you.

import { need } from './errors.mjs'

/** What the installed app goes by too, see desktop/update.mjs. It names the newest version. */
const LATEST = 'https://github.com/dan-gsh/cosmo/releases/latest/download/latest.yml'

/** Whether version a came after version b. */
export function isNewer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, i) => n !== y[i])
  return i >= 0 && x[i] > y[i]
}

/** `first` says that there was no data before: whoever begins with this version needn't be told that it is new. */
export function createVersion(store, { version, first }) {
  const was = store.read('version')
  if (!was || isNewer(version, was)) { if (!first) store.write('updated', version); store.write('version', version) } // an older one leaves it: the data has seen the newer
  let ready = null
  return {
    /** A newer version is here, or null: not any more. */
    ready(next) { ready = next },
    news() { const updated = store.read('updated'); return ready ? { ready } : updated ? { updated } : null },
    /** Asks GitHub now. `latest` is the newest version, or null if this is it; `ready` says that it only has to be installed. */
    async check(fetch) {
      const text = await fetch(LATEST, { signal: AbortSignal.timeout(10_000) }).then(r => (r.ok ? r.text() : '')).catch(() => ''), latest = text.match(/^version: *(\d+\.\d+\.\d+)\s*$/m)?.[1]
      need(latest, 'GitHub didn’t say which version is the newest. Try again in a while.', 502)
      return isNewer(latest, version) ? { latest, ready: ready === latest } : { latest: null, ready: false }
    },
    seen() { store.write('updated', null) },
  }
}
