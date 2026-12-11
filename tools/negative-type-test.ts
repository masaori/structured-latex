#!/usr/bin/env node
/**
 * A test demonstrating that "writing incorrect input **actually makes the type check fail**".
 *
 * The purpose is to rule out the state where "the type check passes, but in fact detects nothing".
 * In the predecessor implementation there was an actual incident where the aggregate module had been
 * left out of the tsconfig include and the check was silently disabled; it was noticed only when these
 * negative type tests were written.
 *
 * Each case runs **as a pair**:
 *   1. Valid variant -> tsc **succeeds** (a control showing it is not just always failing due to a misconfiguration)
 *   2. Broken variant -> tsc **fails**, and the expected word appears in the diagnostic
 *
 * Usage: node tools/negative-type-test.ts
 */

import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const systemDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const tmpDir = join(systemDir, 'tools', '.tmp')
const tsc = join(systemDir, 'node_modules', '.bin', 'tsc')

/** Files placed in every case (the label type and the factory instantiation). */
const commonFiles: Record<string, string> = {
  'labels.ts': `export type Label = 'lab:a' | 'lab:b'\n`,
  'schema.ts': `import { createStructuredTextSchema } from '../../../domain-model/index.ts'
import type { Label } from './labels.ts'

export type Habitation =
  | { habitat: 'countable'; realEscape?: never }
  | { habitat: 'uncountable'; realEscape: string }

export const { defineBlocks, defineNotes, defineDocumentStructure, ref } = createStructuredTextSchema<Label, Habitation>()
`,
  // exclude is inherited too, so reset it to empty explicitly (the parent's exclude contains tools/.tmp,
  // so as is the fixture itself would be excluded from the check and end up as "no inputs found").
  'tsconfig.json': `{
  "extends": "../../../tsconfig.json",
  "include": ["./**/*.ts"],
  "exclude": []
}
`,
}

const blocksModule = (body: string): string =>
  `import { paragraph } from '../../../domain-model/index.ts'
import { defineBlocks, ref } from './schema.ts'

// Keep the imports fixed even in cases that do not use them (consume them with void so unused imports do not fail).
void paragraph
void ref

export default defineBlocks([
${body}
])
`

const notesModule = (body: string): string =>
  `import { defineNotes } from './schema.ts'

export default defineNotes([
${body}
])
`

/** One theorem-like block (for insertion). */
const theorem = (options: {
  id: string
  labels?: readonly string[]
  statement?: string
  extra?: string
}): string => `  {
    id: ${JSON.stringify(options.id)},
    kind: 'claim',
    labels: [${(options.labels ?? []).map((label) => JSON.stringify(label)).join(', ')}],
    habitat: 'countable',
    statement: [${options.statement ?? ''}],${options.extra ?? ''}
  },`

/** A figure block with one diagram node (for insertion). */
const diagramFigureModule = (options: { group: string; edgeTo: string }): string =>
  `import { diagram } from '../../../domain-model/index.ts'
import { defineBlocks } from './schema.ts'

export default defineBlocks([
  {
    id: 'figure_diagram',
    kind: 'figure',
    labels: [],
    content: [
      diagram({
        groups: [{ id: 'partition', title: ['Partition function'] }],
        boxes: [
          { id: 'a', title: ['a'], group: ${JSON.stringify(options.group)}, column: 0, row: 0 },
          { id: 'b', title: ['b'], column: 0, row: 1 },
        ],
        edges: [{ from: 'a', to: ${JSON.stringify(options.edgeTo)} }],
      }),
    ],
  },
])
`

type Case = {
  name: string
  /** Returns the files, containing an error only when `broken` is true. */
  files: (broken: boolean) => Record<string, string>
  /** A string that must appear in the diagnostic of the broken variant. */
  expect: string
}

