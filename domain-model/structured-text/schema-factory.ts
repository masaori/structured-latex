/**
 * A factory that instantiates L1 (the input language) with a project's label set `L` and metadata `M`.
 *
 * What this system provides is **a factory and a generator, not the schema itself**
 * (docs/domain-model.md §5.4). The label union type and the document aggregate module are
 * tightly bound to the project's content, so they live on the project side as generated files.
 *
 * Only "things that depend on `L`" come out of here. Node constructors (`text` / `math` /
 * `paragraph` ...) do not depend on `L`, so they are imported directly from `./node.ts`.
 * We do not create a state where the same thing can be imported by two paths.
 *
 * **This function performs no runtime validation.** Runtime validation is concentrated in one place,
 * `./validate.ts`, and returns a Result (docs/error-handling-strategy.md forbids propagation by throw).
 * The predecessor implementation threw inside `defineBlocks`, but that splits the entry point of
 * validation in two: "at definition" and "at upload".
 */

import type { Block, Note } from './block.ts'
import type { DocumentStructure, ElementGroup, Section } from './document-structure.ts'
import type { RefNode } from './node.ts'
import type { NoDuplicateBlockId, NoDuplicateLabel, NoDuplicateNoteId } from './uniqueness.ts'

export type StructuredTextSchema<L extends string, M> = {
  /**
   * Defines the block list of one segment. **The order of the array is the canonical representation of document order**.
   *
   * The argument is the intersection `T & readonly Block<L, M>[]` because with only a `const` type parameter
   * excess property checks (such as mistyping `proof` as `proofs`) stop working
   * (measured in the predecessor implementation; docs/type-coverage.md).
   */
  defineBlocks: <const T extends readonly Block<L, M>[]>(
    blocks: T & readonly Block<L, M>[] & NoDuplicateBlockId<T> & NoDuplicateLabel<T>,
  ) => T

  /** Defines the note list of one segment. Notes are not part of the document body (I5). */
  defineNotes: <const T extends readonly Note<L>[]>(
    notes: T & readonly Note<L>[] & NoDuplicateNoteId<T>,
  ) => T

  /** Defines a document structure that states sections, element groups, and primary / supporting membership explicitly. */
  defineDocumentStructure: <const T extends DocumentStructure<L, M>>(document: T) => T

  /** Type-checks a huge document chapter by chapter, so as not to exceed TypeScript's budget for comparing a single literal. */
  defineSection: <const T extends Section<L, M>>(section: T) => T

  /** Passes a reused element group through the contextual type on its own. */
  defineElementGroup: <const T extends ElementGroup<L, M>>(group: T) => T

  /** Cross-reference. A nonexistent label fails at compile time (the type-side guarantee of I2). */
  ref: (target: L, label?: string) => RefNode<L>
}

/**
 * Instantiates the input language with the label set `L` and metadata `M`.
 *
 * Usage (project side):
 * ```ts
 * import { createStructuredTextSchema } from '<system>/domain-model/index.ts'
 * import type { Label } from './labels.generated.ts'
 *
 * type Meta = { habitat: Habitat }
 * export const { defineBlocks, defineNotes, ref } = createStructuredTextSchema<Label, Meta>()
 * ```
 */
export const createStructuredTextSchema = <
  L extends string,
  M = unknown,
>(): StructuredTextSchema<L, M> => ({
  defineBlocks: <const T extends readonly Block<L, M>[]>(
    blocks: T & readonly Block<L, M>[] & NoDuplicateBlockId<T> & NoDuplicateLabel<T>,
  ): T => blocks,
  defineNotes: <const T extends readonly Note<L>[]>(
    notes: T & readonly Note<L>[] & NoDuplicateNoteId<T>,
  ): T => notes,
  defineDocumentStructure: <const T extends DocumentStructure<L, M>>(document: T): T => document,
  defineSection: <const T extends Section<L, M>>(section: T): T => section,
  defineElementGroup: <const T extends ElementGroup<L, M>>(group: T): T => group,
  ref: (target: L, label?: string): RefNode<L> =>
    label === undefined ? { type: 'ref', target } : { type: 'ref', target, label },
})
