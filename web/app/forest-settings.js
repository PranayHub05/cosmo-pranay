// The forest's settings: Memory Forest's own window, tab for tab. Every change shows in the forest behind it at once.
import { api, changed, classes, dateOf, firstWeekday, html, number, s, useEffect, useRef, useState, weekdayName } from './lib.js'
import { Button, Choice, Dialog, Icon, Num, ask, failed, show } from './ui.js'
import { trying } from './forest.js'

const LOOK = ['environment', 'landscape', 'landmark', 'weather', 'timeOfDay'], SKY = ['weather', 'timeOfDay'], ART = '/forest-art'
const VIEWED = ['shade', 'calendar', 'hiddenVisitors'] // set on the heatmap and the forest themselves: Cancel leaves them alone
const realSky = cfg => SKY.every(k => cfg[k] === 'auto')
const compared = cfg => LOOK.filter(k => !(realSky(cfg) && SKY.includes(k)))
const differing = (cfg, preset) => compared(cfg).filter(k => cfg[k] !== preset.look[k])
const matchOf = (cfg, presets) => presets.find(p => !differing(cfg, p).length)
/** The scenery a mix is closest to: the one with its environment, or else with most in common. */
const nearest = (cfg, presets) => presets.find(p => p.look.environment === cfg.environment) ?? presets.reduce((a, b) => (differing(cfg, b).length < differing(cfg, a).length ? b : a))

// ---- the pieces of the window

const Group = ({ title, off, children }) => html`<section class=${classes('group', off && 'off')} inert=${off || null}><h3>${title}</h3>${children}</section>`
const Row = ({ label, off, title, children }) => html`<div class=${classes('set-row', off && 'off')} inert=${off || null} title=${title}><span>${label}</span><div>${children}</div></div>`
const Tick = ({ value, onChange, off, title, children }) => html`<label class=${classes('tick', off && 'off')} title=${title}><input type="checkbox" checked=${value} disabled=${off} onChange=${e => onChange(e.target.checked)} />${children}</label>`
const Hint = ({ children }) => html`<p class="hint">${children}</p>`
const Reset = ({ on, onClick, name }) => html`<button type="button" class="reset" style=${on ? '' : 'visibility:hidden'} title="Reset: put back its own choice" aria-label=${`${name}: reset`} onClick=${onClick}>↺</button>`
const Back = ({ onClick, children }) => html`<button type="button" class="linkish back" onClick=${onClick}>‹ ${children}</button>`

/** A whole number that is only passed on while it is a possible one. */
const Whole = ({ value, min = 1, max, onChange, ...rest }) => html`<${Num} value=${value} min=${min} max=${max} onChange=${n => { if (Number.isInteger(n) && n >= min && n <= max) onChange(n) }} ...${rest} />`

/** Arrow keys move along a row of pictures, as in the add-on. */
const arrows = e => {
  const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
  if (!by) return
  const all = [...e.currentTarget.querySelectorAll('button')], next = all[all.indexOf(document.activeElement) + by]
  if (next) { e.preventDefault(); next.focus(); if (e.currentTarget.getAttribute('role') === 'radiogroup') next.click() }
}

// ---- Scenery

const pictureOf = (key, moving) => `${ART}/scenery/${key}.${moving ? 'gif' : 'png'}`
const MOSAIC = ['aurora', 'synthwave', 'lanterns', 'bamboo']
const Mosaic = ({ leftOut = [] }) => { const four = MOSAIC.filter(k => !leftOut.includes(k)); return html`<span class="mosaic">${(four.length ? [...four, ...four, ...four, ...four] : MOSAIC).slice(0, 4).map((k, i) => html`<img key=${i} src=${pictureOf(k)} alt="" />`)}</span>` }

function Pictures({ presets, chosen, ticked, onPick, moving, leftOut, day }) {
  const many = Boolean(ticked), ref = useRef()
  useEffect(() => { const on = ref.current.querySelector('[aria-checked=true]'); if (on && !many) ref.current.scrollTop = on.offsetTop - ref.current.offsetTop - 60 }, [])
  return html`<div ref=${ref} class="pictures" role=${many ? 'group' : 'radiogroup'} aria-label="Scenery" onKeyDown=${arrows}>${presets.map(p => {
    const on = many ? ticked.includes(p.key) : p.key === chosen
    return html`<button key=${p.key} type="button" role=${many ? 'checkbox' : 'radio'} aria-checked=${on} title=${p.note || p.label} class=${classes('picture', many && !on && 'unticked')} onClick=${() => onPick(p.key)}>
      ${p.key === 'daily' ? html`<${Mosaic} leftOut=${leftOut} />` : html`<img src=${pictureOf(p.key, moving)} alt="" />`}<b>${p.label}</b>
      ${p.until && html`<em>${dateOf(p.until, day) === dateOf(day) ? 'Last day' : `Until ${dateOf(p.until, day)}`}</em>`}<i>${on && html`<${Icon} name="check" size=${14} />`}</i></button>`
  })}</div>`
}

