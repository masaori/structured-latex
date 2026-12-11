import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { Block } from '../structured-text/block.ts'
import { cite, image, math, paragraph, text } from '../structured-text/node.ts'
import { DEFAULT_NUMBERING_POLICY } from './numbering.ts'
import {
  asSingleLocaleRevision,
  validateLocalizedRevision,
  validateLocalizedRevisionSnapshot,
  type LocalizedRevisionSnapshot,
} from './localized-revision.ts'
import { resolveLocalized, resolveLocalizedTolerantly } from './resolve-localized.ts'
import type { RevisionSnapshot } from './resolve.ts'

const options = { numbering: DEFAULT_NUMBERING_POLICY, audience: 'working' as const }

const sourceBlocks: readonly Block[] = [
  { id: 'heading', kind: 'heading', level: 1, labels: ['sec:intro'], title: { text: 'Introduction' } },
  {
    id: 'claim',
    kind: 'claim',
    labels: ['claim:main'],
    title: { text: 'Claim' },
    statement: [
      paragraph([
        text('The formula'),
        math('x^2'),
        { type: 'ref', target: 'claim:main' },
        cite(['Reference2026']),
        image('figure:overview', 'Overview diagram'),
        text('is used'),
      ]),
    ],
  },
]

const translatedBlocks: readonly Block[] = [
  { id: 'heading', kind: 'heading', level: 1, labels: ['sec:intro'], title: { tex: '\\text{Introduction}' } },
  {
    id: 'claim',
    kind: 'claim',
    labels: ['claim:main'],
    title: { text: 'Claim' },
    // Splitting a wording-only paragraph off into a list is allowed, since the skeleton of the paragraph containing math is the same.
    statement: [
      paragraph([
        text('We use'),
        math('x^2'),
        { type: 'ref', target: 'claim:main', label: 'this claim' },
        cite(['Reference2026'], 'p. 1'),
        image('figure:overview', 'Overview'),
      ]),
      { type: 'list', items: [[text('here')]] },
    ],
  },
]

const localized = (): LocalizedRevisionSnapshot => ({
  documentId: 'document',
  sourceLocale: 'ja',
  localizations: [
    {
      locale: 'ja',
      translatedFrom: null,
      translatedFromRevision: null,
      revision: {
        documentId: 'document',
        revision: 3,
        segments: [
          {
            key: '001',
            blocks: sourceBlocks,
            notes: [{ id: 'note', targets: ['claim:main'], title: { text: 'Supplement' }, body: [text('Supplement body')] }],
          },
        ],
      },
    },
    {
      locale: 'en',
      translatedFrom: 'ja',
      translatedFromRevision: 3,
      revision: {
        documentId: 'document',
        revision: 3,
        segments: [
          {
            key: '001',
            blocks: translatedBlocks,
            notes: [
              { id: 'note', targets: ['claim:main'], title: { text: 'Note' }, body: [text('Translated')] },
            ],
          },
        ],
      },
    },
  ],
})

test('an existing single RevisionSnapshot can be reversibly adapted into a localized revision with only the ja source text', () => {
  const revision: RevisionSnapshot = {
    documentId: 'legacy',
    revision: 1,
    segments: [{ key: '001', blocks: [{ id: 'c', kind: 'claim', labels: [], statement: [] }] }],
  }
  const result = resolveLocalized(asSingleLocaleRevision(revision, 'ja'), 'ja', options)
  assert.equal(result.success, true)
  if (!result.success) return
  assert.equal(result.data.documentId, 'legacy')
  assert.equal(result.data.sourceLocale, 'ja')
  assert.equal(result.data.locale, 'ja')
  assert.equal(result.data.translatedFrom, null)
  assert.equal(result.data.translatedFromRevision, null)
  assert.deepEqual(result.data.availableLocales, ['ja'])
})

test('an English translation with the same structure as the source text resolves even if titles, body, and the paragraph shape of plain text change', () => {
  const result = resolveLocalized(localized(), 'en', options)
  assert.equal(result.success, true)
  if (!result.success) return
  assert.equal(result.data.sourceLocale, 'ja')
  assert.equal(result.data.locale, 'en')
  assert.equal(result.data.translatedFrom, 'ja')
  assert.equal(result.data.translatedFromRevision, 3)
  assert.deepEqual(result.data.availableLocales, ['ja', 'en'])
  assert.equal(result.data.blocks[0]?.kind === 'heading' && result.data.blocks[0].title.tex, '\\text{Introduction}')
})

