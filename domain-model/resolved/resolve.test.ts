import assert from 'node:assert/strict'
import { test } from 'node:test'

import { paragraph, text } from '../structured-text/node.ts'
import type { Block, Note } from '../structured-text/block.ts'
import { DEFAULT_NUMBERING_POLICY } from './numbering.ts'
import { resolve, resolveTolerantly, type RevisionSnapshot } from './resolve.ts'

const heading = (id: string, level: 1 | 2, label: string): Block => ({
  id,
  kind: 'heading',
  level,
  labels: [label],
  title: { text: id },
})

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

const options = { numbering: DEFAULT_NUMBERING_POLICY, audience: 'publication' as const }

test('ascending key order of segments is document order (not the array order)', () => {
  const result = resolve(
    snapshot([
      { key: '002', blocks: [claim('b', [])] },
      { key: '001', blocks: [claim('a', [])] },
    ]),
    options,
  )
  assert.equal(result.success, true)
  assert.deepEqual(result.success && result.data.blocks.map((block) => block.blockId), ['a', 'b'])
})

test('numbering: the heading hierarchy, and theorem numbers reset per heading', () => {
  const result = resolve(
    snapshot([
      {
        key: '001',
        blocks: [
          heading('h1', 1, 'sec:1'),
          claim('c1', ['c:1']),
          claim('c2', ['c:2']),
          heading('h2', 2, 'sec:1.1'),
          claim('c3', ['c:3']),
          heading('h3', 1, 'sec:2'),
          claim('c4', ['c:4']),
        ],
      },
    ]),
    options,
  )
  assert.equal(result.success, true)
  if (!result.success) return
  const displays = Object.fromEntries(
    result.data.blocks.map((block) => [block.blockId, block.number?.display ?? null]),
  )
  assert.deepEqual(displays, {
    h1: '1',
    c1: '1.1',
    c2: '1.2',
    h2: '1.1',
    c3: '1.3',
    h3: '2',
    c4: '2.1',
  })
})

test('numbering: a depth whose start is 0 is numbered from 0, and the theorem number prefix becomes 0 too', () => {
  const result = resolve(
    snapshot([
      {
        key: '001',
        blocks: [
          heading('h0', 1, 'sec:0'),
          claim('c1', ['c:1']),
          heading('h01', 2, 'sec:0.1'),
          heading('h02', 2, 'sec:0.2'),
          heading('h1', 1, 'sec:1'),
          claim('c2', ['c:2']),
          heading('h11', 2, 'sec:1.1'),
        ],
      },
    ]),
    {
      ...options,
      numbering: {
        ...DEFAULT_NUMBERING_POLICY,
        headingStartNumbers: { ...DEFAULT_NUMBERING_POLICY.headingStartNumbers, 1: 0 },
      },
    },
  )
  assert.equal(result.success, true)
  if (!result.success) return
  const displays = Object.fromEntries(
    result.data.blocks.map((block) => [block.blockId, block.number?.display ?? null]),
  )
  assert.deepEqual(displays, {
    h0: '0',
    c1: '0.1',
    h01: '0.1',
    h02: '0.2',
    h1: '1',
    c2: '1.1',
    h11: '1.1',
  })
})

test('numbering: blocks before any heading get running numbers without a prefix', () => {
  const result = resolve(
    snapshot([{ key: '001', blocks: [claim('c1', []), heading('h1', 1, 'sec:1'), claim('c2', [])] }]),
    options,
  )
  assert.equal(result.success, true)
  if (!result.success) return
  assert.equal(result.data.blocks[0]?.number?.display, '1')
  assert.equal(result.data.blocks[2]?.number?.display, '1.1')
})

test('numbering: figures have a counter separate from theorem-like blocks', () => {
  const figure: Block = { id: 'f1', kind: 'figure', labels: ['fig:1'], content: [] }
  const result = resolve(
    snapshot([{ key: '001', blocks: [claim('c1', []), figure, claim('c2', [])] }]),
    options,
  )
  assert.equal(result.success, true)
  if (!result.success) return
  assert.deepEqual(
    result.data.blocks.map((block) => `${block.kind}:${block.number?.display}`),
    ['claim:1', 'figure:1', 'claim:2'],
  )
})

