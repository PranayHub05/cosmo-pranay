// A small sign for each subject, drawn like a constellation: thin lines and a few stars.
import { html } from './lib.js'

/** The short name of a subject -> its lines, and its stars as [x, y], on a square of 32. */
const SIGNS = {
  Maths: ['M23 6H9l9 10-9 10h14', [[23, 6], [9, 6], [18, 16], [9, 26], [23, 26]]], // a sum
  Digital: ['M12 7h4a9 9 0 010 18h-4zM4 12h8M4 20h8M25 16h3', [[4, 12], [4, 20], [28, 16]]], // an AND gate
  COA: ['M10 10h12v12H10zM13 10V5M19 10V5M13 27v-5M19 27v-5M5 13h5M5 19h5M22 13h5M22 19h5', [[16, 16]]], // a chip
  PDS: ['M16 6L9 15 5 25M9 15l4 10M16 6l7 9 4 10', [[16, 6], [9, 15], [23, 15], [5, 25], [13, 25], [27, 25]]], // a binary tree
  Algo: ['M5 8h7M5 16h14M5 24h21', [[12, 8], [19, 16], [26, 24]]], // sorted
  TOC: ['M3 16h6M6.5 13L9.5 16l-3 3M19 6.5a9.5 9.5 0 100 19 9.5 9.5 0 000-19zM19 10.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11z', [[19, 16]]], // the state an automaton accepts in
  Compiler: ['M12 5.5c-3.2 0-4 1.4-4 4v3c0 2.2-1 3.5-3 3.5 2 0 3 1.3 3 3.5v3c0 2.6.8 4 4 4M20 5.5c3.2 0 4 1.4 4 4v3c0 2.2 1 3.5 3 3.5-2 0-3 1.3-3 3.5v3c0 2.6-.8 4-4 4', [[16, 16]]], // a block of code
  OS: ['M7 7h18a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V9a2 2 0 012-2zM10 12.5l4 3.5-4 3.5', [[20, 19.5]]], // a terminal
  DBMS: ['M6 8.5c0-4.3 20-4.3 20 0s-20 4.3-20 0v15c0 4.3 20 4.3 20 0v-15M6 16c0 4.3 20 4.3 20 0', [[16, 19.2]]], // a database
  Networks: ['M16 16L6 8M16 16l10-9M16 16l11 7M16 16l-3 11M16 16L4 20', [[16, 16, 3], [6, 8], [26, 7], [27, 23], [13, 27], [4, 20]]], // a hub
  Aptitude: ['M16 4.5l5 8.5H11zM9 18a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM19 18h8.5v8.5H19z', [[9, 22.5]]], // which shape comes next?
}
/** For a subject of your own. */
const OWN = ['M6 23l9-14 11 9', [[6, 23], [15, 9], [26, 18]]]

/** Each subject has a hue of its own. They lie evenly around the colour wheel, and those that stand below each other in a list lie far apart. */
const hueOf = subject => { const n = Object.keys(SIGNS).indexOf(subject.short); return (265 + 131 * (n >= 0 ? n : subject.subject_id ?? subject.id ?? 0)) % 360 }

export function Sign({ subject, size = 32 }) {
  const [lines, stars] = Object.hasOwn(SIGNS, subject.short) ? SIGNS[subject.short] : OWN
  return html`<svg class="sign" style=${`--hue:${hueOf(subject)}`} width=${size} height=${size} viewBox="0 0 32 32" aria-hidden="true"><path d=${lines} />${stars.map(([x, y, r = 2.2]) => html`<circle cx=${x} cy=${y} r=${r} />`)}</svg>`
}
