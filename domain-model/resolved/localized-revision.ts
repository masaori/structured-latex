/**
 * The input model and validation of localized revisions.
 *
 * The existing `RevisionSnapshot` represents the input language for one locale. Without replacing that shape,
 * `LocalizedRevisionSnapshot` bundles the `RevisionSnapshot`s of each locale belonging to the same
 * document / revision. This lets existing Japanese-only documents keep using the existing
 * `RevisionSnapshot` and `resolve` as they are.
 *
 * A translation is not a separate document with only the wording replaced. Taking the source locale as the basis,
 * it verifies that document identity, segment order, block identity, labels, math, reference targets, citation targets,
 * image assets, and semantic metadata are identical. A value for which that does not hold is not a translation but
 * a different revision, and is not mixed into the same Revision.
 */

import { z } from 'zod'

import { err, ok, type Result } from '../result.ts'
import { standingOf } from '../structured-text/block.ts'
import type { Block, Note } from '../structured-text/block.ts'
import { localeRuntimeSchema, type Locale } from '../structured-text/locale.ts'
import type { DiagramLabelNode, Node } from '../structured-text/node.ts'
import { createRuntimeSchema, type RuntimeSchema, type ValidationIssue } from '../structured-text/validate.ts'
import type { RevisionSnapshot, SegmentSnapshot } from './resolve.ts'

export type LocalizedRevision<L extends string = string, M = unknown> = {
  /** The locale chosen to read this input-language revision. */
  locale: Locale
  /**
   * The immediate translated-from locale. `null` for the source locale; a translation states another existing locale.
   *
   * The working path of translation may chain, such as source text -> English -> another language. However, validation
   * always uses the structure of the source locale as the basis, and the chain must reach the source locale.
  */
  translatedFrom: Locale | null
  /** The corresponding revision number of the translated-from locale. null for the source locale. */
  translatedFromRevision: number | null
  revision: RevisionSnapshot<L, M>
}

/**
 * Per-locale snapshots of the same document and the same revision.
 *
 * documentId is held on the outside as a language-neutral identity. Revision numbers are independent per locale,
 * and the exact correspondence with the translated-from locale is stated by `translatedFromRevision`. The inner
 * `RevisionSnapshot` reuses the existing single-locale API as is.
 */
export type LocalizedRevisionSnapshot<L extends string = string, M = unknown> = {
  documentId: string
  sourceLocale: Locale
  localizations: readonly LocalizedRevision<L, M>[]
}

/** Invariant violations of the localization aggregate, including structural drift. */
export type LocalizationIssue =
  | { code: 'source_locale_missing'; sourceLocale: Locale }
  | { code: 'duplicate_locale'; locale: Locale }
  | {
      code: 'invalid_translation_source'
      locale: Locale
      translatedFrom: Locale | null
      reason:
        | 'source_locale_must_not_have_translation_source'
        | 'translation_must_have_source'
        | 'self_reference'
        | 'unknown_locale'
        | 'cycle'
        | 'does_not_reach_source_locale'
    }
  | {
      code: 'document_identity_mismatch'
      locale: Locale
      expectedDocumentId: string
      actualDocumentId: string
    }
  | {
      code: 'translation_revision_mismatch'
      locale: Locale
      translatedFrom: Locale
      expectedRevision: number
      actualRevision: number | null
    }
  | { code: 'structural_drift'; locale: Locale; path: string; expected: string; actual: string }
  /** A segment / block in the source text is missing from the translation (loss of content). */
  | { code: 'missing_translated_segment'; locale: Locale; segmentKey: string }
  | { code: 'missing_translated_block'; locale: Locale; segmentKey: string; blockId: string }
  /** A segment / block that exists only in the translation, for which the allowance gives no reason. */
  | { code: 'unexplained_translation_only_segment'; locale: Locale; segmentKey: string }
  | {
      code: 'unexplained_translation_only_block'
      locale: Locale
      segmentKey: string
      blockId: string
    }
  /** A segment key / block id is duplicated within the same locale (the correspondence is not uniquely determined). */
  | { code: 'duplicate_translation_key'; locale: Locale; path: string; key: string }
  /** The relative order of corresponding segments / blocks differs from the source text. */
  | {
      code: 'translation_order_mismatch'
      locale: Locale
      path: string
      expected: readonly string[]
      actual: readonly string[]
    }
  /** The allowance answered "explained", but the reason was empty. An exemption without a reason is not accepted. */
  | { code: 'empty_divergence_reason'; locale: Locale; where: string }

