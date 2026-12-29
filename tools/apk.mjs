// Packs the Android app: node tools/apk.mjs for Cosmo itself, node tools/apk.mjs --try for one that is installed beside it and shares nothing with it.
// The app has no libraries of its own, so Google's compilers are enough: ANDROID_HOME says where they are. Node for Android comes from tools/android-runtime.mjs.
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import about from '../package.json' with { type: 'json' }
import lock from '../package-lock.json' with { type: 'json' }

const ROOT = fileURLToPath(new URL('..', import.meta.url)), trial = process.argv.includes('--try'), option = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const version = option('version') ?? about.version, kinds = (option('for') ?? 'arm64-v8a').split(','), APP = 'io.github.dan_gsh.cosmo'
const SDK = process.env.ANDROID_HOME || join(homedir(), 'cosmo-android'), TOOLS = '36.0.0', PLATFORM = join(SDK, 'platforms/android-36/android.jar'), win = process.platform === 'win32'
const work = join(ROOT, 'dist/android', trial ? 'try' : 'app'), OUT = join(ROOT, 'dist', trial ? 'CosmoTry.apk' : 'Cosmo.apk')
const javaHome = process.env.JAVA_HOME, java = name => (javaHome ? join(javaHome, 'bin', name) : name), tool = name => join(SDK, 'build-tools', TOOLS, name + (win ? '.exe' : ''))
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'inherit', 'inherit'] })
const files = dir => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => join(e.parentPath, e.name))

for (const [what, path] of [['Google’s compilers', tool('aapt2')], ['Android’s platform 36', PLATFORM], ...kinds.map(k => [`Node for ${k} (node tools/android-runtime.mjs)`, join(ROOT, 'android/runtime', k, 'libnode.so')])]) if (!existsSync(path)) { console.error(`${what} should be at ${path}`); process.exit(1) }

rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true })

// ---- the program: the same server/ and web/ as everywhere, and the packages they use
const program = join(work, 'program'), copy = (path, filter) => cpSync(join(ROOT, path), join(program, path), { recursive: true, filter })
copy('server', f => !/demo[^/\\]*$/.test(f)); copy('web'); for (const f of readdirSync(join(ROOT, 'android')).filter(f => f.endsWith('.mjs'))) copy(`android/${f}`); copy('LICENSE'); writeFileSync(join(program, 'package.json'), JSON.stringify({ ...about, version }))
const needed = new Set(), queue = Object.keys(about.dependencies).filter(n => n !== 'electron-updater')
while (queue.length) { const n = queue.pop(); if (needed.has(n)) continue; needed.add(n); queue.push(...Object.keys(lock.packages[`node_modules/${n}`].dependencies ?? {})) }
for (const n of needed) copy(`node_modules/${n}`, f => !/\.(map|md|br)$|\.d\.[mc]?ts$/.test(f) && !/[/\\]binding[/\\]dist[/\\].*\.wasm$/.test(f))
if (kinds.includes('arm64-v8a')) { // npm leaves out what isn't for this computer
  const name = 'node_modules/@open-spaced-repetition/binding-android-arm64', { resolved, integrity } = lock.packages[name], packed = Buffer.from(await (await fetch(resolved)).arrayBuffer())
  if (`sha512-${createHash('sha512').update(packed).digest('base64')}` !== integrity) throw new Error(`${name} is not what package-lock.json says`)
  const to = join(program, name); mkdirSync(to, { recursive: true }); writeFileSync(join(work, 'binding.tgz'), packed); run(win ? 'C:/Windows/System32/tar.exe' : 'tar', '-xzf', join(work, 'binding.tgz'), '-C', to, '--strip-components=1')
}
// It begins and ends here as it will there, so nothing it asks for was left out.
execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', join(program, 'android/program.mjs')], { cwd: program, input: '', stdio: ['pipe', 'ignore', 'inherit'] })
const build = createHash('sha256'); for (const f of files(program).sort()) build.update(f.slice(program.length)).update(readFileSync(f))
const mark = `${version}-${build.digest('hex').slice(0, 12)}`
mkdirSync(join(work, 'add/assets'), { recursive: true }); run(java('jar'), '--create', '--no-manifest', '--file', join(work, 'add/assets/program.zip'), '-C', program, '.')

