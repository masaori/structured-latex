import assert from 'node:assert/strict'
import { test } from 'node:test'

import { renderMainTheoremLead, renderStandingAwareBlock } from './theorem-standing.ts'
import { DEFAULT_UI_TEXT } from './ui-text.ts'

test('a section without main theorems gets no list at its start', () => {
  assert.equal(renderMainTheoremLead([]), '')
})

test('the list at the start of a section links to the main theorems', () => {
  const html = renderMainTheoremLead([{ anchor: 'blk-thm', text: 'Theorem 3.4 (Main result)' }])
  assert.match(html, /Main theorems in this section/)
  assert.match(html, /href="#blk-thm"/)
  assert.match(html, /Theorem 3\.4 \(Main result\)/)
})

test('main theorem blocks are not collapsed', () => {
  const html = renderStandingAwareBlock({
    standing: 'mainTheorem',
    elementId: 'blk-a',
    kind:'theorem',
    headHtml: 'Theorem 3.4',
    bodyHtml: '<div class="statement">Body</div>',
  })
  assert.doesNotMatch(html, /<details/)
  assert.match(html, /class="block theorem block--main"/)
  assert.match(html, /<div class="head">Theorem 3\.4<\/div>/)
})

test('definitions and remarks have no standing, so they are not collapsed', () => {
  const html = renderStandingAwareBlock({
    standing: 'subTheorem',
    elementId: 'blk-c',
    kind: 'definition',
    headHtml: 'Definition 3.6',
    bodyHtml: '<div class="statement">Body</div>',
  })
  assert.doesNotMatch(html, /<details/)
  assert.match(html, /class="block definition"/)
})

test('sub-theorem blocks show only their title and are collapsed by default (without JavaScript)', () => {
  const html = renderStandingAwareBlock({
    standing: 'subTheorem',
    elementId: 'blk-b',
    kind:'claim',
    headHtml: 'Claim 3.5',
    bodyHtml: '<div class="statement">Body</div>',
  })
  assert.match(html, /<details class="fold"><summary class="head">Claim 3\.5<\/summary>/)
  // The absence of the `open` attribute is what guarantees "collapsed by default".
  assert.doesNotMatch(html, /<details[^>]*\sopen/)
  assert.match(html, /Body/)
  assert.doesNotMatch(html, /<script/)
})

test('the list title follows the given UI text', () => {
  const html = renderMainTheoremLead([{ anchor: 'thm', text: 'T' }], DEFAULT_UI_TEXT.ja)
  assert.match(html, new RegExp(`<div class="main-theorem-lead__title">${DEFAULT_UI_TEXT.ja.mainTheoremsInSection}</div>`))
})
