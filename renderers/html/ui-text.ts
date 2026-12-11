/**
 * Reader-facing strings of the default UI for static HTML.
 *
 * The default UI is shown inside the document, so its strings must be in the document's language.
 * Consumers pass the set that matches the locale they render; every renderer defaults to `en`.
 * Strings are plain text: the renderers escape them.
 */
export type DefaultUiText = {
  /** Title of the contents (desktop side tree, and the mobile toggle button). */
  contents: string
  /** Accessible name of the contents navigation. */
  chapterContents: string
  /** Accessible name of the mobile toggle button while the contents are closed. */
  openContents: string
  /** Accessible name of the mobile toggle button while the contents are open. */
  closeContents: string
  /** Placed between a heading's number and its title in the contents. */
  numberTitleSeparator: string
  /** Title of the list of main theorems at the start of a section. */
  mainTheoremsInSection: string
  /** Accessible name of the primary-elements guide at the start of a section. */
  primaryElementsOfSection: string
  /** Title of the main definitions in the primary-elements guide. */
  mainDefinitionsInSection: string
  /** Title of the main theorems and claims in the primary-elements guide. */
  mainTheoremsAndClaimsInSection: string
}

export const DEFAULT_UI_TEXT = {
  en: {
    contents: 'Contents',
    chapterContents: 'Chapter contents',
    openContents: 'Open contents',
    closeContents: 'Close contents',
    numberTitleSeparator: ' ',
    mainTheoremsInSection: 'Main theorems in this section',
    primaryElementsOfSection: 'Primary elements of this section',
    mainDefinitionsInSection: 'Main definitions in this section',
    mainTheoremsAndClaimsInSection: 'Main theorems and claims in this section',
  },
  ja: {
    contents: '目次',
    chapterContents: '章の目次',
    openContents: '目次を開く',
    closeContents: '目次を閉じる',
    numberTitleSeparator: '　',
    mainTheoremsInSection: 'この節の主定理',
    primaryElementsOfSection: 'この節の主要要素',
    mainDefinitionsInSection: 'この節の主な定義',
    mainTheoremsAndClaimsInSection: 'この節の主定理・主張',
  },
} as const satisfies Record<string, DefaultUiText>

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Escapes a UI string for use in HTML text or a double-quoted attribute. */
export const escapeUiText = (value: string): string => value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]!)
