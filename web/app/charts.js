// Small charts drawn as SVG. Every one answers to the pointer and the arrow keys, and has its numbers in a table.
import { classes, html, number, percent, useEffect, useRef, useState } from './lib.js'
import { Button } from './ui.js'

const TOP = 14, FOOT = 24
function useWidth() {
  const ref = useRef(), [w, set] = useState(0)
  useEffect(() => { const see = new ResizeObserver(([e]) => set(Math.floor(e.contentRect.width))); see.observe(ref.current); return () => see.disconnect() }, [])
  return [ref, w]
}

/** Round steps up to the largest value: 1, 2, 2.5 or 5 times a power of ten. */
export function scale(most, steps = 3) {
  const raw = (most || 1) / steps, ten = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * ten).find(x => x >= raw - 1e-9), n = Math.ceil((most || 1) / step - 1e-9)
  return Array.from({ length: n + 1 }, (_, i) => i * step)
}

/** A reference line with its name in the margin, where no mark can cover it. */
const Mark = ({ left, right, y, name }) => html`<line class="ref" x1=${left} x2=${right} y1=${y} y2=${y} /><text class="ref-name" y=${y + 4 - (name.length - 1) * 7}>${name.map((t, i) => html`<tspan x=${right + 6} dy=${i ? 14 : 0}>${t}</tspan>`)}</text>`
const margin = line => (line ? 12 + Math.max(...line.name.map(t => t.length)) * 7.4 : 0)

/** Numbers with their names, in a row. */
export const Figures = ({ list }) => html`<dl class="figures">${list.map(([name, value]) => html`<div key=${name}><dt>${name}</dt><dd>${value}</dd></div>`)}</dl>`

/** A heading, what is measured, the figures, the picture, and all of its numbers as a table on request. */
export function Chart({ title, note, figures, head, rows, children, legend, class: name }) {
  const [table, setTable] = useState(false)
  return html`<figure class=${classes('card chart', name)}><figcaption><div><h3>${title}</h3>${note && html`<p class="small faint">${note}</p>`}</div><${Button} kind="quiet" onClick=${() => setTable(!table)}>${table ? 'Chart' : 'Table'}<//></figcaption>
    ${figures && html`<${Figures} list=${figures} />`}
    ${legend && !table && html`<ul class="legend">${legend.map(([key, name]) => html`<li key=${key}><i class=${key}></i>${name}</li>`)}</ul>`}
    ${table ? html`<div class="scroll tall"><table class="table"><thead><tr>${head.map((h, i) => html`<th class=${i ? 'right' : ''}>${h}</th>`)}</tr></thead><tbody>${rows.map((r, i) => html`<tr key=${i}>${r.map((c, j) => html`<td class=${j ? 'right' : ''}>${c}</td>`)}</tr>`)}</tbody></table></div>` : children}</figure>`
}

const Tip = ({ x, y, width, lines }) => html`<div class="tip" role="status" style=${`left:${Math.max(70, Math.min(width - 70, x))}px;top:${y}px`}>${lines.map(([value, name, key]) => html`<div><b>${value}</b>${name && html`<span>${key && html`<i class=${key}></i>`}${name}</span>`}</div>`)}</div>`

/** A mouse points by hovering, a finger by a tap: what it pointed at stays until it taps elsewhere. */
const pointed = f => ({ onPointerMove: f, onPointerDown: f }), left0 = set => e => { if (e.pointerType !== 'touch') set(null) }

/** Moves along the marks with the arrow keys, as the pointer does by hovering. */
const keys = (n, at, set) => ({ tabindex: 0, onFocus: () => at == null && set(n - 1), onBlur: () => set(null), onKeyDown: e => {
  const to = { ArrowLeft: (at ?? n) - 1, ArrowRight: (at ?? -1) + 1, Home: 0, End: n - 1 }[e.key]
  if (to != null) { e.preventDefault(); set(Math.max(0, Math.min(n - 1, to))) } else if (e.key === 'Escape') set(null)
} })

/**
 * What charts over steps share: the scale, a name under some of the steps, and what is said about the one pointed at.
 * data: [{ tick, lines }] and whatever `children` draws. `line` is a reference across, { value, name: [a line of text, or two] };
 * `mark` one from top to bottom, { at: in steps from the left, name }; `most` is the least the scale goes up to. For groups of
 * numbers `edges` are written between the steps instead: where each begins, and where the last one ends.
 */
