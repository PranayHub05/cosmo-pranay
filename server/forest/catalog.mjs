// The sceneries, landscapes, landmarks and heatmap tiles that are in web/forest. Each is a .json with its
// name and, where it needs one, a .js that draws it: a scenery added to that folder shows up by itself.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const WEB = fileURLToPath(new URL('../../web/forest', import.meta.url))

function entries(kind) {
  const all = readdirSync(join(WEB, kind)).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), JSON.parse(readFileSync(join(WEB, kind, f), 'utf8'))])
  const order = ([, v]) => (v.preset ?? v).order ?? 99
  return Object.fromEntries(all.sort((a, b) => order(a) - order(b) || (a[0] < b[0] ? -1 : 1)))
}

export const ENVS = entries('envs'), LANDSCAPES = entries('landscapes'), LANDMARKS = entries('landmarks'), TILES = entries('heatmap')
export const COLOURS = JSON.parse(readFileSync(join(WEB, 'heatmap-colours.json'), 'utf8'))

export const hasScript = rel => existsSync(join(WEB, rel))

/** The scripts a mood needs besides the renderer itself. */
export const scriptsFor = mood => [`envs/${mood.special}.js`, `landscapes/${mood.landscape}.js`, `landmarks/${mood.landmark}.js`].filter(hasScript)