function Scenery({ cfg, put, choices, page, setPage, moving }) {
  const { presets } = choices, near = nearest(cfg, presets), match = matchOf(cfg, presets), differ = differing(cfg, near), real = realSky(cfg), live = cfg.weather === 'auto'
  const pick = key => put({ ...presets.find(p => p.key === key).look, ...(real && { weather: 'auto', timeOfDay: 'auto' }) })
  const turns = presets.filter(p => p.key !== 'daily'), kept = turns.filter(p => !cfg.surpriseLeftOut.includes(p.key)), ticked = (kept.length ? kept : turns).map(p => p.key)
  const [city, setCity] = useState(cfg.city), { weather } = choices
  const problem = live && cfg.city && (weather.error === choices.notFound ? 'Couldn’t find this city. Check the spelling, or try its English name.' : weather.error ? 'Couldn’t reach the weather service; trying again soon.' : '')
  useEffect(() => { if (match?.key !== 'daily' && page === 'surprise') setPage('') })
  return html`<${Group} title="Scenery">
    ${page === 'customize' ? html`<${Customize} ...${{ cfg, put, choices, near, differ, setPage }} />`
      : page === 'surprise' ? html`<div class="row"><${Back} onClick=${() => setPage('')}>Sceneries<//><b>Surprise me daily’s sceneries</b><span class="hint">${ticked.length === 1 ? 'Only one ticked: the same scenery every day.' : 'Untick the ones you’d rather not see.'}</span></div>
        <${Pictures} presets=${turns} ticked=${ticked} moving=${moving} day=${choices.day} onPick=${key => { const next = ticked.includes(key) ? ticked.filter(k => k !== key) : [...ticked, key]; if (next.length) put({ surpriseLeftOut: turns.map(p => p.key).filter(k => !next.includes(k)) }) }} />`
        : html`<${Pictures} presets=${presets} chosen=${match?.key} moving=${moving} leftOut=${cfg.surpriseLeftOut} day=${choices.day} onPick=${pick} />
          ${!match && html`<${Hint}>Your own mix, made in Customize. Pick a scenery to start again from it.<//>`}
          <div class="row links"><button type="button" class="linkish" onClick=${() => setPage('customize')}>${differ.length ? `Customize your own mix, from ${near.label} ›` : `Customize ${near.label} ›`}</button>
            ${match?.key === 'daily' && html`<button type="button" class="linkish" onClick=${() => setPage('surprise')}>Surprise me daily’s sceneries (${ticked.length === turns.length ? `all ${turns.length}` : `${ticked.length} of ${turns.length}`}) ›</button>`}</div>`}
    <div class="row sky"><${Tick} value=${real} onChange=${on => put(on ? { weather: 'auto', timeOfDay: 'auto' } : { weather: near.look.weather, timeOfDay: near.look.timeOfDay })}>Follow the real weather and time of day<//>
      <input placeholder="Your city, e.g. Berlin" aria-label="Your city" maxlength="80" disabled=${!live} value=${city} onInput=${e => setCity(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur() } }} onChange=${() => put({ city: city.trim() })} /></div>
    ${problem && html`<p class="hint bad-text" role="status">${problem}</p>`}
    <${Hint}>Live weather from MET Norway, places from OpenStreetMap. Leave the city empty to follow only your clock.<//><//>`
}

const PARTS = [['environment', 'Environment', 'environments'], ['landscape', 'Landscape', 'landscapes'], ['landmark', 'Landmark', 'landmarks'], ['weather', 'Weather', 'weathers', 'Live weather'], ['timeOfDay', 'Time of day', 'times', 'Follows your clock']]
const Customize = ({ cfg, put, choices, near, differ, setPage }) => html`<div class="row"><${Back} onClick=${() => setPage('')}>Sceneries<//><span class="thumb">${near.key === 'daily' ? html`<${Mosaic} />` : html`<img src=${pictureOf(near.key)} alt="" />`}</span><b>Customize ${differ.length ? 'your own mix, from ' : ''}${near.label}</b></div>
  <${Hint}>${differ.length ? 'Reset a row to put the scenery’s own choice back.' : 'Change anything here to make it your own mix.'}<//>
  <div class="custom">${PARTS.map(([key, label, list, auto]) => html`<label key=${key}><span>${label}</span><select value=${cfg[key]} onChange=${e => put({ [key]: e.target.value })}>
    ${auto && html`<option value="auto">${auto}</option>`}<option value="daily">Surprise me daily</option>${Object.entries(choices[list]).map(([k, name]) => html`<option key=${k} value=${k}>${name}</option>`)}</select>
    <${Reset} name=${label} on=${differ.includes(key)} onClick=${() => put({ [key]: near.look[key] })} /></label>`)}</div>`

// ---- Forest

const UNITS = { minutes: ['minute', 'minutes'], hours: ['hour', 'hours'], questions: ['question', 'questions'], pages: ['page', 'pages'], revisions: ['review', 'reviews'] }
const NATURES = { peaceful: 'Peaceful', wild: 'Wild', merciless: 'Merciless' }
const days = (n, one, many) => (n === 1 ? one : many.replace('{n}', n))

function natureNote(level, r, short, byNew) {
  const said = {
    peaceful: () => (short ? ['A day under your minimum: nothing is lost. A week or more of them leaves a pond in the forest.'] : ['Miss a day: nothing is lost. A week or more away leaves a pond in the forest.']),
    wild: () => (short
      ? [r.fireFrom === 1 ? 'Each day, smoke rises as a warning until you reach your minimum.' : days(r.fireFrom - 1, 'A day under your minimum: smoke rises as a warning.', '{n} days in a row under your minimum: smoke rises as a warning.'), `${r.fireFrom === 1 ? 'A day under it' : 'One more'}: a fire spreads until you reach your minimum on ${days(r.fireHeal, 'a day', '{n} days')}.`]
      : [r.fireFrom === 1 ? 'Each day, smoke rises as a warning until you study.' : days(r.fireFrom - 1, 'Miss a day: smoke rises as a warning.', 'Miss {n} days in a row: smoke rises as a warning.'), `Miss ${r.fireFrom === 1 ? 'a day' : 'one more'}: a fire spreads until ${days(r.fireHeal, 'a day of study puts', '{n} days of study put')} it out.`]),
    merciless: () => [`${short ? days(r.strikeAfter, 'A day under your minimum', '{n} days in a row under your minimum') : days(r.strikeAfter, 'Miss a day of study', 'Miss {n} days of study in a row')}: an asteroid ${r.strikeAfter === 1 ? 'waits in the sky, and strikes when the day ends' : 'comes closer each day, and strikes when the last of them ends'} unless you ${short ? 'reach it' : 'study'}. A new forest grows from its crater.`],
  }[level]()
  if (r.crows || r.tumbleweeds || (r.grass && byNew)) said.push('Bad habits leave marks too.')
  if (level !== 'peaceful') said.push('Switch back any time and every tree is there again.')
  return said.join(' ')
}