export type LocalizationValidationError =
  | { code: 'localization_validation_error'; issues: readonly ValidationIssue[] }
  | { code: 'invalid_localization'; issues: readonly LocalizationIssue[] }

/** The error when retrieval with an explicit locale was attempted but that translation does not exist yet. */
export type MissingTranslationError = {
  code: 'missing_translation'
  locale: Locale
  availableLocales: readonly Locale[]
}

/**
 * A place on the translation side that does not match the source text.
 *
 * By default all of them are violations (I8: a translation has the same structure as the source text). However, real
 * submitted manuscripts can have **intended divergences**, such as adding blocks not in the source text, dropping names
 * internal to the repository, or translating the contents of `\text{}` in math. Letting those through by "loosening the check"
 * would also let unintended omissions in translation through. So each divergence is passed to the allowance one at a time,
 * and **only those that could not be explained** remain as violations.
 */
export type TranslationDivergence =
  | { kind: 'translation_only_segment'; locale: Locale; segmentKey: string }
  | { kind: 'translation_only_block'; locale: Locale; segmentKey: string; blockId: string }
  | {
      kind: 'node_structure'
      locale: Locale
      segmentKey: string
      /** Block id (note id when comparing notes). */
      blockId: string
      /** One of `statement` / `proof` / `content` / `caption` / `body`. */
      field: string
      source: readonly StructuralNode[]
      translation: readonly StructuralNode[]
    }
  | {
      kind: 'block_meta'
      locale: Locale
      segmentKey: string
      blockId: string
      source: Readonly<Record<string, unknown>>
      translation: Readonly<Record<string, unknown>>
    }

/** The allowance's answer. If it answers that it explained, it must always attach **a non-empty reason**. */
export type DivergenceVerdict = { explained: false } | { explained: true; reason: string }

export type LocalizationAllowance = {
  /**
   * Keys of semantic metadata whose values may differ per translation (metadata written in prose, etc.).
   * **Values are not compared, but presence must always match** (a declaration disappearing on one side only is a loss).
   */
  localeSpecificMetaKeys?: readonly string[]
  /** Explanation of other divergences. When omitted, "explains nothing" = everything is a violation. */
  explain?: (divergence: TranslationDivergence) => DivergenceVerdict
}

/** Allowances per locale. A locale without a declaration permits no divergence at all. */
export type LocalizationAllowances = Readonly<Record<string, LocalizationAllowance>>

export const availableLocalesOf = <L extends string, M>(
  localized: LocalizedRevisionSnapshot<L, M>,
): readonly Locale[] => localized.localizations.map((entry) => entry.locale)

/**
 * Adapts an existing single-locale RevisionSnapshot into the localization aggregate.
 *
 * An existing project's `content/` / `notes/` can use the new entry point as a document with a single source locale
 * just by passing through this function. The original `RevisionSnapshot` itself is neither modified nor copied.
 */
export const asSingleLocaleRevision = <L extends string, M>(
  revision: RevisionSnapshot<L, M>,
  sourceLocale: Locale,
): LocalizedRevisionSnapshot<L, M> => ({
  documentId: revision.documentId,
  sourceLocale,
  localizations: [{ locale: sourceLocale, translatedFrom: null, translatedFromRevision: null, revision }],
})

/**
 * A representation for comparing document structure across locales. It does not embed the values themselves,
 * but takes a form that lets diagnostics identify what was compared.
 */
const kindOf = (value: unknown): string => {
  if (Array.isArray(value)) return `array(${value.length})`
  if (value === null) return 'null'
  return typeof value
}

const sameStringArray = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((value, index) => value === right[index])

/** Compares JSON-like semantic metadata, so that nothing other than presentation and wording is silently replaced. */
const deeplyEqual = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') {
    return false
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => deeplyEqual(value, right[index]))
    )
  }
  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const leftKeys = Object.keys(leftRecord).sort()
  const rightKeys = Object.keys(rightRecord).sort()
  return (
    sameStringArray(leftKeys, rightKeys) &&
    leftKeys.every((key) => deeplyEqual(leftRecord[key], rightRecord[key]))
  )
}

