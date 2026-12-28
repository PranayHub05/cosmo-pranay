// The chapters of a book, as somebody types or pastes them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readChapters } from '../web/app/chapters.js'

test('the page is the one a chapter begins on, and where there is none Cosmo asks', () => {
  const read = text => readChapters(text).map(c => [c.title, c.page_from])
  assert.deepEqual(read('Trees, 105\n105 Trees\n\nTrees ........ 45\nTrees, p. 45\n2-3 Trees, 88'), [['Trees', 105], ['Trees', 105], ['Trees', 45], ['Trees', 45], ['2-3 Trees', 88]])
  assert.deepEqual(read('Trees, 45-60\nTrees 45 – 60\n45-60 Trees\nThreads, 1,024'), [['Trees', 45], ['Trees', 45], ['Trees', 45], ['Threads', 1024]])
  assert.deepEqual(read('Chapter 12\nChapter 12, 345\nChapter 4,120\nUnit 2-45'), [['Chapter 12', null], ['Chapter 12', 345], ['Chapter 4', 120], ['Unit 2', 45]])
  assert.deepEqual(read('Deadlocks 2.3\nDeadlocks 2.3, 45\n2.3 Deadlocks\n3. Deadlocks'), [['Deadlocks 2.3', null], ['Deadlocks 2.3', 45], ['2.3 Deadlocks', null], ['3. Deadlocks', null]])
})
