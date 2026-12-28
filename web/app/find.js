// Finds a topic, a book or a playlist by what you would type: "tlb", "Kruskal's", "b+ tree", "memory coa".

/** Lower case, words only, and no 's: "Kruskal's" is "kruskal", "CSMA/CD" is "csma cd". */
const plain = text => String(text ?? '').toLowerCase().replace(/['’]s(?!\p{L})/gu, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
/** `phrase` stands in `text` from the start of a word on. */
const within = (text, phrase) => ` ${text}`.includes(` ${phrase}`)
/** One begins the other: "sched" and "scheduling", or "subnetting" and the vocabulary's "subnet". */
const alike = (typed, word) => word.startsWith(typed) || (word.length > 3 && typed.startsWith(word))

/** How well something fits what was typed, 0 for not at all. `terms` are the phrases it goes by, with commas between; `more` are words that only narrow it down. */
export function fit(typed, { name, terms, more }) {
  const q = plain(typed), n = plain(name), phrases = String(terms ?? '').split(',').map(plain).filter(Boolean)
  const every = text => q.split(' ').every(w => text.split(' ').some(x => alike(w, x)))
  if (!q) return 0
  if (n.startsWith(q)) return 8
  if (within(n, q)) return 7
  if (phrases.includes(q)) return 6
  if (every(n)) return 5
  if (phrases.some(p => within(p, q) || (p.length > 3 && q.startsWith(p)))) return 4
  if (every([n, ...phrases, plain(more)].join(' '))) return 3
  // "hamming code" when only "hamming" is known: the longest phrase it holds counts.
  return Math.max(0, ...phrases.filter(p => (p.length > 3 ? within(q, p) : ` ${q} `.includes(` ${p} `))).map(p => 1 + Math.min(p.length, 99) / 100))
}

/** Those that fit, the best first. `as` gives the name, the terms and the rest of each, and whether it is `near`: that decides between two that fit as well. */
export function find(list, typed, as) {
  return list.map(x => ({ x, to: as(x) })).map(({ x, to }) => ({ x, fit: fit(typed, to), near: Number(to.near ?? false), length: to.name.length })).filter(r => r.fit > 0).sort((a, b) => b.fit - a.fit || b.near - a.near || a.length - b.length).map(r => r.x)
}
