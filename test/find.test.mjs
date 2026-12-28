import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from '../server/db.mjs'
import { createStore } from '../server/store.mjs'
import { alsoCalled } from '../server/terms.mjs'
import { find, fit } from '../web/app/find.js'

const subjects = createStore(openDb(':memory:')).subjects(), topics = subjects.flatMap(s => s.topics.map(t => ({ ...t, subject: s.name, short: s.short })))
const first = typed => find(topics, typed, t => ({ name: t.title, terms: t.terms, more: `${t.subject} ${t.short} ${t.section}` }))[0]?.title

/** What an aspirant would type, and the topic that should come first. */
const TYPED = {
  "banker's": 'Deadlock', bankers: 'Deadlock', semaphore: 'Concurrency and synchronization', tlb: 'Virtual memory', 'page fault': 'Virtual memory', lru: 'Virtual memory', sjf: 'CPU scheduling', 'round robin': 'CPU scheduling', sched: 'CPU scheduling',
  bcnf: 'Normal forms', '3nf': 'Normal forms', 'b+ tree': 'Indexing: B and B+ trees', 'b tree': 'Indexing: B and B+ trees', acid: 'Transactions', serializability: 'Transactions', 'two phase locking': 'Concurrency control', 'er diagram': 'ER model', sql: 'SQL',
  dijkstra: 'Shortest paths', "Kruskal's": 'Minimum spanning trees', mst: 'Minimum spanning trees', 'master theorem': 'Asymptotic worst case time and space complexity', 'quick sort': 'Sorting', heap: 'Binary heaps', avl: 'Binary search trees', lcs: 'Dynamic programming', bfs: 'Graph traversals',
  subnetting: 'CIDR notation', 'subnet mask': 'CIDR notation', 'csma/cd': 'Medium access control', 'go back n': 'TCP flow control', 'sliding window': 'TCP flow control', aloha: 'Medium access control', crc: 'Error detection', 'hamming code': 'Error detection', nat: 'Network address translation', dns: 'DNS and HTTP', 'congestion window': 'TCP congestion control',
  'LL(1)': 'Parsing', 'lr parser': 'Parsing', 'first and follow': 'Parsing', dfa: 'Regular expressions and finite automata', pda: 'Context-free grammars and push-down automata', 'halting problem': 'Undecidability', decidability: 'Undecidability',
  'k-map': 'Minimization: algebraic, Karnaugh map, tabular method', kmap: 'Minimization: algebraic, Karnaugh map, tabular method', 'flip-flops': 'Sequential circuits', multiplexers: 'Combinational circuits', 'IEEE 754': 'Number representation and arithmetic: floating point',
  'data hazard': 'Pipeline hazards', pipelining: 'Instruction pipelining', 'set associative': 'Cache memory mapping', 'cache coa': 'Cache memory mapping', bayes: 'Conditional probability and Bayes theorem', eigenvalue: 'Eigenvalues and eigenvectors', lattice: 'Partial orders and lattices', syllogism: 'Logic: deduction and induction',
}

test('the search bars find a topic by what you would type', () => {
  assert.deepEqual(topics.filter(t => !alsoCalled(t.title)).map(t => t.title), [], 'each topic has other words')
  assert.deepEqual(Object.fromEntries(Object.keys(TYPED).map(q => [q, first(q)])), TYPED)
  assert.equal(first('quantum'), undefined)
  assert.equal(first('  '), undefined)
})

test('of two that fit as well, the one in the subject at hand comes first', () => {
  const inside = subject => find(topics, 'concurrency', t => ({ name: t.title, terms: t.terms, near: t.subject === subject }))[0].title
  assert.deepEqual([inside('Databases'), inside('Operating System')], ['Concurrency control', 'Concurrency and synchronization'])
})

test('goals are found by name, author and what comes next, in any script', () => {
  const as = { name: 'Computer Networks: ऑपरेटिंग सिस्टम', more: 'Kurose Switches and bridges' }
  assert.ok(fit('networks', as) > fit('kurose', as) && fit('kurose', as) > 0 && fit('सिस्टम', as) > 0 && fit('switch net', as) > 0)
  assert.equal(fit('puter', as), 0, 'not in the middle of a word')
})
