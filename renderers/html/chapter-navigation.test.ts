import assert from 'node:assert/strict'
import test from 'node:test'

import { buildChapterTree, CHAPTER_NAVIGATION_SCRIPT, renderChapterNavigation } from './chapter-navigation.ts'
import { DEFAULT_UI_TEXT } from './ui-text.ts'

test('builds the chapter hierarchy from heading levels', () => {
  const tree = buildChapterTree([
    { level: 1, id: 'part', title: 'Part', number: '' },
    { level: 2, id: 'chapter', title: 'Chapter', number: '1' },
    { level: 3, id: 'section', title: 'Section', number: '' },
    { level: 2, id: 'next', title: 'Next chapter', number: '2' },
  ])

  assert.equal(tree.length, 1)
  assert.equal(tree[0]?.id, 'part')
  assert.deepEqual(tree[0]?.children.map((node) => node.id), ['chapter', 'next'])
  assert.equal(tree[0]?.children[0]?.children[0]?.id, 'section')
})

test('a chapter that precedes any parent heading stays at the top level', () => {
  const tree = buildChapterTree([
    { level: 2, id: 'preface', title: 'Preface', number: '1' },
    { level: 1, id: 'part', title: 'Main part', number: '' },
    { level: 2, id: 'chapter', title: 'Chapter', number: '2' },
  ])

  assert.deepEqual(tree.map((node) => node.id), ['preface', 'part'])
  assert.equal(tree[1]?.children[0]?.id, 'chapter')
})

test('the mobile contents show headings at every level, including nested ones', () => {
  const navigation = renderChapterNavigation([
    { level: 1, id: 'part', title: 'Part', number: '' },
    { level: 2, id: 'chapter', title: 'Chapter', number: '1' },
    { level: 3, id: 'section', title: 'Section', number: '1.1' },
  ])

  assert.match(navigation.desktopHtml, /data-target="chapter"/)
  assert.match(navigation.mobileHtml, /data-target="part"/)
  assert.match(navigation.mobileHtml, /data-target="chapter"/)
  assert.match(navigation.mobileHtml, /data-target="section"/)
  // Nesting is kept as nesting (not flattened into a single top-level row)
  assert.match(navigation.mobileHtml, /data-target="part"[^]*<ul>[^]*data-target="chapter"/)
})

test('the mobile contents open and close with a hamburger button', () => {
  const navigation = renderChapterNavigation([
    { level: 1, id: 'part', title: 'Part', number: '' },
    { level: 2, id: 'chapter', title: 'Chapter', number: '1' },
  ])

  const controls = /<button type="button" class="chapter-navigation__toggle" aria-expanded="false" aria-controls="([^"]+)"/
    .exec(navigation.mobileHtml)
  assert.notEqual(controls, null)
  const menuId = controls?.[1] ?? ''
  assert.notEqual(menuId, '')
  // The element aria-controls points to exists and is closed by default
  assert.match(navigation.mobileHtml, new RegExp(`<div class="chapter-navigation__menu" id="${menuId}" hidden>`))
  assert.match(navigation.mobileHtml, /aria-label="Open contents"/)
})

test('the reader-facing strings follow the given UI text, and the toggle carries both of its labels', () => {
  const navigation = renderChapterNavigation(
    [{ level: 1, id: 'chapter', title: 'Chapter', number: '1' }],
    DEFAULT_UI_TEXT.ja,
  )

  assert.match(navigation.desktopHtml, new RegExp(`<div class="chapter-navigation__title">${DEFAULT_UI_TEXT.ja.contents}</div>`))
  assert.match(navigation.desktopHtml, new RegExp(`>1${DEFAULT_UI_TEXT.ja.numberTitleSeparator}Chapter</a>`))
  assert.match(navigation.mobileHtml, new RegExp(`aria-label="${DEFAULT_UI_TEXT.ja.openContents}"`))
  assert.match(navigation.mobileHtml, new RegExp(`data-label-close="${DEFAULT_UI_TEXT.ja.closeContents}"`))
  assert.doesNotMatch(CHAPTER_NAVIGATION_SCRIPT, /Open contents|Close contents/)
})

test('UI strings are escaped', () => {
  const navigation = renderChapterNavigation(
    [{ level: 1, id: 'chapter', title: 'Chapter', number: '' }],
    { ...DEFAULT_UI_TEXT.en, openContents: 'Open "contents"' },
  )

  assert.match(navigation.mobileHtml, /aria-label="Open &quot;contents&quot;"/)
})