function Planting({ cfg, put, starts }) {
  const amount = (by, before, key, units, most, steps, after) => {
    const n = cfg[key], unit = cfg[`${key}Unit`], kind = by === 'study' ? 'study' : 'every'
    return html`<div class=${classes('plant-row', cfg.plantBy !== by && 'quiet')}><label class="tick"><input type="radio" name="plant" checked=${cfg.plantBy === by} onChange=${() => put({ plantBy: by })} />${before}</label>
      <${Whole} value=${n} max=${most} step=${steps[unit]} width=${4} aria-label=${before} onChange=${v => put({ [key]: v, plantBy: by })} />
      <select aria-label="Unit" value=${unit} onChange=${e => put({ [`${key}Unit`]: e.target.value, plantBy: by, ...(n === starts[kind][unit] && { [key]: starts[kind][e.target.value] }) })}>${units.map(u => html`<option key=${u} value=${u}>${UNITS[u][n === 1 ? 0 : 1]}</option>`)}</select>${after}</div>`
  }
  const note = { new: 'Days with only reviews plant nothing.', study: 'All study counts, new or review. One tree a day, however long you study.', every: 'The count carries over from day to day. One tree a day at most.' }[cfg.plantBy]
  return html`<${Group} title="Planting"><p>Plant a tree</p>
    <div class="plant-row"><label class="tick"><input type="radio" name="plant" checked=${cfg.plantBy === 'new'} onChange=${() => put({ plantBy: 'new' })} />Each day I study something new</label></div>
    ${amount('study', 'Each day I study at least', 'plantMinimum', Object.keys(starts.study), 9999, { minutes: 5, questions: 5, pages: 5, revisions: 1 })}
    ${amount('every', 'Every', 'plantEvery', Object.keys(starts.every), 99999, { hours: 1, questions: 10, pages: 10, revisions: 5 })}
    <${Hint}>${note}<//><//>`
}

const COSTS = { peaceful: ['Ponds'], wild: ['Fire', 'fireFrom', 'fireHeal'], merciless: ['Asteroid', 'strikeAfter'] }
function NaturePage({ cfg, put, choices, rules, short, byNew, setPage }) {
  const own = choices.nature.own[cfg.nature], custom = cfg.natureCustom, set = more => put({ natureCustom: Object.fromEntries(Object.entries({ ...custom, ...more }).filter(([k, v]) => v !== own[k])) })
  const reset = keys => put({ natureCustom: Object.fromEntries(Object.entries(custom).filter(([k]) => !keys.includes(k))) }), mixed = Object.keys(custom).length > 0
  const num = (key, before, unit, after) => { const [, , min, max] = choices.nature.numbers[key]; return html`<div class="nature-num"><span>${before}</span><${Whole} value=${rules[key]} min=${min} max=${max} width=${2} aria-label=${before} onChange=${n => set({ [key]: n })} /><span>${days(rules[key], ...(unit === 'study' ? ['day of study', 'days of study'] : ['day', 'days']))} ${after}</span></div>` }
  const missed = short ? 'under your minimum' : 'without study', [title, ...keys] = COSTS[cfg.nature]
  const mark = (key, label, also, more) => html`<div class="nature-row"><div class="row"><${Tick} value=${rules[key]} off=${key === 'grass' && !byNew} title=${key === 'grass' && !byNew ? 'The grass grows only while studying something new is what plants a tree (Planting).' : null} onChange=${on => set({ [key]: on })}>${label}<//><${Reset} name=${label} on=${[key, ...also].some(k => k in custom)} onClick=${() => reset([key, ...also])} /></div>${more}</div>`
  return html`<div class="row"><${Back} onClick=${() => setPage('')}>Nature<//><span class="thumb"><img src=${`${ART}/nature/${cfg.nature}.gif`} alt="" /></span><b>Customize ${mixed ? 'your own mix, from ' : ''}${NATURES[cfg.nature]}</b></div>
    <div class="row spread"><${Hint}>${mixed ? 'Reset a row to put the level’s own choice back.' : 'Change anything here to make it your own mix.'}<//>${mixed && html`<button type="button" class="linkish small" onClick=${() => put({ natureCustom: {} })}>Start again from ${NATURES[cfg.nature]}</button>`}</div>
    <div class="nature-row"><div class="row"><b>${title}</b><${Reset} name=${title} on=${keys.some(k => k in custom)} onClick=${() => reset(keys)} /></div>
      ${cfg.nature === 'peaceful' ? html`<${Hint}>A week or more away leaves a pond. Nothing is lost.<//>`
        : cfg.nature === 'wild' ? html`${num('fireFrom', 'Breaks out after', 'days', missed)}<${Hint}>Smoke rises the day before, as a warning.<//>${num('fireHeal', 'Goes out after', short ? 'days' : 'study', short ? 'at your minimum' : '')}`
          : html`${num('strikeAfter', 'Strikes after', 'days', missed)}<${Hint}>It waits in the sky as a warning, closer each day you miss. ${short ? 'Reaching your minimum' : 'Studying'} turns it back.<//>`}</div>
    ${mark('crows', 'Crows on topics that keep slipping', [], html`<${Hint}>When you have forgotten the same topic four times.<//>`)}
    ${mark('grass', 'Tall grass', ['grassAfter'], html`<div inert=${!byNew || null} class=${byNew ? '' : 'off'}>${num('grassAfter', 'After', 'days', 'without anything new')}</div>`)}
    ${mark('tumbleweeds', 'Tumbleweeds', [], html`<${Hint}>When twice as many reviews are waiting as you usually do in a day, and at least ten.<//>`)}`
}

function ForestTab({ cfg, put, choices, page, setPage, moving }) {
  const rules = { ...choices.nature.own[cfg.nature], ...cfg.natureCustom }, study = cfg.plantBy === 'study', short = study && cfg.plantMinimumNature, byNew = cfg.plantBy === 'new', mixed = Object.keys(cfg.natureCustom).length > 0
  return html`<${Planting} cfg=${cfg} put=${put} starts=${choices.starts} />
    <${Group} title="Nature">${page === 'nature' ? html`<${NaturePage} ...${{ cfg, put, choices, rules, short, byNew, setPage }} />` : html`
      <div class="pictures natures" role="radiogroup" aria-label="Nature" onKeyDown=${arrows}>${Object.entries(NATURES).map(([key, label]) => html`<button key=${key} type="button" role="radio" aria-checked=${cfg.nature === key} class="picture" onClick=${() => { if (cfg.nature !== key) put({ nature: key, natureCustom: {} }) }}>
        <${Still} src=${`${ART}/nature/${key}.gif`} playing=${cfg.nature === key && moving} at=${{ peaceful: 8000, wild: 4800, merciless: 4600 }[key]} /><b>${label}</b></button>`)}</div>
      <p class="nature-note">${natureNote(cfg.nature, rules, short, byNew)}</p>
      <div class="row links"><button type="button" class="linkish" onClick=${() => setPage('nature')}>Customize ${mixed ? 'your own mix, from ' : ''}${NATURES[cfg.nature]} ›</button>
        <${Tick} value=${cfg.plantMinimumNature} off=${!study} title=${study ? null : 'Needs a daily minimum (Planting).'} onChange=${on => put({ plantMinimumNature: on })}>A day under my minimum counts as missed<//></div>
      <${Hint}>The rest days in your study plan (Settings) are never missed days.<//>`}<//>
    <${Group} title="Motion and messages">
      <${Row} label="Animate the forest"><${Choice} label="Animate the forest" value=${cfg.animations} onChange=${animations => put({ animations })} options=${[['on', 'On'], ['off', 'Off'], ['system', 'Follow system']]} /><//>
      <${Row} label=""><${Tick} value=${cfg.plantingMessage} onChange=${on => put({ plantingMessage: on })}>Show a message when today’s tree is planted<//><//>
      <${Row} label="Animals"><${Tick} value=${cfg.moreAnimals} title="Off: the ten animals of Memory Forest’s first versions, the first after a 30-day streak" onChange=${on => put({ moreAnimals: on })}>All of them, the first after a week’s streak<//><//><//>`
}