test('a translation has a revision number independent of the source text, and states the correspondence with the translated-from revision number', () => {
  const value = localized()
  const independentlyVersioned: LocalizedRevisionSnapshot = {
    ...value,
    localizations: value.localizations.map((entry) =>
      entry.locale === 'en'
        ? { ...entry, revision: { ...entry.revision, revision: 1 }, translatedFromRevision: 3 }
        : entry,
    ),
  }
  const resolved = resolveLocalized(independentlyVersioned, 'en', options)
  assert.equal(resolved.success, true)
  assert.equal(resolved.success && resolved.data.revision, 1)

  const wrongSourceRevision: LocalizedRevisionSnapshot = {
    ...independentlyVersioned,
    localizations: independentlyVersioned.localizations.map((entry) =>
      entry.locale === 'en' ? { ...entry, translatedFromRevision: 2 } : entry,
    ),
  }
  const invalid = validateLocalizedRevision(wrongSourceRevision)
  assert.equal(invalid.success, false)
  assert.ok(
    invalid.success === false &&
      invalid.error.code === 'invalid_localization' &&
      invalid.error.issues.some((issue) => issue.code === 'translation_revision_mismatch'),
  )
})

test('translated-from locales may chain, but must reach the source text', () => {
  const value = localized()
  const english = value.localizations[1]
  if (english === undefined) throw new Error('fixture is incomplete')
  const chained: LocalizedRevisionSnapshot = {
    ...value,
    localizations: [
      ...value.localizations,
      { locale: 'en-GB', translatedFrom: 'en', translatedFromRevision: 3, revision: { ...english.revision } },
    ],
  }
  assert.equal(validateLocalizedRevision(chained).success, true)

  const cycle: LocalizedRevisionSnapshot = {
    ...chained,
    localizations: chained.localizations.map((entry) =>
      entry.locale === 'en' ? { ...entry, translatedFrom: 'en-GB' } : entry,
    ),
  }
  const result = validateLocalizedRevision(cycle)
  assert.equal(result.success, false)
  assert.ok(
    result.success === false &&
      result.error.code === 'invalid_localization' &&
      result.error.issues.some(
        (issue) => issue.code === 'invalid_translation_source' && issue.reason === 'cycle',
      ),
  )
})

test('a missing source text, duplicate locales, and invalid translated-from locales are detected as aggregate invariant violations', () => {
  const invalid: LocalizedRevisionSnapshot = {
    ...localized(),
    sourceLocale: 'fr',
    localizations: [
      ...localized().localizations,
      {
        ...localized().localizations[1]!,
        locale: 'en',
        translatedFrom: 'en',
      },
    ],
  }
  const result = validateLocalizedRevision(invalid)
  assert.equal(result.success, false)
  if (result.success || result.error.code !== 'invalid_localization') return
  assert.ok(result.error.issues.some((issue) => issue.code === 'source_locale_missing'))
  assert.ok(result.error.issues.some((issue) => issue.code === 'duplicate_locale'))
  assert.ok(
    result.error.issues.some(
      (issue) => issue.code === 'invalid_translation_source' && issue.reason === 'self_reference',
    ),
  )
})

test('a change in the shared skeleton of math, reference targets, citation targets, or image assets is structural drift', () => {
  const value = localized()
  const drifts: readonly [string, (nodes: Array<Record<string, unknown>>) => void][] = [
    ['math', (nodes) => {
      nodes[1]!.tex = 'y^2'
    }],
    ['reference target', (nodes) => {
      nodes[2]!.target = 'sec:intro'
    }],
    ['citation key', (nodes) => {
      nodes[3]!.keys = ['Other2026']
    }],
    ['image asset', (nodes) => {
      nodes[4]!.assetKey = 'figure:other'
    }],
  ]
  for (const [name, mutate] of drifts) {
    const drifted = JSON.parse(JSON.stringify(value))
    const nodes = drifted.localizations[1].revision.segments[0].blocks[1].statement[0]
      .children as Array<Record<string, unknown>>
    mutate(nodes)
    const result = validateLocalizedRevisionSnapshot(drifted)
    assert.equal(result.success, false, name)
    assert.ok(
      result.success === false &&
        result.error.code === 'invalid_localization' &&
        result.error.issues.some(
          (issue) => issue.code === 'structural_drift' && issue.path.endsWith('.statement'),
        ),
      name,
    )
  }
})

