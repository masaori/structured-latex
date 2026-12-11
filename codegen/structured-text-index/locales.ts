/**
 * Loading of the translation sources a project declares.
 *
 * `content/` / `notes/` are always in the source locale, and an existing project without a config
 * implicitly has Japanese only. Only projects that add translations place a `locales.config.ts`
 * that states the input directories and the translated-from locale of each translation.
 */

import { existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'

import type { LocalizationAllowance } from '../../domain-model/resolved/localized-revision.ts'
import type { Locale } from '../../domain-model/structured-text/locale.ts'

export type TranslationSource = {
  locale: Locale
  translatedFrom: Locale
  /** Path relative to the project root. */
  contentDir: string
  /** If omitted, the translation has no notes. */
  notesDir?: string
  /**
   * The differences from the source text that this project allows **with a reason**.
   *
   * If omitted, no difference is allowed (the default is the strict structural match of I8). Even when declared,
   * a single remaining difference that the declared rules cannot explain is a violation.
   */
  allowance?: LocalizationAllowance
}

export type ProjectLocalizationConfig = {
  sourceLocale: Locale
  translations: readonly TranslationSource[]
}

export const LEGACY_JAPANESE_LOCALIZATION: ProjectLocalizationConfig = {
  sourceLocale: 'ja',
  translations: [],
}

const isRelativeDirectory = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && !value.startsWith('/') && !value.split('/').includes('..')

const invalid = (message: string): never => {
  throw new TypeError(`invalid locales.config.ts: ${message}`)
}

const parseConfig = (value: unknown): ProjectLocalizationConfig => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) invalid('must be an object')
  const config = value as { sourceLocale?: unknown; translations?: unknown }
  const sourceLocale = config.sourceLocale
  const translations = config.translations
  if (typeof sourceLocale !== 'string' || sourceLocale.length === 0) {
    invalid('sourceLocale must be a non-empty string')
  }
  if (!Array.isArray(translations)) invalid('translations must be an array')
  const parsedSourceLocale = sourceLocale as string
  const parsedTranslations = translations as unknown[]
  return {
    sourceLocale: parsedSourceLocale,
    translations: parsedTranslations.map((translation, index): TranslationSource => {
      if (typeof translation !== 'object' || translation === null || Array.isArray(translation)) {
        invalid(`translations[${index}] must be an object`)
      }
      const entry = translation as Record<string, unknown>
      const locale = entry.locale
      const translatedFrom = entry.translatedFrom
      const contentDir = entry.contentDir
      const notesDir = entry.notesDir
      const allowance = entry.allowance
      if (typeof locale !== 'string' || locale.length === 0) {
        invalid(`translations[${index}].locale must be a non-empty string`)
      }
      if (typeof translatedFrom !== 'string' || translatedFrom.length === 0) {
        invalid(`translations[${index}].translatedFrom must be a non-empty string`)
      }
      if (!isRelativeDirectory(contentDir)) {
        invalid(`translations[${index}].contentDir must be a relative path under the project root`)
      }
      if (notesDir !== undefined && !isRelativeDirectory(notesDir)) {
        invalid(`translations[${index}].notesDir must be a relative path under the project root`)
      }
      if (allowance !== undefined) {
        if (typeof allowance !== 'object' || allowance === null || Array.isArray(allowance)) {
          invalid(`translations[${index}].allowance must be an object`)
        }
        const declared = allowance as { localeSpecificMetaKeys?: unknown; explain?: unknown }
        if (
          declared.localeSpecificMetaKeys !== undefined &&
          (!Array.isArray(declared.localeSpecificMetaKeys) ||
            declared.localeSpecificMetaKeys.some((key) => typeof key !== 'string' || key === ''))
        ) {
          invalid(`translations[${index}].allowance.localeSpecificMetaKeys must be an array of non-empty strings`)
        }
        if (declared.explain !== undefined && typeof declared.explain !== 'function') {
          invalid(`translations[${index}].allowance.explain must be a function`)
        }
      }
      return {
        locale: locale as string,
        translatedFrom: translatedFrom as string,
        contentDir: contentDir as string,
        ...(notesDir === undefined ? {} : { notesDir: notesDir as string }),
        ...(allowance === undefined ? {} : { allowance: allowance as LocalizationAllowance }),
      }
    }),
  }
}

/** Without a config, the project is treated as having only source locale ja (compatible with existing projects). */
export const loadProjectLocalizationConfig = async (
  projectDir: string,
): Promise<ProjectLocalizationConfig> => {
  const path = join(projectDir, 'locales.config.ts')
  if (!existsSync(path)) return LEGACY_JAPANESE_LOCALIZATION
  const module: { default?: unknown } = await import(pathToFileURL(path).href)
  return parseConfig(module.default)
}

/** Double-checks that a configured relative directory does not escape the project root. */
export const directoryFromProject = (projectDir: string, path: string): string => {
  const directory = join(projectDir, path)
  if (relative(projectDir, directory).split('/').includes('..')) {
    invalid(`${path} points outside the project root`)
  }
  return directory
}
