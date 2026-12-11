# The expressive capabilities of each output format, and which way to lean the source of truth

## What this document settles

When four output formats are generated from structured text (the source of truth), **what each format can express differs**.
There are things LaTeX can do that the Web cannot (numbering, page breaks), and the reverse (collapsing, expand on hover).
This document settles, with grounds, which way the representation of the source of truth should lean in this situation.

The conclusion first:

- **The source of truth does not lean toward any particular output format. It holds only semantics, and each renderer decides the presentation.**
  This principle is supported by the fact that the input models of the two predecessor implementations are actually built that way (§2 below).
- However, **there is one residue that cannot be fully neutralized**: math is a string in a LaTeX dialect, and
  the source of truth bears the constraint of staying within "the subset of LaTeX math supported by KaTeX" (§3).
- When the source of truth wants to hold something that can only be expressed in some format, whether to **drop it / degrade it / hold it as a dedicated representation**
  is decided mechanically by a decision procedure (§4). Silent drop is always prohibited ("silent catches are prohibited" in
  `docs/error-handling-strategy.md`).
- Part of the decision can be enforced by TypeScript types (discriminated unions, `never`, exhaustive maps) (§5).

## 0. Assumptions and primary sources

The model of the source of truth is not newly invented. It generalizes the input contracts of the two predecessor implementations (`structured-latex-renderer/README.md`
"Related existing implementations", `docs/milestones.md` M2). The primary sources are as follows
(**the locations at the time of writing** are kept; the old Web viewer was later retired and now remains only in git history).

- The schema of the source of truth (a closed set of semantic nodes):
  `exact-solution-of-2d-ising-model/structured-latex/schema.ts`,
  `integrable-lattice/structured-latex/schema.ts`,
  `realtime-web-preview/domain-model/src/block.ts` at the time
  → retired. Now unified into `structured-latex/domain-model/structured-text/`.
- The implementation of the LaTeX / PDF renderer (where presentation is decided):
  `exact-solution-of-2d-ising-model/structured-latex/tools/build-latex.ts` (still in the same place).
- The implementation of the Web renderer:
  `realtime-web-preview/frontend/src/pages/document-view/ui/nodes.tsx`, `.../ref-resolver.ts` at the time,
  and note placement `placeNotes` in `realtime-web-preview/domain-model/src/block.ts`
  → the current Web rendering is each paper's `structured-latex/tools/build-html.ts`.
  Reference resolution and note placement **disappeared from the viewer** and were unified into `structured-latex/domain-model/resolved/resolve.ts`.
- Web requirements: `realtime-web-preview/docs/requirements.md` at the time (now only in git history).

**Media fall into two kinds**. This axis explains most of the differences in capability.

- **Paged media**: pure LaTeX / PDF / book format. They have pages, page breaks, floats, multi-column layouts, and automatic numbering.
  Pure LaTeX (.tex for arXiv submission) and PDF have the same LaTeX capability profile; the only difference is delivery, "whether the .tex is handed over,
  or it is run all the way through tectonic locally" (`build-latex.ts` branches from the same .tex depending on whether `--pdf` is given).
- **Flowed media**: the interactive Web. A single continuous flow, with no concept of pages
  (`nodes.tsx` renders blocks continuously, and `requirements.md` §10 says "a single page in sequential order").

## 1. Capability comparison table per output format