test('references resolve to the target number, kind, and anchor (including forward references)', () => {
  const result = resolve(
    snapshot([
      {
        key: '001',
        blocks: [
          claim('c1', ['c:1'], [paragraph([{ type: 'ref', target: 'c:2' }])]),
          claim('c2', ['c:2']),
        ],
      },
    ]),
    options,
  )
  assert.equal(result.success, true)
  if (!result.success) return
  const first = result.data.blocks[0]
  assert.equal(first?.kind, 'claim')
  const node = first?.kind === 'claim' ? first.statement[0] : undefined
  assert.equal(node?.type, 'paragraph')
  const ref = node?.type === 'paragraph' ? node.children[0] : undefined
  assert.deepEqual(ref, {
    type: 'ref',
    targetBlockId: 'c2',
    targetKind: 'claim',
    targetNumber: { path: [2], display: '2' },
    targetTitle: null,
    anchor: 'c2',
    overrideText: null,
  })
})

test('anchorPrefix is a prefix that keeps anchors from colliding when documents are composed', () => {
  const result = resolve(snapshot([{ key: '001', blocks: [claim('c1', [])] }]), {
    ...options,
    anchorPrefix: 'commentary:',
  })
  assert.equal(result.success && result.data.blocks[0]?.anchor, 'commentary:c1')
})

test('notes are not placed for publication but are placed for working (I5)', () => {
  const note: Note = { id: 'n1', targets: ['c:1'], body: [text('Supplement')] }
  const revision = snapshot([{ key: '001', blocks: [claim('c1', ['c:1'])], notes: [note] }])

  const publication = resolve(revision, options)
  assert.equal(publication.success, true)
  assert.deepEqual(publication.success && publication.data.notesByBlockId, {})

  const working = resolve(revision, { ...options, audience: 'working' })
  assert.equal(working.success, true)
  assert.equal(working.success && working.data.notesByBlockId['c1']?.[0]?.noteId, 'n1')
})

test('if a note\'s targets cannot be resolved, it is an error even for publication', () => {
  const note: Note = { id: 'n1', targets: ['c:missing'], body: [] }
  const result = resolve(
    snapshot([{ key: '001', blocks: [claim('c1', ['c:1'])], notes: [note] }]),
    options,
  )
  assert.deepEqual(result, { success: false, error: { code: 'orphan_note', noteIds: ['n1'] } })
})

test('an orphan note containing an unresolved reference yields unresolved_reference (because the body is resolved even for orphans)', () => {
  // The predecessor implementation skipped the body of orphan notes without resolving it, so it missed this unresolved reference.
  // Now the body is resolved even for orphans, so two diagnostics appear, and because of the priority order of `firstErrorOf`
  // the kind returned by strict resolution is unresolved_reference, not orphan_note.
  const note: Note = {
    id: 'n1',
    targets: ['c:missing'],
    body: [paragraph([{ type: 'ref', target: 'c:also-missing' }])],
  }
  const revision = snapshot([{ key: '001', blocks: [claim('c1', ['c:1'])], notes: [note] }])

  assert.deepEqual(resolve(revision, options), {
    success: false,
    error: {
      code: 'unresolved_reference',
      references: [{ fromBlockId: 'n1', target: 'c:also-missing' }],
    },
  })

  // Tolerant resolution returns both defects without discarding them (the screen shows both the orphan note and the unresolved reference).
  const tolerant = resolveTolerantly(revision, options)
  assert.deepEqual(tolerant.diagnostics, [
    { code: 'unresolved_reference', fromBlockId: 'n1', target: 'c:also-missing' },
    { code: 'orphan_note', noteId: 'n1', targets: ['c:missing'] },
  ])
  assert.deepEqual(tolerant.orphanNotes.map((n) => n.noteId), ['n1'])
  assert.deepEqual(tolerant.orphanNotes[0]?.body, [
    {
      type: 'paragraph',
      children: [
        {
          type: 'unresolvedRef',
          target: 'c:also-missing',
          fromBlockId: 'n1',
          overrideText: null,
        },
      ],
    },
  ])
})

