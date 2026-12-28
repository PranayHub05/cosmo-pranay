// The GATE 2027 syllabus, from the organising institute's own PDFs (read 2026-12-27):
//   https://gate2027.iitm.ac.in/static/doc/GATE2027_Syllabus/CS_GATE2027_Syllabus.pdf
//   https://gate2027.iitm.ac.in/static/doc/GATE2027_Syllabus/GA_GATE2027_Syllabus.pdf
// Each line of the syllabus is split into topics small enough to revise in one sitting.
// Marks are stated only for whole parts of the paper (question_paper_pattern): aptitude 15, maths 13,
// everything else 72 together, so no other subject carries a number of its own.

export const EXAM = {
  name: 'GATE 2028 CS',
  day: '2028-02-06', // not announced yet: the same first weekend of February as in 2027
  source: 'https://gate2027.iitm.ac.in/examination_schedule',
}

export const SYLLABUS = [
  ['Engineering Mathematics', 'Maths', 13, {
    'Discrete Mathematics': ['Propositional logic', 'First order logic', 'Sets, relations and functions', 'Partial orders and lattices',
      'Monoids and groups', 'Graphs: connectivity', 'Graphs: matching and colouring', 'Counting', 'Recurrence relations', 'Generating functions'],
    'Linear Algebra': ['Matrices and determinants', 'Systems of linear equations', 'Eigenvalues and eigenvectors', 'LU decomposition'],
    'Calculus': ['Limits, continuity and differentiability', 'Maxima and minima', 'Mean value theorem', 'Integration'],
    'Probability and Statistics': ['Random variables', 'Uniform, normal and exponential distributions', 'Poisson and binomial distributions',
      'Mean, median, mode and standard deviation', 'Conditional probability and Bayes theorem'],
  }],
  ['Digital Logic', 'Digital', null, {
    '': ['Boolean algebra', 'Minimization: algebraic, Karnaugh map, tabular method', 'Combinational circuits', 'Sequential circuits',
      'Number representation and arithmetic: fixed point', 'Number representation and arithmetic: floating point'],
  }],
  ['Computer Organization and Architecture', 'COA', null, {
    '': ['Instruction set and addressing modes', 'Design of the ALU', 'Control unit: hardwired and microprogrammed', 'Memory interfacing and hierarchy performance',
      'Cache memory mapping', 'I/O interface: interrupts and DMA', 'Instruction pipelining', 'Pipeline hazards'],
  }],
  ['Programming and Data Structures', 'PDS', null, {
    '': ['Programming in C', 'Recursion', 'Arrays', 'Stacks and queues', 'Linked lists', 'Trees', 'Binary search trees', 'Binary heaps', 'Graphs'],
  }],
  ['Algorithms', 'Algo', null, {
    '': ['Searching', 'Sorting', 'Hashing', 'Asymptotic worst case time and space complexity', 'Greedy algorithms', 'Dynamic programming',
      'Divide and conquer', 'Graph traversals', 'Minimum spanning trees', 'Shortest paths'],
  }],
  ['Theory of Computation', 'TOC', null, {
    '': ['Regular expressions and finite automata', 'Context-free grammars and push-down automata', 'Regular and context-free languages',
      'Pumping lemma', 'Turing machines', 'Undecidability'],
  }],
  ['Compiler Design', 'Compiler', null, {
    '': ['Lexical analysis', 'Parsing', 'Syntax-directed translation', 'Runtime environments', 'Intermediate code generation', 'Local optimisation',
      'Data flow analysis: constant propagation', 'Data flow analysis: liveness', 'Common subexpression elimination'],
  }],
  ['Operating System', 'OS', null, {
    '': ['System calls', 'Processes and threads', 'Inter-process communication', 'Concurrency and synchronization', 'Deadlock', 'CPU scheduling',
      'I/O scheduling', 'Memory management', 'Virtual memory', 'File systems'],
  }],
  ['Databases', 'DBMS', null, {
    '': ['ER model', 'Relational algebra', 'Tuple calculus', 'SQL', 'Integrity constraints', 'Normal forms', 'File organization',
      'Indexing: B and B+ trees', 'Transactions', 'Concurrency control'],
  }],
  ['Computer Networks', 'Networks', null, {
    '': ['Principles of layering', 'Circuit, packet and virtual circuit switching', 'Performance metrics', 'Error detection', 'Medium access control', 'Ethernet',
      'Distance vector and link state routing', 'IPv4 fragmentation', 'CIDR notation', 'Network address translation', 'TCP flow control',
      'TCP congestion control', 'Socket API', 'DNS and HTTP'],
  }],
  ['General Aptitude', 'Aptitude', 15, {
    'Verbal': ['English grammar', 'Vocabulary: words, idioms and phrases', 'Reading comprehension', 'Narrative sequencing'],
    'Quantitative': ['Data interpretation', 'Ratios, percentages, powers, exponents and logarithms', 'Permutations, combinations and series',
      'Mensuration and geometry', 'Elementary statistics and probability'],
    'Analytical': ['Logic: deduction and induction', 'Analogy', 'Numerical relations and reasoning'],
    'Spatial': ['Transformation of shapes', 'Paper folding, cutting and patterns'],
  }],
]

export function seedSyllabus(db, now = Date.now()) {
  const subject = db.prepare('insert into subjects(name, short, marks, position, created_at) values (?, ?, ?, ?, ?)')
  const topic = db.prepare('insert into topics(subject_id, section, name, position, created_at) values (?, ?, ?, ?, ?)')
  SYLLABUS.forEach(([name, short, marks, sections], i) => {
    const { lastInsertRowid } = subject.run(name, short, marks, i, now)
    let at = 0
    for (const [section, names] of Object.entries(sections)) for (const n of names) topic.run(lastInsertRowid, section, n, at++, now)
  })
}