/** A moving picture that stands still at a telling moment until it is chosen. */
function Still({ src, playing, at }) {
  const ref = useRef(), [frame, setFrame] = useState(null)
  useEffect(() => {
    let on = true
    async function still() {
      if (!('ImageDecoder' in window)) return
      const images = new ImageDecoder({ type: 'image/gif', data: (await fetch(src)).body })
      await images.tracks.ready
      for (let i = 0, ms = 0; i < images.tracks.selectedTrack.frameCount; i++) {
        const { image } = await images.decode({ frameIndex: i })
        ms += (image.duration ?? 0) / 1000
        if (ms <= at) { image.close(); continue }
        const c = Object.assign(document.createElement('canvas'), { width: image.displayWidth, height: image.displayHeight })
        c.getContext('2d').drawImage(image, 0, 0); image.close()
        if (on) setFrame(c.toDataURL())
        break
      }
      images.close()
    }
    still().catch(() => {}) // the moving picture does as well
    return () => { on = false }
  }, [src])
  return html`<img ref=${ref} src=${playing || !frame ? src : frame} alt="" />`
}

// ---- Heatmap

const TILE = 9
/** Days in a look's colours and tiles, drawn by the heatmap's own code. */
function Tiles({ look, tile, levels = [0, 1, 2, 3], zoom = 1 }) {
  const ref = useRef(), night = document.documentElement.classList.contains('nightMode'), w = levels.length * (TILE + 2) - 2, z = zoom * 4
  useEffect(() => {
    const A = window.AnkiForest, { hex, mix, rgb } = A.u, page = { bg: hex(getComputedStyle(document.documentElement).getPropertyValue('--window-bg').trim()), dark: night }, { grass, edge } = A.cal.shades({}, page, look), g = ref.current.getContext('2d')
    g.setTransform(z, 0, 0, z, 0, 0); g.clearRect(0, 0, w, TILE)
    const round = (x, width, r) => { g.beginPath(); g.roundRect(x, 0, width, tile.smooth ? TILE - 1 + 2 * tile.grow : TILE - 1, r); g.clip() }
    if (!tile.gaps) { // one shape, its shades in bands
      g.save(); round(0, w, 1.8)
      for (let i = 0; i < 4; i++) { g.fillStyle = rgb(grass[i][0]); g.fillRect(i * w / 4, 0, w / 4 + 1, TILE); if (i) { g.fillStyle = rgb(edge[i]); g.fillRect(i * w / 4, 0, 1, TILE) } }
      g.restore(); g.strokeStyle = rgb(mix(edge[3], [16, 16, 16], night ? 0.45 : 0.35)); g.lineWidth = 1; g.beginPath(); g.roundRect(0.5, 0.5, w - 1, TILE - 2, 1.8); g.stroke()
      return
    }
    levels.forEach((level, i) => {
      g.save(); g.translate(i * (TILE + 2), 0)
      if (tile.smooth) round(0, TILE - 1 + 2 * tile.grow, tile.radius + tile.grow)
      const { draw } = A.heatmapTiles[tile.key] ?? {}
      if (draw) draw(g, grass[level], edge[level], i, TILE); else { g.fillStyle = rgb(grass[level][0]); g.fillRect(0, 0, TILE, TILE) }
      g.restore()
    })
  }, [JSON.stringify([look, tile, levels, night])])
  return html`<canvas ref=${ref} class="strip" width=${w * z} height=${TILE * z} style=${`width:${w * zoom}px;height:${TILE * zoom}px`} aria-hidden="true"></canvas>`
}

const Picture = ({ on, label, tip, onClick, children }) => html`<button type="button" role="radio" aria-checked=${on} class="pic" title=${tip} onClick=${onClick}>${children}<span>${label}</span></button>`

/** One of the choices is a menu of its own: another scenery's colours, or its tiles. */
function Pick({ on, label, tip, picture, options, onPick }) {
  const menu = useRef()
  const open = e => { const r = e.currentTarget.getBoundingClientRect(), m = menu.current; m.showPopover(); Object.assign(m.style, { left: `${r.left}px`, top: `${Math.max(8, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8))}px` }) }
  return html`<button type="button" role="radio" aria-checked=${on} aria-haspopup="menu" class="pic" title=${tip} onClick=${open}>${picture}<span>${label} ▾</span></button>
    <div ref=${menu} popover="auto" class="menu" role="menu">${options.map(([key, name, pic, chosen], i) => html`<button key=${key} type="button" role="menuitemradio" aria-checked=${chosen} class=${i === 1 ? 'after' : ''} onClick=${() => { menu.current.hidePopover(); onPick(key) }}>${pic}<span>${name}</span></button>`)}</div>`
}