function Steps({ data, most, format, line, mark, edges, height = 200, label, children }) {
  const [ref, w] = useWidth(), [at, set] = useState(null), ticks = scale(most), high = ticks.at(-1), left = 12 + Math.max(...ticks.map(t => format(t).length)) * 7.4, right = w - margin(line) - 2, slot = Math.max(0, right - left) / data.length, y = v => TOP + (1 - v / high) * (height - TOP - FOOT), mid = i => left + slot * (i + 0.5)
  let shown = -Infinity
  return html`<div class="plot" ref=${ref} style=${`height:${height}px`} onPointerLeave=${left0(set)}>${w > 0 && html`
    <svg width=${w} height=${height} role="img" aria-label=${label} ...${keys(data.length, at, set)} ...${pointed(e => { const i = Math.floor((e.offsetX - left) / slot); set(i >= 0 && i < data.length ? i : null) })}>
      ${at != null && data[at] && html`<rect class="pointed" x=${left + slot * at} width=${slot} y=${TOP} height=${height - TOP - FOOT} />`}
      ${ticks.map(t => html`<line class=${t ? 'grid' : 'base'} x1=${left} x2=${right} y1=${y(t)} y2=${y(t)} /><text class="y" x=${left - 8} y=${y(t) + 4}>${format(t)}</text>`)}
      ${children({ mid, slot, y })}
      ${data.map((d, i) => { if (!d.tick || mid(i) - shown < d.tick.length * 7 + 10) return null; shown = mid(i); return html`<text key=${`t${i}`} class="x" x=${mid(i)} y=${height - 6}>${d.tick}</text>` })}
      ${edges?.map((t, i) => t && html`<text key=${`e${i}`} class="x" x=${Math.min(left + slot * i, w - t.length * 4.4)} y=${height - 6}>${t}</text>`)}
      ${line && html`<${Mark} left=${left} right=${right} y=${y(line.value)} name=${line.name} />`}
      ${mark && html`<line class="ref" x1=${left + slot * mark.at} x2=${left + slot * mark.at} y1=${TOP} y2=${height - FOOT} /><text class="ref-name" x=${left + slot * mark.at + 5} y=${TOP - 3}>${mark.name}</text>`}
    </svg>${at != null && data[at] && html`<${Tip} x=${mid(at)} y=${TOP + 10} width=${w} lines=${data[at].lines} />`}`}</div>`
}

/** Columns, made of parts that stand on each other. data: [{ parts: [[key, value]], tick, lines }], the lowest part first. */
export const Columns = ({ data, least = 1, most, ...rest }) => html`<${Steps} data=${data} most=${most ?? Math.max(least, ...data.map(d => d.parts.reduce((n, p) => n + p[1], 0)))} ...${rest}>${({ mid, slot, y }) => {
  const bar = Math.max(1, Math.min(30, slot - Math.max(1, Math.min(4, slot * 0.2))))
  return data.map((d, i) => { let sum = 0; return d.parts.map(([key, value]) => { if (!value) return null; const from = y(sum), to = y(sum += value); return html`<rect key=${`${i}${key}`} class=${`part ${key}`} x=${mid(i) - bar / 2} width=${bar} y=${to} height=${Math.max(1, from - to)} />` }) })
}}<//>`

/**
 * A line over steps, with the range its values lie in. data: [{ value, low, high, tick, lines }]. Where a step has no value the
 * line breaks off: nothing was measured there.
 */
export const Over = ({ data, most = 1, ...rest }) => html`<${Steps} data=${data} most=${most} ...${rest}>${({ mid, y }) => {
  const runs = [], at = (i, v) => `${mid(i).toFixed(1)} ${y(v).toFixed(1)}`
  data.forEach((d, i) => { if (d.value == null) return; if (i && data[i - 1].value != null) runs.at(-1).push(i); else runs.push([i]) })
  return runs.map(run => html`${data[run[0]].low != null && (run.length > 1 ? html`<path class="spread" d=${`M${run.map(i => at(i, data[i].high)).join('L')}L${run.toReversed().map(i => at(i, data[i].low)).join('L')}Z`} />` : html`<path class="whisker" d=${`M${at(run[0], data[run[0]].low)}L${at(run[0], data[run[0]].high)}`} />`)}
    <path class="line" d=${`M${run.map(i => at(i, data[i].value)).join('L')}`} />${run.map(i => html`<circle class="point" cx=${mid(i)} cy=${y(data[i].value)} r="2.5" />`)}`)
}}<//>`

/** A share between 0 and 100%, with the range the real one lies in. */
export const Range = ({ share, low, high }) => html`<span class="range">${share != null && html`<i style=${`left:${low * 100}%;width:${(high - low) * 100}%`}></i><b style=${`left:${share * 100}%`}></b>`}</span>`
export const between = ({ low, high }) => (low == null ? '–' : `${number(low * 100)}–${percent(high)}`)

