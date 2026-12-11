import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'

import { createRuntimeSchema } from './validate.ts'

const schema = createRuntimeSchema()

test('a valid block passes as is', () => {
  const result = schema.validateBlock(
    {
      id: 'b1',
      kind: 'theorem',
      labels: ['thm:a'],
      statement: [{ type: 'paragraph', children: [{ type: 'text', value: 'Body' }] }],
    },
    'fixture',
  )
  assert.equal(result.success, true)
})

test('rejects unknown fields (prevents content from being silently discarded because of a typo)', () => {
  const result = schema.validateBlock(
    { id: 'b1', kind: 'theorem', labels: [], statement: [], proofs: [] },
    'fixture',
  )
  assert.equal(result.success, false)
  assert.equal(result.success === false && result.error[0]?.path, 'fixture:b1')
  assert.match(result.success === false ? (result.error[0]?.message ?? '') : '', /proofs/)
})

test('a heading cannot have a body', () => {
  const result = schema.validateBlock(
    { id: 'h1', kind: 'heading', level: 1, labels: [], title: { text: 'Chapter' }, statement: [] },
    'fixture',
  )
  assert.equal(result.success, false)
})

test('a title requires at least one of text and tex', () => {
  const result = schema.validateBlock(
    { id: 'h1', kind: 'heading', level: 1, labels: [], title: {} },
    'fixture',
  )
  assert.equal(result.success, false)
})

test('heading level is 1..6', () => {
  const result = schema.validateBlock(
    { id: 'h1', kind: 'heading', level: 7, labels: [], title: { text: 'Chapter' } },
    'fixture',
  )
  assert.equal(result.success, false)
})

test('node kinds are closed (anything outside the vocabulary is rejected)', () => {
  const result = schema.validateBlock(
    { id: 'b1', kind: 'claim', labels: [], statement: [{ type: 'callout', value: 'x' }] },
    'fixture',
  )
  assert.equal(result.success, false)
})

test('accepts figure blocks and image nodes', () => {
  const result = schema.validateBlock(
    {
      id: 'f1',
      kind: 'figure',
      labels: ['fig:a'],
      content: [{ type: 'image', assetKey: 'a.png', alt: 'Diagram of the lattice' }],
      caption: [{ type: 'text', value: 'Lattice' }],
    },
    'fixture',
  )
  assert.equal(result.success, true)
})

test('an image requires alt (so that it can degrade to a text-only context)', () => {
  const result = schema.validateBlock(
    {
      id: 'f1',
      kind: 'figure',
      labels: [],
      content: [{ type: 'image', assetKey: 'a.png' }],
    },
    'fixture',
  )
  assert.equal(result.success, false)
})

test('accepts citation nodes (note is optional)', () => {
  const result = schema.validateBlock(
    {
      id: 'b1',
      kind: 'claim',
      labels: [],
      statement: [
        { type: 'cite', keys: ['Monsky1981'] },
        { type: 'cite', keys: ['Monsky1981', 'CuocoMonsky1981'], note: 'Theorem 5.6' },
      ],
    },
    'fixture',
  )
  assert.equal(result.success, true)
})

test('a citation node has one or more keys (a citation without a cited work is meaningless)', () => {
  const result = schema.validateBlock(
    { id: 'b1', kind: 'claim', labels: [], statement: [{ type: 'cite', keys: [] }] },
    'fixture',
  )
  assert.equal(result.success, false)
})

test('rejects unknown fields in a citation node (prevents a citation from silently disappearing because of a mistyped key name)', () => {
  const result = schema.validateBlock(
    { id: 'b1', kind: 'claim', labels: [], statement: [{ type: 'cite', key: ['Monsky1981'] }] },
    'fixture',
  )
  assert.equal(result.success, false)
})

test('a note has one or more targets', () => {
  const result = schema.validateNote({ id: 'n1', targets: [], body: [] }, 'fixture')
  assert.equal(result.success, false)
})