const READY_TIPS = { olive: 'Review Heatmap’s Olive: deep olive green to pale yellow-green', lime: 'Lime: green to bright lime', ice: 'Review Heatmap’s Ice: deep blue to pale ice blue', magenta: 'Review Heatmap’s Magenta: deep pink to pale pink', flame: 'Review Heatmap’s Flame: bright red to yellow' }
const light = hex => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const faint = (hex, page) => { const [hi, lo] = [light(hex), light(page)].sort((a, b) => b - a); return (hi + 0.05) / (lo + 0.05) < 1.5 }

function HeatmapTab({ cfg, put, choices, opened }) {
  const { colours: { ready, sceneries }, here, tiles } = choices, shown = cfg.mainHeatmap || cfg.goalHeatmap, night = document.documentElement.classList.contains('nightMode'), base = { darker: cfg.busier === 'darker' }
  const looks = { scenery: { ...base, colours: here.colours }, mine: { ...base, colours: cfg.mineTwo ? cfg.mine : cfg.mine[0], exact: true }, ...Object.fromEntries(Object.entries(ready).map(([k, colours]) => [`ready:${k}`, { ...base, colours, exact: true, flipLight: true }])), ...Object.fromEntries(sceneries.map(x => [`ready:${x.key}`, { ...base, colours: x.colours }])) }
  const look = looks[cfg.colours] ?? looks.scenery, tileOf = key => tiles.find(t => t.key === (key === 'scenery' ? here.tile : key)) ?? tiles[0], tile = tileOf(cfg.tiles), drawn = tile.gaps && tile.key !== 'round' ? tile : tileOf('flat')
  const other = sceneries.find(x => cfg.colours === `ready:${x.key}`), basic = tiles.filter(t => !t.env), worn = tiles.filter(t => t.env), otherTile = worn.find(t => t.key === cfg.tiles), nameOf = t => choices.presets.find(p => p.look.environment === t.env)?.label ?? t.label
  const top = cfg.mineTwo ? cfg.mine[1] : cfg.mine[0], hard = cfg.colours === 'mine' ? [faint(top, '#2c2c2c') && 'a dark', faint(top, '#f5f5f5') && 'a light'].filter(Boolean) : []
  const colour = (i, value) => put({ mine: cfg.mine.map((c, j) => (j === i ? value : c)), colours: 'mine', ...(i === 1 && { mineTwo: true }) })
  const free = cfg.record || !shown || cfg.keepEarlier, week = weekdayName(firstWeekday), long = weekdayName(firstWeekday, 'long')
  return html`${!shown && html`<${Hint}>The heatmap is hidden. Show it on the Layout tab.<//>`}
    <${Group} title="Colours" off=${!shown}><div class="pics three" role="radiogroup" aria-label="Colours">
        <${Pick} on=${cfg.colours === 'scenery' || Boolean(other)} label=${other?.label ?? 'Scenery'} tip="Your current scenery’s colours, or another scenery’s, which stay when you change scenery" picture=${html`<${Tiles} look=${other ? look : looks.scenery} tile=${drawn} />`} onPick=${colours => put({ colours })}
          options=${[['scenery', 'Current scenery', html`<${Tiles} look=${looks.scenery} tile=${drawn} />`, cfg.colours === 'scenery'], ...sceneries.map(x => [`ready:${x.key}`, x.label, html`<${Tiles} look=${looks[`ready:${x.key}`]} tile=${drawn} />`, other === x])]} />
        ${Object.keys(ready).map(k => html`<${Picture} key=${k} on=${cfg.colours === `ready:${k}`} label=${k[0].toUpperCase() + k.slice(1)} tip=${READY_TIPS[k]} onClick=${() => put({ colours: `ready:${k}` })}><${Tiles} look=${looks[`ready:${k}`]} tile=${drawn} /><//>`)}</div>
      <div class="row"><div role="radiogroup" aria-label="Your own colours"><${Picture} on=${cfg.colours === 'mine'} label="Custom" tip="Colours you pick: one, dim to full, or two, blending from the first to the second" onClick=${() => put({ colours: 'mine' })}><${Tiles} look=${looks.mine} tile=${drawn} /><//></div>
        <input type="color" aria-label="Your colour" title="Your colour (with a blend: the quietest days’)" value=${cfg.mine[0]} onInput=${e => colour(0, e.target.value)} />
        <${Tick} value=${cfg.mineTwo} onChange=${on => put({ mineTwo: on, colours: 'mine' })}>Blend into<//><input type="color" aria-label="Your busiest days’ colour" title="The busiest days’ colour" value=${cfg.mine[1]} onInput=${e => colour(1, e.target.value)} /></div>
      ${hard.length > 0 && html`<${Hint}>Your busiest colour is hard to see on ${hard.join(' or ')} page. The heatmap shows it as you picked it.<//>`}
      ${night && html`<div class="row"><span>Busier days</span><${Choice} label="Busier days" value=${cfg.busier} onChange=${busier => put({ busier })} options=${[['lighter', 'Lighter', 'In the dark theme, busier days are lighter, and by Focus, the more focused ones. In the light theme, always darker.'], ['darker', 'Darker', 'Busier days are darker in the dark theme too, as in the light one.']]} /></div>`}<//>
    <${Group} title="Style" off=${!shown}><div class="pics" role="radiogroup" aria-label="Style">
      <${Pick} on=${cfg.tiles === 'scenery' || Boolean(otherTile)} label=${otherTile ? nameOf(otherTile) : 'Scenery'} tip="Your current scenery’s tiles, or another scenery’s, which stay when you change scenery" picture=${html`<${Tiles} look=${look} tile=${otherTile ?? tileOf('scenery')} levels=${[0, 3]} zoom=${2} />`} onPick=${t => put({ tiles: t })}
        options=${[['scenery', 'Current scenery', html`<${Tiles} look=${look} tile=${tileOf('scenery')} levels=${[2]} zoom=${2} />`, cfg.tiles === 'scenery'], ...worn.map(t => [t.key, nameOf(t), html`<${Tiles} look=${look} tile=${t} levels=${[2]} zoom=${2} />`, otherTile === t])]} />
      ${basic.map(t => html`<${Picture} key=${t.key} on=${cfg.tiles === t.key} label=${t.label} tip=${t.tip} onClick=${() => put({ tiles: t.key })}><${Tiles} look=${look} tile=${t} levels=${[0, 3]} zoom=${2} /><//>`)}</div><//>
    <${Group} title="Days"><${Row} label="Week starts on" off=${!shown}><${Choice} label="Week starts on" value=${cfg.weekStart} onChange=${weekStart => put({ weekStart })} options=${[['system', `Auto (${week})`, `Your system’s first day of the week: ${long}`], ['monday', 'Mon', 'Monday'], ['sunday', 'Sun', 'Sunday'], ['saturday', 'Sat', 'Saturday']]} /><//>
      <${Row} label="" off=${!shown}><${Tick} value=${cfg.record} onChange=${record => put({ record })}>Show the study from before your forest’s start date<//><//><//>
    <${Group} title="Streak"><${Row} label="Days a week"><${Choice} label="Days a week" value=${cfg.streakWeek} onChange=${streakWeek => put({ streakWeek, ...(streakWeek === opened.streakWeek && { streakWeekSince: opened.streakWeekSince }) })} options=${[[7, 'Every day'], [6, '6 days a week'], [5, '5 days a week']]} /><${Hint}>A day off keeps your streak but doesn’t add to it. Neither do the rest days in your study plan (Settings).<//><//>
      <${Row} label="Counts from" off=${!free}><${Choice} label="Counts from" value=${free ? cfg.streakFromStart : true} onChange=${streakFromStart => put({ streakFromStart })} options=${[[false, 'Your first study day'], [true, 'The start date']]} /><${Hint}>${free ? 'Your forest’s start date is set on the Goals tab.' : 'Counts from the start date while the study from before it is hidden.'}<//><//><//>`
}

