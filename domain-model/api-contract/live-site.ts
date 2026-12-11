/**
 * The delivery and upload contract (docs/domain-model.md §6, §9).
 *
 * Key points:
 *   - **The unit of upload is the segment; the unit of publication is a revision of the whole document**.
 *   - Diffs are not pushed. Only an invalidation notice "revision N was published" is sent; the viewer does the fetching.
 *   - `live-site` receives only the manifest and fragments of the Web artifact; it does not know Block / Node.
 */

import type { RevisionNumber } from '../resolved/resolved-document.ts'
import type { SegmentKey } from '../resolved/resolve.ts'
import type { LocalizationValidationError } from '../resolved/localized-revision.ts'
import type { MissingTranslationError } from '../resolved/localized-revision.ts'
import { err, ok, type Result } from '../result.ts'
import { localeRuntimeSchema } from '../structured-text/locale.ts'
import type { Locale } from '../structured-text/locale.ts'
import type { ValidationIssue } from '../structured-text/validate.ts'
import type { Block, Note } from '../structured-text/block.ts'

export type { RevisionNumber, SegmentKey }

export type DocumentManifest = {
  documentId: string
  revision: RevisionNumber
  publishedAt: string
  /** In document order. Only segments whose `contentHash` changed need to be refetched. */
  segments: readonly { key: SegmentKey; contentHash: string }[]
}

/**
 * The manifest of a published document fetched with an explicit locale.
 *
 * The existing `DocumentManifest` is kept for compatibility with single-locale delivery. The side that
 * delivers multiple locales uses this type and returns the selected locale and the translated-from locale,
 * so that the viewer does not perform an implicit fallback to the source text.
 */
export type LocalizedDocumentManifest = DocumentManifest & {
  sourceLocale: Locale
  locale: Locale
  translatedFrom: Locale | null
  translatedFromRevision: RevisionNumber | null
  availableLocales: readonly Locale[]
}

/** Events pushed over SSE. **They contain no diffs** (so as not to increase the state the server holds). */
export type LiveEvent =
  | { type: 'revision-published'; documentId: string; revision: RevisionNumber }
  | { type: 'heartbeat' }

/**
 * Segment upload.
 *
 * `upserts` is **a full replacement per key**. There are no rules for partial merging
 * (having them would create multiple "ways of writing that produce the same result" and increase entropy).
 *
 * `baseRevision` is an optimistic lock (settled in open question E-1). The premise is a single writer,
 * but this contract stays in the type so that a lost update can be detected and rejected.
 *
 * **Relation to a future requirement (seminar-style co-authoring)**: the extension where multiple authors
 * write one document and only one can edit at a time (handing over edit rights) can be satisfied
 * **only by additions, without breaking** this contract. Neither the input shape nor the full-replacement
 * rule changes; the only additions are
 *   (1) one error, `editing_right_not_held`, which rejects uploads from someone who does not hold the edit right
 *   (2) an entity representing the edit right itself
 * Since edits are serialized, merge rules are still unnecessary, and the optimistic lock keeps working as
 * a detector for the case "after the edit right was handed over, the previous holder sent an upload based
 * on an old revision". Details in docs/domain-model.md §16.
 */
export type UploadSegmentsInput = {
  documentId: string
  baseRevision: RevisionNumber
  upserts: readonly {
    key: SegmentKey
    blocks: readonly Block[]
    notes?: readonly Note[]
  }[]
  deletes: readonly SegmentKey[]
}

/**
 * The upload contract for localized segments.
 *
 * A separate entry point that does not break the existing single-locale upload. The receiving side passes
 * the source text of the same document / revision and this locale to `validateLocalizedRevisionSnapshot` /
 * `resolveLocalized`, and publishes the revision after settling the locale value, the translated-from
 * locale, and the structural match.
 */
export type UploadLocalizedSegmentsInput = UploadSegmentsInput & {
  sourceLocale: Locale
  locale: Locale
  translatedFrom: Locale | null
  translatedFromRevision: RevisionNumber | null
}

/** Enumerates the codes exhaustively per operation (docs/error-handling-strategy.md §3). */
export type UploadSegmentsError =
  | { code: 'document_not_found' }
  | { code: 'forbidden' }
  | { code: 'revision_conflict'; currentRevision: RevisionNumber }
  | { code: 'validation_error'; issues: readonly ValidationIssue[] }
  | { code: 'duplicate_label'; labels: readonly string[] }
  | { code: 'duplicate_block_id'; blockIds: readonly string[] }
  | { code: 'duplicate_note_id'; noteIds: readonly string[] }
  | { code: 'duplicate_segment_key'; keys: readonly SegmentKey[] }
  | { code: 'unresolved_reference'; references: readonly { fromBlockId: string; target: string }[] }
  | { code: 'orphan_note'; noteIds: readonly string[] }
  | { code: 'empty_document' }
  | { code: 'unknown_segment_key'; keys: readonly SegmentKey[] }
  | { code: 'internal_error' }

/**
 * Upload failures specific to the localization entry point. May be returned in addition to the usual upload errors.
 *
 * Including `LocalizationValidationError` as is keeps the upload contract from leaking locale format errors
 * in external JSON, a missing or duplicate source locale, a cyclic or unknown translated-from locale,
 * document / revision identity mismatches, and structural drift.
 */
export type UploadLocalizedSegmentsError =
  | UploadSegmentsError
  | LocalizationValidationError

export type GetManifestError =
  | { code: 'document_not_found' }
  | { code: 'forbidden' }
  | { code: 'not_published' }
  | { code: 'internal_error' }

/** A request to fetch a manifest on the live site with a selected locale. */
export type GetLocalizedManifestInput = { documentId: string; locale: Locale }

/** HTTP boundary validation of a locale-specific manifest request. Returns a Result instead of throwing. */
export const parseGetLocalizedManifestInput = (
  value: unknown,
): Result<GetLocalizedManifestInput, LocalizationValidationError> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return err({
      code: 'localization_validation_error',
      issues: [{ path: '', message: 'the request must be an object' }],
    })
  }
  const input = value as { documentId?: unknown; locale?: unknown }
  const issues: ValidationIssue[] = []
  if (typeof input.documentId !== 'string' || input.documentId.length === 0) {
    issues.push({ path: 'documentId', message: 'documentId must be a non-empty string' })
  }
  const locale = localeRuntimeSchema.safeParse(input.locale)
  if (!locale.success) {
    issues.push(...locale.error.issues.map((issue) => ({ path: 'locale', message: issue.message })))
  }
  if (issues.length > 0 || !locale.success) {
    return err({ code: 'localization_validation_error', issues })
  }
  return ok({ documentId: input.documentId as string, locale: locale.data })
}

/** Failures of a locale-specific manifest. No implicit fallback to the source text is included. */
export type GetLocalizedManifestError =
  | GetManifestError
  | MissingTranslationError
  | LocalizationValidationError

export type GetFragmentError =
  | { code: 'document_not_found' }
  | { code: 'forbidden' }
  | { code: 'revision_not_found' }
  | { code: 'segment_not_found' }
  | { code: 'internal_error' }
