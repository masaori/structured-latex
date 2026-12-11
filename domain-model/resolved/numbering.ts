/**
 * Numbering policy. **A declaration on the presentation side** ("what number to call it" is not semantics; §7.2).
 * Therefore a theme holds it, but **the result of numbering is fixed in the resolved document**, so
 * references in the body and numbers do not disagree (§5.5).
 */

import type { FigureKind, HeadingLevel, TheoremLikeKind } from '../structured-text/block.ts'

/** The name of a group that shares numbers. Kinds that declare the same name share one counter. */
export type CounterKey = string

/**
 * The starting number of headings: the number of the first heading under the same parent.
 * With 0, numbering starts from "Chapter 0" (the convention in mathematics books of numbering the preliminaries chapter 0). Starting numbers other than 0 and 1 are not used, so they are not accepted.
 */
export type HeadingStartNumber = 0 | 1

export type NumberingPolicy = {
  /**
   * The depth of headings that get numbers. Deeper headings have no number (`number` becomes null).
   * With 0, headings are not numbered.
   */
  numberedHeadingDepth: number
  /**
   * Heading depth -> starting number. **Required for every depth** (so that an omission does not pass silently).
   * Example: setting only level 1 to 0 numbers the headings "0", "0.1", "0.2", "1", "1.1".
   */
  headingStartNumbers: Record<HeadingLevel, HeadingStartNumber>
  /**
   * At which heading depth the numbers of theorem-like blocks and figures are reset.
   * Example: with 2, "1.2.7" (the level 1 and 2 heading numbers + a running number). With null, numbers run through the whole document.
   */
  resetAt: HeadingLevel | null
  /**
   * kind -> counter name. **Required for every kind** (not `Partial`).
   * So that an omitted declaration does not pass silently (the resolver policy in docs/architecture-overview.md).
   */
  counters: Record<TheoremLikeKind | FigureKind, CounterKey>
  /** The separator within a number. */
  separator: string
}

/**
 * The default numbering policy. It matches the actual behavior of the predecessor implementation (`build-latex.ts`):
 * theorem-like blocks (including overviews) share one counter, which is reset per section.
 * Figures have a separate counter ("Theorem 2.7" and "Figure 3" are numbered separately).
 */
export const DEFAULT_NUMBERING_POLICY: NumberingPolicy = {
  numberedHeadingDepth: 6,
  headingStartNumbers: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1 },
  resetAt: 1,
  counters: {
    theorem: 'theoremLike',
    definition: 'theoremLike',
    claim: 'theoremLike',
    remark: 'theoremLike',
    note: 'theoremLike',
    overview: 'theoremLike',
    figure: 'figure',
  },
  separator: '.',
}