/** Shares one below the other, in groups. groups: [{ name, rows: [{ name, n, share, low, high }] }]. */
export const Dots = ({ groups }) => html`<div class="dots">${groups.map(g => html`<ul key=${g.name}><li class="dots-head"><b>${g.name}</b><span class="dots-scale"><i>0%</i><i>50%</i><i>100%</i></span></li>${g.rows.map(r => html`<li key=${r.name}><span>${r.name}</span><${Range} ...${r} /><b>${percent(r.share)}</b><small>${between(r)}</small><small>${number(r.n)}</small></li>`)}</ul>`)}</div>`

/**
 * Lines over x. series: [{ key, name, points: [[x, y]] }], y from `low` to 1. `dots` mark moments: [x, y, lines].
 * `now` draws a line at that x; `after` dashes what lies beyond it, since it is a forecast.
 */
export function Lines({ series, low = 0, height = 200, xTicks, format, tip, dots = [], line, now, label }) {
  const [ref, w] = useWidth(), [at, set] = useState(null), left = 44, right = Math.max(12, margin(line)), xs = series.flatMap(l => l.points.map(p => p[0])), a = Math.min(...xs), b = Math.max(...xs)
  const x = v => left + (v - a) / (b - a || 1) * (w - left - right), y = v => TOP + (1 - (v - low) / (1 - low)) * (height - TOP - FOOT), ticks = [low, (1 + low) / 2, 1], stops = [...new Set(xs)].sort((p, q) => p - q)
  const path = points => points.map(([px, py], i) => `${i ? 'L' : 'M'}${x(px).toFixed(1)} ${y(Math.max(low, py)).toFixed(1)}`).join('')
  let shown = -Infinity // a name that would run into the one before is left out
  const nearest = px => stops.reduce((m, v, i) => (Math.abs(x(v) - px) < Math.abs(x(stops[m]) - px) ? i : m), 0), here = at == null ? null : stops[at]
  const valueAt = (points, v) => { const i = points.findLastIndex(p => p[0] <= v); if (i < 0) return null; const [x0, y0] = points[i], [x1, y1] = points[i + 1] ?? points[i]; return x1 > x0 ? y0 + (y1 - y0) * (v - x0) / (x1 - x0) : y0 }
  return html`<div class="plot" ref=${ref} style=${`height:${height}px`} onPointerLeave=${left0(set)}>${w > 0 && html`
    <svg width=${w} height=${height} role="img" aria-label=${label} ...${keys(stops.length, at, set)} ...${pointed(e => set(nearest(e.offsetX)))}>
      ${ticks.map(t => html`<line class=${t === low ? 'base' : 'grid'} x1=${left} x2=${w - right} y1=${y(t)} y2=${y(t)} /><text class="y" x=${left - 8} y=${y(t) + 4}>${format(t)}</text>`)}
      ${xTicks.filter(([v]) => v >= a && v <= b).map(([v, t]) => { const to = Math.min(w - right - t.length * 3, Math.max(left + t.length * 3, x(v))); if (to - t.length * 3.5 < shown) return null; shown = to + t.length * 3.5 + 6; return html`<text class="x" x=${to} y=${height - 6}>${t}</text>` })}
      ${line && html`<${Mark} left=${left} right=${w - right} y=${y(line.value)} name=${line.name} />`}
      ${now != null && html`<line class="now-line" x1=${x(now)} x2=${x(now)} y1=${TOP} y2=${height - FOOT} />`}
      ${series.map(l => (now == null ? html`<path class=${`line ${l.key}`} d=${path(l.points)} />` : html`<path class=${`line ${l.key}`} d=${path([...l.points.filter(p => p[0] <= now), [now, valueAt(l.points, now)]])} /><path class=${`line ${l.key} ahead`} d=${path([[now, valueAt(l.points, now)], ...l.points.filter(p => p[0] > now)])} />`))}
      ${dots.map(([dx, dy]) => html`<circle class="dot" cx=${x(dx)} cy=${y(Math.max(low, dy))} r="4.5" />`)}
      ${here != null && html`<line class="cross" x1=${x(here)} x2=${x(here)} y1=${TOP} y2=${height - FOOT} />`}
    </svg>${here != null && html`<${Tip} x=${x(here)} y=${TOP + 10} width=${w} lines=${[...tip(here), ...series.map(l => [valueAt(l.points, here), l.name, l.key]).filter(l => l[0] != null).map(([v, n, k]) => [format(v), series.length > 1 ? n : '', series.length > 1 ? k : null])]} />`}`}</div>`
}
