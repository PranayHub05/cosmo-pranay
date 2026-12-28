// Every sound is made here on the spot: three chimes, and steady noise to work to.
let ctx = null
/** Browsers allow sound only after a click, so the first button pressed calls this. */
export function wake() { ctx ??= new AudioContext(); if (ctx.state === 'suspended') ctx.resume(); return ctx }

/** Partials as [times the pitch, loudness, seconds to fade]. */
const CHIMES = {
  bell: { pitch: 660, strikes: [0, 0.55, 1.1], partials: [[1, 0.5, 2.2], [2, 0.22, 1.4], [3.01, 0.12, 0.8], [4.2, 0.06, 0.5]] },
  bowl: { pitch: 196, strikes: [0], partials: [[1, 0.6, 6], [2.71, 0.25, 4], [5.15, 0.1, 2.2]] },
  wood: { pitch: 420, strikes: [0, 0.22, 0.44], partials: [[1, 0.7, 0.16], [2.4, 0.3, 0.07]] },
}
export function chime(name, volume) {
  const c = CHIMES[name]
  if (!c) return
  const a = wake(), out = new GainNode(a, { gain: volume })
  out.connect(a.destination)
  for (const at of c.strikes) for (const [times, loud, fade] of c.partials) {
    const t = a.currentTime + 0.02 + at, tone = new OscillatorNode(a, { frequency: c.pitch * times }), level = new GainNode(a, { gain: 0 })
    level.gain.setValueAtTime(0, t); level.gain.linearRampToValueAtTime(loud, t + 0.006); level.gain.exponentialRampToValueAtTime(0.0001, t + fade)
    tone.connect(level).connect(out)
    tone.start(t); tone.stop(t + fade + 0.05)
  }
}

const SECONDS = 12
/** Brown falls 6 dB an octave, pink 3 (Paul Kellet's filter), white not at all. */
function samples(a, name) {
  const buffer = a.createBuffer(2, a.sampleRate * SECONDS, a.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buffer.getChannelData(ch), b = [0, 0, 0]
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1
      if (name === 'white') d[i] = w * 0.35
      else if (name === 'pink') { b[0] = 0.99765 * b[0] + w * 0.099046; b[1] = 0.963 * b[1] + w * 0.2965164; b[2] = 0.57 * b[2] + w * 1.0526913; d[i] = (b[0] + b[1] + b[2] + w * 0.1848) * 0.11 }
      else { b[0] = (b[0] + 0.02 * w) / 1.02; d[i] = b[0] * 3.2 }
    }
    // The end fades into the beginning, so the loop has no seam.
    const n = a.sampleRate / 2
    for (let i = 0; i < n; i++) { const x = i / n; d[i] = d[i] * Math.sqrt(x) + d[d.length - n + i] * Math.sqrt(1 - x) }
  }
  return buffer
}
let playing = null, made = null
/** The noise of last time, if it is wanted again: making it takes a moment. */
const recorded = (a, name) => (made?.name === name ? made : made = { name, buffer: samples(a, name) }).buffer
export function noise(name, volume) {
  if (playing?.name === name) { if (playing.volume !== volume) { playing.volume = volume; playing.level.gain.setTargetAtTime(volume ** 2, ctx.currentTime, 0.1) } return }
  if (playing) { const { source, level } = playing; level.gain.setTargetAtTime(0, ctx.currentTime, 0.25); source.stop(ctx.currentTime + 1.5); playing = null }
  if (name === 'off') return
  const a = wake(), level = new GainNode(a, { gain: 0 }), source = new AudioBufferSourceNode(a, { buffer: recorded(a, name), loop: true, loopEnd: SECONDS - 0.5 })
  source.connect(level).connect(a.destination)
  source.start(); level.gain.setTargetAtTime(volume ** 2, a.currentTime, 0.6)
  playing = { name, volume, level, source }
}
