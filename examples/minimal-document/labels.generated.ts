// Generated file — do not edit by hand.
// Generated from: the labels of all blocks in content/ (and the labels of blocks that exist only in translation locales)
// Regenerate: node <system>/codegen/structured-text-index/cli.ts --project <this directory>
//
// This union type is the complete set of "labels that exist"; ref() and note targets
// accept nothing else. A reference to a nonexistent label fails at compile time.

export const ALL_LABELS = [
  "def:lattice",
  "fig:lattice",
  "sec:introduction",
  "sec:main",
  "thm:limit",
] as const

/** Labels that exist in content/. Cross-references can point only to values of this type. */
export type Label = (typeof ALL_LABELS)[number]

/**
 * Labels of blocks that exist only in translation locales (those allowed, with a reason, by locales.config.ts).
 * **The source text cannot point to these.** If the source text points to one, resolving the source text yields an unresolved reference.
 */
export const TRANSLATION_ONLY_LABELS = [

] as const

export type TranslationOnlyLabel = (typeof TRANSLATION_ONLY_LABELS)[number]

/** Labels used by the content of translation locales: the source-text labels plus the translation-only ones. */
export type AnyLocaleLabel = Label | TranslationOnlyLabel