// ---- Layout

const LAYOUTS = [['under', 'Under the list', 'The forest and the heatmap under the goal list'], ['beside', 'Beside it', 'The forest and the heatmap beside the goal list, while the window has room for them'], ['one_beside', 'One beside', 'The first beside the goal list, the other under it'], ['above', 'Above the list', 'The first above the goal list, the other under it'], ['behind', 'Background', 'The forest as the window’s background, and the heatmap under the goal list']]
const PIC = [60, 36]
function plan(key, first, heat) {
  const h = first === 'heatmap'
  if (key === 'beside') return h ? [['list', 3, 3, 28, 13], ['heat', 35, 3, 22, 3], ['forest', 35, 14, 22, 13]] : [['list', 3, 3, 28, 13], ['forest', 35, 3, 22, 13], ['heat', 35, 20, 22, 3]]
  if (key === 'one_beside') return h ? [['list', 3, 3, 28, 13], ['heat', 35, 3, 22, 3], ['forest', 3, 21, 54, 12]] : [['list', 3, 3, 28, 13], ['forest', 35, 3, 22, 13], ['heat', 3, 26, 54, 2]]
  if (key === 'behind') return [['forest', 0, 0, ...PIC], ...(heat === 'beside' ? [['card', 4, 2, 30, 17], ['list', 6, 4, 26, 13], ['card', 37, 2, 20, 10], ['heat', 39, 4, 17, 3]] : [['card', 14, 2, 32, 17], ['list', 16, 4, 28, 13], ['heat', 15, 22, 30, 2]])]
  if (key === 'above') return h ? [['heat', 15, 1, 30, 2], ['list', 16, 8, 28, 13], ['forest', 12, 24, 36, 10]] : [['forest', 12, 1, 36, 8], ['list', 16, 12, 28, 13], ['heat', 15, 28, 30, 2]]
  return h ? [['list', 16, 2, 28, 13], ['heat', 15, 18, 30, 2], ['forest', 12, 25, 36, 10]] : [['list', 16, 2, 28, 13], ['forest', 12, 17, 36, 10], ['heat', 15, 29, 30, 2]]
}
function LayoutPicture({ name, side, first, heat }) {
  const night = document.documentElement.classList.contains('nightMode'), pick = (a, b) => (night ? b : a), shades = pick(['#cfe3b8', '#9ccc6b', '#4f8f3a'], ['#3c5a2f', '#6aa04a', '#a8d67e']), mirror = side === 'left' && (name.includes('beside') || (name === 'behind' && heat === 'beside'))
  const out = [], fill = (x, y, w, h, c) => out.push(html`<rect x=${mirror ? PIC[0] - x - w : x} y=${y} width=${w} height=${h} fill=${c} />`)
  for (const [what, x, y, w, h] of plan(name, first, heat)) {
    if (what === 'list') for (let i = 0; i < 5; i++) { fill(x, y + i * 3, i ? w - 8 : w, 1, pick('#8c8c8c', '#8f8f8f')); if (i) fill(x + w - 5, y + i * 3, 5, 1, pick('#8c8c8c', '#8f8f8f')) }
    else if (what === 'card') fill(x, y, w, h, pick('#e4ece6', '#3a4148'))
    else if (what === 'heat') for (let r = 0; r < h; r++) for (let c = 0, cx = x; cx < x + w - 1; cx += 3, c++) fill(cx, y + r * 3, 2, 2, shades[(c * 7 + r * 5) % 3])
    else {
      const sky = Math.floor(h < PIC[1] ? h * 2 / 5 : h * 7 / 10)
      fill(x, y, w, sky, pick('#a9cdea', '#5f86ad')); fill(x, y + sky, w, h - sky, pick('#7fb05a', '#5f9447'))
      for (let t = x + 2; t < x + w - 2; t += 4) { fill(t, y + sky - 2, 3, 3, pick('#3f7a34', '#3a6e30')); fill(t + 1, y + sky - 3, 1, 1, pick('#3f7a34', '#3a6e30')) }
    }
  }
  return html`<svg width=${PIC[0]} height=${PIC[1]} viewBox=${`0 0 ${PIC.join(' ')}`} shape-rendering="crispEdges" aria-hidden="true">${out}</svg>`
}

