/**
 * Default UI for static HTML: how the **standing** of an assertion (main theorem / sub-theorem) is presented.
 *
 * The standing itself is semantics of the input language (`TheoremStanding` in `domain-model/structured-text/block.ts`);
 * this module decides only the presentation (the separation in docs/domain-model.md §7.1).
 *
 *   - At the start of a section, list that section's main theorems (so the reader knows the goal before reading)
 *   - Main theorem blocks are displayed normally
 *   - Sub-theorem blocks show only their title and are collapsed by default
 *
 * **Do not depend on JavaScript.** Collapsing is done with `<details>` / `<summary>`.
 * The generated files are readable offline and where scripts do not run (and can still be expanded).
 */

import { STANDING_BEARING_KINDS } from '../../domain-model/structured-text/block.ts'
import { DEFAULT_UI_TEXT, escapeUiText, type DefaultUiText } from './ui-text.ts'

/** One main theorem listed at the start of a section. `text` must already be safe as HTML. */
export type MainTheoremEntry = {
  /** Target id (without `#`). */
  anchor: string
  /** Display string (e.g. "Theorem 3.4 (The partition polynomial is the trace of a power of the transfer matrix)"). */
  text: string
}

/**
 * List of main theorems placed at the start of a section. **If there are none, nothing is emitted**
 * (an empty heading alone would make a section whose main theorems have not been chosen look like "a section with no main theorem").
 */
export const renderMainTheoremLead = (
  entries: readonly MainTheoremEntry[],
  text: DefaultUiText = DEFAULT_UI_TEXT.en,
): string => {
  if (entries.length === 0) return ''
  const title = escapeUiText(text.mainTheoremsInSection)
  const items = entries
    .map((entry) => `<li><a href="#${entry.anchor}">${entry.text}</a></li>`)
    .join('')
  return (
    `<nav class="main-theorem-lead" aria-label="${title}">` +
    `<div class="main-theorem-lead__title">${title}</div><ul>${items}</ul></nav>`
  )
}

/**
 * Block container that depends on standing.
 *
 * Main theorem … heading and body side by side as is (same as the regular display).
 * Sub-theorem … wrapped in `<details>`, with only the heading in `<summary>`, collapsed by default.
 *
 * **Only assertion kinds (theorem, claim) are collapsed.** Definitions, remarks, and notes have no standing, so
 * they are always shown expanded. If a definition were collapsed, a reader of an expanded assertion could not follow its meaning.
 */
export const renderStandingAwareBlock = (block: {
  standing: 'mainTheorem' | 'subTheorem'
  /** The block's id attribute (without `#`). */
  elementId: string
  /** The block kind. Becomes a class name and also decides whether to collapse. */
  kind: string
  /** HTML of the heading line ("Theorem 3.4 (Title)"). */
  headHtml: string
  /** HTML of the statement and proof. */
  bodyHtml: string
}): string => {
  const folds =
    block.standing !== 'mainTheorem' &&
    (STANDING_BEARING_KINDS as readonly string[]).includes(block.kind)
  const modifier =
    block.standing === 'mainTheorem' ? ' block--main' : folds ? ' block--sub' : ''
  const classes = `block ${block.kind}${modifier}`
  const open = `<section class="${classes}" id="${block.elementId}">`
  if (!folds) {
    return `${open}<div class="head">${block.headHtml}</div>${block.bodyHtml}</section>`
  }
  return (
    `${open}<details class="fold"><summary class="head">${block.headHtml}</summary>` +
    `<div class="fold__body">${block.bodyHtml}</div></details></section>`
  )
}

export const THEOREM_STANDING_CSS = String.raw`
.main-theorem-lead { margin:18px 0 26px; padding:14px 18px; border:1px solid var(--line);
  border-radius:8px; background:var(--panel); }
.main-theorem-lead__title { font-size:.78rem; font-weight:700; letter-spacing:.1em;
  color:var(--muted); margin-bottom:6px; }
.main-theorem-lead ul { margin:0; padding-left:1.2em; }
.main-theorem-lead li { margin:.2em 0; line-height:1.6; }
.block--sub > .fold > summary { cursor:pointer; color:var(--muted); }
.block--sub > .fold > summary:hover { color:var(--fg); }
.block--sub > .fold[open] > summary { color:var(--fg); }
.block--sub > .fold > .fold__body { margin-top:2px; }
`
