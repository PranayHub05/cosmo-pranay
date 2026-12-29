// Makes the bell the Android app rings when no page is open to do it, the one of web/app/sound.js: node tools/bell.mjs
import { writeFileSync } from 'node:fs'

const RATE = 22_050, SECONDS = 3.2, PITCH = 660, STRIKES = [0, 0.55, 1.1], PARTIALS = [[1, 0.5, 2.2], [2, 0.22, 1.4], [3.01, 0.12, 0.8], [4.2, 0.06, 0.5]]
const n = Math.round(RATE * SECONDS), sound = new Float64Array(n)
for (const at of STRIKES) for (const [times, loud, fade] of PARTIALS) for (let i = Math.round(at * RATE), t = 0; i < n && t < fade; i++, t += 1 / RATE) sound[i] += Math.sin(2 * Math.PI * PITCH * times * t) * loud * (t < 0.006 ? t / 0.006 : (0.0001 / loud) ** (t / fade))
const most = sound.reduce((m, x) => Math.max(m, Math.abs(x)), 0), out = Buffer.alloc(44 + n * 2)
out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40)
sound.forEach((x, i) => out.writeInt16LE(Math.round(x / most * 0.8 * 32_767 * Math.min(1, (n - i) / 2000)), 44 + i * 2))
writeFileSync(new URL('../android/res/raw/bell.wav', import.meta.url), out)