test('only declared metadata keys are added to the allowed keys', () => {
  const withMeta = createRuntimeSchema<string, { habitat: string }, { habitat: z.ZodTypeAny }>({
    blockMeta: { habitat: z.enum(['countable', 'uncountable']) },
  })
  assert.equal(
    withMeta.validateBlock(
      { id: 'b1', kind: 'claim', labels: [], statement: [], habitat: 'countable' },
      'fixture',
    ).success,
    true,
  )
  // An undeclared key is rejected.
  assert.equal(
    withMeta.validateBlock(
      { id: 'b1', kind: 'claim', labels: [], statement: [], habitatt: 'countable' },
      'fixture',
    ).success,
    false,
  )
  // A value outside the declared range is also rejected.
  assert.equal(
    withMeta.validateBlock(
      { id: 'b1', kind: 'claim', labels: [], statement: [], habitat: 'complex' },
      'fixture',
    ).success,
    false,
  )
})

test('a reader that does not own the vocabulary can pass unknown metadata through without dropping it', () => {
  const reader = createRuntimeSchema({ unknownBlockMeta: 'passthrough' })
  const block = {
    id: 'b1',
    kind: 'claim',
    labels: [],
    statement: [],
    habitat: 'countable',
    lean: ['Foo.bar'],
  }
  const result = reader.validateBlock(block, 'fixture')
  assert.equal(result.success, true)
  // The requirement is **not only to pass it through but to keep the values**. If stripped, the metadata silently disappears.
  assert.deepEqual(result.success ? result.data : null, block)

  // Headings and figures are designed not to have metadata, so they stay rejected even under passthrough.
  assert.equal(
    reader.validateBlock(
      { id: 'h1', kind: 'heading', level: 1, labels: [], title: { text: 'Chapter' }, habitat: 'x' },
      'fixture',
    ).success,
    false,
  )
})

test('only claim-like kinds can declare a standing (main theorem / sub-theorem)', () => {
  assert.equal(
    schema.validateBlock(
      { id: 'b1', kind: 'theorem', labels: [], statement: [], standing: 'mainTheorem' },
      'fixture',
    ).success,
    true,
  )
  assert.equal(
    schema.validateBlock(
      { id: 'b1', kind: 'definition', labels: [], statement: [], standing: 'mainTheorem' },
      'fixture',
    ).success,
    false,
  )
  // A standing outside the vocabulary is rejected (ad hoc values such as "important" are not allowed).
  assert.equal(
    schema.validateBlock(
      { id: 'b1', kind: 'claim', labels: [], statement: [], standing: 'important' },
      'fixture',
    ).success,
    false,
  )
})

test('the kinds that can declare a standing are enforced even for a reader that does not own the vocabulary', () => {
  // Unknown metadata is passed through, but `standing` is a key belonging to the vocabulary, so it can be judged.
  const reader = createRuntimeSchema({ unknownBlockMeta: 'passthrough' })
  assert.equal(
    reader.validateBlock(
      { id: 'b1', kind: 'note', labels: [], statement: [], standing: 'mainTheorem' },
      'fixture',
    ).success,
    false,
  )
})

test('the section / element group structure accepts a main definition and rejects wrong roles and focus kinds', () => {
  const valid = schema.validateDocumentStructure({
    kind: 'documentStructure',
    sections: [{
      kind: 'section', id: 'section', labels: [], title: { text: 'Section' }, children: [{
        role: 'primary', element: {
          kind: 'elementGroup', id: 'main-definition',
          focus: { kind: 'definition', id: 'definition', labels: [], statement: [] },
        },
      }],
    }],
  }, 'document')
  assert.equal(valid.success, true)

  const invalid = schema.validateDocumentStructure({
    kind: 'documentStructure',
    sections: [{
      kind: 'section', id: 'section', labels: [], title: { text: 'Section' }, children: [{
        role: 'primary', element: {
          kind: 'elementGroup', id: 'bad-focus',
          focus: { kind: 'remark', id: 'remark', labels: [], statement: [] },
          typo: true,
        },
      }],
    }],
  }, 'document')
  assert.equal(invalid.success, false)
  if (invalid.success) return
  assert.equal(invalid.error.some((issue) => issue.path.endsWith('.typo')), true)
  assert.equal(invalid.error.some((issue) => issue.path.endsWith('.focus.kind')), true)
})

