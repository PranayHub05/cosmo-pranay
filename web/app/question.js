// A question as it was printed, and what there is to answer: the same in Practice, in a test, and when you look back at it.
import { classes, html } from './lib.js'
import { Icon } from './ui.js'

/** The line above a question: the way out of solving at its left, then where the question is. */
export const Above = ({ to, back, children }) => html`<div class="above"><a class="btn quiet" href=${to}><${Icon} name="left" /><span>${back}</span></a>${children}</div>`

export const LEVEL = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }
/** "GATE CSE 2021 Set 1, Q 52" */
export const nameOf = q => `${q.exam} ${q.year}${q.paper ? ` ${q.paper}` : ''}${q.number ? `, Q ${q.number}` : ''}`

/** The pictures have 2.5 pixels to a point of print. So wide, the book's small print is as large as the rest of the page. */
const SCALE = 0.68
const Printed = ({ id, part, size, alt = '' }) => html`<img class=${classes('printed', part.length > 1 || part === 'q' ? 'stem' : '')} src=${`/pyq/${id}-${part}.png`} width=${Math.round(size.width * SCALE)} height=${Math.round(size.height * SCALE)} alt=${alt} draggable=${false} />`

const SPOKEN = { one: '', many: 'one or more are right', number: 'type a number', truth: 'true or false', written: 'mark it yourself' }
/** What there is to choose from when it isn't printed. */
const CHOICES = { truth: ['True', 'False'], written: ['Solved', 'Failed'] }
export const lettersOf = q => CHOICES[q.type] ?? [...q.options]
/** The answer in words: "B", "A, C", "4 to 5". */
export const reveal = (type, answer) => (type === 'number' ? answer.split(';').map(r => { const [a, b = a] = r.split(':'); return Number(a) === Number(b) ? a : `${a} to ${b}` }).join(' or ') : answer.split(';').join(', '))
/** " · 2 marks · one or more are right" */
export const kindOf = q => [q.marks && `${q.marks} mark${q.marks === 1 ? '' : 's'}`, SPOKEN[q.type]].filter(Boolean).map(x => ` · ${x}`).join('')

/** What your answer is once you choose a letter. Of several you may take one back, and in a test the only one too: `free` says so. */
export const choosing = (q, said, l, free = false) => { const chosen = said ? said.split(';') : []; return q.type === 'many' ? (chosen.includes(l) ? chosen.filter(x => x !== l) : [...chosen, l]).sort().join(';') : free && said === l ? '' : l }
/** The letter a key stands for: a to e, or 1 to 5. */
export function letterOf(q, key) { const at = 'abcde'.indexOf(key.toLowerCase()), n = at >= 0 ? at : Number(key) - 1; return key === ' ' ? undefined : lettersOf(q)[n] }

/** The number that was typed, with a comma or a point, as server/practice.mjs reads it. */
export const numberOf = said => { const s = said.trim(); return s ? Number(/^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s) ? s.replaceAll(',', '') : s.replace(',', '.')) : NaN }

/** The question and what there is to answer. Once it is known what is right, `rights` as { correct, letters }, that is shown beside what you said, and nothing can be changed. */
export function Body({ q, said, say, rights = null, enter, field }) {
  const { type, pictures } = q, chosen = said ? said.split(';') : [], mark = l => classes('option', chosen.includes(l) && 'on', rights && (rights.letters.includes(l) ? 'right' : chosen.includes(l) && 'wrong')), shown = rights && (rights.correct ? 'right' : said && 'wrong')
  return html`${pictures.whole ? html`<${Printed} id=${q.id} part="whole" size=${pictures.whole} alt=${q.words} />` : html`<${Printed} id=${q.id} part="q" size=${pictures.q} alt=${q.words} />`}
    ${type === 'number' ? html`<form class="row" onSubmit=${e => { e.preventDefault(); enter?.() }}><input ref=${field} class=${classes('number', shown)} inputmode="decimal" autocomplete="off" aria-label="Your answer" placeholder=${rights ? 'Not answered' : 'Your answer'} value=${said} readonly=${Boolean(rights)} onInput=${e => { e.target.value = e.target.value.replace(/[^\d.,-]/g, ''); say(e.target.value) }} /></form>`
      : html`<div class=${classes('options', (pictures.whole || CHOICES[type]) && 'short')} role="group" aria-label="Options">${lettersOf(q).map(l => html`<button key=${l} type="button" class=${mark(l)} aria-pressed=${chosen.includes(l)} disabled=${Boolean(rights)} onClick=${() => say(l)}><span class="letter">${l}</span>${pictures[l] && html`<${Printed} id=${q.id} part=${l} size=${pictures[l]} alt="" />`}</button>`)}</div>`}`
}