function LayoutTab({ cfg, put }) {
  const behind = cfg.layout === 'behind', heat = cfg.behindHeatmap, beside = cfg.layout.includes('beside') || (behind && heat === 'beside'), heatmap = cfg.mainHeatmap || cfg.goalHeatmap, forest = cfg.mainForest || cfg.goalForest !== 'off' || (heatmap && cfg.heatmapWidth === 'forest')
  const firstTip = 'The one that goes beside or above the goal list, and comes first where they stand together. Goal screens follow it too.'
  return html`<${Group} title="Around the goal list"><div class="pics layouts" role="radiogroup" aria-label="Layout" onKeyDown=${arrows}>${LAYOUTS.map(([key, name, tip]) => html`<${Picture} key=${key} on=${cfg.layout === key} label=${name} tip=${tip} onClick=${() => put({ layout: key })}><${LayoutPicture} name=${key} side=${cfg.side} first=${cfg.first} heat=${heat} /><//>`)}</div>
      <div class="row">${behind && html`<span>Heatmap</span><${Choice} label="Heatmap" value=${heat} onChange=${behindHeatmap => put({ behindHeatmap })} options=${[['under', 'Under the list'], ['beside', 'Beside it']]} />`}
        <span class=${beside ? '' : 'off'}>Side</span><${Choice} label="Side" class=${beside ? '' : 'off'} value=${cfg.side} onChange=${side => beside && put({ side })} options=${[['right', 'Right'], ['left', 'Left']]} />
        ${!behind && html`<span title=${firstTip}>First</span><${Choice} label="First" value=${cfg.first} onChange=${first => put({ first })} options=${[['forest', 'Forest', firstTip], ['heatmap', 'Heatmap', firstTip]]} />`}</div>
      ${!behind && html`<${Hint}>Beside the list while the window has room, under it otherwise. Goal screens keep them under it.<//>`}<//>
    <${Group} title="Show on"><${Row} label="Main screen"><div class="row"><${Tick} value=${cfg.mainForest} onChange=${on => put({ mainForest: on })}>Forest<//><${Tick} value=${cfg.mainHeatmap} onChange=${on => put({ mainHeatmap: on })}>Heatmap<//></div><//>
      <${Row} label="Goal screens"><div class="row top"><div class="ticks" role="radiogroup" aria-label="Goal screens">${[['highlight', 'Your forest, that goal’s trees lit up'], ['own', 'A forest of that goal’s own'], ['off', 'No forest']].map(([key, name]) => html`<label key=${key} class="tick"><input type="radio" name="goal-forest" checked=${cfg.goalForest === key} onChange=${() => put({ goalForest: key })} />${name}</label>`)}</div>
        <div class="ticks"><${Tick} value=${cfg.goalHeatmap} onChange=${on => put({ goalHeatmap: on })}>Heatmap<//><${Tick} value=${cfg.finishedGoals} off=${cfg.goalForest === 'off' && !cfg.goalHeatmap} title="Covers the forest and the heatmap." onChange=${on => put({ finishedGoals: on })}>On finished goals too<//></div></div><//><//>
    <${Group} title="Width"><${Row} label="Forest" off=${!forest}><${Whole} value=${cfg.maxWidth} min=${400} max=${2000} step=${50} suffix="px" aria-label="Forest width" onChange=${maxWidth => put({ maxWidth })} /><//>
      <${Row} label="Heatmap" off=${!heatmap}><div class="row"><${Choice} label="Heatmap width" value=${cfg.heatmapWidth} onChange=${heatmapWidth => put({ heatmapWidth })} options=${[['fixed', 'Fixed', '680 px, or less where there is less room'], ['forest', 'Follow the forest', '85% of the forest’s width'], ['full', 'Full width', '85% of the room it has: the row under or over the goal list, or its column beside it']]} />
        <span>Fill it with</span><${Choice} label="Fill it with" value=${cfg.heatmapFill} onChange=${heatmapFill => put({ heatmapFill })} options=${[['more', 'More months', 'Every day the same size: a wider heatmap shows more months'], ['bigger', 'Bigger days', 'Ten months, with bigger days to fill the width']]} /></div>
        <${Hint}>By year and Streak always fit a year to the width.<//><//><//>`
}

// ---- Goals and About

function GoalsTab({ cfg, put, choices, left, setLeft }) {
  const { day, first, goals, trees, earlier } = choices, trees_ = n => (n ? `${number(n)} tree${s(n)}` : 'no trees'), shows = (cfg.mainHeatmap || cfg.goalHeatmap) && cfg.record
  return html`<${Group} title="Goals">${goals.length ? html`<ul class="goal-ticks">${goals.map(g => html`<li key=${g.id}><${Tick} value=${!left.includes(g.id)} onChange=${on => setLeft(on ? left.filter(i => i !== g.id) : [...left, g.id])}><${Icon} name=${g.kind} /><span>${g.title}${g.status !== 'active' && html` <span class="faint small">${g.status}</span>`}</span><//><span class="figure faint">${trees_(g.trees)}</span></li>`)}</ul>` : html`<${Hint}>You have no goals yet. Study without a goal grows trees too.<//>`}
      <p>Your forest: <b>${trees_(trees)}</b>${earlier > 0 && ` (${number(earlier)} earlier one${s(earlier)} left out)`}</p>
      <${Hint}>Unticked goals grow no trees. You can also do this on a goal’s own screen.<//><//>
    <${Group} title="What counts"><div class="row"><${Tick} value=${Boolean(cfg.startOn)} onChange=${on => put({ startOn: on ? `${day.slice(0, 8)}01` : '' })}>Start the forest on<//><input class="date" type="date" aria-label="Start the forest on" max=${day} disabled=${!cfg.startOn} value=${cfg.startOn || `${day.slice(0, 8)}01`} onChange=${e => { if (e.target.value && e.target.value <= day) put({ startOn: e.target.value }) }} /></div>
      <div class="indent"><${Tick} value=${cfg.keepEarlier} off=${!cfg.startOn} onChange=${on => put({ keepEarlier: on })}>Keep the trees from before it<//></div>
      <${Hint}>${!cfg.startOn ? (first ? `Your forest starts on your first day of study, ${dateOf(first, day)}.` : 'Your forest starts on your first day of study.') : cfg.keepEarlier ? `Your trees from before it stay, and the animals they brought. Ponds and Nature count from ${dateOf(cfg.startOn, day)}.` : `Days before ${dateOf(cfg.startOn, day)} grow no trees.${shows ? ' The heatmap still shows them (Heatmap tab).' : ''}`}<//><//>`
}