// ---- the window
const [major, minor, patch] = version.split('.').map(Number), number = major * 10_000 + minor * 100 + patch, res = join(work, 'res'), gen = join(work, 'gen')
cpSync(join(ROOT, 'android/res'), res, { recursive: true })
writeFileSync(join(res, 'values/build.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="build" translatable="false">${mark}</string><bool name="trial">${trial}</bool></resources>\n`)
if (trial) writeFileSync(join(res, 'values/values.xml'), readFileSync(join(res, 'values/values.xml'), 'utf8').replace('>Cosmo<', '>Cosmo Try<'))
run(tool('aapt2'), 'compile', '--dir', res, '-o', join(work, 'res.zip'))
run(tool('aapt2'), 'link', '-I', PLATFORM, '--manifest', join(ROOT, 'android/AndroidManifest.xml'), '--java', gen, '--custom-package', APP, '--rename-manifest-package', trial ? `${APP}.trial` : APP, '--version-code', String(number), '--version-name', version, '-o', join(work, 'bare.apk'), join(work, 'res.zip'))
const classes = join(work, 'classes'), sources = [join(ROOT, 'android/src'), gen].flatMap(files).filter(f => f.endsWith('.java')); mkdirSync(classes)
run(java('javac'), '--release', '17', '-Xlint:-options', '-encoding', 'UTF-8', '-classpath', PLATFORM, '-d', classes, ...sources)
run(java('java'), '-cp', join(SDK, 'build-tools', TOOLS, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '30', '--lib', PLATFORM, '--output', join(work, 'add'), ...files(classes))
for (const k of kinds) cpSync(join(ROOT, 'android/runtime', k), join(work, 'add/lib', k), { recursive: true })

// ---- in one file, lined up and signed
run(java('jar'), '--update', '--no-manifest', '--file', join(work, 'bare.apk'), '-C', join(work, 'add'), '.')
run(tool('zipalign'), '-f', '-P', '16', '4', join(work, 'bare.apk'), join(work, 'even.apk'))
const keys = process.env.COSMO_KEYSTORE ?? join(SDK, 'try.keystore'), note = join(SDK, 'try.password.txt') // the one for trying is made here, outside the project
if (!process.env.COSMO_KEYSTORE && !existsSync(note)) writeFileSync(note, randomBytes(24).toString('hex'))
process.env.COSMO_PASS = process.env.COSMO_KEYSTORE ? process.env.COSMO_KEYSTORE_PASSWORD : readFileSync(note, 'utf8').trim() // handed on without showing up in any command
if (!process.env.COSMO_KEYSTORE && !trial) console.warn('No key for Cosmo itself (COSMO_KEYSTORE): this one is signed for trying only, and updates nobody’s Cosmo.')
if (!process.env.COSMO_KEYSTORE && !existsSync(keys)) run(java('keytool'), '-genkeypair', '-keystore', keys, '-storepass:env', 'COSMO_PASS', '-alias', 'cosmo', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '36500', '-dname', 'CN=Cosmo Try')
mkdirSync(dirname(OUT), { recursive: true })
execFileSync(java('java'), ['-jar', join(SDK, 'build-tools', TOOLS, 'lib/apksigner.jar'), 'sign', '--ks', keys, '--ks-pass', 'env:COSMO_PASS', '--v4-signing-enabled', 'false', '--out', OUT, join(work, 'even.apk')], { stdio: 'inherit' })
if (!trial) writeFileSync(join(ROOT, 'dist/latest-android.json'), `${JSON.stringify({ version, size: statSync(OUT).size, sha256: createHash('sha256').update(readFileSync(OUT)).digest('hex') })}\n`) // what the Cosmos that are out there look for: android/update.mjs
console.log(`${OUT}: Cosmo ${version} for ${kinds.join(', ')}, ${(statSync(OUT).size / 1e6).toFixed(1)} MB`)
