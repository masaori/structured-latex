/**
 * L1 (input language): blocks and notes.
 *
 * There are only two kinds of blocks (heading, theorem-like). **Only this system can add block kinds**
 * (docs/domain-model.md §8.3). The reason figures are not in the vocabulary, and the shape to use when
 * adding them, are recorded in docs/design-notes/figure-node-decision.md.
 *
 * Type parameters:
 *   `L` ... the union type of the labels that actually exist in the document (the generated file `labels.generated.ts`)
 *   `M` ... project-specific metadata (a semantic extension; §5.4 / §8.5). The default `unknown` adds
 *          nothing when intersected, so projects that do not extend need not be aware of it.
 */

import type { Node } from './node.ts'

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

export const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const satisfies readonly HeadingLevel[]

/**
 * The kinds of blocks that have a body.
 *
 * `overview` is a guide that shows what a document or chapter aims at and how it is put together.
 * It neither claims nor defines anything, and its role differs from a remark (`remark`), which supplements the argument of the body.
 * It was added so that the paper's goal, chapter structure, and the list of formulas that are each chapter's goal need not be written as remarks.
 */
export type TheoremLikeKind = 'theorem' | 'definition' | 'claim' | 'remark' | 'note' | 'overview'

export const THEOREM_LIKE_KINDS = [
  'theorem',
  'definition',
  'claim',
  'remark',
  'note',
  'overview',
] as const satisfies readonly TheoremLikeKind[]

/**
 * The **standing** of a claim. Declares whether the claim is a destination of the document (main theorem) or a tool for getting there (sub-theorem).
 *
 * It is semantics, not presentation (by the criterion of docs/domain-model.md §7.2: dropping this information
 * makes the document's claim itself, "what was shown in this section", unreadable).
 * How it is shown, such as highlighting main theorems or collapsing sub-theorems, is presentation and is decided by the renderer.
 */
export type TheoremStanding = 'mainTheorem' | 'subTheorem'

export const THEOREM_STANDINGS = [
  'mainTheorem',
  'subTheorem',
] as const satisfies readonly TheoremStanding[]

/**
 * The kinds that can declare a standing. **Only claim-like kinds (theorem, claim)**.
 * Definitions, remarks, notes, and overviews do not claim anything to be proved, so they are neither destinations nor tools.
 */
export type StandingBearingKind = Extract<TheoremLikeKind, 'theorem' | 'claim'>

export const STANDING_BEARING_KINDS = [
  'theorem',
  'claim',
] as const satisfies readonly StandingBearingKind[]

/**
 * The standing when none is declared. The default is **sub-theorem**.
 * Destinations are very few in a whole document, and requiring a declaration on every claim would produce a large number of classification decisions.
 * The rule "only what is marked is a main theorem" keeps a forgotten mark from producing a flood of main theorems.
 */
export const DEFAULT_THEOREM_STANDING: TheoremStanding = 'subTheorem'

export type HeadingKind = 'heading'

export type FigureKind = 'figure'

export type BlockKind = TheoremLikeKind | HeadingKind | FigureKind

export const BLOCK_KINDS = [
  ...THEOREM_LIKE_KINDS,
  'heading',
  'figure',
] as const satisfies readonly BlockKind[]

/**
 * The content of a title. **At least one of** `text` (plain text) and `tex` (LaTeX including math)
 * **is required**. An empty `{}` fails at compile time.
 */
export type TitleContent = { text: string; tex?: string } | { text?: string; tex: string }

export type Title = TitleContent | null

/**
 * Origin. A generalization of `sourcePath` / `sourceOrdinal` in the predecessor implementation.
 *
 * **It is optional.** The two predecessor implementations require it, but that stems from the temporary
 * circumstance of migrating from Typst originals and is not part of the input language contract
 * (the source of truth holds even for a document without an original).
 */
export type Origin = { path: string; ordinal: number }

type BlockCommon<L extends string> = {
  id: string
  labels: readonly L[]
  origin?: Origin
}

/**
 * Theorem-like block (has a body).
 * The extension by metadata `M` applies only to theorem-like blocks to match integrable-lattice's rule
 * "the habitat is required on body blocks and cannot be written on headings".
 */
