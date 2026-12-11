/**
 * Rendering of the generated files (pure functions; deterministic and idempotent).
 *
 * Two files are generated:
 *   1. `labels.generated.ts`   … the union type `Label` of the labels that exist
 *   2. `document.generated.ts` … a module that concatenates all files into one tuple type and
 *                                asserts **uniqueness across files** at compile time
 *
 * Why 2 is needed: duplicates within one file can be rejected by the type argument of `defineBlocks`,
 * but **duplicates across files** cannot be detected by types unless there is a place that sees both files at once.
 * The generated module, which imports and concatenates all files, is that "place that sees them at once".
 */

const identifierFor = (prefix: string, fileName: string): string =>
  `${prefix}_${fileName.replace(/\.ts$/, '').replace(/[^A-Za-z0-9_]/g, '_')}`

export const renderLabels = (
  sortedLabels: readonly string[],
  sortedTranslationOnlyLabels: readonly string[] = [],
): string => {
  const body = sortedLabels.map((label) => `  ${JSON.stringify(label)},`).join('\n')
  const translationOnlyBody = sortedTranslationOnlyLabels
    .map((label) => `  ${JSON.stringify(label)},`)
    .join('\n')
  return `// Generated file — do not edit by hand.
// Generated from: the labels of all blocks in content/ (and the labels of blocks that exist only in translation locales)
// Regenerate: node <system>/codegen/structured-text-index/cli.ts --project <this directory>
//
// This union type is the complete set of "labels that exist"; ref() and note targets
// accept nothing else. A reference to a nonexistent label fails at compile time.

export const ALL_LABELS = [
${body}
] as const

/** Labels that exist in content/. Cross-references can point only to values of this type. */
export type Label = (typeof ALL_LABELS)[number]

/**
 * Labels of blocks that exist only in translation locales (those allowed, with a reason, by locales.config.ts).
 * **The source text cannot point to these.** If the source text points to one, resolving the source text yields an unresolved reference.
 */
export const TRANSLATION_ONLY_LABELS = [
${translationOnlyBody}
] as const

export type TranslationOnlyLabel = (typeof TRANSLATION_ONLY_LABELS)[number]

/** Labels used by the content of translation locales: the source-text labels plus the translation-only ones. */
export type AnyLocaleLabel = Label | TranslationOnlyLabel
`
}

/** Input for one translation locale (pulled into the generated files so that it is type-checked). */
export type TranslationRender = {
  locale: string
  /** Directory relative to the project root (POSIX separators). */
  contentDir: string
  files: readonly string[]
}

const localeSuffix = (locale: string): string => locale.replace(/[^A-Za-z0-9_]/g, '_')

