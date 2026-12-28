import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { changesOf } from '../tools/changes.mjs'

const file = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the app, the changelog and the website speak of the same version', () => {
  const { version } = JSON.parse(file('package.json')), lock = JSON.parse(file('package-lock.json'))
  assert.deepEqual([lock.version, lock.packages[''].version], [version, version])
  assert.ok(changesOf(version), `CHANGELOG.md says what is new in ${version}`)
  assert.equal(file('site/index.html').match(/Version&nbsp;([\d.]+)&/)?.[1], version, 'the version on the website')
})

test('a version gets its own part of the changelog and nothing else', () => {
  const text = '# New\n\nAbout.\n\n## Next\n\n- Soon.\n\n## 1.10.0 (2 May 2027)\n\n- Ten.\n\n## 1.1.0 (1 May 2027)\n\nWords.\n\n- One.\n- Two.\n\n## 1.0.0 (28 December 2026)\n'
  assert.deepEqual(['1.10.0', '1.1.0', '1.0.0', '1.1', '2.0.0'].map(v => changesOf(v, text)), ['- Ten.', 'Words.\n\n- One.\n- Two.', null, null, null])
})
