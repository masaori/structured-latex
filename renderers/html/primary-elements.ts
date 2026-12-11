/** Default UI for static HTML: shows a section's primary definitions, theorems, and claims before reading. */

import type { Block } from '../../domain-model/structured-text/block.ts'
import type { CompiledDocumentStructure } from '../../domain-model/structured-text/document-structure.ts'
import { DEFAULT_UI_TEXT, escapeUiText, type DefaultUiText } from './ui-text.ts'

export type PrimaryElementEntry = {
  anchor: string
  kind: 'definition' | 'theorem' | 'claim'
  /** Display string including the number and title, already safe as HTML. */
  text: string
}

/**
 * Extracts only a section's primary elements from the structure index. Membership is not inferred from document order.
 * The display string is supplied by the consumer, which has the numbering information.
 */
export const primaryElementEntriesOf = <L extends string, M>(
  structure: CompiledDocumentStructure<L, M>,
  sectionId: string,
  textOf: (block: Block<L, M>) => string,
): PrimaryElementEntry[] => {
  const section = structure.sections.find((candidate) => candidate.sectionId === sectionId)
  if (section === undefined) return []
  const groupById = new Map(structure.groups.map((group) => [group.groupId, group]))
  const blockById = new Map(structure.blocks.map((block) => [block.id, block]))
  const entries: PrimaryElementEntry[] = []
  for (const groupId of section.primaryGroupIds) {
    const group = groupById.get(groupId)
    const block = group === undefined ? undefined : blockById.get(group.focusBlockId)
    if (block === undefined) continue
    if (block.kind !== 'definition' && block.kind !== 'theorem' && block.kind !== 'claim') continue
    entries.push({ anchor: block.id, kind: block.kind, text: textOf(block) })
  }
  return entries
}

const renderGroup = (title: string, entries: readonly PrimaryElementEntry[]): string => {
  if (entries.length === 0) return ''
  const items = entries.map((entry) => `<li><a href="#${entry.anchor}">${entry.text}</a></li>`).join('')
  return `<section class="primary-elements__group"><div class="primary-elements__title">${escapeUiText(title)}</div><ul>${items}</ul></section>`
}

/** Returns an empty string for a section without primary elements, so no empty guide is shown. */
export const renderPrimaryElementsLead = (
  entries: readonly PrimaryElementEntry[],
  text: DefaultUiText = DEFAULT_UI_TEXT.en,
): string => {
  const definitions = entries.filter((entry) => entry.kind === 'definition')
  const assertions = entries.filter((entry) => entry.kind === 'theorem' || entry.kind === 'claim')
  if (definitions.length === 0 && assertions.length === 0) return ''
  return (
    `<nav class="primary-elements" aria-label="${escapeUiText(text.primaryElementsOfSection)}">` +
    renderGroup(text.mainDefinitionsInSection, definitions) +
    renderGroup(text.mainTheoremsAndClaimsInSection, assertions) +
    `</nav>`
  )
}

export const PRIMARY_ELEMENTS_CSS = String.raw`
.primary-elements { margin:18px 0 26px; padding:14px 18px; border:1px solid var(--line);
  border-radius:8px; background:var(--panel); }
.primary-elements__group + .primary-elements__group { margin-top:12px; }
.primary-elements__title { font-size:.78rem; font-weight:700; letter-spacing:.1em;
  color:var(--muted); margin-bottom:6px; }
.primary-elements ul { margin:0; padding-left:1.2em; }
.primary-elements li { margin:.2em 0; line-height:1.6; }
`