export type StructuralNode =
  | { type: 'math'; tex: string }
  | { type: 'displayMath'; tex: string }
  | { type: 'image'; assetKey: string }
  | { type: 'ref'; target: string }
  | { type: 'cite'; keys: readonly string[] }
  | { type: 'paragraph'; children: readonly StructuralNode[] }
  | { type: 'list'; items: readonly (readonly StructuralNode[])[] }
  | {
      type: 'diagram'
      groups: readonly { id: string; math: readonly string[] }[]
      boxes: readonly {
        id: string
        group: string | null
        column: number
        row: number
        math: readonly string[]
      }[]
      edges: readonly { from: string; to: string }[]
    }

/**
 * The node skeleton with the strings that change in translation removed.
 *
 * text / todo are locale-specific, and a paragraph / list made up only of them may change word order and
 * sentence splitting, so they are removed from the skeleton. On the other hand, in a paragraph / list containing
 * math, references, citations, or images, the parent-child relations themselves carry meaning, so the container is kept and compared.
 */
export const structuralNodesOf = <L extends string>(nodes: readonly Node<L>[]): StructuralNode[] => {
  const structural: StructuralNode[] = []
  for (const node of nodes) {
    switch (node.type) {
      case 'text':
      case 'todo':
        break
      case 'math':
        structural.push({ type: 'math', tex: node.tex })
        break
      case 'displayMath':
        structural.push({ type: 'displayMath', tex: node.tex })
        break
      case 'image':
        structural.push({ type: 'image', assetKey: node.assetKey })
        break
      case 'ref':
        structural.push({ type: 'ref', target: node.target })
        break
      case 'cite':
        structural.push({ type: 'cite', keys: node.keys })
        break
      case 'paragraph': {
        const children = structuralNodesOf(node.children)
        if (children.length > 0) structural.push({ type: 'paragraph', children })
        break
      }
      case 'list': {
        const items = node.items.map((item) => structuralNodesOf(item))
        if (items.some((item) => item.length > 0)) structural.push({ type: 'list', items })
        break
      }
      case 'diagram': {
        // For a diagram, the boxes, groups, edges, positions, and math in titles are the skeleton; only the running text of titles changes in translation.
        const mathOf = (title: readonly DiagramLabelNode[]): string[] =>
          title.flatMap((part) => (part.type === 'math' ? [part.tex] : []))
        structural.push({
          type: 'diagram',
          groups: node.groups.map((group) => ({ id: group.id, math: mathOf(group.title) })),
          boxes: node.boxes.map((box) => ({
            id: box.id,
            group: box.group ?? null,
            column: box.column,
            row: box.row,
            math: mathOf(box.title),
          })),
          edges: node.edges.map((edge) => ({ from: edge.from, to: edge.to })),
        })
        break
      }
    }
  }
  return structural
}

const theoremMetaOf = <L extends string, M>(block: Block<L, M>): Record<string, unknown> => {
  if (block.kind === 'heading' || block.kind === 'figure') return {}
  const {
    id: _id,
    labels: _labels,
    kind: _kind,
    title: _title,
    statement: _statement,
    proof: _proof,
    origin: _origin,
    // standing is a first-class field of the input language, so it does not go into the bag of semantic metadata
    // (it cannot be made something that may differ per translation via `localeSpecificMetaKeys`; it is checked separately below).
    standing: _standing,
    ...meta
  } = block
  return meta as Record<string, unknown>
}

/**
 * The comparison context. Carries the destination for collected issues together with the allowance declared for that locale.
 * It is a container only to avoid lengthening the argument list, and makes no decisions.
 */
type CompareContext = {
  locale: Locale
  issues: LocalizationIssue[]
  allowance: LocalizationAllowance | undefined
  segmentKey: string
}

const addDrift = (
  issues: LocalizationIssue[],
  locale: Locale,
  path: string,
  expected: unknown,
  actual: unknown,
): void => {
  issues.push({
    code: 'structural_drift',
    locale,
    path,
    expected: kindOf(expected),
    actual: kindOf(actual),
  })
}

/**
 * Passes one divergence to the allowance and returns whether it was explained.
 *
 * If it answered "explained" but the reason is empty, that is not an explanation, so it remains a violation
 * (with an exemption without a reason, the fact that a hole was opened in the check cannot be read later).
 */
