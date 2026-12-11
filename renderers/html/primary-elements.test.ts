import assert from 'node:assert/strict'
import test from 'node:test'

import { primaryElementEntriesOf, renderPrimaryElementsLead } from './primary-elements.ts'
import { DEFAULT_UI_TEXT } from './ui-text.ts'
import { compileDocumentStructure } from '../../domain-model/structured-text/document-structure.ts'

test('a section without primary elements gets no guide', () => {
  assert.equal(renderPrimaryElementsLead([]), '')
})

test('main definitions and main theorems go into the same section guide under separate semantic headings', () => {
  const html = renderPrimaryElementsLead([
    { anchor: 'definition', kind: 'definition', text: 'Definition 2.1 (Transfer matrix)' },
    { anchor: 'theorem', kind: 'theorem', text: 'Theorem 2.4 (Trace representation)' },
  ])
  assert.match(html, /Main definitions in this section/)
  assert.match(html, /href="#definition"/)
  assert.match(html, /Main theorems and claims in this section/)
  assert.match(html, /href="#theorem"/)
})

test('a section with only claims gets no empty definitions heading', () => {
  const html = renderPrimaryElementsLead([
    { anchor: 'claim', kind: 'claim', text: 'Claim 3.2 (Lemma)' },
  ])
  assert.doesNotMatch(html, /Main definitions in this section/)
  assert.match(html, /Main theorems and claims in this section/)
})

test('primary elements are taken from explicit section membership and the focus of each group', () => {
  const compiled = compileDocumentStructure({
    kind: 'documentStructure',
    sections: [{
      kind: 'section', id: 'section', labels: [], title: { text: 'Section' }, children: [
        { role: 'primary', element: {
          kind: 'elementGroup', id: 'primary-definition',
          focus: { kind: 'definition', id: 'definition', labels: [], statement: [] },
        } },
        { role: 'supporting', element: {
          kind: 'elementGroup', id: 'supporting-theorem',
          focus: { kind: 'theorem', id: 'theorem', labels: [], statement: [] },
        } },
      ],
    }],
  })
  assert.equal(compiled.success, true)
  if (!compiled.success) return
  assert.deepEqual(
    primaryElementEntriesOf(compiled.data, 'section', (block) => block.id),
    [{ anchor: 'definition', kind: 'definition', text: 'definition' }],
  )
})

test('the guide titles follow the given UI text', () => {
  const html = renderPrimaryElementsLead(
    [{ anchor: 'definition', kind: 'definition', text: 'D' }, { anchor: 'theorem', kind: 'theorem', text: 'T' }],
    DEFAULT_UI_TEXT.ja,
  )
  assert.match(html, new RegExp(`aria-label="${DEFAULT_UI_TEXT.ja.primaryElementsOfSection}"`))
  assert.match(html, new RegExp(DEFAULT_UI_TEXT.ja.mainDefinitionsInSection))
  assert.match(html, new RegExp(DEFAULT_UI_TEXT.ja.mainTheoremsAndClaimsInSection))
})
