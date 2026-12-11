/**
 * Declaration and conversion that make the starting chapter number the same in the HTML and LaTeX renderers.
 *
 * Each paper's renderer counts chapters itself. Receiving the starting value from this single declaration
 * keeps "section 0" in HTML and "chapter 0" in the PDF from disagreeing.
 */

import type { HeadingStartNumber } from '../domain-model/resolved/numbering.ts'

export type ChapterNumbering = {
  /** Number of the first chapter in the document. If 0, numbering starts at chapter 0. */
  readonly firstChapterNumber: HeadingStartNumber
}

export const DEFAULT_CHAPTER_NUMBERING: ChapterNumbering = { firstChapterNumber: 1 }

/** Number of the chapter that appears at position `index` (0-based) in the document. */
export const chapterNumberAt = (numbering: ChapterNumbering, index: number): number =>
  numbering.firstChapterNumber + index

/**
 * Command that aligns the LaTeX chapter counter with the starting number. Put it before the sectioning command of the first chapter.
 * LaTeX sectioning commands increment the counter before typesetting the number, so the counter is set to one less than the start.
 */
export const latexChapterCounterSetup = (numbering: ChapterNumbering, counterName: string): string =>
  `\\setcounter{${counterName}}{${numbering.firstChapterNumber - 1}}`