test('returns all errors instead of stopping at the first one', () => {
  const result = schema.validateBlocks(
    [
      { id: 'b1', kind: 'claim', labels: [], statement: [], oops: 1 },
      { id: 'b2', kind: 'claim', labels: [], statement: [], oops: 1 },
    ],
    'fixture',
  )
  assert.equal(result.success, false)
  assert.equal(result.success === false && result.error.length, 2)
})

const diagramFigure = (diagramNode: unknown) => ({
  id: 'f1',
  kind: 'figure',
  labels: ['fig:chapters'],
  content: [diagramNode],
})

const validDiagram = {
  type: 'diagram',
  groups: [{ id: 'part', title: [{ type: 'text', value: 'Part' }] }],
  boxes: [
    { id: 'a', title: [{ type: 'math', tex: 'V^{(+)}' }], group: 'part', column: 0, row: 0 },
    { id: 'b', title: [{ type: 'text', value: 'Next chapter' }], group: 'part', column: 0.5, row: 1 },
  ],
  edges: [{ from: 'a', to: 'b' }],
}

test('accepts diagram nodes (a column may be fractional)', () => {
  const result = schema.validateBlock(diagramFigure(validDiagram), 'fixture')
  assert.equal(result.success, true)
})

test('diagram rows are integers (ranks along the direction of the edges)', () => {
  const result = schema.validateBlock(
    diagramFigure({
      ...validDiagram,
      boxes: [validDiagram.boxes[0], { ...validDiagram.boxes[1], row: 1.5 }],
    }),
    'fixture',
  )
  assert.equal(result.success, false)
})

test('only running text and inline math can be written in a diagram title', () => {
  const result = schema.validateBlock(
    diagramFigure({
      ...validDiagram,
      groups: [{ id: 'part', title: [{ type: 'ref', target: 'lab:a' }] }],
    }),
    'fixture',
  )
  assert.equal(result.success, false)
})

test('returns all reference and uniqueness violations within a diagram, with positions', () => {
  const result = schema.validateBlock(
    diagramFigure({
      type: 'diagram',
      groups: [{ id: 'part', title: [{ type: 'text', value: 'Part' }] }],
      boxes: [
        { id: 'a', title: [{ type: 'text', value: 'a' }], group: 'missing', column: 0, row: 0 },
        { id: 'a', title: [{ type: 'text', value: 'a2' }], column: 0, row: 0 },
        { id: 'b', title: [{ type: 'text', value: 'b' }], group: 'part', column: 1, row: 1 },
      ],
      edges: [
        { from: 'b', to: 'nowhere' },
        { from: 'b', to: 'a' },
      ],
    }),
    'fixture',
  )
  assert.equal(result.success, false)
  const messages = result.success === false ? result.error.map((issue) => `${issue.path} ${issue.message}`) : []
  assert.ok(messages.some((message) => /duplicate box id: a/.test(message)))
  assert.ok(messages.some((message) => /group of box a is not declared: missing/.test(message)))
  assert.ok(messages.some((message) => /same position/.test(message)))
  assert.ok(messages.some((message) => /content\.0\.edges\.0\.to .*the target box of the edge is not declared/.test(message)))
  assert.ok(messages.some((message) => /from an upper row to a lower row/.test(message)))
})

test('rejects a group with no boxes', () => {
  const result = schema.validateBlock(
    diagramFigure({
      ...validDiagram,
      groups: [...validDiagram.groups, { id: 'empty', title: [{ type: 'text', value: 'Empty' }] }],
    }),
    'fixture',
  )
  assert.equal(result.success, false)
})