const out = { target: '_blank', rel: 'noreferrer' }
const About = () => html`<div class="about"><h3>Memory Forest</h3><p>Made by Barak Levy for Anki, and fitted to Cosmo: it grows on the time you study instead of on cards. <a href="https://github.com/baraklevy20/memory-forest" ...${out}>Source</a> · <a href="https://www.patreon.com/BarakLevy" ...${out}>Barak Levy on Patreon</a> · <a href="/forest/LICENSE" ...${out}>MIT licence</a></p></div>
  <${Group} title="How it works"><p>One tree for every day you study. Trees grow as what you learned that day settles into memory, and get a few yellow leaves when some of it slips. A week away leaves a pond, and animals move in as you keep going. The last 60 trees stand in the forest; the oldest make room for new ones.</p>
    <p>The heatmap under it shows every day you studied: hover a day for its numbers, click it for its sessions, right-click it to mark it.</p><//>
  <p class="small faint">Weather from <a href="https://www.met.no/en" ...${out}>MET Norway</a> (CC BY 4.0) · Places © <a href="https://www.openstreetmap.org/copyright" ...${out}>OpenStreetMap contributors</a></p>`

// ---- the window

const TABS = [['scenery', 'Scenery', Scenery], ['forest', 'Forest', ForestTab], ['heatmap', 'Heatmap', HeatmapTab], ['layout', 'Layout', LayoutTab], ['goals', 'Goals', GoalsTab], ['about', 'About', About]]
let lastTab = 'scenery'

function Window({ start, first, close }) {
  const [{ config, choices }, setAll] = useState(start), [tab, setTab] = useState(first ?? lastTab), [page, setPage] = useState(''), waiting = useRef({ patch: {} }).current, opened = start.config
  const leftOut = choices.goals.filter(g => !g.in_forest).map(g => g.id), still = matchMedia('(prefers-reduced-motion: reduce)').matches

  /** Shows here at once, in the forest behind a moment later. */
  function put(patch) {
    setAll(a => ({ ...a, config: { ...a.config, ...patch } }))
    Object.assign(waiting.patch, patch)
    clearTimeout(waiting.timer); waiting.timer = setTimeout(send, 250)
  }
  async function send() {
    clearTimeout(waiting.timer)
    const { patch } = waiting
    waiting.patch = {}
    if (Object.keys(patch).length) await take(api('PATCH', '/forest/config', patch))
  }
  async function take(asked) {
    try { const now = await asked; setAll({ ...now, config: { ...now.config, ...waiting.patch } }) } catch (e) { failed(e); setAll(await api('GET', '/forest/config')) }
    changed()
  }
  /** Which goals grow trees is kept with the goals themselves. */
  async function setLeft(left) {
    try { for (const g of choices.goals) if (left.includes(g.id) === g.in_forest) await api('PATCH', `/goals/${g.id}`, { in_forest: !g.in_forest }) } catch (e) { failed(e) }
    await take(api('GET', '/forest/config'))
  }
  async function done() { await send(); trying.set(false); close() }
  async function cancel() {
    clearTimeout(waiting.timer); waiting.patch = {}
    trying.set(false); close()
    await setLeft(start.choices.goals.filter(g => !g.in_forest).map(g => g.id))
    await take(api('PATCH', '/forest/config', Object.fromEntries(Object.entries(opened).filter(([k]) => !VIEWED.includes(k)))))
  }
  async function restore() {
    const sure = await ask('Put the settings back to their defaults?', { yes: 'Restore defaults', text: html`Resets how things look and behave: the scenery and your city, Nature (to Peaceful), the layout, the heatmap’s colours, style and week start, motion and messages.<br /><br />Keeps what is about your study: what plants a tree, your goals, the start date, your streak’s settings, your marked days and hidden animals.` })
    if (sure) { waiting.patch = {}; setPage(''); await take(api('POST', '/forest/restore')) }
  }

  useEffect(() => { // moved by its title, like a window, to see the forest behind it
    const el = document.querySelector('dialog.forest-settings'), head = el.querySelector('header'), box = el.getBoundingClientRect(), at = [0, 0]
    let from = null
    head.onpointerdown = e => { if (!e.target.closest('button')) { from = [e.clientX - at[0], e.clientY - at[1]]; head.setPointerCapture(e.pointerId) } }
    head.onpointermove = e => { if (!from) return; at[0] = Math.max(60 - box.right, Math.min(innerWidth - 60 - box.left, e.clientX - from[0])); at[1] = Math.max(-box.top, Math.min(innerHeight - 48 - box.top, e.clientY - from[1])); el.style.translate = `${at[0]}px ${at[1]}px` }
    head.onpointerup = head.onpointercancel = () => { from = null }
  }, [])

  const [, , Tab] = TABS.find(t => t[0] === tab), moving = config.animations === 'on' || (config.animations === 'system' && !still)
  return html`<${Dialog} class="forest-settings" title="Memory Forest" onClose=${cancel} foot=${html`<${Button} kind="first" onClick=${restore}>Restore defaults…<//><${Button} onClick=${cancel}>Cancel<//><${Button} kind="main" onClick=${done}>Done<//>`}>
    <div class="tabs" role="tablist">${TABS.map(([key, name]) => html`<button key=${key} type="button" role="tab" aria-selected=${tab === key} onClick=${() => { lastTab = key; setTab(key); setPage('') }}>${name}</button>`)}</div>
    <div class="tab" role="tabpanel"><${Tab} key=${tab} ...${{ cfg: config, put, choices, page, setPage, moving, opened, left: leftOut, setLeft }} /></div><//>`
}

const load = src => new Promise(done => { document.head.append(Object.assign(document.createElement('script'), { src, onload: done, onerror: done })) })

export async function openForestSettings(first) {
  if (trying.get()) return
  trying.set(true)
  try {
    const start = await api('GET', '/forest/config')
    await Promise.all(start.choices.tiles.filter(t => t.script && !window.AnkiForest.heatmapTiles[t.key]).map(t => load(`/forest/heatmap/${t.key}.js`)))
    await show(close => html`<${Window} start=${start} first=${first} close=${close} />`)
  } catch (e) { failed(e) } finally { trying.set(false) }
}