type TheoremLikeCommon<L extends string, M> = BlockCommon<L> &
  M & {
    title?: Title
    statement: readonly Node<L>[]
    proof?: readonly Node<L>[]
    /** A heading-only field. Cannot be written on a theorem-like block (rejected at compile time). */
    level?: never
    /** Figure-only fields. Cannot be written on a theorem-like block. */
    content?: never
    caption?: never
    /** Cannot have a notes field. Notes are separated as Note (closing the entry point for violating I5). */
    notes?: never
  }

/** Claim-like (theorem, claim). The only blocks that can declare a standing (`standing`). */
export type StandingBearingBlock<L extends string = string, M = unknown> = TheoremLikeCommon<L, M> & {
  kind: StandingBearingKind
  /** When omitted, treated as `DEFAULT_THEOREM_STANDING` (sub-theorem). */
  standing?: TheoremStanding
}

/** Definition, remark, note, overview. Cannot declare a standing (rejected at compile time). */
export type UnrankedTheoremLikeBlock<L extends string = string, M = unknown> = TheoremLikeCommon<
  L,
  M
> & {
  kind: Exclude<TheoremLikeKind, StandingBearingKind>
  standing?: never
}

/** A block with a body (theorem-like). */
export type TheoremLikeBlock<L extends string = string, M = unknown> =
  | StandingBearingBlock<L, M>
  | UnrankedTheoremLikeBlock<L, M>

/** Heading block (holds only document structure, no body). */
export type HeadingBlock<L extends string = string> = BlockCommon<L> & {
  kind: HeadingKind
  level: HeadingLevel
  title: TitleContent
  /** A heading has no body (rejected at compile time). */
  statement?: never
  proof?: never
  content?: never
  caption?: never
  notes?: never
  /** A heading is not a claim, so it cannot have a standing. */
  standing?: never
}

/**
 * Figure block.
 *
 * Why it is a block (the criterion for blocks vs. nodes; docs/domain-model.md §5.3.1):
 * it occupies a position in document order, has an `id`, declares `labels` and **can be the target of a reference**, and is numbered.
 * A node (content without identity) cannot satisfy this.
 *
 * The caption is **a list of nodes**, not a note. A note (`Note`) is a supplement that does not appear
 * in the publication (I5); putting the caption there would remove the figure's description from the publication.
 */
export type FigureBlock<L extends string = string> = BlockCommon<L> & {
  kind: FigureKind
  /** The body of the figure. Besides image nodes, a diagram may be written with math or lists. */
  content: readonly Node<L>[]
  /** Caption. Paragraphs, math, and cross-references can be written. */
  caption?: readonly Node<L>[]
  /** Fields specific to theorem-like blocks and headings cannot be written (rejected at compile time). */
  statement?: never
  proof?: never
  level?: never
  notes?: never
  /** A figure is not a claim, so it cannot have a standing. */
  standing?: never
}

/** The blocks that make up a document. **The order of the array is the canonical representation of document order**. */
export type Block<L extends string = string, M = unknown> =
  | TheoremLikeBlock<L, M>
  | HeadingBlock<L>
  | FigureBlock<L>

/**
 * Note. **Not part of the document body** (I5).
 * `targets` has one or more entries (an empty tuple fails at compile time).
 */
export type Note<L extends string = string> = {
  id: string
  targets: readonly [L, ...L[]]
  title?: Title
  origin?: Origin
  body: readonly Node<L>[]
}

/**
 * Reads the standing of a block. **Without a declaration it is a sub-theorem** (`DEFAULT_THEOREM_STANDING`).
 * The default lives in this one place, so that each renderer does not have to write "what to do without a declaration".
 *
 * The argument is the minimal shape rather than `Block<L, M>` because when the project-specific metadata `M`
 * is a discriminated union (such as the habitat <-> ℝ escape correspondence), the union `TheoremLikeCommon & M`
 * cannot be assigned to `Block<L, M>` and the caller fails the type check (measured).
 */
export const standingOf = (block: { standing?: TheoremStanding }): TheoremStanding =>
  block.standing ?? DEFAULT_THEOREM_STANDING

/** Determines whether it is a heading (in a form that can narrow without depending on `M`). */
export const isHeadingBlock = <L extends string, M>(
  block: Block<L, M>,
): block is HeadingBlock<L> => block.kind === 'heading'
