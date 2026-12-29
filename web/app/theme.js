// Light, dark, and the scenery's colour. The forest reads Anki's colour names and only understands plain
// ones, so what the stylesheet works out from the scenery is handed over as such.
import { lastWords, phone } from './lib.js'

const root = document.documentElement, dark = matchMedia('(prefers-color-scheme: dark)')
const kept = (() => { try { return JSON.parse(localStorage.cosmoLook) } catch { return {} } })()
const look = { theme: kept.theme ?? 'auto', scene: kept.scene ?? '#8fb35e' }

const NAMES = { '--canvas': '--raised', '--canvas-elevated': '--raised', '--window-bg': '--paper', '--canvas-inset': '--sunk', '--fg': '--ink', '--text-fg': '--ink', '--fg-subtle': '--ink-2', '--fg-faint': '--ink-3', '--border-subtle': '--line', '--border': '--line' }
const probe = document.createElement('span'), dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
probe.hidden = true
document.body.append(probe)

/** Any colour the browser understands, as #rrggbb. */
function plain(name) {
  probe.style.color = `var(${name})`
  dot.fillStyle = getComputedStyle(probe).color
  dot.fillRect(0, 0, 1, 1)
  return '#' + [...dot.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(n => n.toString(16).padStart(2, '0')).join('')
}

function apply() {
  root.dataset.theme = look.theme
  root.style.setProperty('--scene', look.scene)
  root.classList.toggle('nightMode', look.theme === 'dark' || (look.theme === 'auto' && dark.matches))
  for (const [anki, ours] of Object.entries(NAMES)) root.style.setProperty(anki, plain(ours))
  const paper = document.querySelector('meta[name=theme-color]').content = plain('--paper')
  if (phone) lastWords('POST', '/paper', { colour: paper, dark: root.classList.contains('nightMode') }) // the phone's own bars above and below it
}

/** `scene` is the scenery's colour, or its two: the brighter one speaks for it. */
export function setLook({ theme = look.theme, scene = look.scene }) {
  const one = Array.isArray(scene) ? scene.at(-1) : scene
  if (theme === look.theme && one === look.scene) return
  Object.assign(look, { theme, scene: one })
  try { localStorage.cosmoLook = JSON.stringify(look) } catch { /* private window: it is only for the first moment */ }
  apply()
}
dark.addEventListener('change', apply)
apply()
