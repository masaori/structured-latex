/**
 * L1 (input language): the language tag in which a document is read.
 *
 * `Locale` is not an attribute of translated wording but a domain value that says in which
 * language the same document structure is read. Its range is limited to the subset of BCP 47
 * language tags needed in practice: a language subtag first, optionally followed by
 * `-`-separated subtags corresponding to script / region / variant. Empty strings, empty
 * subtags, and values containing whitespace are not accepted.
 *
 * TypeScript's `string` alone cannot express the range at the JSON boundary, so at the boundary
 * values always go through `localeRuntimeSchema`. To keep the convenience of literal types for
 * authors, the type itself is not made a branded string.
 */

import { z } from 'zod'

export type Locale = string

/**
 * The language[-subtag...] form of BCP 47 that this model needs.
 *
 * Private-use-only tags (`x-...`) and grandfathered tags are not accepted at this entry point,
 * which expresses the availability of translations. This lets ambiguous values such as `ja--JP`
 * or `english` be rejected early at the JSON boundary.
 */
export const BCP_47_LOCALE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/

/**
 * BCP 47 is case-insensitive, so values used for identity are limited to the canonical spelling.
 * To keep `ja` and `JA`, or `en-US` and `en-us`, from coexisting as separate locales, non-canonical
 * spellings are rejected at the boundary rather than normalized and stored by the caller.
 */
export const canonicalLocaleOf = (locale: string): string | null => {
  try {
    return Intl.getCanonicalLocales(locale)[0] ?? null
  } catch {
    return null
  }
}

export const localeRuntimeSchema = z
  .string()
  .regex(BCP_47_LOCALE_PATTERN, 'locale must be in the BCP 47 form language[-subtag...]')
  .superRefine((locale, context) => {
    const canonical = canonicalLocaleOf(locale)
    if (canonical === null) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'locale must be a valid BCP 47 tag' })
    } else if (canonical !== locale) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: `locale must be given in its canonical spelling ${canonical}`,
      })
    }
  })
