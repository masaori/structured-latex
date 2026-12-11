import assert from 'node:assert/strict'
import { test } from 'node:test'

import { renderDocument, renderLabels } from './render.ts'

test('the label union type is emitted as given, deterministically', () => {
  const rendered = renderLabels(['lab:a', 'lab:b'])
  assert.match(rendered, /export const ALL_LABELS = \[\n {2}"lab:a",\n {2}"lab:b",\n\] as const/)
  assert.match(rendered, /export type Label = \(typeof ALL_LABELS\)\[number\]/)
  // Same input, always the same output (zero entropy).
  assert.equal(rendered, renderLabels(['lab:a', 'lab:b']))
})

test('the aggregating module concatenates all files into one tuple and asserts uniqueness as constraints', () => {
  const rendered = renderDocument({
    domainModelSpecifier: '../../domain-model/index.ts',
    contentFiles: ['000_a.ts', '001_b.ts'],
    noteFiles: ['001_b.ts'],
  })
  assert.match(rendered, /import blocks_000_a from '\.\/content\/000_a\.ts'/)
  assert.match(rendered, /import notes_001_b from '\.\/notes\/001_b\.ts'/)
  assert.match(rendered, /export type AllBlocks = \[\n {2}\.\.\.typeof blocks_000_a,/)
  // Uniqueness is only checked if expressed as a constraint (a bare conditional type passes even when false).
  assert.match(rendered, /_UniqueBlockIds = AssertNoDuplicate<FindDuplicate<AllBlockIds>>/)
  assert.match(rendered, /_UniqueLabels = AssertNoDuplicate<FindDuplicate<AllLabels>>/)
  assert.match(rendered, /_NoIdCollision = AssertNoDuplicate</)
  // Drift between the generated label list and the actual labels is checked in both directions.
  assert.match(rendered, /_NoStaleGeneratedLabel = AssertNoDuplicate<Exclude<Label, AllLabels\[number\]>>/)
  assert.match(rendered, /_NoMissingGeneratedLabel = AssertNoDuplicate<Exclude<AllLabels\[number\], Label>>/)
})

test('the aggregating module is valid even with no notes', () => {
  const rendered = renderDocument({
    domainModelSpecifier: '../../domain-model/index.ts',
    contentFiles: ['000_a.ts'],
    noteFiles: [],
  })
  assert.match(rendered, /export type AllNotes = \[\]/)
})

test('files whose source of truth is a structure are concatenated into the block tuple via type-level flattening', () => {
  const rendered = renderDocument({
    domainModelSpecifier: '../../domain-model/index.ts',
    contentFiles: ['main.ts'],
    structuredContent: { 'main.ts': 'sections' },
    noteFiles: [],
  })
  assert.match(rendered, /BlocksOfSections<typeof blocks_main>/)
  assert.match(rendered, /BlocksOfSections,/)
  assert.doesNotMatch(rendered, /BlocksOfDocumentStructure,/)
})
