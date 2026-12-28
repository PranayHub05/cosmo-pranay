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

test('older versions still find the newer ones, and their data', () => {
  // Every Cosmo that is out there looks for updates in this place, and Windows takes a newer one for the same app only if all of this stays as it is.
  const { name, build } = JSON.parse(file('package.json')); assert.deepEqual([name, build.appId, build.publish, build.nsis], ['cosmo', 'io.github.dan-gsh.cosmo', { provider: 'github', owner: 'dan-gsh', repo: 'cosmo' }, { artifactName: 'Cosmo-Setup.${ext}', oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, installerLanguages: 'en_US', deleteAppDataOnUninstall: false }])
  assert.match(file('package.json'), /"productName": "Cosmo"/)
})

test('the installer links to terms that are on the website', () => {
  const link = file('desktop/installer.nsh').match(/!define TERMS "(.+)"/)[1], { homepage } = JSON.parse(file('package.json'))
  assert.equal(link, `${homepage}/terms`); assert.match(file('site/terms/index.html'), /<h1>Terms and conditions<\/h1>/)
})

test('a version gets its own part of the changelog and nothing else', () => {
  const text = '# Changelog\n\nAbout.\n\n## [Unreleased]\n\n- Soon.\n\n## [1.10.0] - 2027-05-02\n\n### Added\n\n- Ten.\n\n## [1.1.0] - 2027-05-01\n\nWords.\n\n- One.\n\n## [1.0.0] - 2026-12-28\n\n[1.10.0]: https://a.example/1\n[1.0.0]: https://a.example/2\n'
  assert.deepEqual(['1.10.0', '1.1.0', '1.0.0', '1.1', '2.0.0', 'Unreleased'].map(v => changesOf(v, text)), ['### Added\n\n- Ten.', 'Words.\n\n- One.', null, null, null, null])
})