export const renderDocument = (options: {
  /** Import specifier of domain-model as seen from this file (e.g. `../../domain-model/index.ts`). */
  domainModelSpecifier: string
  contentFiles: readonly string[]
  /** Files whose source of truth is a tree. Files not listed are plain block tuples. */
  structuredContent?: Readonly<Record<string, 'sections' | 'documentStructure'>>
  noteFiles: readonly string[]
  translations?: readonly TranslationRender[]
}): string => {
  const structuredTypeImports = [
    Object.values(options.structuredContent ?? {}).includes('documentStructure')
      ? '  BlocksOfDocumentStructure,'
      : undefined,
    Object.values(options.structuredContent ?? {}).includes('sections')
      ? '  BlocksOfSections,'
      : undefined,
  ].filter((line): line is string => line !== undefined).join('\n')
  const renderedStructuredTypeImports = structuredTypeImports === '' ? '' : `${structuredTypeImports}\n`
  const contentImports = options.contentFiles
    .map((file) => `import ${identifierFor('blocks', file)} from './content/${file}'`)
    .join('\n')
  const noteImports = options.noteFiles
    .map((file) => `import ${identifierFor('notes', file)} from './notes/${file}'`)
    .join('\n')
  const contentSpread = options.contentFiles
    .map((file) => {
      const identifier = identifierFor('blocks', file)
      const kind = options.structuredContent?.[file]
      if (kind === 'sections') return `  ...BlocksOfSections<typeof ${identifier}>,`
      if (kind === 'documentStructure') return `  ...BlocksOfDocumentStructure<typeof ${identifier}>,`
      return `  ...typeof ${identifier},`
    })
    .join('\n')
  const noteSpread = options.noteFiles
    .map((file) => `  ...typeof ${identifierFor('notes', file)},`)
    .join('\n')

  const translations = options.translations ?? []
  const translationImports = translations
    .flatMap((translation) =>
      translation.files.map(
        (file) =>
          `import ${identifierFor(`blocks_${localeSuffix(translation.locale)}`, file)} ` +
          `from './${translation.contentDir}/${file}'`,
      ),
    )
    .join('\n')
  const translationSections = translations
    .map((translation) => {
      const suffix = localeSuffix(translation.locale)
      const spread = translation.files
        .map((file) => `  ...typeof ${identifierFor(`blocks_${suffix}`, file)},`)
        .join('\n')
      return `
/** All blocks of translation locale ${translation.locale} (in document order). */
export type AllBlocks_${suffix} = ${spread === '' ? '[]' : `[\n${spread}\n]`}

export type _TranslationBlocksAreBlocks_${suffix} = Assert<
  AllBlocks_${suffix} extends readonly Block<AnyLocaleLabel>[] ? true : never
>
export type _TranslationIsNotEmpty_${suffix} = Assert<AllBlocks_${suffix} extends readonly [] ? never : true>
export type _UniqueTranslationBlockIds_${suffix} = AssertNoDuplicate<
  FindDuplicate<BlockIdsOf<AllBlocks_${suffix}>>
>
export type _UniqueTranslationLabels_${suffix} = AssertNoDuplicate<
  FindDuplicate<LabelsOf<AllBlocks_${suffix}>>
>`
    })
    .join('\n')
  const translationLabelUnion = translations
    .map((translation) => `LabelsOf<AllBlocks_${localeSuffix(translation.locale)}>[number]`)
    .join(' | ')
  const translationLabelChecks =
    translations.length === 0
      ? ''
      : `
/** All labels that the translation locales actually have. */
type AllTranslationLabels = ${translationLabelUnion}

/** The generated TranslationOnlyLabel matches what the translation locales actually contain (both directions). */
export type _NoStaleTranslationOnlyLabel = AssertNoDuplicate<
  Exclude<TranslationOnlyLabel, AllTranslationLabels>
>
export type _NoMissingTranslationOnlyLabel = AssertNoDuplicate<
  Exclude<AllTranslationLabels, AnyLocaleLabel>
>
`

  return `// Generated file — do not edit by hand.
// Generated from: the file lists of content/ and notes/
// Regenerate: node <system>/codegen/structured-text-index/cli.ts --project <this directory>
//
// Concatenates the whole document into one tuple type and asserts **uniqueness across files** at compile time.
// Duplicates within one file are rejected by the type arguments of defineBlocks / defineNotes, but duplicates
// across files can be detected only by this module, which sees both at once. Nothing imports it at runtime
// (it exists only to be included in type checking).

import type {
  Assert,
  AssertNoDuplicate,
  Block,
  BlockIdsOf,
${renderedStructuredTypeImports}  FindDuplicate,
  LabelsOf,
  Note,
  NoteIdsOf,
} from '${options.domainModelSpecifier}'
import type { AnyLocaleLabel, Label, TranslationOnlyLabel } from './labels.generated.ts'
${contentImports}
${noteImports}
${translationImports}

/** All blocks, concatenated in document order (ascending key × array order). */
export type AllBlocks = ${contentSpread === '' ? '[]' : `[\n${contentSpread}\n]`}

/** All notes. */
export type AllNotes = ${noteSpread === '' ? '[]' : `[\n${noteSpread}\n]`}

type AllBlockIds = BlockIdsOf<AllBlocks>
type AllNoteIds = NoteIdsOf<AllNotes>
type AllLabels = LabelsOf<AllBlocks>

/**
 * Checks that the types are not broken (if this fails, the generated files and the schema are inconsistent).
 * Wrapped in the constraint Assert<T extends true>. An unconstrained "A extends B ? true : never"
 * would not error even when the condition is false; it would "just define an alias for never".
 */
export type _BlocksAreBlocks = Assert<AllBlocks extends readonly Block<Label>[] ? true : never>
export type _NotesAreNotes = Assert<AllNotes extends readonly Note<Label>[] ? true : never>

/** content is not empty (I3; if empty, validation would "pass with 0 items", which is meaningless). */
export type _ContentIsNotEmpty = Assert<AllBlocks extends readonly [] ? never : true>

/** Block ids, note ids, and labels are unique across the whole document (I1). A duplicate shows its value in the type error. */
export type _UniqueBlockIds = AssertNoDuplicate<FindDuplicate<AllBlockIds>>
export type _UniqueNoteIds = AssertNoDuplicate<FindDuplicate<AllNoteIds>>
export type _UniqueLabels = AssertNoDuplicate<FindDuplicate<AllLabels>>

/** Note ids do not collide with block ids either (otherwise anchors would not be uniquely determined). */
export type _NoIdCollision = AssertNoDuplicate<FindDuplicate<[...AllBlockIds, ...AllNoteIds]>>

/** labels.generated.ts matches what content actually contains (both directions). */
export type _NoStaleGeneratedLabel = AssertNoDuplicate<Exclude<Label, AllLabels[number]>>
export type _NoMissingGeneratedLabel = AssertNoDuplicate<Exclude<AllLabels[number], Label>>

/** The label type for translation locales always includes the source-text labels. */
export type _AnyLocaleLabelIncludesLabel = Assert<Label extends AnyLocaleLabel ? true : never>

/** Translation-only labels do not intersect the source-text labels (if they did, it would be undetermined which version a label belongs to). */
export type _TranslationOnlyLabelIsDisjoint = AssertNoDuplicate<Extract<TranslationOnlyLabel, Label>>
${translationSections}${translationLabelChecks}`
}