test('if the requested locale is missing, it does not fall back to the source text but returns missing_translation', () => {
  const value = localized()
  const sourceOnly: LocalizedRevisionSnapshot = { ...value, localizations: [value.localizations[0]!] }
  assert.deepEqual(resolveLocalized(sourceOnly, 'en', options), {
    success: false,
    error: { code: 'missing_translation', locale: 'en', availableLocales: ['ja'] },
  })
  assert.deepEqual(resolveLocalizedTolerantly(sourceOnly, 'en', options), {
    success: false,
    error: { code: 'missing_translation', locale: 'en', availableLocales: ['ja'] },
  })
})

test('if the locale requested at the resolution entry point is not BCP 47, it is an input error rather than missing_translation', () => {
  const expected = { success: false, error: { code: 'localization_validation_error' } }
  const strict = resolveLocalized(localized(), 'english', options)
  const tolerant = resolveLocalizedTolerantly(localized(), 'english', options)
  assert.equal(strict.success, expected.success)
  assert.equal(strict.success === false && strict.error.code, expected.error.code)
  assert.equal(tolerant.success, expected.success)
  assert.equal(tolerant.success === false && tolerant.error.code, expected.error.code)
})

test('external JSON with a non-BCP 47 locale or a broken TitleContent in some locale is rejected with a Result', () => {
  const invalidLocale = validateLocalizedRevisionSnapshot({ ...localized(), sourceLocale: 'ja--JP' })
  assert.equal(invalidLocale.success, false)
  assert.equal(invalidLocale.success === false && invalidLocale.error.code, 'localization_validation_error')

  const nonCanonicalLocale = validateLocalizedRevision({
    ...localized(),
    sourceLocale: 'JA',
    localizations: localized().localizations.map((entry) =>
      entry.locale === 'ja' ? { ...entry, locale: 'JA' } : entry,
    ),
  })
  assert.equal(nonCanonicalLocale.success, false)
  assert.equal(
    nonCanonicalLocale.success === false && nonCanonicalLocale.error.code,
    'localization_validation_error',
  )

  const invalidTitle = validateLocalizedRevisionSnapshot({
    ...localized(),
    localizations: localized().localizations.map((entry) =>
      entry.locale === 'en'
        ? {
            ...entry,
            revision: {
              ...entry.revision,
              segments: entry.revision.segments.map((segment) => ({
                ...segment,
                blocks: segment.blocks.map((block) =>
                  block.id === 'heading' ? { ...block, title: {} } : block,
                ),
              })),
            },
          }
        : entry,
    ),
  })
  assert.equal(invalidTitle.success, false)
  assert.equal(invalidTitle.success === false && invalidTitle.error.code, 'localization_validation_error')
})

test('tolerant localized resolution keeps unresolved references within the selected locale as diagnostics', () => {
  const value = localized()
  const broken: LocalizedRevisionSnapshot = {
    ...value,
    // Give both the source text and the translation the same unresolved reference. The localization structure stays correct,
    // and only ordinary document resolution is broken.
    localizations: value.localizations.map((entry) => ({
      ...entry,
      revision: {
        ...entry.revision,
        segments: entry.revision.segments.map((segment) => ({
          ...segment,
          blocks: segment.blocks.map((block) =>
            block.kind !== 'claim' || block.id !== 'claim'
              ? block
              : { ...block, statement: [{ type: 'ref', target: 'missing' }] },
          ),
        })),
      },
    })),
  }
  const result = resolveLocalizedTolerantly(broken, 'en', options)
  assert.equal(result.success, true)
  assert.deepEqual(
    result.success ? result.data.diagnostics : [],
    [{ code: 'unresolved_reference', fromBlockId: 'claim', target: 'missing' }],
  )
})
