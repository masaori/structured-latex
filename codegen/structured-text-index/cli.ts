#!/usr/bin/env node
/**
 * Generator of the label union type and the document-aggregating module (a generalization of the predecessor implementation's `tools/generate-index.ts`).
 *
 *   node codegen/structured-text-index/cli.ts --project <dir>           generate (write)
 *   node codegen/structured-text-index/cli.ts --project <dir> --check   only check that the files on disk match
 *
 * `<dir>` is the directory of a project that has `content/` (and optionally `notes/`).
 * The generated files are `<dir>/labels.generated.ts` and `<dir>/document.generated.ts`.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve as resolvePath } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  contentDirOf,
  listSourceFiles,
  loadBlockFiles,
  loadContentFiles,
  loadNoteFiles,
  loadNotesFiles,
  notesDirOf,
} from './content-modules.ts'
import { directoryFromProject, loadProjectLocalizationConfig } from './locales.ts'
import { renderDocument, renderLabels, type TranslationRender } from './render.ts'
import {
  DEFAULT_NUMBERING_POLICY,
  createRuntimeSchema,
  resolveLocalized,
  validateLocalizedRevisionSnapshot,
} from '../../domain-model/index.ts'
import type {
  LocalizationAllowance,
  LocalizationAllowances,
  LocalizedRevision,
  Note,
} from '../../domain-model/index.ts'

const systemDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

const projectIndex = process.argv.indexOf('--project')
const projectArg = projectIndex >= 0 ? process.argv[projectIndex + 1] : undefined
if (projectArg === undefined) {
  console.error('usage: node codegen/structured-text-index/cli.ts --project <dir> [--check]')
  process.exit(1)
}
const projectDir = resolvePath(process.cwd(), projectArg)
const checkOnly = process.argv.includes('--check')

const labelsPath = join(projectDir, 'labels.generated.ts')
const documentPath = join(projectDir, 'document.generated.ts')

/**
 * One-time seeding. `content/*.ts` imports `labels.generated.ts`, so it cannot be loaded
 * while no generated file exists (chicken and egg). Write an empty union once, then load.
 * Types are erased, so this seeding never affects loading at runtime.
 */
if (!existsSync(labelsPath) && !checkOnly) {
  writeFileSync(labelsPath, renderLabels([]), 'utf8')
  console.log(`seeded: created ${labelsPath} empty (it is overwritten with the actual labels next)`)
}

const contentFiles = listSourceFiles(contentDirOf(projectDir))
const noteFiles = listSourceFiles(notesDirOf(projectDir))
if (contentFiles.length === 0) {
  console.error(`${contentDirOf(projectDir)} contains no source files`)
  process.exit(1)
}

type LabelOrigin = { label: string; blockId: string; file: string }

const origins: LabelOrigin[] = []
const loadedSourceContent = await loadContentFiles(projectDir)
for (const { file, blocks } of loadedSourceContent) {
  for (const block of blocks) {
    for (const label of block.labels) origins.push({ label, blockId: block.id, file })
  }
}

// Duplicate labels break unique reference resolution (it is undetermined which block is meant). The same check
// also runs at compile time via document.generated.ts, but this one keeps the generated files themselves from breaking.
const seen = new Map<string, LabelOrigin>()
const duplicates: string[] = []
for (const origin of origins) {
  const previous = seen.get(origin.label)
  if (previous !== undefined) {
    duplicates.push(
      `  ${origin.label}: ${previous.file}:${previous.blockId} and ${origin.file}:${origin.blockId}`,
    )
    continue
  }
  seen.set(origin.label, origin)
}
if (duplicates.length > 0) {
  console.error(`duplicate labels:\n${duplicates.join('\n')}`)
  process.exit(1)
}

const labels = [...seen.keys()].sort()
if (labels.length === 0) {
  console.error('no labels could be extracted from content/ (the loading path is most likely broken)')
  process.exit(1)
}

/**
 * If translations are configured, validate every locale against the source text using the actual values.
 * Label generation reads only the source text (having translations redeclare the same labels would break global uniqueness),
 * while per-locale structural mismatches, wrong translated-from, and missing parts are always rejected here.
 */
const localizationConfig = await loadProjectLocalizationConfig(projectDir)
const sourceSegments = loadedSourceContent.map(({ file, blocks }) => ({
  key: file,
  blocks,
  notes: [] as readonly Note[],
}))
const sourceNotes = await loadNoteFiles(projectDir)
for (const segment of sourceSegments) {
  segment.notes = sourceNotes.find((notes) => notes.file === segment.key)?.notes ?? []
}
const localizations: LocalizedRevision[] = [
  {
    locale: localizationConfig.sourceLocale,
    translatedFrom: null,
    translatedFromRevision: null,
    revision: { documentId: '__codegen__', revision: 1, segments: sourceSegments },
  },
]
const allowances: Record<string, LocalizationAllowance> = {}
const translationRenders: TranslationRender[] = []
/** Labels of blocks that exist only in translation locales (added to the generated union type). */
const translationOnlyLabels = new Set<string>()
const sourceBlockIds = new Set(sourceSegments.flatMap((segment) => segment.blocks.map((b) => b.id)))
for (const translation of localizationConfig.translations) {
  const contentDir = directoryFromProject(projectDir, translation.contentDir)
  const content = await loadBlockFiles(contentDir)
  const notes = translation.notesDir === undefined
    ? []
    : await loadNotesFiles(directoryFromProject(projectDir, translation.notesDir))
  if (translation.allowance !== undefined) allowances[translation.locale] = translation.allowance
  translationRenders.push({
    locale: translation.locale,
    contentDir: translation.contentDir,
    files: listSourceFiles(contentDir),
  })
  for (const { blocks } of content) {
    for (const block of blocks) {
      if (sourceBlockIds.has(block.id)) continue
      for (const label of block.labels) translationOnlyLabels.add(label)
    }
  }
  localizations.push({
    locale: translation.locale,
    translatedFrom: translation.translatedFrom,
    translatedFromRevision: 1,
    revision: {
      documentId: '__codegen__',
      revision: 1,
      segments: content.map(({ file, blocks }) => ({
        key: file,
        blocks,
        notes: notes.find((note) => note.file === file)?.notes ?? [],
      })),
    },
  })
}

