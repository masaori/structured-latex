/**
 * Integration test that checks the path from input to resolved document end to end.
 *
 * Unit tests look at each stage separately, but that the path "load what the author wrote, validate it at runtime, resolve it"
 * is connected can only be checked end to end. The target is `examples/minimal-document/`.
 */

import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { DEFAULT_NUMBERING_POLICY, resolve } from '../../domain-model/index.ts'
import type { SegmentSnapshot } from '../../domain-model/index.ts'
import { runtimeSchema } from '../../examples/minimal-document/schema.ts'
import { loadContentFiles, loadNoteFiles } from './content-modules.ts'

const systemDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const projectDir = join(systemDir, 'examples', 'minimal-document')

const loadSegments = async (): Promise<SegmentSnapshot[]> => {
  const content = await loadContentFiles(projectDir)
  const notes = await loadNoteFiles(projectDir)
  return content.map(({ file, blocks }) => ({
    key: file,
    blocks,
    notes: notes.find((note) => note.file === file)?.notes ?? [],
  }))
}

test('what the author wrote passes runtime validation', async () => {
  for (const { file, blocks } of await loadContentFiles(projectDir)) {
    const result = runtimeSchema.validateBlocks(blocks, file)
    assert.equal(result.success, true, JSON.stringify(result.success ? [] : result.error))
  }
  for (const { file, notes } of await loadNoteFiles(projectDir)) {
    const result = runtimeSchema.validateNotes(notes, file)
    assert.equal(result.success, true, JSON.stringify(result.success ? [] : result.error))
  }
})

test('the real input resolves to a resolved document, with numbering and references settled', async () => {
  const result = resolve(
    { documentId: 'minimal', revision: 1, segments: await loadSegments() },
    { numbering: DEFAULT_NUMBERING_POLICY, audience: 'publication' },
  )
  assert.equal(result.success, true, JSON.stringify(result.success ? '' : result.error))
  if (!result.success) return

  // Document order (ascending segment key × array order) and numbering.
  assert.deepEqual(
    result.data.blocks.map((block) => `${block.kind}:${block.number?.display ?? '-'}`),
    ['heading:1', 'definition:1.1', 'heading:2', 'theorem:2.1', 'figure:2.1'],
  )

  // Figures use a counter separate from theorem-like blocks, so the same "2.1" is not a collision.
  const figure = result.data.blocks.find((block) => block.kind === 'figure')
  assert.equal(figure?.kind === 'figure' && figure.caption !== null, true)

  // In the publication target, notes are not placed (I5).
  assert.deepEqual(result.data.notesByBlockId, {})

  // The outline contains headings only.
  assert.deepEqual(
    result.data.outline.map((entry) => entry.blockId),
    ['intro_heading', 'main_heading'],
  )
})

test('in working, notes are placed from the same input', async () => {
  const result = resolve(
    { documentId: 'minimal', revision: 1, segments: await loadSegments() },
    { numbering: DEFAULT_NUMBERING_POLICY, audience: 'working' },
  )
  assert.equal(result.success, true)
  assert.equal(
    result.success && result.data.notesByBlockId['main_theorem_limit']?.[0]?.noteId,
    'note_main_theorem_limit_background',
  )
})
