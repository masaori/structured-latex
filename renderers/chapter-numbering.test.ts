import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  DEFAULT_CHAPTER_NUMBERING,
  chapterNumberAt,
  latexChapterCounterSetup,
  type ChapterNumbering,
} from './chapter-numbering.ts'

const fromZero: ChapterNumbering = { firstChapterNumber: 0 }

test('chapter numbers: by default the first chapter is 1', () => {
  assert.deepEqual([0, 1, 2].map((index) => chapterNumberAt(DEFAULT_CHAPTER_NUMBERING, index)), [1, 2, 3])
})

test('chapter numbers: starting at 0 makes the first chapter 0', () => {
  assert.deepEqual([0, 1, 2].map((index) => chapterNumberAt(fromZero, index)), [0, 1, 2])
})

test('chapter numbers: the LaTeX counter starts one below the starting number', () => {
  assert.equal(latexChapterCounterSetup(fromZero, 'section'), '\\setcounter{section}{-1}')
  assert.equal(latexChapterCounterSetup(DEFAULT_CHAPTER_NUMBERING, 'chapter'), '\\setcounter{chapter}{0}')
})
