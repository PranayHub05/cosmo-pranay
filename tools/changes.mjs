// What CHANGELOG.md says about a version: node tools/changes.mjs 1.0.0. GitHub puts it on that version's download page, see release.yml.
import { readFileSync } from 'node:fs'

export function changesOf(version, text = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8')) {
  const part = text.split(/^## /m).slice(1).find(p => p.startsWith(`[${version}] - `))
  return part?.slice(part.indexOf('\n')).replace(/^\[[^\]]+\]: \S+$/gm, '').trim() || null // without the addresses at the end of the file
}

if (import.meta.main) {
  const changes = changesOf(process.argv[2])
  if (!changes) { console.error(`CHANGELOG.md says nothing about ${process.argv[2]}.`); process.exit(1) }
  console.log(changes)
}
