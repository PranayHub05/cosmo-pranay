// Prepares Node for the Android app, from the packages Termux builds: node tools/android-runtime.mjs
// Android starts only files that came with the app, and unpacks only those called lib….so. So Node is called libnode.so there, and a library such as
// libicuuc.so.79 becomes libicuuc_79.so, a name of the same length, which is put in its place in every file that asks for it.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Termux keeps only its newest packages. Those Cosmo was tried with are kept beside its own releases. */
const FROM = 'https://packages.termux.dev/apt/termux-main/', KEPT = 'https://github.com/dan-gsh/cosmo/releases/download/android-runtime/', PACKAGES = ['nodejs-lts', 'libc++', 'openssl', 'c-ares', 'libicu', 'libsqlite', 'zlib']
/** Termux's name of a kind of phone, and Android's. The second is for simulated phones on a computer. */
const KINDS = { aarch64: 'arm64-v8a', x86_64: 'x86_64' }
const here = path => fileURLToPath(new URL(path, import.meta.url)), OUT = here('../android/runtime'), PINNED = here('../android/runtime.json')
/** Pages of newer phones are this large, and every part of a file has to be lined up with them. */
const PAGE = 16_384

const keptAs = p => `${p.name.replace(/\W+/g, '-')}-${p.sha256.slice(0, 16)}.deb`
const sumOf = bytes => createHash('sha256').update(bytes).digest('hex')
const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} for ${url}`); return Buffer.from(await r.arrayBuffer()) }

/** What Termux has now: name, version, address and checksum of each package. */
async function newest(arch) {
  const list = (await get(`${FROM}dists/stable/main/binary-${arch}/Packages`)).toString('utf8').split('\n\n').map(p => Object.fromEntries(p.split('\n').map(l => l.split(/: (.*)/s).slice(0, 2))))
  return PACKAGES.map(name => { const p = list.find(p => p.Package === name); return { name, version: p.Version, file: p.Filename, sha256: p.SHA256 } })
}

/** A package is an archive with an archive in it. Windows' own tar reads both, elsewhere dpkg does. */
function unpack(deb, into) {
  if (process.platform !== 'win32') return execFileSync('dpkg-deb', ['-x', deb, into])
  const tar = 'C:/Windows/System32/tar.exe'
  execFileSync(tar, ['-xf', deb, '-C', into]); execFileSync(tar, ['-xf', join(into, readdirSync(into).find(f => f.startsWith('data.tar'))), '-C', into])
}

/** The names a file asks for, whether it is lined up, and its text part, where those names are. */
function elf(b) {
  const at = Number(b.readBigUInt64LE(32)), size = b.readUInt16LE(54), parts = Array.from({ length: b.readUInt16LE(56) }, (_, i) => { const o = at + i * size, n = k => Number(b.readBigUInt64LE(o + k)); return { type: b.readUInt32LE(o), offset: n(8), address: n(16), size: n(32), align: n(48) } })
  const load = parts.filter(p => p.type === 1), dynamic = parts.find(p => p.type === 2), entries = [], place = a => { const p = load.find(p => a >= p.address && a < p.address + p.size); return a - p.address + p.offset }
  for (let o = dynamic.offset; ; o += 16) { const tag = Number(b.readBigInt64LE(o)), v = Number(b.readBigUInt64LE(o + 8)); if (!tag) break; entries.push([tag, v]) }
  const strings = place(entries.find(([t]) => t === 5)[1]), length = entries.find(([t]) => t === 10)[1], text = v => b.toString('latin1', strings + v, b.indexOf(0, strings + v))
  return { needs: entries.filter(([t]) => t === 1).map(([, v]) => text(v)), name: entries.filter(([t]) => t === 14).map(([, v]) => text(v))[0] ?? null, aligned: load.every(p => p.align >= PAGE), strings: [strings, strings + length] }
}
const plain = name => name.replace(/\.so\.(\d+)$/, '_$1.so')

/** Puts the plain names in place of those with a number behind. */
function rename(b) {
  const { strings: [from, to] } = elf(b), text = b.toString('latin1', from, to).replace(/lib[\w+.-]*?\.so\.\d+(?=\0)/g, plain)
  b.write(text, from, 'latin1'); return b
}

const SYSTEM = new Set(['libc.so', 'libm.so', 'libdl.so', 'liblog.so', 'libandroid.so'])
async function prepare(arch, packages) {
  const work = mkdtempSync(join(tmpdir(), 'cosmo-runtime-')), out = join(OUT, KINDS[arch])
  try {
    rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true })
    for (const p of packages) {
      const deb = await get(KEPT + keptAs(p)).catch(() => get(FROM + p.file)); writeFileSync(join(OUT, keptAs(p)), deb); if (sumOf(deb) !== p.sha256) throw new Error(`${p.name} is not what it should be`)
      const into = join(work, 'root'); mkdirSync(into, { recursive: true }); writeFileSync(join(work, 'p.deb'), deb); unpack(join(work, 'p.deb'), into)
    }
    const usr = join(work, 'root/data/data/com.termux/files/usr'), queue = [['bin/node', 'libnode.so']], done = new Set()
    while (queue.length) {
      const [from, to] = queue.pop(); if (done.has(to)) continue; done.add(to)
      const bytes = readFileSync(realpathSync(join(usr, from))), { needs, aligned } = elf(bytes)
      if (!aligned) console.warn(`${to} is not lined up for pages of 16 KB`)
      writeFileSync(join(out, to), rename(bytes))
      for (const n of needs) if (!SYSTEM.has(n)) { if (!existsSync(join(usr, 'lib', n))) throw new Error(`${to} needs ${n}, which is in none of the packages`); queue.push([`lib/${n}`, plain(n)]) }
    }
    console.log(KINDS[arch], [...done].map(f => `${f} ${(readFileSync(join(out, f)).length / 1e6).toFixed(1)} MB`).join(', '))
  } finally { rmSync(work, { recursive: true, force: true }) }
}

const pinned = process.argv.includes('--newest') || !existsSync(PINNED) ? Object.fromEntries(await Promise.all(Object.keys(KINDS).map(async a => [a, await newest(a)]))) : JSON.parse(readFileSync(PINNED, 'utf8'))
writeFileSync(PINNED, `${JSON.stringify(pinned, null, 2)}\n`)
for (const [arch, packages] of Object.entries(pinned)) await prepare(arch, packages)