| Subject | Pure LaTeX | PDF | Interactive Web | Book format |
|---|---|---|---|---|
| **Math** | Full LaTeX math (processed by arXiv's compiler) | Same as left (processed by tectonic) | **Only the subset supported by KaTeX** (`katex.renderToString` in `nodes.tsx`) | Same as LaTeX |
| Layout adjustment of math | `\fitdisplay` automatically shrinks overwide math (beginning of `build-latex.ts`, preamble) | Same as left | None (unnecessary in a flow; horizontal scrolling etc. is on the CSS side) | The same kind of adjustment is needed against the column width |
| Math with `\tag` | A special case set as plain `equation*` because it cannot be put into the `\fitdisplay` box (`build-latex.ts` `renderDisplayMath`) | Same as left | KaTeX renders `\tag` | Same as LaTeX |
| **Cross-references** | Numbers **automatically numbered** by `\cref{lab:...}` ("Definition 3.2", etc.) (`build-latex.ts`) | Same as left | **Cannot have numbers**. A **hyperlink** to an id anchor (`RefLink` in `ref-resolver.ts` / `nodes.tsx`). Display text is `label ?? target` | Numbers (page numbers can be added) |
| Overriding the display text of references | If `ref` has the optional `label`, link with `\hyperref` without numbering (`build-latex.ts`) | Same as left | Displays `label ?? target` | Same as LaTeX |
| Expanding references on hover | Not possible (static page) | Not possible | Possible (interactivity of flowed media; `RefLink` currently does not implement it, but the medium allows it) | Not possible |
| **Numbering of theorem environments** | Sequential numbers within a chapter via shared amsthm counters (`\newtheorem{...}[definition]` in the `build-latex.ts` preamble) | Same as left | **No automatic numbering**. Only the heading word of `kind` is displayed (`requirements.md` F-3, `nodes.tsx`) | Same as LaTeX |
| **Pages / page breaks / floats** | Yes (`\clearpage`, float placement; `build-latex.ts` checks for overfull hboxes) | Yes | **None** (continuous flow) | Yes |
| **Multi-column layouts and columns** | Possible (LaTeX multicol, etc.) | Possible | Multi-column layouts are not essential (responsive single column, `requirements.md` F-8) | **The main use** (README "interspersed with multi-column layouts and columns", M8) |
| **Collapse / expand, search, highlight** | Not possible (static) | Not possible (depends on the PDF viewer, outside the scope of the source of truth) | **Possible** (interactivity is a capability specific to flowed media) | Not possible |
| **Notes (`notes/`)** | **Not mixed into the publication**. `build-latex.ts` does not read `notes/` (`verify-no-notes-in-output.ts` checks this mechanically) | Same as left | **Displayed visually distinct from the body** (`requirements.md` F-4; `placeNotes` places them on blocks via target labels, orphans are surfaced) | Same as LaTeX (whether to use them as commentary material for the reading text is the book renderer's decision) |
| **TODO nodes** | A conspicuous incompleteness marker `\textbf{[TODO]}` (`build-latex.ts`; also appears in the publication) | Same as left | Emphasized badge (`nodes.tsx`, `requirements.md` F-12) | Same as LaTeX |
| **Figures** | **Currently no schema has a figure node** (`NODE_TYPES` in `schema.ts` is only paragraph/math/displayMath/list/ref/text/todo. `build-latex.ts` loads `graphicx` but there is no node that uses it). Not modeled | Same as left | Same as left (not modeled) | Same as left |
| **Unresolved references** | The build **hard-fails** (`build-latex.ts` detects unresolved `\cref` and aborts generation) | Fails by detecting undefined references in the tectonic log | **Made visible and continued** with red text and a dotted underline (`RefLink`, `requirements.md` F-9 do not crash the screen) | Same as LaTeX |
| **Characters that cannot be typeset** | — | Characters missing from the font **silently disappear**, so even one causes a hard fail (`build-latex.ts` Missing character check) | Rendered with browser fonts (the corresponding check is unnecessary) | Same as PDF |

The asymmetries that can be read from this:

- **What paged can do and flowed cannot**: automatic numbering, pages, page breaks, floats, multi-column layouts and columns.
- **What flowed can do and paged cannot**: interactivity such as collapse / expand, search, highlight, and expanding references on hover.
- **What both can express, differing only in how it is shown**: cross-references (numbers vs. links), theorem headings, the look of TODOs.
- **What is in the source of truth but is included or not depending on the output**: notes (excluded in publications, displayed on the Web).

## 2. Principle: the source of truth holds only semantics, and the renderer decides the presentation

We show with primary sources that this principle **already holds in the predecessor implementations**.

- The semantic nodes of the source of truth are a closed set that contains not a single presentation concept.
  In `NODE_TYPES = { paragraph, math, displayMath, list, ref, text, todo }` of `schema.ts`,
  **there is no vocabulary specific to output formats**, such as page, column, float, number, or collapse.
  "There is no such node in the type" is itself the mechanism that keeps presentation out of the source of truth.
- Numbering is not in the source of truth. `sourceOrdinal` is "a sequential number within the source, **not document order**" (comment in `schema.ts`).
  The number "Definition 3.2" that appears in the document is generated by amsthm in `build-latex.ts`, and the Web does not number.
  → **Numbers are presentation, and each renderer decides them**. The source of truth holds only identity (labels).
- Cross-references have the same shape. The source of truth's `ref` holds only `target` (label = identity), and
  paged maps it to a number and flowed to a hyperlink. The optional `label` is added only when the display text needs to be overridden.
- Layout adjustment (`\fitdisplay`, the special case for `\tag`) is **in the preamble and branches on the `build-latex.ts` side**,
  not in the `tex` string of the source of truth. Shrinking math is the LaTeX renderer's responsibility.

Therefore "source of truth = semantics, presentation = renderer" **holds except for one residue**.

### The residue for which it does not hold: math is a LaTeX dialect

The `tex` of a math node is a LaTeX string, not a neutral representation. Moreover, this same string is
**consumed as is by both paged (full LaTeX) and flowed (KaTeX)**
(`build-latex.ts` uses `$...$` / `\fitdisplay{tex}`, `nodes.tsx` uses `katex.renderToString(tex)`).
A comment in `build-latex.ts` explicitly calls the source of truth "LaTeX strings for KaTeX".

**Consequence**: math in the source of truth stays within the subset **"LaTeX math supported by KaTeX ∩ LaTeX"**, not the full feature set of LaTeX.
This is a constraint that cannot be neutralized, and the only place where the source of truth "leans toward" the Web. The reason lies in an asymmetry:
the syntax supported by KaTeX is a subset of full LaTeX, so the intersection is bounded by the KaTeX side.
By placing **typesetting macros such as `\fitdisplay` outside the `tex`** (in the renderer's preamble), this constraint is limited to math content only.

## 3. Convention: handling what can be expressed in only one format

When a feature X "can be expressed only in some formats", which of **drop it / degrade it / hold it in the source of truth as a dedicated representation**
to choose is decided by the following procedure. It does not rely on vague impressions; each branch corresponds to an existing behavior in the primary sources.

```mermaid
flowchart TD
  X["Feature X can be output only in some formats"] --> Q1{"Does changing X<br/>change the semantics?<br/>(claims, reference structure, reading order)"}
  Q1 -- "Yes (semantics)" --> S["Hold it in the source of truth as a neutral semantic node.<br/>All renderers render it. If it cannot be rendered, the build hard-fails.<br/>Examples: ref, math content, theorem/proof, todo, note content"]
  Q1 -- "No (presentation only)" --> Q2{"Is there a faithful<br/>counterpart in all formats?"}
  Q2 -- "Yes" --> P["Do not hold it in the source of truth.<br/>The renderer / theme (M4) decides it per format.<br/>Examples: cross-reference numbers vs. links, theorem numbering, fitdisplay, float placement"]
  Q2 -- "No (only some formats)" --> Q3{"Are the formats that lack X<br/>still correct and complete without X?"}
  Q3 -- "Yes" --> D["Graceful degradation.<br/>Hold X not as a semantic node but as a presentation hint in the theme / layout layer,<br/>stating the target medium explicitly in the type. Unsupported formats ignore it.<br/>However, if silently disappearing is harmful, surface it.<br/>Examples: multi-column layouts and columns, collapsing"]
  Q3 -- "No (breaks without X)" --> R["It is actually semantics → go to S of Q1.<br/>If it cannot be neutralized and a raw representation (raw LaTeX/HTML) is unavoidable,<br/>make fallbacks for all other formats mandatory by type.<br/>If they cannot be provided, prohibit it (never)"]
```

The criteria in words (all decidable):

1. **Semantics or presentation (Q1)**: if changing X changes the document's **mathematical claims, reference structure, or reading order**, it is semantics;
   if only the visual arrangement changes, it is presentation. The values of the source of truth alone suffice to decide.
2. **Whether a counterpart exists (Q2)**: whether it can be mapped to the natural form of each medium. Cross-references can be mapped to
   both media as paged = numbers / flowed = links (`build-latex.ts` and `ref-resolver.ts` actually implement both) → a counterpart exists.
3. **Complete even if missing (Q3)**: whether it can be read without loss of semantics in a format that cannot output X. Multi-column layouts and columns:
   even if they fall back to a single column on the Web, the semantics of the proof is complete → can degrade. Collapsing: even if always expanded in paged media, the semantics is complete → can degrade.
4. **"Drop" may be chosen only** for things with Q1 = presentation and Q3 = complete, when unsupported formats **ignore** them.
   However, **silent drop is always prohibited** (`error-handling-strategy.md`: "silent catches are prohibited / there is no error that does not need to be communicated").
   If disappearing is harmful, choose **degrade (show it with a visible substitute)** instead of drop. Precedents:
   surfacing unresolved refs with red text and a dotted underline, surfacing orphan notes as `orphans` (`nodes.tsx` / `placeNotes`).

Running existing elements through this procedure matches the current implementation (confirming that the convention is not after the fact):

- Notes → Q1 = semantics (the content is part of the document), but "supplementary material that is not a requirement of the published body".
  They are held in the source of truth as **a separate aggregate (`notes/`)**, and each renderer decides whether to include them
  (excluded in LaTeX/PDF, displayed on the Web). "If it is needed for correctness, it is not a note" (comment in `schema.ts`) is the sorting criterion.
- How numbering and cross-references are shown → Q1 = presentation, Q2 = counterpart exists → not held in the source of truth; the renderer decides.
- Multi-column layouts, columns, collapsing → Q1 = presentation, Q2 = no counterpart, Q3 = complete → **degrade** (a hint in the theme / layout layer; unsupported formats ignore it).
- Pages, page breaks, floats → same as above (presentation specific to paged media; not held in the semantic nodes of the source of truth).

## 4. Enforcement by types

Following the techniques of the predecessor `schema.ts` (discriminated unions, `never`, exhaustive maps), we constrain the parts of the convention above that types can constrain.

```typescript
/** Output formats and the media they belong to. Most capability differences are determined by the medium (§0). */
export type OutputFormat = 'latex' | 'pdf' | 'web' | 'book'
export type Medium = 'paged' | 'flowed'
export const MEDIUM_OF: Record<OutputFormat, Medium> = {
  latex: 'paged',
  pdf: 'paged',
  web: 'flowed',
  book: 'paged',
}

// (a) Semantic nodes are a closed set that contains no presentation vocabulary (the same idea as NODE_TYPES in the predecessor schema.ts).
//     The fact that types for page/column/float/number/collapse etc. "do not exist" prevents them from leaking into the source of truth.
//     The path of writing page instructions in body nodes is closed by never (no such variant is created).
export type Node =
  | { type: 'text'; value: string }
  | { type: 'math'; tex: string }        // tex is a subset of KaTeX ∩ LaTeX (the residue of §3)
  | { type: 'displayMath'; tex: string }
  | { type: 'paragraph'; children: Node[] }
  | { type: 'list'; items: Node[][] }
  | { type: 'ref'; target: string; label?: string } // identity only. Holds no number
  | { type: 'todo'; value: string }
// Being unable to add { type: 'pageBreak' } / { type: 'column' } here is the prohibition by types.

// (b) Presentation that exists only in some formats (Q3 = degrade) is not mixed into semantic nodes but held as a "presentation hint",
//     with the applicable medium embedded in the type. A renderer receives only the hints for its own medium, and exhaustiveness is enforced with assertNever.
export type PresentationHint =
  | { kind: 'columnBreak'; media: 'paged' }         // no counterpart in flowed → limited to paged by type
  | { kind: 'aside'; media: 'paged'; body: Node[] }  // column: two-column layout is presentation
  | { kind: 'collapsible'; media: 'flowed'; body: Node[] } // collapsing: degrades to always expanded in paged

// (c) Only when neutralization is impossible and a raw representation is unavoidable (Q1 = semantics but raw is needed), fallbacks for all formats
//     are made mandatory with an exhaustive map. If even one format is missing, it cannot be constructed because of a type error
//     → enforces by type the §3 convention "if a dedicated representation is held, always provide substitutes for all formats".
export type RawNode = {
  type: 'raw'
  render: { [F in OutputFormat]: string | Node[] } // invalid unless all OutputFormats are covered
}

/** Helper that enforces exhaustiveness (predecessor architecture-overview.md: "guarantee exhaustiveness with assertNever"). */
export function assertNever(x: never): never {
  throw new Error(`unhandled case: ${JSON.stringify(x)}`)
}
```

What types cannot constrain (= left to run-time checks on the tooling side; the same division as `docs/type-coverage.md`):

- Whether math `tex` actually fits within KaTeX ∩ LaTeX (can only be decided by test rendering in both renderers and log checks;
  the tectonic log check in `build-latex.ts` and rendering with KaTeX's `throwOnError` are the means of measurement).
- That no silent drop happens (the responsibility of reviews / tests of renderer implementations).

## 5. Overview of dependencies

```mermaid
graph TD
  SRC["Source of truth (structured text)<br/>semantic nodes only / no numbering / ref is identity"]
  TEX_TAG["Math tex<br/>(residual constraint of KaTeX ∩ LaTeX)"]
  THEME["Theme / layout layer (M4)<br/>PresentationHint, numbering rules, multi-column layouts"]

  SRC --> TEX_TAG
  SRC --> R_LATEX["LaTeX renderer (build-latex family)"]
  SRC --> R_WEB["Web renderer (KaTeX / React)"]
  SRC --> R_BOOK["Book renderer"]
  THEME --> R_LATEX
  THEME --> R_WEB
  THEME --> R_BOOK

  R_LATEX --> O_LATEX["Pure LaTeX (arXiv)"]
  R_LATEX --> O_PDF["PDF (tectonic)"]
  R_WEB --> O_WEB["Interactive Web"]
  R_BOOK --> O_BOOK["Book format"]

  O_LATEX -. "numbering, page breaks, floats" .-> CAP1["Capabilities specific to paged"]
  O_PDF -. "numbering, page breaks, floats" .-> CAP1
  O_BOOK -. "multi-column layouts, columns" .-> CAP1
  O_WEB -. "collapsing, search, expand on hover" .-> CAP2["Capabilities specific to flowed"]
```

There is one source of truth, and presentation is held by each renderer (+ the theme layer). Capabilities specific to paged and to flowed media
appear only on the output side, never in the source of truth. Math tex is the only LaTeX-dialect dependency that remains in the source of truth.
