// The chapters of a book as they are typed or pasted: a line for each, with the page it starts on.

/** A number after one of these is the chapter's own. */
const NUMBERED = /\b(chapters?|ch|units?|parts?|sections?|sec|lectures?|lec|modules?|appendix|volumes?|vol|weeks?)\.?\s*$/i
const LEADERS = /[\s,;:.…–—-]+$/, PAGE_WORD = /[\s,;:.…–—(-]+(pp?|pages?|pg)\.?$/i
const titleOf = text => text.replace(LEADERS, '').replace(PAGE_WORD, '').replace(LEADERS, '').trim()

/** "Trees, 105", "Trees, 105-130", "Trees ..... 1,024" or "105 Trees". Where no page can be made out it is null: better to ask than to guess. */
export function readChapter(line) {
  const text = line.trim(); if (!text) return null
  const unknown = { title: text, page_from: null }
  const range = /^(.*?)(\d{1,5})\s*(?:-|–|—|to)\s*(\d{1,5})$/i.exec(text)
  if (range && !/[\d.]$/.test(range[1]) && !NUMBERED.test(range[1]) && Number(range[2]) <= Number(range[3]) && titleOf(range[1])) return { title: titleOf(range[1]), page_from: Number(range[2]) }
  const many = /^(.*?[^\d,.])(\d{1,2},\d{3})$/.exec(text)
  if (many && !NUMBERED.test(many[1]) && titleOf(many[1])) return { title: titleOf(many[1]), page_from: Number(many[2].replace(',', '')) }
  const last = /^(.*?)(\d{1,5})$/.exec(text)
  if (last && titleOf(last[1])) return /\d\.$|\d$|\w$/.test(last[1]) || NUMBERED.test(last[1]) ? unknown : { title: titleOf(last[1]), page_from: Number(last[2]) }
  const first = /^(\d{1,5})(?:\s*[-–—]\s*\d{1,5})?[\s,;:–—-]+(\D.*)$/.exec(text)
  return first ? { title: first[2].trim(), page_from: Number(first[1]) } : unknown
}
export const readChapters = text => text.split('\n').map(readChapter).filter(Boolean)