const explainedByAllowance = (
  context: CompareContext,
  divergence: TranslationDivergence,
  where: string,
): boolean => {
  const verdict = context.allowance?.explain?.(divergence)
  if (verdict === undefined || !verdict.explained) return false
  if (verdict.reason.trim() === '') {
    context.issues.push({ code: 'empty_divergence_reason', locale: context.locale, where })
    return false
  }
  return true
}

const compareNodes = <L extends string>(
  source: readonly Node<L>[],
  translation: readonly Node<L>[],
  context: CompareContext,
  blockId: string,
  field: string,
  path: string,
): void => {
  const sourceStructure = structuralNodesOf(source)
  const translationStructure = structuralNodesOf(translation)
  if (deeplyEqual(sourceStructure, translationStructure)) return
  const divergence: TranslationDivergence = {
    kind: 'node_structure',
    locale: context.locale,
    segmentKey: context.segmentKey,
    blockId,
    field,
    source: sourceStructure,
    translation: translationStructure,
  }
  if (explainedByAllowance(context, divergence, path)) return
  addDrift(context.issues, context.locale, path, sourceStructure, translationStructure)
}

const compareNotes = <L extends string>(
  source: readonly Note<L>[] | undefined,
  translation: readonly Note<L>[] | undefined,
  context: CompareContext,
  path: string,
): void => {
  const sourceNotes = source ?? []
  const translationNotes = translation ?? []
  if (sourceNotes.length !== translationNotes.length) {
    addDrift(context.issues, context.locale, `${path}.length`, sourceNotes, translationNotes)
    return
  }
  sourceNotes.forEach((sourceNote, noteIndex) => {
    const translatedNote = translationNotes[noteIndex]
    if (translatedNote === undefined) return
    const notePath = `${path}[${noteIndex}]`
    if (sourceNote.id !== translatedNote.id) {
      addDrift(context.issues, context.locale, `${notePath}.id`, sourceNote.id, translatedNote.id)
    }
    if (!sameStringArray(sourceNote.targets, translatedNote.targets)) {
      addDrift(
        context.issues,
        context.locale,
        `${notePath}.targets`,
        sourceNote.targets,
        translatedNote.targets,
      )
    }
    // title is entirely locale-specific. body is compared with the same node boundaries as the body text.
    compareNodes(sourceNote.body, translatedNote.body, context, sourceNote.id, 'body', `${notePath}.body`)
  })
}

/**
 * Comparison of semantic metadata.
 *
 * Only for the keys listed in `localeSpecificMetaKeys` is **presence rather than value** compared (metadata written in prose
 * is subject to translation, but the declaration itself disappearing from one side is a loss).
 * The remaining keys must match exactly; if they differ, they are passed to the allowance.
 */
