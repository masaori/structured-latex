/**
 * Unit tests for tolerant resolution (`resolveTolerantly`).
 *
 * There are two properties to check:
 *   1. **It returns the document even when broken** (the condition for the writing-support screen not to crash)
 *   2. **It does not discard the fact of breakage** (unresolved references stay in the body as nodes, and orphan notes stay too)
 *
 * It also verifies that strict `resolve` returns an error for the same input
 * (a guarantee that both go through the same implementation and differ only in "how they fold" the result).
 */

import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { Block, Note } from '../structured-text/block.ts'
import { paragraph, text } from '../structured-text/node.ts'
import { DEFAULT_NUMBERING_POLICY } from './numbering.ts'
import { resolve, resolveTolerantly, type RevisionSnapshot } from './resolve.ts'

const claim = (id: string, labels: readonly string[], body: Block['statement'] = []): Block => ({
  id,
  kind: 'claim',
  labels,
  statement: body ?? [],
})

const snapshot = (segments: RevisionSnapshot['segments']): RevisionSnapshot => ({
  documentId: 'doc',
  revision: 1,
  segments,
})

const working = { numbering: DEFAULT_NUMBERING_POLICY, audience: 'working' as const }

test('an unresolved reference is not removed from the body; it stays as an unresolvedRef node and also appears in diagnostics', () => {
  const revision = snapshot([
    {
      key: '001',
      blocks: [
        claim('a', ['c:1'], [paragraph([{ type: 'ref', target: 'c:missing', label: 'the lemma' }])]),
      ],
    },
  ])

  const { document, diagnostics } = resolveTolerantly(revision, working)

  const block = document.blocks[0]
  assert.equal(block?.kind, 'claim')
  const node = block?.kind === 'claim' ? block.statement[0] : undefined
  assert.equal(node?.type, 'paragraph')
  assert.deepEqual(node?.type === 'paragraph' ? node.children[0] : undefined, {
    type: 'unresolvedRef',
    target: 'c:missing',
    fromBlockId: 'a',
    overrideText: 'the lemma',
  })
  assert.deepEqual(diagnostics, [
    { code: 'unresolved_reference', fromBlockId: 'a', target: 'c:missing' },
  ])

  // Resolving the same input strictly yields an error (it is not output to publications).
  assert.deepEqual(resolve(revision, working), {
    success: false,
    error: {
      code: 'unresolved_reference',
      references: [{ fromBlockId: 'a', target: 'c:missing' }],
    },
  })
})

test('an orphan note is not discarded but stays resolved in orphanNotes (its targets are known too)', () => {
  const note: Note = { id: 'n1', targets: ['c:missing'], body: [text('Supplement')] }
  const revision = snapshot([{ key: '001', blocks: [claim('a', ['c:1'])], notes: [note] }])

  const { document, orphanNotes, diagnostics } = resolveTolerantly(revision, working)

  assert.deepEqual(document.notesByBlockId, {})
  assert.equal(orphanNotes.length, 1)
  assert.equal(orphanNotes[0]?.noteId, 'n1')
  assert.deepEqual(orphanNotes[0]?.targets, ['c:missing'])
  assert.deepEqual(orphanNotes[0]?.body, [{ type: 'text', value: 'Supplement' }])
  assert.deepEqual(diagnostics, [
    { code: 'orphan_note', noteId: 'n1', targets: ['c:missing'] },
  ])

  assert.deepEqual(resolve(revision, working), {
    success: false,
    error: { code: 'orphan_note', noteIds: ['n1'] },
  })
})

test('a note whose targets resolve is placed even when an orphan note is present', () => {
  const good: Note = { id: 'n-good', targets: ['c:1'], body: [] }
  const orphan: Note = { id: 'n-orphan', targets: ['c:missing'], body: [] }
  const { document, orphanNotes } = resolveTolerantly(
    snapshot([{ key: '001', blocks: [claim('a', ['c:1'])], notes: [good, orphan] }]),
    working,
  )

  assert.deepEqual(
    document.notesByBlockId['a']?.map((note) => note.noteId),
    ['n-good'],
  )
  assert.deepEqual(
    orphanNotes.map((note) => note.noteId),
    ['n-orphan'],
  )
})

test('returns a document even for an empty document (0 blocks + diagnostics)', () => {
  const { document, diagnostics } = resolveTolerantly(snapshot([]), working)
  assert.deepEqual(document.blocks, [])
  assert.deepEqual(document.outline, [])
  assert.deepEqual(diagnostics, [{ code: 'empty_document' }])
})

test('duplicate ids, labels, and segment keys do not stop resolution, and the duplication is recorded in diagnostics', () => {
  const { document, diagnostics } = resolveTolerantly(
    snapshot([
      { key: 'dup', blocks: [claim('same', ['l:dup'])] },
      { key: 'dup', blocks: [claim('same', ['l:dup'])] },
    ]),
    working,
  )

  // Both stay in the document (not silently discarded).
  assert.deepEqual(
    document.blocks.map((block) => block.blockId),
    ['same', 'same'],
  )
  assert.deepEqual(diagnostics, [
    { code: 'duplicate_segment_key', key: 'dup' },
    { code: 'duplicate_block_id', blockId: 'same' },
    { code: 'duplicate_label', label: 'l:dup' },
  ])
})

test('when nothing is broken, the document from tolerant resolution is identical to the one from strict resolution', () => {
  const revision = snapshot([
    {
      key: '001',
      blocks: [
        {
          id: 'h1',
          kind: 'heading',
          level: 1,
          labels: ['sec:1'],
          title: { text: 'Chapter 1' },
          origin: { path: '000_intro.ts', ordinal: 1 },
        },
        claim('a', ['c:1'], [paragraph([{ type: 'ref', target: 'c:2' }])]),
        claim('b', ['c:2']),
      ],
      notes: [{ id: 'n1', targets: ['c:1'], body: [text('Supplement')] }],
    },
  ])

  const strict = resolve(revision, working)
  const tolerant = resolveTolerantly(revision, working)

  assert.equal(strict.success, true)
  assert.deepEqual(strict.success ? strict.data : null, tolerant.document)
  assert.deepEqual(tolerant.diagnostics, [])
  assert.deepEqual(tolerant.orphanNotes, [])
})

test('resolved blocks carry provenance (labels / origin) (for display on screen; not used for presentation)', () => {
  const { document } = resolveTolerantly(
    snapshot([
      {
        key: '001',
        blocks: [
          {
            id: 'a',
            kind: 'claim',
            labels: ['c:1', 'c:alias'],
            statement: [],
            origin: { path: '001_main.ts', ordinal: 3 },
          },
          claim('b', []),
        ],
      },
    ]),
    working,
  )

  assert.deepEqual(document.blocks[0]?.labels, ['c:1', 'c:alias'])
  assert.deepEqual(document.blocks[0]?.origin, { path: '001_main.ts', ordinal: 3 })
  assert.deepEqual(document.blocks[1]?.labels, [])
  assert.equal(document.blocks[1]?.origin, null)
})
