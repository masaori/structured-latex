/**
 * Shared loading of a project's `content/` and `notes/`.
 *
 * A generalization of the predecessor implementation (`structured-latex/tools/content-modules.ts`).
 * **Ascending file-name order is document order**; this is the file-system realization of the general rule
 * that segments are ordered by ascending key (docs/domain-model.md F1, §9.4).
 *
 * Extraction does not parse the source; it actually imports the modules and reads the values
 * (so that the runtime values themselves are authoritative).
 */

import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import {
  compileDocumentStructure,
  createRuntimeSchema,
  type Block,
  type DocumentStructure,
  type Note,
  type Section,
} from '../../domain-model/index.ts'

export type ContentSourceKind = 'blocks' | 'sections' | 'documentStructure'
export type LoadedBlockFile = {
  file: string
  blocks: readonly Block[]
  sourceKind: ContentSourceKind
}
export type LoadedNoteFile = { file: string; notes: readonly Note[] }

const isSourceFile = (fileName: string): boolean =>
  fileName.endsWith('.ts') && !fileName.endsWith('.d.ts')

/** Returns the source file names directly under dir in ascending order (= document order). */
export const listSourceFiles = (dir: string): string[] => {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter(isSourceFile).sort()
}

const loadDefaultExport = async (dir: string, fileName: string): Promise<unknown> => {
  const module: { default?: unknown } = await import(pathToFileURL(join(dir, fileName)).href)
  return module.default
}

export const contentDirOf = (projectDir: string): string => join(projectDir, 'content')
export const notesDirOf = (projectDir: string): string => join(projectDir, 'notes')

/** Reads all files in `content/` in document order. Fails if a default export is not an array. */
export const loadContentFiles = async (projectDir: string): Promise<LoadedBlockFile[]> => {
  return loadBlockFiles(contentDirOf(projectDir))
}

/** Reads an arbitrary content directory in document order (for translation locales). */
export const loadBlockFiles = async (dir: string): Promise<LoadedBlockFile[]> => {
  const loaded: LoadedBlockFile[] = []
  for (const file of listSourceFiles(dir)) {
    const source = await loadDefaultExport(dir, file)
    if (Array.isArray(source) && (source.length === 0 || !source.every((value) =>
      typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'section'
    ))) {
      loaded.push({ file, blocks: source as readonly Block[], sourceKind: 'blocks' })
      continue
    }
    const document: DocumentStructure = Array.isArray(source)
      ? { kind: 'documentStructure', sections: source as readonly Section[] }
      : source as DocumentStructure
    const sourceKind: ContentSourceKind = Array.isArray(source)
      ? 'sections'
      : 'documentStructure'
    const schema = createRuntimeSchema({ unknownBlockMeta: 'passthrough' })
    const validated = schema.validateDocumentStructure(document, file)
    if (!validated.success) {
      throw new TypeError(`invalid document structure in ${file}:
${JSON.stringify(validated.error, null, 2)}`)
    }
    const compiled = compileDocumentStructure(validated.data)
    if (!compiled.success) {
      throw new TypeError(`cannot normalize the document structure in ${file}:
${JSON.stringify(compiled.error, null, 2)}`)
    }
    loaded.push({ file, blocks: compiled.data.blocks, sourceKind })
  }
  return loaded
}

/** Reads all files in `notes/`. If the directory does not exist, returns none. */
export const loadNoteFiles = async (projectDir: string): Promise<LoadedNoteFile[]> => {
  return loadNotesFiles(notesDirOf(projectDir))
}

/** Reads an arbitrary notes directory (for translation locales). */
export const loadNotesFiles = async (dir: string): Promise<LoadedNoteFile[]> => {
  const loaded: LoadedNoteFile[] = []
  for (const file of listSourceFiles(dir)) {
    const notes = await loadDefaultExport(dir, file)
    if (!Array.isArray(notes)) {
      throw new TypeError(`the default export of ${file} must be an array`)
    }
    loaded.push({ file, notes: notes as readonly Note[] })
  }
  return loaded
}