const compareMeta = <L extends string, M>(
  sourceBlock: Block<L, M>,
  translatedBlock: Block<L, M>,
  context: CompareContext,
  blockPath: string,
): void => {
  const sourceMeta = theoremMetaOf(sourceBlock)
  const translationMeta = theoremMetaOf(translatedBlock)
  const localeSpecific = new Set(context.allowance?.localeSpecificMetaKeys ?? [])
  for (const key of localeSpecific) {
    const inSource = sourceMeta[key] !== undefined
    const inTranslation = translationMeta[key] !== undefined
    if (inSource !== inTranslation) {
      addDrift(
        context.issues,
        context.locale,
        `${blockPath}.meta.${key}`,
        inSource ? 'declared' : 'absent',
        inTranslation ? 'declared' : 'absent',
      )
    }
  }
  const strip = (meta: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(Object.entries(meta).filter(([key]) => !localeSpecific.has(key)))
  const comparableSource = strip(sourceMeta)
  const comparableTranslation = strip(translationMeta)
  if (deeplyEqual(comparableSource, comparableTranslation)) return
  const divergence: TranslationDivergence = {
    kind: 'block_meta',
    locale: context.locale,
    segmentKey: context.segmentKey,
    blockId: sourceBlock.id,
    source: comparableSource,
    translation: comparableTranslation,
  }
  if (explainedByAllowance(context, divergence, `${blockPath}.meta`)) return
  addDrift(context.issues, context.locale, `${blockPath}.meta`, comparableSource, comparableTranslation)
}

const comparePairedBlock = <L extends string, M>(
  sourceBlock: Block<L, M>,
  translatedBlock: Block<L, M>,
  context: CompareContext,
  blockPath: string,
): void => {
  if (sourceBlock.kind !== translatedBlock.kind) {
    addDrift(context.issues, context.locale, `${blockPath}.kind`, sourceBlock.kind, translatedBlock.kind)
    return
  }
  if (!sameStringArray(sourceBlock.labels, translatedBlock.labels)) {
    addDrift(context.issues, context.locale, `${blockPath}.labels`, sourceBlock.labels, translatedBlock.labels)
  }
  if (sourceBlock.kind === 'heading' && translatedBlock.kind === 'heading') {
    if (sourceBlock.level !== translatedBlock.level) {
      addDrift(context.issues, context.locale, `${blockPath}.level`, sourceBlock.level, translatedBlock.level)
    }
    // TitleContent (both text and tex) is locale-specific. Shape validation is done by each locale's
    // RuntimeSchema, so it is not compared here.
    return
  }
  if (sourceBlock.kind === 'figure' && translatedBlock.kind === 'figure') {
    compareNodes(
      sourceBlock.content,
      translatedBlock.content,
      context,
      sourceBlock.id,
      'content',
      `${blockPath}.content`,
    )
    compareNodes(
      sourceBlock.caption ?? [],
      translatedBlock.caption ?? [],
      context,
      sourceBlock.id,
      'caption',
      `${blockPath}.caption`,
    )
    return
  }
  if (
    sourceBlock.kind !== 'heading' &&
    sourceBlock.kind !== 'figure' &&
    translatedBlock.kind !== 'heading' &&
    translatedBlock.kind !== 'figure'
  ) {
    // standing is language-independent structure. A main theorem becoming a sub-theorem in translation is not a matter of translation.
    if (standingOf(sourceBlock) !== standingOf(translatedBlock)) {
      addDrift(
        context.issues,
        context.locale,
        `${blockPath}.standing`,
        standingOf(sourceBlock),
        standingOf(translatedBlock),
      )
    }
    compareMeta(sourceBlock, translatedBlock, context, blockPath)
    compareNodes(
      sourceBlock.statement,
      translatedBlock.statement,
      context,
      sourceBlock.id,
      'statement',
      `${blockPath}.statement`,
    )
    compareNodes(
      sourceBlock.proof ?? [],
      translatedBlock.proof ?? [],
      context,
      sourceBlock.id,
      'proof',
      `${blockPath}.proof`,
    )
  }
}

/**
 * Builds an index looked up by key. If the same key appears twice the correspondence is not uniquely determined, so it is a violation
 * (silently overwriting with the last one would keep the leftover from appearing as "translation-only" and silence the check).
 */
const indexByKey = <T>(
  values: readonly T[],
  keyOf: (value: T) => string,
  locale: Locale,
  path: string,
  issues: LocalizationIssue[],
): Map<string, T> => {
  const index = new Map<string, T>()
  for (const value of values) {
    const key = keyOf(value)
    if (index.has(key)) {
      issues.push({ code: 'duplicate_translation_key', locale, path, key })
      continue
    }
    index.set(key, value)
  }
  return index
}

/** The relative order of what exists in both the source text and the translation matches. */
const compareOrder = (
  sourceKeys: readonly string[],
  translationKeys: readonly string[],
  locale: Locale,
  path: string,
  issues: LocalizationIssue[],
): void => {
  const shared = new Set(translationKeys)
  const expected = sourceKeys.filter((key) => shared.has(key))
  const sourceSet = new Set(sourceKeys)
  const actual = translationKeys.filter((key) => sourceSet.has(key))
  if (!sameStringArray(expected, actual)) {
    issues.push({ code: 'translation_order_mismatch', locale, path, expected, actual })
  }
}

const compareBlocks = <L extends string, M>(
  source: readonly Block<L, M>[],
  translation: readonly Block<L, M>[],
  context: CompareContext,
  path: string,
): void => {
  const translationIndex = indexByKey(
    translation,
    (block) => block.id,
    context.locale,
    path,
    context.issues,
  )
  source.forEach((sourceBlock, blockIndex) => {
    const translatedBlock = translationIndex.get(sourceBlock.id)
    if (translatedBlock === undefined) {
      context.issues.push({
        code: 'missing_translated_block',
        locale: context.locale,
        segmentKey: context.segmentKey,
        blockId: sourceBlock.id,
      })
      return
    }
    comparePairedBlock(sourceBlock, translatedBlock, context, `${path}[${blockIndex}]`)
  })
  const sourceIds = new Set(source.map((block) => block.id))
  for (const block of translation) {
    if (sourceIds.has(block.id)) continue
    const divergence: TranslationDivergence = {
      kind: 'translation_only_block',
      locale: context.locale,
      segmentKey: context.segmentKey,
      blockId: block.id,
    }
    if (explainedByAllowance(context, divergence, `${path}:${block.id}`)) continue
    context.issues.push({
      code: 'unexplained_translation_only_block',
      locale: context.locale,
      segmentKey: context.segmentKey,
      blockId: block.id,
    })
  }
  compareOrder(
    source.map((block) => block.id),
    translation.map((block) => block.id),
    context.locale,
    path,
    context.issues,
  )
}

const compareSegments = <L extends string, M>(
  source: readonly SegmentSnapshot<L, M>[],
  translation: readonly SegmentSnapshot<L, M>[],
  locale: Locale,
  allowance: LocalizationAllowance | undefined,
  issues: LocalizationIssue[],
): void => {
  const translationIndex = indexByKey(translation, (segment) => segment.key, locale, 'segments', issues)
  source.forEach((sourceSegment, segmentIndex) => {
    const translatedSegment = translationIndex.get(sourceSegment.key)
    if (translatedSegment === undefined) {
      issues.push({ code: 'missing_translated_segment', locale, segmentKey: sourceSegment.key })
      return
    }
    const segmentPath = `segments[${segmentIndex}]`
    const context: CompareContext = { locale, issues, allowance, segmentKey: sourceSegment.key }
    compareBlocks(sourceSegment.blocks, translatedSegment.blocks, context, `${segmentPath}.blocks`)
    compareNotes(sourceSegment.notes, translatedSegment.notes, context, `${segmentPath}.notes`)
  })
  const sourceKeys = new Set(source.map((segment) => segment.key))
  for (const segment of translation) {
    if (sourceKeys.has(segment.key)) continue
    const context: CompareContext = { locale, issues, allowance, segmentKey: segment.key }
    const divergence: TranslationDivergence = {
      kind: 'translation_only_segment',
      locale,
      segmentKey: segment.key,
    }
    if (!explainedByAllowance(context, divergence, `segments:${segment.key}`)) {
      issues.push({ code: 'unexplained_translation_only_segment', locale, segmentKey: segment.key })
      continue
    }
    // Even when a whole segment is allowed, a reason is required **for each block inside**.
    // Otherwise, merely adding blocks to an allowed file later would let them through without review.
    compareBlocks([], segment.blocks, context, `segments:${segment.key}.blocks`)
  }
  compareOrder(
    source.map((segment) => segment.key),
    translation.map((segment) => segment.key),
    locale,
    'segments',
    issues,
  )
}

/**
 * Validation of the aggregate invariants for a typed localized revision.
 *
 * Separating it from `validateLocalizedRevisionSnapshot`, which checks the shape of raw JSON, ensures that callers that
 * already have TypeScript types also always check the source locale, translated-from locales, and structural drift.
 */
export const validateLocalizedRevision = <L extends string, M>(
  localized: LocalizedRevisionSnapshot<L, M>,
  allowances: LocalizationAllowances = {},
): Result<LocalizedRevisionSnapshot<L, M>, LocalizationValidationError> => {
  // In TypeScript, Locale stays a string to preserve authors' literals. Some values bypass the boundary via `as` or
  // dynamic generation, so the typed entry point also rechecks the locale range.
  const localeValueIssues: ValidationIssue[] = []
  const checkLocale = (value: Locale, path: string): void => {
    const parsed = localeRuntimeSchema.safeParse(value)
    if (!parsed.success) localeValueIssues.push(...issuesOfZodError(parsed.error, path))
  }
  checkLocale(localized.sourceLocale, 'sourceLocale')
  localized.localizations.forEach((entry, index) => {
    checkLocale(entry.locale, `localizations[${index}].locale`)
    if (entry.translatedFrom !== null) {
      checkLocale(entry.translatedFrom, `localizations[${index}].translatedFrom`)
    }
  })
  if (localeValueIssues.length > 0) {
    return err({ code: 'localization_validation_error', issues: localeValueIssues })
  }

  const issues: LocalizationIssue[] = []
  const localeCounts = new Map<Locale, number>()
  for (const entry of localized.localizations) {
    localeCounts.set(entry.locale, (localeCounts.get(entry.locale) ?? 0) + 1)
  }
  for (const [locale, count] of localeCounts) {
    if (count > 1) issues.push({ code: 'duplicate_locale', locale })
  }

  const sourceEntries = localized.localizations.filter(
    (entry) => entry.locale === localized.sourceLocale,
  )
  if (sourceEntries.length === 0) {
    issues.push({ code: 'source_locale_missing', sourceLocale: localized.sourceLocale })
  }

  const localeByName = new Map(localized.localizations.map((entry) => [entry.locale, entry]))
  for (const entry of localized.localizations) {
    if (entry.revision.documentId !== localized.documentId) {
      issues.push({
        code: 'document_identity_mismatch',
        locale: entry.locale,
        expectedDocumentId: localized.documentId,
        actualDocumentId: entry.revision.documentId,
      })
    }
    if (entry.locale === localized.sourceLocale) {
      if (entry.translatedFrom !== null || entry.translatedFromRevision !== null) {
        issues.push({
          code: 'invalid_translation_source',
          locale: entry.locale,
          translatedFrom: entry.translatedFrom,
          reason: 'source_locale_must_not_have_translation_source',
        })
      }
      continue
    }
    if (entry.translatedFrom === null) {
      issues.push({
        code: 'invalid_translation_source',
        locale: entry.locale,
        translatedFrom: null,
        reason: 'translation_must_have_source',
      })
      continue
    }
    if (entry.translatedFromRevision === null) {
      issues.push({
        code: 'translation_revision_mismatch',
        locale: entry.locale,
        translatedFrom: entry.translatedFrom,
        expectedRevision: localeByName.get(entry.translatedFrom)?.revision.revision ?? -1,
        actualRevision: null,
      })
    }
    if (entry.translatedFrom === entry.locale) {
      issues.push({
        code: 'invalid_translation_source',
        locale: entry.locale,
        translatedFrom: entry.translatedFrom,
        reason: 'self_reference',
      })
    } else if (!localeByName.has(entry.translatedFrom)) {
      issues.push({
        code: 'invalid_translation_source',
        locale: entry.locale,
        translatedFrom: entry.translatedFrom,
        reason: 'unknown_locale',
      })
    }
    const sourceEntry = localeByName.get(entry.translatedFrom)
    if (sourceEntry !== undefined && entry.translatedFromRevision !== sourceEntry.revision.revision) {
      issues.push({
        code: 'translation_revision_mismatch',
        locale: entry.locale,
        translatedFrom: entry.translatedFrom,
        expectedRevision: sourceEntry.revision.revision,
        actualRevision: entry.translatedFromRevision,
      })
    }
  }

  // Follow each translated-from chain back to the source text. The reference wording for a translation may be in an intermediate
  // locale, but the structural basis is always the source locale. Cycles and chains that do not reach the source text are diagnosed separately.
  for (const entry of localized.localizations) {
    if (entry.locale === localized.sourceLocale || entry.translatedFrom === null) continue
    const visited = new Set<Locale>([entry.locale])
    let cursor: Locale | null = entry.translatedFrom
    let reachesSource = false
    while (cursor !== null) {
      if (cursor === localized.sourceLocale) {
        reachesSource = true
        break
      }
      if (visited.has(cursor)) {
        issues.push({
          code: 'invalid_translation_source',
          locale: entry.locale,
          translatedFrom: entry.translatedFrom,
          reason: 'cycle',
        })
        break
      }
      visited.add(cursor)
      const ancestor = localeByName.get(cursor)
      if (ancestor === undefined) break
      cursor = ancestor.translatedFrom
    }
    if (!reachesSource && !issues.some(
      (issue) =>
        issue.code === 'invalid_translation_source' &&
        issue.locale === entry.locale &&
        issue.reason === 'cycle',
    )) {
      issues.push({
        code: 'invalid_translation_source',
        locale: entry.locale,
        translatedFrom: entry.translatedFrom,
        reason: 'does_not_reach_source_locale',
      })
    }
  }

  const source = sourceEntries[0]
  if (source !== undefined) {
    for (const translation of localized.localizations) {
      if (translation.locale === localized.sourceLocale) continue
      compareSegments(
        source.revision.segments,
        translation.revision.segments,
        translation.locale,
        allowances[translation.locale],
        issues,
      )
    }
  }
  return issues.length === 0 ? ok(localized) : err({ code: 'invalid_localization', issues })
}

const localizedRevisionEnvelopeSchema = z
  .object({
    documentId: z.string().min(1),
    sourceLocale: localeRuntimeSchema,
    localizations: z
      .array(
        z
          .object({
            locale: localeRuntimeSchema,
            translatedFrom: localeRuntimeSchema.nullable(),
            translatedFromRevision: z.number().int().positive().nullable(),
            revision: z
              .object({
                documentId: z.string().min(1),
                revision: z.number().int().positive(),
                segments: z.array(
                  z
                    .object({
                      key: z.string().min(1),
                      blocks: z.array(z.unknown()),
                      notes: z.array(z.unknown()).optional(),
                    })
                    .strict(),
                ),
              })
              .strict(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()

const issuesOfZodError = (error: z.ZodError, prefix: string): ValidationIssue[] =>
  error.issues.map((issue) => ({
    path: [prefix, ...issue.path.map(String)].filter((part) => part !== '').join('.'),
    message: issue.message,
  }))

/**
 * The boundary that accepts raw JSON as a localized revision.
 *
 * The BCP 47 form of locales, the outer frame of revisions and segments, and the Block / Note of each locale go through
 * the RuntimeSchema. Skipping the latter would let the structural comparison miss a broken title shape in just a
 * translation, so every locale is always checked individually.
 */
export const validateLocalizedRevisionSnapshot = <L extends string = string, M = unknown>(
  value: unknown,
  runtimeSchema: RuntimeSchema<L, M> = createRuntimeSchema<L, M>(),
  where = 'localizedRevision',
  allowances: LocalizationAllowances = {},
): Result<LocalizedRevisionSnapshot<L, M>, LocalizationValidationError> => {
  const envelope = localizedRevisionEnvelopeSchema.safeParse(value)
  if (!envelope.success) {
    return err({ code: 'localization_validation_error', issues: issuesOfZodError(envelope.error, where) })
  }

  const validationIssues: ValidationIssue[] = []
  const localizations: LocalizedRevision<L, M>[] = []
  envelope.data.localizations.forEach((entry, localeIndex) => {
    const segments: SegmentSnapshot<L, M>[] = []
    entry.revision.segments.forEach((segment, segmentIndex) => {
      const segmentPath = `${where}.localizations[${localeIndex}].revision.segments[${segmentIndex}]`
      const blocks = runtimeSchema.validateBlocks(segment.blocks, `${segmentPath}.blocks`)
      const notes =
        segment.notes === undefined
          ? ok<readonly Note<L>[]>([])
          : runtimeSchema.validateNotes(segment.notes, `${segmentPath}.notes`)
      if (!blocks.success) validationIssues.push(...blocks.error)
      if (!notes.success) validationIssues.push(...notes.error)
      if (blocks.success && notes.success) {
        segments.push({
          key: segment.key,
          blocks: blocks.data,
          ...(segment.notes === undefined ? {} : { notes: notes.data }),
        })
      }
    })
    if (segments.length === entry.revision.segments.length) {
      localizations.push({
        locale: entry.locale,
        translatedFrom: entry.translatedFrom,
        translatedFromRevision: entry.translatedFromRevision,
        revision: {
          documentId: entry.revision.documentId,
          revision: entry.revision.revision,
          segments,
        },
      })
    }
  })
  if (validationIssues.length > 0) {
    return err({ code: 'localization_validation_error', issues: validationIssues })
  }
  return validateLocalizedRevision(
    {
      documentId: envelope.data.documentId,
      sourceLocale: envelope.data.sourceLocale,
      localizations,
    },
    allowances,
  )
}
