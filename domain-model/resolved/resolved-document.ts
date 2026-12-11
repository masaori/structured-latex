/**
 * L3: the resolved document. A **format-neutral** intermediate representation.
 *
 * Why it exists (docs/domain-model.md F9): resolution from label to block had been **implemented twice,
 * independently**, in the LaTeX generator and the Web viewer. This stops the same logic from multiplying with the number of output formats.
 * Numbering, reference resolution, note placement, and fixing the document order are all finished by this point.
 */

import type {
  BlockKind,
  HeadingLevel,
  Origin,
  TheoremStanding,
  TitleContent,
} from '../structured-text/block.ts'
import type {
  CiteNode,
  DiagramNode,
  DisplayMathNode,
  ImageNode,
  MathNode,
  TextNode,
  TodoNode,
} from '../structured-text/node.ts'
import type { Locale } from '../structured-text/locale.ts'

/** Revision number. Starts at 1 and increases monotonically (not a string, because convergence is judged by order comparison). */
export type RevisionNumber = number

/** Block number (example: the 7th in section 2 -> `{ path: [2, 7], display: '2.7' }`). */
export type BlockNumber = { path: readonly number[]; display: string }

/**
 * A resolved cross-reference. The target's anchor and number are fixed.
 * **The number can be null** (when it references a heading that is not numbered).
 * How to display it in that case is decided by the theme (it cannot be omitted; §8.2).
 */
export type ResolvedRef = {
  type: 'ref'
  targetBlockId: string
  targetKind: BlockKind
  targetNumber: BlockNumber | null
  targetTitle: TitleContent | null
  anchor: string
  /** Non-null only when the display text was overridden in the source of truth. */
  overrideText: string | null
}

/**
 * A cross-reference whose target label did not exist in the document.
 *
 * This kind exists to **keep it in the body instead of removing it**. Only `resolveTolerantly` creates it;
 * `resolve` (strict) does not return the document at all if there is even one, so renderers for publications never receive it.
 * The writing-support screen draws it explicitly as "a broken spot".
 */
export type UnresolvedRef = {
  type: 'unresolvedRef'
  /** The label that could not be resolved. */
  target: string
  /** Which block (or note) it was in. */
  fromBlockId: string
  overrideText: string | null
}

export type ResolvedNode =
  | TextNode
  | MathNode
  | DisplayMathNode
  | TodoNode
  | ImageNode
  // A citation has nothing to resolve within the document (its target is the `.bib`), so it passes through in its L1 shape.
  | CiteNode
  | ResolvedRef
  | UnresolvedRef
  | { type: 'paragraph'; children: readonly ResolvedNode[] }
  | { type: 'list'; items: readonly (readonly ResolvedNode[])[] }
  // Diagram titles are only running text and inline math and contain nothing to resolve (references), so they pass through in their L1 shape.
  | DiagramNode

/**
 * The **provenance information** that all resolved blocks share.
 *
 * Not used for presentation decisions (§8.5: "do not mix semantics and presentation").
 * It is carried only to show in screens and diagnostics where in the source of truth something came from.
 */
type ResolvedProvenance = {
  /** The labels declared in the source of truth (names that can be reference targets). */
  labels: readonly string[]
  /** The position in the source of truth. null if not declared. */
  origin: Origin | null
}

export type ResolvedHeading = ResolvedProvenance & {
  kind: 'heading'
  blockId: string
  level: HeadingLevel
  number: BlockNumber | null
  title: TitleContent
  anchor: string
}

export type ResolvedTheoremLike = ResolvedProvenance & {
  kind: Exclude<BlockKind, 'heading' | 'figure'>
  blockId: string
  number: BlockNumber
  title: TitleContent | null
  statement: readonly ResolvedNode[]
  proof: readonly ResolvedNode[] | null
  anchor: string
  /**
   * The standing of the claim (main theorem / sub-theorem). **Fixed as sub-theorem if not declared in the source of truth**.
   * It is resolved here so that each renderer does not have to write its own interpretation of the default.
   * Blocks that are not claim-like (definitions, remarks, notes) are always on the sub-theorem side.
   */
  standing: TheoremStanding
  /**
   * Project-specific metadata. **Readable but not interpreted** by themes.
   * Renderers do not use it for presentation decisions (§8.5: "do not mix semantics and presentation").
   */
  meta: unknown
}

export type ResolvedFigure = ResolvedProvenance & {
  kind: 'figure'
  blockId: string
  number: BlockNumber
  content: readonly ResolvedNode[]
  caption: readonly ResolvedNode[] | null
  anchor: string
}

export type ResolvedBlock = ResolvedHeading | ResolvedTheoremLike | ResolvedFigure

export type ResolvedNote = {
  noteId: string
  title: TitleContent | null
  body: readonly ResolvedNode[]
  anchor: string
  /**
   * The target labels declared in the source of truth. Carried **as input, not as the resolution result**.
   * When showing a note that did not resolve to any block (an orphan note) on screen,
   * it cannot be fixed without knowing "which label it pointed to".
   */
  targets: readonly string[]
  origin: Origin | null
}

export type OutlineEntry = {
  blockId: string
  level: HeadingLevel
  number: BlockNumber | null
  title: TitleContent
  anchor: string
}

export type ResolvedDocument = {
  documentId: string
  revision: RevisionNumber
  /**
   * The localization context selected by `resolveLocalized`.
   *
   * `resolve` / `resolveTolerantly`, which resolve an existing single `RevisionSnapshot`, may leave these absent.
   * Making them optional allows migration without breaking existing single-locale Japanese documents
   * and their output. The return value of the localization entry point is instantiated as
   * `LocalizedResolvedDocument`, where they are required.
   */
  sourceLocale?: Locale
  locale?: Locale
  translatedFrom?: Locale | null
  translatedFromRevision?: RevisionNumber | null
  availableLocales?: readonly Locale[]
  /** Blocks in document order (the order of F1 is fixed here). */
  blocks: readonly ResolvedBlock[]
  /** Block id -> placed notes. Always empty for publication targets (I5). */
  notesByBlockId: Readonly<Record<string, readonly ResolvedNote[]>>
  /** Table of contents. The Web table of contents and LaTeX's `\tableofcontents` come from the same thing. */
  outline: readonly OutlineEntry[]
}

/**
 * For whom to resolve. The argument that **enforces I5 through the type**.
 * With `publication`, notes are excluded from the input of resolution and `notesByBlockId` is fixed as empty.
 * What the predecessor implementation protected by an implementation promise, "the generator does not call `loadNoteFiles`",
 * is made explicit as an argument.
 */
export type Audience = 'publication' | 'working'
