/**
 * The entry point that resolves a localized revision for a specified locale.
 *
 * It does not duplicate the implementation of numbering, reference resolution, or note placement. It passes
 * the existing `RevisionSnapshot` of the selected locale as is to `resolve` / `resolveTolerantly`, and only adds
 * the locale context to the resolved document.
 */

import { err, ok, type Result } from '../result.ts'
import { localeRuntimeSchema, type Locale } from '../structured-text/locale.ts'
import {
  availableLocalesOf,
  type LocalizationAllowances,
  type LocalizedRevisionSnapshot,
  type LocalizationValidationError,
  type MissingTranslationError,
  validateLocalizedRevision,
} from './localized-revision.ts'
import {
  resolve,
  resolveTolerantly,
  type ResolveError,
  type ResolveOptions,
  type Resolution,
} from './resolve.ts'
import type { ResolvedDocument } from './resolved-document.ts'

export type LocalizedResolvedDocument = ResolvedDocument & {
  sourceLocale: Locale
  locale: Locale
  availableLocales: readonly Locale[]
  translatedFrom: Locale | null
  translatedFromRevision: number | null
}

export type LocalizedResolution = Omit<Resolution, 'document'> & {
  document: LocalizedResolvedDocument
}

export type LocalizedResolveError = LocalizationValidationError | MissingTranslationError | ResolveError

/** The locale requested through the public API is also checked against the same range as the localization aggregate. */
const validateRequestedLocale = (locale: string): Result<Locale, LocalizationValidationError> => {
  const parsed = localeRuntimeSchema.safeParse(locale)
  return parsed.success
    ? ok(parsed.data)
    : err({
        code: 'localization_validation_error',
        issues: parsed.error.issues.map((issue) => ({ path: 'locale', message: issue.message })),
      })
}

const selectRevision = <L extends string, M>(
  localized: LocalizedRevisionSnapshot<L, M>,
  locale: Locale,
): Result<
  {
    revision: LocalizedRevisionSnapshot<L, M>['localizations'][number]['revision']
    translatedFrom: Locale | null
    translatedFromRevision: number | null
    availableLocales: readonly Locale[]
  },
  MissingTranslationError
> => {
  const availableLocales = availableLocalesOf(localized)
  const entry = localized.localizations.find((candidate) => candidate.locale === locale)
  return entry === undefined
    ? err({ code: 'missing_translation', locale, availableLocales })
    : ok({
        revision: entry.revision,
        translatedFrom: entry.translatedFrom,
        translatedFromRevision: entry.translatedFromRevision,
        availableLocales,
      })
}

const withLocale = (
  document: ResolvedDocument,
  sourceLocale: Locale,
  locale: Locale,
  translatedFrom: Locale | null,
  translatedFromRevision: number | null,
  availableLocales: readonly Locale[],
): LocalizedResolvedDocument => ({
  ...document,
  sourceLocale,
  locale,
  translatedFrom,
  translatedFromRevision,
  availableLocales,
})

/**
 * Strict localized resolution. Returns a resolved document only when both the invariants of the localization
 * aggregate and the reference / numbering invariants within the selected locale hold.
 */
export const resolveLocalized = <L extends string, M>(
  localized: LocalizedRevisionSnapshot<L, M>,
  locale: Locale,
  options: ResolveOptions,
  allowances: LocalizationAllowances = {},
): Result<LocalizedResolvedDocument, LocalizedResolveError> => {
  const requestedLocale = validateRequestedLocale(locale)
  if (!requestedLocale.success) return err(requestedLocale.error)
  const validated = validateLocalizedRevision(localized, allowances)
  if (!validated.success) return err(validated.error)
  const selected = selectRevision(localized, requestedLocale.data)
  if (!selected.success) return err(selected.error)
  const resolved = resolve(selected.data.revision, options)
  if (!resolved.success) return err(resolved.error)
  return ok(
    withLocale(
      resolved.data,
      localized.sourceLocale,
      requestedLocale.data,
      selected.data.translatedFrom,
      selected.data.translatedFromRevision,
      selected.data.availableLocales,
    ),
  )
}

/**
 * Tolerant localized resolution.
 *
 * If the locale aggregate itself is broken, or the requested locale is missing, the basis of comparison and the input
 * cannot be determined, so it is a Result error. If the aggregate is correct, then for defects within the selected document
 * it always returns the document and diagnostics, just like the existing `resolveTolerantly`.
 */
export const resolveLocalizedTolerantly = <L extends string, M>(
  localized: LocalizedRevisionSnapshot<L, M>,
  locale: Locale,
  options: ResolveOptions,
  allowances: LocalizationAllowances = {},
): Result<LocalizedResolution, LocalizationValidationError | MissingTranslationError> => {
  const requestedLocale = validateRequestedLocale(locale)
  if (!requestedLocale.success) return err(requestedLocale.error)
  const validated = validateLocalizedRevision(localized, allowances)
  if (!validated.success) return err(validated.error)
  const selected = selectRevision(localized, requestedLocale.data)
  if (!selected.success) return err(selected.error)
  const resolution = resolveTolerantly(selected.data.revision, options)
  return ok({
    ...resolution,
    document: withLocale(
      resolution.document,
      localized.sourceLocale,
      requestedLocale.data,
      selected.data.translatedFrom,
      selected.data.translatedFromRevision,
      selected.data.availableLocales,
    ),
  })
}