const aggregatorModule = (): string => `import type {
  AssertNoDuplicate,
  BlockIdsOf,
  FindDuplicate,
  LabelsOf,
  NoteIdsOf,
} from '../../../domain-model/index.ts'
import blocksA from './a.ts'
import blocksB from './b.ts'
import notesC from './c.ts'

type AllBlocks = [...typeof blocksA, ...typeof blocksB]
type AllNotes = [...typeof notesC]
type AllBlockIds = BlockIdsOf<AllBlocks>
type AllNoteIds = NoteIdsOf<AllNotes>

export type _UniqueBlockIds = AssertNoDuplicate<FindDuplicate<AllBlockIds>>
export type _UniqueLabels = AssertNoDuplicate<FindDuplicate<LabelsOf<AllBlocks>>>
export type _UniqueNoteIds = AssertNoDuplicate<FindDuplicate<AllNoteIds>>
export type _NoIdCollision = AssertNoDuplicate<FindDuplicate<[...AllBlockIds, ...AllNoteIds]>>
`

const cases: Case[] = [
  ...[1003, 1004].map((length): Case => ({
    name: `keeps the label list of ${length} blocks and detects a duplicate at the end`,
    expect: 'does not satisfy the constraint',
    files: (broken) => ({
      'fixture.ts': `import type { Assert, AssertNoDuplicate, FindDuplicate, LabelsOf } from '../../../domain-model/index.ts'
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
type Blocks = [${Array.from({ length: length - 1 }, (_, index) =>
  `{ id: 'block_${index}'; labels: readonly ['label_${index}'] }`).join(', ')}]
type Labels = LabelsOf<[...Blocks, { id: 'tail'; labels: ['${broken ? 'label_0' : 'tail_label'}'] }]>
export type _Unique = AssertNoDuplicate<FindDuplicate<Labels>>
export type _Length = Assert<Equal<Labels['length'], ${length}>>
export type _Order = Assert<Equal<LabelsOf<[
  { id: 'empty'; labels: [] },
  { id: 'pair'; labels: ['a', 'b'] },
  { id: 'single'; labels: ['c'] }
], ['prefix']>, ['prefix', 'a', 'b', 'c']>>
export type _Empty = Assert<Equal<LabelsOf<[]>, []>>
type Variadic = LabelsOf<[{ id: 'head'; labels: ['a', 'a'] }, ...{ id: string; labels: string[] }[]]>
export type _VariadicLabels = Assert<Equal<Variadic, ['a', 'a']>>
export type _VariadicDuplicate = Assert<Equal<FindDuplicate<Variadic>, 'a'>>
`,
    }),
  })),
  ...[1003, 1004].map((length): Case => ({
    name: `detects a duplicate at the end of ${length} identifiers`,
    expect: 'does not satisfy the constraint',
    files: (broken) => ({
      'fixture.ts': `import type { Assert, AssertNoDuplicate, FindDuplicate } from '../../../domain-model/index.ts'
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
type Ids = [${Array.from({ length: length - 1 }, (_, index) => JSON.stringify(`long_id_${index}`)).join(', ')}]
export type _Unique = AssertNoDuplicate<FindDuplicate<Ids>>
export type _Tail = AssertNoDuplicate<FindDuplicate<[...Ids, '${broken ? 'long_id_0' : 'tail'}']>>
export type _SamePair = Assert<Equal<FindDuplicate<['a', 'a']>, 'a'>>
export type _AcrossPair = Assert<Equal<FindDuplicate<['a', 'b', 'b', 'a']>, 'b'>>
export type _PriorSeen = Assert<Equal<FindDuplicate<['a', 'b'], 'b'>, 'b'>>
`,
    }),
  })),
  {
    name: 'a ref in the body points to a nonexistent label',
    expect: 'lab:missing',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        theorem({
          id: 'ref_case',
          statement: `paragraph(['See: ', ref(${broken ? "'lab:missing'" : "'lab:a'"})])`,
        }),
      ),
    }),
  },
  {
    name: 'a block declares an unregistered label (generated files not regenerated)',
    expect: 'lab:unregistered',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        theorem({ id: 'label_case', labels: [broken ? 'lab:unregistered' : 'lab:a'] }),
      ),
    }),
  },
  {
    name: 'a note\'s targets point to a nonexistent label',
    expect: 'lab:missing',
    files: (broken) => ({
      'fixture.ts': notesModule(
        `  { id: 'note_case', targets: [${broken ? "'lab:missing'" : "'lab:a'"}], body: [] },`,
      ),
    }),
  },
  {
    name: 'a note\'s targets are empty',
    expect: 'Source has 0 element',
    files: (broken) => ({
      'fixture.ts': notesModule(
        `  { id: 'note_empty', targets: [${broken ? '' : "'lab:a'"}], body: [] },`,
      ),
    }),
  },
  {
    name: 'duplicate block id within one file',
    expect: '__duplicate_block_id',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `${theorem({ id: 'dup' })}\n${theorem({ id: broken ? 'dup' : 'other' })}`,
      ),
    }),
  },
  {
    name: 'duplicate label within one file',
    expect: '__duplicate_label',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `${theorem({ id: 'l1', labels: ['lab:a'] })}\n${theorem({
          id: 'l2',
          labels: [broken ? 'lab:a' : 'lab:b'],
        })}`,
      ),
    }),
  },
  {
    name: 'duplicate block id across files (detectable only in the aggregate module)',
    expect: 'does not satisfy the constraint',
    files: (broken) => ({
      'a.ts': blocksModule(theorem({ id: 'cross_a', labels: ['lab:a'] })),
      'b.ts': blocksModule(theorem({ id: broken ? 'cross_a' : 'cross_b', labels: ['lab:b'] })),
      'c.ts': notesModule(`  { id: 'cross_note', targets: ['lab:a'], body: [] },`),
      'aggregate.ts': aggregatorModule(),
    }),
  },
  {
    name: 'a note id collides with a block id (detectable only in the aggregate module)',
    expect: 'does not satisfy the constraint',
    files: (broken) => ({
      'a.ts': blocksModule(theorem({ id: 'collide', labels: ['lab:a'] })),
      'b.ts': blocksModule(theorem({ id: 'other', labels: ['lab:b'] })),
      'c.ts': notesModule(
        `  { id: '${broken ? 'collide' : 'note_ok'}', targets: ['lab:a'], body: [] },`,
      ),
      'aggregate.ts': aggregatorModule(),
    }),
  },
  {
    name: 'a heading has a body',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `  {
    id: 'heading_case',
    kind: 'heading',
    level: 1,
    labels: [],
    title: { text: 'Chapter' },${broken ? "\n    statement: [paragraph(['Body'])]," : ''}
  },`,
      ),
    }),
  },
  {
    name: 'a theorem-like block has the heading-only level',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        theorem({ id: 'level_case', extra: broken ? '\n    level: 1,' : '' }),
      ),
    }),
  },
  {
    name: 'heading level out of range',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `  {
    id: 'level_range',
    kind: 'heading',
    level: ${broken ? 7 : 6},
    labels: [],
    title: { text: 'Chapter' },
  },`,
      ),
    }),
  },
  {
    name: 'a title has neither text nor tex',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `  {
    id: 'title_case',
    kind: 'heading',
    level: 1,
    labels: [],
    title: ${broken ? '{}' : "{ text: 'Chapter' }"},
  },`,
      ),
    }),
  },
  {
    name: 'misspelled field name (proof -> proofs)',
    expect: 'proof',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        theorem({
          id: 'typo_case',
          extra: broken ? '\n    proofs: [],' : '\n    proof: [],',
        }),
      ),
    }),
  },
  {
    name: 'a body block has notes (a path for notes to leak in)',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        theorem({ id: 'notes_case', extra: broken ? '\n    notes: [],' : '' }),
      ),
    }),
  },
  {
    name: 'project-specific metadata violates its condition (uncountable but no escape point)',
    expect: 'realEscape',
    files: (broken) => ({
      'fixture.ts': `import { ${'defineBlocks'} } from './schema.ts'

export default defineBlocks([
  {
    id: 'meta_case',
    kind: 'claim',
    labels: [],
    habitat: 'uncountable',${broken ? '' : "\n    realEscape: 'where the limit is taken',"}
    statement: [],
  },
])
`,
    }),
  },
  {
    name: 'a non-claim-like block (definition) declares a standing',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `  {
    id: 'standing_on_definition',
    kind: '${broken ? 'definition' : 'claim'}',
    labels: [],
    habitat: 'countable',
    standing: 'mainTheorem',
    statement: [],
  },`,
      ),
    }),
  },
  {
    name: 'an overview declares a standing',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `  {
    id: 'standing_on_overview',
    kind: '${broken ? 'overview' : 'claim'}',
    labels: [],
    habitat: 'countable',
    standing: 'mainTheorem',
    statement: [],
  },`,
      ),
    }),
  },
  {
    name: 'standing has a value outside the vocabulary',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        theorem({
          id: 'standing_value',
          extra: `\n    standing: '${broken ? 'important' : 'mainTheorem'}',`,
        }),
      ),
    }),
  },
  {
    name: 'a heading declares a standing',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `  {
    id: 'standing_on_heading',
    kind: 'heading',
    level: 1,
    labels: [],
    title: { text: 'Chapter' },${broken ? "\n    standing: 'mainTheorem'," : ''}
  },`,
      ),
    }),
  },
  {
    name: 'a figure block has theorem-like fields',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': blocksModule(
        `  {
    id: 'figure_case',
    kind: 'figure',
    labels: [],
    content: [],${broken ? '\n    statement: [],' : ''}
  },`,
      ),
    }),
  },
  {
    name: 'a diagram box belongs to an undeclared group',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': diagramFigureModule({ group: broken ? 'partiton' : 'partition', edgeTo: 'b' }),
    }),
  },
  {
    name: 'a diagram edge points to an undeclared box',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': diagramFigureModule({ group: 'partition', edgeTo: broken ? 'c' : 'b' }),
    }),
  },
  {
    name: 'the focus of an element group is only a theorem, claim, or definition',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': `import { defineDocumentStructure } from './schema.ts'

defineDocumentStructure({
  kind: 'documentStructure',
  sections: [{
    kind: 'section', id: 'section', labels: [], title: { text: 'Section' }, children: [{
      role: 'primary', element: {
        kind: 'elementGroup', id: 'focus-group',
        focus: {
          kind: '${broken ? 'remark' : 'definition'}', id: 'focus', labels: [],
          habitat: 'countable', statement: [],
        },
      },
    }],
  }],
})
`,
    }),
  },
  {
    name: 'only element groups can be primary members of a section',
    expect: 'TS2322',
    files: (broken) => ({
      'fixture.ts': `import { defineDocumentStructure } from './schema.ts'

defineDocumentStructure({
  kind: 'documentStructure',
  sections: [{
    kind: 'section', id: 'section', labels: [], title: { text: 'Section' }, children: [{
      role: 'primary', element: ${broken ? `{
        kind: 'definition', id: 'definition', labels: [], habitat: 'countable', statement: [],
      }` : `{
        kind: 'elementGroup', id: 'definition-group', focus: {
          kind: 'definition', id: 'definition', labels: [], habitat: 'countable', statement: [],
        },
      }`},
    }],
  }],
})
`,
    }),
  },
]

const runTsc = (caseDir: string): { ok: boolean; output: string } => {
  try {
    execFileSync(tsc, ['-p', join(caseDir, 'tsconfig.json'), '--noEmit'], { encoding: 'utf8' })
    return { ok: true, output: '' }
  } catch (error) {
    const shell = error as { stdout?: string; stderr?: string }
    return { ok: false, output: `${shell.stdout ?? ''}${shell.stderr ?? ''}` }
  }
}

rmSync(tmpDir, { recursive: true, force: true })

let failures = 0
cases.forEach((testCase, index) => {
  for (const broken of [false, true]) {
    const caseDir = join(tmpDir, `case-${index}-${broken ? 'broken' : 'valid'}`)
    mkdirSync(caseDir, { recursive: true })
    const files = { ...commonFiles, ...testCase.files(broken) }
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(caseDir, name), content, 'utf8')
    }
    const result = runTsc(caseDir)
    if (!broken && !result.ok) {
      failures += 1
      console.error(`✗ ${testCase.name} (the valid variant failed)\n${result.output}`)
    }
    if (broken && result.ok) {
      failures += 1
      console.error(`✗ ${testCase.name} (the broken variant passed the type check)`)
    }
    if (broken && !result.ok && !result.output.includes(testCase.expect)) {
      failures += 1
      console.error(
        `✗ ${testCase.name} (failed, but the diagnostic does not contain "${testCase.expect}")\n${result.output}`,
      )
    }
  }
})

if (failures > 0) {
  console.error(`\nnegative type tests: ${failures} not as expected`)
  process.exit(1)
}
rmSync(tmpDir, { recursive: true, force: true })
console.log(`negative type tests: ${cases.length} cases x (valid/broken) all as expected`)
