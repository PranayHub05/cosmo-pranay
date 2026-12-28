// Which Cosmo this is, and the one quiet line there is to say about it: a newer one is ready, or this one is new to you.

/** Whether version a came after version b. */
export function isNewer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, i) => n !== y[i])
  return i >= 0 && x[i] > y[i]
}

/** `first` says that there was no data before: whoever begins with this version needn't be told that it is new. */
export function createVersion(store, { version, first }) {
  const was = store.read('version')
  if (was !== version) { if (!first && (!was || isNewer(version, was))) store.write('updated', version); store.write('version', version) }
  let ready = null
  return {
    /** A newer version is here, or null: not any more. */
    ready(next) { ready = next },
    news() { const updated = store.read('updated'); return ready ? { ready } : updated ? { updated } : null },
    seen() { store.write('updated', null) },
  }
}
