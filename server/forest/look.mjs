// How the heatmap looks: its colours and its tiles. A port of the choices in Memory Forest's heatmap_look.py
// (MIT, Barak Levy); the drawing itself is the renderer's.
import { COLOURS, ENVS, TILES, hasScript } from './catalog.mjs'
import { PRESETS, presetOf, unlocked } from './scene.mjs'

/** Ready-made pairs, from few to many. */
export const READY = { olive: ['#3b6427', '#dae289'], lime: ['#3f9a14', '#c6ff00'], ice: ['#0063de', '#a8d5f6'], magenta: ['#ae017e', '#fcc5c0'], flame: ['#e31a1c', '#fed976'] }

/** Sceneries whose colours can be worn in any other. */
export const sceneryColours = day => PRESETS.filter(p => COLOURS.keys[p.look.environment] && unlocked(p, day)).map(p => ({ key: p.key, label: p.label, colours: COLOURS.keys[p.look.environment] }))

export const tileOffered = (key, day) => { const t = TILES[key]; return Boolean(t) && !t.own && (!t.season || unlocked(presetOf(t.season), day)) }

function tileFor(cfg, environment, day) {
  if (cfg.tiles !== 'scenery' && tileOffered(cfg.tiles, day)) return cfg.tiles
  if (TILES[ENVS[environment]?.tiles]) return ENVS[environment].tiles
  return Object.keys(TILES).find(k => TILES[k].env === environment && (TILES[k].own || tileOffered(k, day))) ?? 'flat'
}

export function lookOf(cfg, environment, day) {
  const ready = cfg.colours.startsWith('ready:') ? cfg.colours.slice(6) : null
  let colours = null, exact = false
  if (cfg.colours === 'mine') { colours = cfg.mineTwo ? cfg.mine : cfg.mine[0]; exact = true }
  else if (READY[ready]) { colours = READY[ready]; exact = true }
  else if (ready) colours = sceneryColours(day).find(s => s.key === ready)?.colours ?? null
  const tile = tileFor(cfg, environment, day), t = TILES[tile] ?? {}, script = `heatmap/${tile}.js`
  return {
    colours, exact, tile, files: hasScript(script) ? [script] : [], flipLight: Boolean(READY[ready]), darker: cfg.busier === 'darker',
    gaps: t.gaps !== false, smooth: t.smooth === true, gap: Number.isInteger(t.gap) ? t.gap : null, ...(t.smoothRadius != null && { smoothRadius: t.smoothRadius }), ...(t.smoothGrow != null && { smoothGrow: t.smoothGrow }),
  }
}
