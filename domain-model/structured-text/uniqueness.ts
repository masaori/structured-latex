/**
 * Type utilities for checking uniqueness (invariant I1) at compile time.
 *
 * TypeScript can detect duplicate elements of a tuple type with recursive conditional types.
 * If a block list is received as a literal tuple through a `const` type parameter, duplicate
 * ids and labels can be rejected **without waiting for runtime validation**.
 *
 * Here we require only the minimal shape "has an id and labels", not `Block` / `Note` itself.
 * Bringing in the metadata type parameter `M` makes the intersection collapse under an
 * instantiation such as `Block<string, never>` (`X & never = never`), so it could no longer be
 * used as a constraint.
 *
 * Implementation points (pitfalls measured in the predecessor implementation; evidence in docs/type-coverage.md):
 *   - Write the recursion as **tail recursion**. The naive `[...H, ...LabelsOf<R>]` hits
 *     TS2589 at a few hundred elements, the diagnostic turns from "there is a duplicate" into
 *     "type instantiation is excessively deep", and the check dies.
 *   - Always write an assertion as a **constraint**. `type X = A extends B ? true : never` does not
 *     error even when the condition is false; it "just defines an alias for never".
 */

/** The minimal shape needed to judge uniqueness (block). */
export type Identified = { id: string; labels: readonly string[] }

/** The minimal shape needed to judge uniqueness (note). */
export type IdentifiedNote = { id: string }

/** Returns the first duplicated element in the tuple (never if there is no duplicate).
 * Consumes two elements at a time, so that even 1,000 identifiers do not reach the recursion limit of conditional types.
 */
export type FindDuplicate<T extends readonly string[], Seen = never> = T extends readonly [
  infer First extends string,
  infer Second extends string,
  ...infer R extends readonly string[],
]
  ? First extends Seen
    ? First
    : Second extends Seen | First
      ? Second
      : FindDuplicate<R, Seen | First | Second>
  : T extends readonly [infer Last extends string]
    ? Last extends Seen
      ? Last
      : never
    : never

export type BlockIdsOf<T extends readonly Identified[]> = {
  -readonly [K in keyof T]: T[K]['id']
}

export type NoteIdsOf<T extends readonly IdentifiedNote[]> = {
  -readonly [K in keyof T]: T[K]['id']
}

/** Flattens the labels declared by a block list. Consumes four elements at a time to avoid the recursion limit. */
export type LabelsOf<
  T extends readonly Identified[],
  Acc extends readonly string[] = [],
> = T extends readonly [
  infer First extends Identified,
  infer Second extends Identified,
  infer Third extends Identified,
  infer Fourth extends Identified,
  ...infer R extends readonly Identified[],
]
  ? LabelsOf<R, [...Acc, ...First['labels'], ...Second['labels'], ...Third['labels'], ...Fourth['labels']]>
  : T extends readonly [infer Last extends Identified, ...infer R extends readonly Identified[]]
    ? LabelsOf<R, [...Acc, ...Last['labels']]>
    : Acc

/** A constraint that errors if there is a duplicate (requires `never`). */
export type AssertNoDuplicate<D extends never> = D

/** A constraint that errors if the condition does not hold (requires `true`). */
export type Assert<T extends true> = T

/**
 * A constraint intersected into the argument of `defineBlocks` / `defineNotes`.
 * Without a duplicate it is `unknown` (intersecting adds nothing); with one it becomes an
 * object type containing the duplicated value, and that value appears in the diagnostic.
 */
export type NoDuplicateBlockId<T extends readonly Identified[]> =
  FindDuplicate<BlockIdsOf<T>> extends never
    ? unknown
    : { __duplicate_block_id: FindDuplicate<BlockIdsOf<T>> }

export type NoDuplicateLabel<T extends readonly Identified[]> =
  FindDuplicate<LabelsOf<T>> extends never
    ? unknown
    : { __duplicate_label: FindDuplicate<LabelsOf<T>> }

export type NoDuplicateNoteId<T extends readonly IdentifiedNote[]> =
  FindDuplicate<NoteIdsOf<T>> extends never
    ? unknown
    : { __duplicate_note_id: FindDuplicate<NoteIdsOf<T>> }