test('returns violations of invariants over the whole document, each with its code', () => {
  assert.deepEqual(resolve(snapshot([]), options), {
    success: false,
    error: { code: 'empty_document' },
  })

  assert.deepEqual(
    resolve(
      snapshot([
        { key: 'dup', blocks: [claim('a', [])] },
        { key: 'dup', blocks: [claim('b', [])] },
      ]),
      options,
    ),
    { success: false, error: { code: 'duplicate_segment_key', keys: ['dup'] } },
  )

  assert.deepEqual(
    resolve(
      snapshot([
        { key: '001', blocks: [claim('same', [])] },
        { key: '002', blocks: [claim('same', [])] },
      ]),
      options,
    ),
    { success: false, error: { code: 'duplicate_block_id', blockIds: ['same'] } },
  )

  assert.deepEqual(
    resolve(
      snapshot([
        { key: '001', blocks: [claim('a', ['dup'])] },
        { key: '002', blocks: [claim('b', ['dup'])] },
      ]),
      options,
    ),
    { success: false, error: { code: 'duplicate_label', labels: ['dup'] } },
  )

  assert.deepEqual(
    resolve(
      snapshot([
        {
          key: '001',
          blocks: [claim('a', ['c:1'])],
          notes: [{ id: 'a', targets: ['c:1'], body: [] }],
        },
      ]),
      options,
    ),
    { success: false, error: { code: 'duplicate_note_id', noteIds: ['a'] } },
  )

  assert.deepEqual(
    resolve(
      snapshot([
        { key: '001', blocks: [claim('a', ['c:1'], [{ type: 'ref', target: 'c:missing' }])] },
      ]),
      options,
    ),
    {
      success: false,
      error: {
        code: 'unresolved_reference',
        references: [{ fromBlockId: 'a', target: 'c:missing' }],
      },
    },
  )
})

test('the table of contents lists only the headings, in document order', () => {
  const result = resolve(
    snapshot([
      { key: '001', blocks: [heading('h1', 1, 'sec:1'), claim('c1', []), heading('h2', 2, 'sec:2')] },
    ]),
    options,
  )
  assert.equal(result.success, true)
  assert.deepEqual(
    result.success && result.data.outline.map((entry) => [entry.blockId, entry.level]),
    [
      ['h1', 1],
      ['h2', 2],
    ],
  )
})

test('the standing is fixed at resolution (sub-theorem if not declared)', () => {
  const main = {
    id: 'c1',
    kind: 'claim',
    labels: [],
    statement: [],
    standing: 'mainTheorem',
  } as const
  const silent = { id: 'c2', kind: 'claim', labels: [], statement: [] } as const
  const definition = { id: 'd1', kind: 'definition', labels: [], statement: [] } as const
  const result = resolve(snapshot([{ key: '001', blocks: [main, silent, definition] }]), options)
  assert.equal(result.success, true)
  if (!result.success) return
  assert.deepEqual(
    result.data.blocks.map((block) =>
      block.kind === 'heading' || block.kind === 'figure' ? null : block.standing,
    ),
    ['mainTheorem', 'subTheorem', 'subTheorem'],
  )
  // standing is a first-class field of the input language, so it does not slip into project-specific metadata.
  const first = result.data.blocks[0]
  assert.deepEqual(first?.kind === 'claim' ? first.meta : null, {})
})

test('project-specific metadata is carried into meta as is (not interpreted)', () => {
  const block = {
    id: 'c1',
    kind: 'claim',
    labels: [],
    statement: [],
    habitat: 'uncountable',
    realEscape: 'where the limit is taken',
  } as const
  const result = resolve(snapshot([{ key: '001', blocks: [block] }]), options)
  assert.equal(result.success, true)
  if (!result.success) return
  const resolved = result.data.blocks[0]
  assert.deepEqual(resolved?.kind === 'claim' ? resolved.meta : null, {
    habitat: 'uncountable',
    realEscape: 'where the limit is taken',
  })
})