// If a translation-only label collides with a source-text label, it is undetermined which version's block it points to.
const collidingLabels = [...translationOnlyLabels].filter((label) => seen.has(label)).sort()
if (collidingLabels.length > 0) {
  console.error(`labels of translation-only blocks collide with source-text labels:\n  ${collidingLabels.join('\n  ')}`)
  process.exit(1)
}

const localizationAllowances: LocalizationAllowances = allowances
const localizedSnapshot = validateLocalizedRevisionSnapshot(
  {
    documentId: '__codegen__',
    sourceLocale: localizationConfig.sourceLocale,
    localizations,
  },
  // The generator does not know the keys of project-specific metadata. As in the generic preview,
  // it checks the known vocabulary but does not drop unknown semantic metadata carried by theorem-like blocks.
  createRuntimeSchema({ unknownBlockMeta: 'passthrough' }),
  'localization',
  localizationAllowances,
)
if (!localizedSnapshot.success) {
  console.error(`localization input validation failed:\n${JSON.stringify(localizedSnapshot.error, null, 2)}`)
  process.exit(1)
}
for (const locale of localizedSnapshot.data.localizations) {
  const localized = resolveLocalized(
    localizedSnapshot.data,
    locale.locale,
    { numbering: DEFAULT_NUMBERING_POLICY, audience: 'publication' },
    localizationAllowances,
  )
  if (!localized.success) {
    console.error(`localization validation failed (${locale.locale}):\n${JSON.stringify(localized.error, null, 2)}`)
    process.exit(1)
  }
}

/** Import specifier pointing from the generated files to domain-model (POSIX separators, always relative). */
const domainModelSpecifier = (() => {
  const raw = relative(projectDir, join(systemDir, 'domain-model', 'index.ts')).split('\\').join('/')
  return raw.startsWith('.') ? raw : `./${raw}`
})()

const sortedTranslationOnlyLabels = [...translationOnlyLabels].sort()
const outputs = [
  {
    path: labelsPath,
    rendered: renderLabels(labels, sortedTranslationOnlyLabels),
    what:
      `${labels.length} labels` +
      (sortedTranslationOnlyLabels.length === 0
        ? ''
        : ` + ${sortedTranslationOnlyLabels.length} translation-only labels`),
  },
  {
    path: documentPath,
    rendered: renderDocument({
      domainModelSpecifier,
      contentFiles,
      structuredContent: Object.fromEntries(
        loadedSourceContent
          .filter(({ sourceKind }) => sourceKind !== 'blocks')
          .map(({ file, sourceKind }) => [
            file,
            sourceKind as 'sections' | 'documentStructure',
          ]),
      ),
      noteFiles,
      translations: translationRenders,
    }),
    what:
      `${contentFiles.length} content + ${noteFiles.length} notes files` +
      (translationRenders.length === 0
        ? ''
        : ` + ${translationRenders.reduce((n, t) => n + t.files.length, 0)} translated files`),
  },
]

// The generated files must be included in type checking. Nothing imports document.generated.ts, so if it
// falls out of `include`, **all cross-file checks silently stop working** (this actually happened in the predecessor implementation).
const projectTsconfig = join(projectDir, 'tsconfig.json')
if (existsSync(projectTsconfig)) {
  const source = readFileSync(projectTsconfig, 'utf8')
  for (const required of ['labels.generated.ts', 'document.generated.ts']) {
    if (!source.includes(`"${required}"`)) {
      console.error(
        `${projectTsconfig} does not include ${required} in "include"` +
          ' (if the generated files fall out of type checking, the checks are silently disabled)',
      )
      process.exit(1)
    }
  }
}

if (checkOnly) {
  for (const output of outputs) {
    let current: string | null = null
    try {
      current = readFileSync(output.path, 'utf8')
    } catch {
      current = null
    }
    if (current !== output.rendered) {
      console.error(
        `${output.path} does not match the actual content/ and notes/.` +
          `\n  fix: node codegen/structured-text-index/cli.ts --project ${projectArg}`,
      )
      process.exit(1)
    }
  }
  console.log(`generated files are up to date (${outputs.map((o) => o.what).join(', ')})`)
} else {
  for (const output of outputs) writeFileSync(output.path, output.rendered, 'utf8')
  console.log(`generated ${outputs.map((o) => `${o.path.split('/').pop()} (${o.what})`).join(', ')}`)
}
