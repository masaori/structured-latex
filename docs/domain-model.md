# Domain model

An artifact of milestone M1 ([milestones.md](./milestones.md)).
In generating multiple outputs from a single source of truth, structured text,
this document settles **what exists as a concept, which concepts have identity, and which invariants are kept at which boundary**.

The premises of the approach are [programming-philosophy.md](./programming-philosophy.md) (entropy minimization, fundamentalist DDD),
[architecture-overview.md](./architecture-overview.md) (SSOT, dependency direction, criteria for splitting bounded contexts),
and [language-selection.md](./language-selection.md) (type safety as an absolute requirement).

This document was **not written from a blank slate**. It reads the two predecessor implementations
(`exact-solution-of-2d-ising-model/structured-latex/`, `realtime-web-preview/`) and
their fork (`integrable-lattice/structured-latex/`) as primary sources,
lists in §1 what has already been decided there, and builds on top of that.

> **Reading old paths.** The `realtime-web-preview/` mentioned above (a standalone app at the repository root)
> was later absorbed into the system once, but was abolished and deleted on 2026-08-15.
> Where this document writes `realtime-web-preview/...`, it is a historical record that the thing
> **was there at the time** (we do not pretend it never existed). The functions that were kept now live here:
>
> | Location at the time | Now |
> |---|---|
> | `realtime-web-preview/backend/`, `frontend/`, `docs/` | Abolished. The necessary history remains in git |
> | `realtime-web-preview/domain-model/src/block.ts` (the third definition of the language; just before removal it had been renamed to `structured-text.ts`) | Abolished. Unified into `structured-latex/domain-model/structured-text/` |
> | `realtime-web-preview/domain-model/src/note-placement.ts`, `frontend/src/pages/document-view/ui/ref-resolver.ts` (its own resolution) | Abolished. Unified into `resolveTolerantly` in `structured-latex/domain-model/resolved/resolve.ts` (**F9 has been resolved**) |
> | `realtime-web-preview/domain-model/src/api-contract.ts` | Abolished together with the dedicated app. The live-site contract is `structured-latex/domain-model/api-contract/live-site.ts` |

The detailed rationale for individual design decisions is split out into `docs/design-notes/`.
This document contains only the conclusions and the parts that affect the model.

## 0. What this system owns and does not own

**This system (`structured-latex/`) owns the one and only source of truth for the input language called structured text.**
Renderers are **modules** that sit on top of that domain model, not the other way around.

What the primary sources showed was a state in which the same language was defined three times.

| Location | What it defined |
|---|---|
| `exact-solution-of-2d-ising-model/structured-latex/schema.ts` | Types and runtime validation for blocks, nodes, labels, and notes |
| `integrable-lattice/structured-latex/schema.ts` | A copy of the above, with habitat, ℝ-escape, and verification links added |
| `realtime-web-preview/domain-model/src/block.ts` (path at the time; now abolished) | A third definition of the same language (Zod) |

In addition, label → block resolution was implemented twice, independently (F9).
**Reducing this duplication to one is the reason this system exists.**

Ownership is therefore as follows.

| Who owns it | What |
|---|---|
| This system | The vocabulary of the input language (block and node kinds), checks, resolution, generators |
| Each project | The document content (`content/`), the **declaration** of project-specific metadata, generated files |
| Integrator | Presentation (theme, layout, numbering policy) |

**Only this system can extend the vocabulary** (§8.3). What a project can add is
only semantic metadata, and that is a separate mechanism from presentation extensions (themes) as well (§8.5).

---

## 1. Facts already settled by primary sources

The following are statements that actually exist in the code and documentation of the predecessor implementations, and **are not subject to re-decision by this project**.
The model must be consistent with them.

| # | Fact | Primary source |
|---|---|---|
| F1 | The canonical representation of document order is **the order of the block array**. The order of the whole document is reconstructed as "sort `content/*.ts` by file name ascending, and within each file use array order" | `exact-solution-of-2d-ising-model/structured-latex/README.md` ("Document order"), `tools/content-modules.ts` (`listSourceFiles` calls `sort()`) |
| F2 | There are two kinds of blocks: **headings** (`level` 1..6, `title` required, no body) and **theorem-like** blocks (`theorem`/`definition`/`claim`/`remark`/`note`/`overview`, `statement` required, `proof` optional). Writing a body in a heading, or writing `level` in a theorem-like block, is rejected by the types | `structured-latex/schema.ts` (the `never` fields of `HeadingBlock` / `TheoremLikeBlock`) |
| F3 | There are seven kinds of nodes (`text`/`math`/`displayMath`/`paragraph`/`list`/`ref`/`todo`). **Math is held as a LaTeX string intended for KaTeX** | `structured-latex/schema.ts`, and its `README.md` ("Mathematical expressions are stored as LaTeX strings intended for KaTeX") |
| F4 | The key for cross-references is the **label**, not a file path and not a block id. Labels are unique across the whole document. The target of `ref()` is constrained to a generated union type of labels, and a nonexistent label fails **at compile time** | `structured-latex/schema.ts` (`RefNode.target: Label`), `labels.generated.ts`, `tools/generate-index.ts` |
| F5 | **Notes are not part of the document body.** Generation of the final artifact reads only `content/` and does not read `notes/`. A block cannot have a `notes` field | `structured-latex/schema.ts` (`notes?: never`), `tools/build-latex.ts` (does not call `loadNoteFiles`), `tools/verify-no-notes-in-output.ts` |
| F6 | **The generator owns all presentation decisions.** `documentclass`, packages, fonts, theorem environment names and their heading words, the mapping from heading level → `\part`/`\section`, shrinking of display math (`\fitdisplay`), `ref` → `\cref`. The source of truth contains none of these | `structured-latex/tools/build-latex.ts` |
| F7 | Generation **fails with checks**: zero unresolved references, no duplicate labels, zero characters missing from the font, zero lines overflowing the text block. If even one exists, generation is aborted | `structured-latex/tools/build-latex.ts` |
| F8 | The same base schema was **copied** into two projects, and only one of them added block metadata (`habitat` / `realEscape` / `verification` / `lean`). Only the schema and tools can be shared; generated files are tightly bound to each project's `content/` | `integrable-lattice/structured-latex/README.md`, and its `schema.ts` |
| F9 | **The label → block resolution logic was implemented twice, independently.** The LaTeX generator's `labelOwner`, and the web viewer's `buildLabelIndex` / `ref-resolver.ts`<br>→ **Resolved** (when the preview was absorbed into the system). The web-side resolution was deleted and unified into a single `resolveTolerantly` in `domain-model/resolved/resolve.ts`. Moving the LaTeX generator onto it remains for M3 | At the time: `structured-latex/tools/build-latex.ts`, `realtime-web-preview/domain-model/src/block.ts`, `realtime-web-preview/frontend/src/pages/document-view/ui/ref-resolver.ts`<br>Now: `structured-latex/domain-model/resolved/resolve.ts` |
| F10 | The old web viewer's real-time mechanism was `fs.watch` → push `reload` over SSE → the client **refetches the whole document**; no diffs were sent | At the time: `realtime-web-preview/docs/architecture.md` §5, `backend/src/entrypoint/handlers/events-handler.ts`, `frontend/src/pages/document-view/fetch/use-document.ts` (now only in git history) |
| F11 | Because the old web viewer "does not persist owned entities", it had no repository and consisted only of gateways | At the time: `realtime-web-preview/docs/architecture.md` §1, §5 (now only in git history) |

F9 is the very reason this project exists. Stopping **the same resolution logic from multiplying with the number of output formats**
is the concrete application of entropy minimization ([programming-philosophy.md](./programming-philosophy.md)).

> **Current status of F9** (2026-08-15): The web-side duplication is gone. The old viewer's own resolution was deleted
> and consolidated into a single `domain-model/resolved/resolve.ts`
> (the strict `resolve` and the tolerant `resolveTolerantly` go through the same implementation).
> **What remains is the LaTeX side**: each project's `structured-latex/tools/build-latex.ts`
> still has its own `labelOwner`. Moving it onto the resolved document is M3 work.

F8 is primary evidence that "sharing the schema as is is not enough", and shows that
the model must answer **how to accept project-specific metadata**.

---

## 2. Ubiquitous language

| Term | Meaning | Counterpart in the predecessor implementations |
|---|---|---|
| **Document** | One paper or book. The unit of the source of truth, and the scope in which label uniqueness and reference resolution apply | One `structured-latex/` directory |
| **Segment** | A sequence of blocks with a document-order key. **The unit of partial upload** | One default export of `content/<file name>.ts` |
| **Block** | A heading, or a theorem-like block (definition, claim, theorem, remark, note, overview) | `ConvertedBlock` |
| **Node** | An element making up a block body (running text, math, paragraph, list, reference, TODO) | `Node` |
| **Label** | A stable identifier that is the target of a cross-reference. Unique across the whole document | `labels` / `Label` |
| **Reference** | A pointer from one block to the label of another block | `RefNode` |
| **Note** (reference note) | A supplement that is not part of the document body. Attached to the body by label. **Does not appear in the published output** | `Note` in `notes/*.ts` |
| **Revision** | A settled snapshot of the whole document at some point in time. Has a monotonically increasing number | (No counterpart in the predecessor implementations. Introduced by this project) |
| **Resolved document** ResolvedDocument | An intermediate representation, **neutral to output format**, in which numbering, references, and note placement have been resolved | (The one thing that F9 had written twice, made into one) |
| **Render target** RenderTarget | Pure LaTeX / PDF / Web / book format | The outputs of `build-latex.ts` and `build-html.ts` |
| **Theme** | A declaration of presentation used when mapping a resolved document to output. **Swapped by the consumer** | The parts hard-coded by things like the preamble in `build-latex.ts` |
| **Artifact** | Output generated from a given revision, target, and theme | `build/document.tex`, `build/document.pdf` |
| **Subscription** | One client connection viewing the live site | An SSE connection |

---

## 3. Overview

```mermaid
flowchart LR
  subgraph author["Written by the author"]
    SEG["Segment<br/>(block sequence)"]
    NOTE["Reference note"]
  end
  subgraph user["Written by the consumer"]
    THEME["Theme / layout"]
  end

  SEG --> REV["Revision<br/>(settled snapshot of the whole document)"]
  NOTE --> REV
  REV -->|resolution<br/>numbering, references, note placement| RD["Resolved document<br/>ResolvedDocument<br/>(neutral to output format)"]
  THEME --> EMIT
  RD --> EMIT{{"renderer emit"}}
  EMIT --> TEX["Pure LaTeX"]
  EMIT --> PDF["PDF"]
  EMIT --> WEB["Interactive web"]
  EMIT --> BOOK["Book format"]

  WEB --> SITE["Live site<br/>(real-time updates)"]
```

There are two key points.

1. **Resolution is done only once.** Numbering, reference resolution, and note placement do not depend on the output format,
   so they are not written per renderer (this stops the repetition of F9).
2. **A theme takes effect only from the resolved document onward.** A theme cannot touch the source of truth or a revision.

---

## 4. Bounded contexts

The splitting criterion in [architecture-overview.md](./architecture-overview.md) is not "are the areas of concern different" but
**must the domain knowledge be isolated from each other**, and while that cannot be decided, keep it in one context.
Applying this, we have **two contexts**.

```mermaid
flowchart TB
  subgraph DOC["Context: document (source of truth and output generation)"]
    D1["Document / Revision / Segment / Block / Node / Label / Note"]
    D2["Resolved document"]
    D3["Render target / Theme / Artifact"]
    D1 --> D2 --> D3
  end
  subgraph SITE["Context: live-site (serving the live site)"]
    S1["Live site / Subscription / Viewer"]
    S2["Revision number being served / segment fragments"]
  end
  SITE -->|gateway (ACL)<br/>DocumentGateway| DOC
```

### 4.1 Why `live-site` is separate

- **The requirement for mutual isolation can be established.** The source-of-truth side must not know "who is viewing right now" or "how many connections there are".
  The moment it knows, the concerns of delivery leak into the model of the source of truth. Conversely, the delivery side can do its job
  without knowing the meaning of blocks or nodes (as described below, all it delivers is fragments of the Web target's artifact and revision numbers).
- **It also qualifies as a deployment-driven split.** The live site is hosted on a cloud built with Terraform
  ([infrastructure.md](./infrastructure.md), `README.md`). Generating pure LaTeX / PDF has a separate
  lifecycle. Since there is a physical boundary, the other side is an external domain and a gateway sits in between
  ([architecture-overview.md](./architecture-overview.md)).
- **The ACL does not degenerate.** Splitting does not lead to a double definition of the model. What `live-site` receives from `document` is only
  `DocumentManifest` (the revision number and the list of segments with content hashes) and `RenderedFragment` (fragments of the Web artifact),
  and there is no need to redefine `Block` / `Node`. This is the reason it does not fall under the case "forcing a gateway in creates an unnecessary ACL".

### 4.2 Why "rendering" is not a separate context

Output generation directly uses **the same ubiquitous language as the source of truth** (`Block` / `Node` / `Label`), and the dependency is one-way with no cycle.
Under the splitting criterion it falls on the side where "the requirement to isolate cannot be logically established", so it is placed in the same context.

### 4.3 Why "theme / presentation" is not a separate context

A theme is written by the consumer, who may be a different person from the author writing the source of truth. However, the isolation a theme needs is
**satisfied by a dependency-direction rule, not by splitting the context**. That is, the one-way rule "a theme does not touch anything upstream of the resolved document"
can be expressed in types (§7.3). There is no reason to put an ACL in between, so we do not split.
This also agrees with that document's instruction to "avoid premature splitting".

---

## 5. Model of the `document` context

### 5.1 Aggregates and identity

**The aggregate root is the Document.** The aggregate boundary is "all segments, all blocks, all notes, and all revisions belonging to one document".

Rationale: the invariants to be kept (I1–I5, below) **all apply to the whole document**. Neither label uniqueness nor resolvability of references
can be decided for a single block or a single segment. The scope in which the invariants apply is the aggregate boundary.

| Concept | Kind | Identity | Notes |
|---|---|---|---|
| Document | entity (aggregate root) | `documentId` | One paper. Has a source locale, but no title |
| DocumentLocale | entity | `(documentId, locale)` | The surface that holds the title, the published revision, and the translated-from locale |
| Revision | entity | `(documentLocaleId, number)` | A settled snapshot per locale. The number is monotonically increasing, starting at 1 |
| Translation | entity | `(sourceRevisionId, translatedRevisionId)` | Correspondence between source and translated revisions. Same document and matching structure are checked on acceptance |
| Segment | entity | `(revisionId, key)` | `key` is the document-order key (corresponds to the file name in F1) |
| Block | entity | `id` (unique across the whole document) | **Has no independent lifecycle** (§9) |
| Note | entity | `id` (does not collide with block ids either) | Not part of the document body |
| Node | value object | none | Has no identity. Replaced wholesale |
| Label | value object | — | An identifier constrained to be unique within the document |
| Title / Origin | value object | none | `Origin` generalizes the predecessor implementations' `sourcePath` / `sourceOrdinal` |
| ResolvedDocument | projection (projected) | none | **Derived** from a revision and a numbering policy. Not persisted |
| Theme | entity | `themeId` | Owned by the consumer |
| Artifact | entity | `(revisionId, target, themeId)` | Generated files |

```mermaid
erDiagram
  Document ||--o{ DocumentLocale : "has per-locale surfaces"
  DocumentLocale ||--o{ Revision : "has revisions"
  Revision ||--o{ Translation : "is the source or target of a translation"
  Revision ||--o{ Segment : "has segments"
  Segment ||--o{ Block : "has a block sequence"
  Segment ||--o{ Note : "has a note sequence"
  Block ||--o{ Label : "declares labels"
  Block ||--o{ Reference : "contains references"
  Reference }o--|| Label : "points to a label"
  Note }o--|| Label : "attached to labels via targets"
  Revision ||--o{ Artifact : "produces artifacts"
  Theme ||--o{ Artifact : "gives presentation"
  User ||--o{ Document : "owns"
  User ||--o{ Theme : "owns"
```

> This diagram shows **the relationships between concepts**; it is not the SSOT Entity Definition (the set of ER entities)
> itself. Which become ER entities and which are held as values is decided in §5.7.

### 5.2 Invariants

| # | Invariant | Scope | Primary source |
|---|---|---|---|
| I1 | Block ids, note ids, and labels are **unique across the whole document**. Note ids do not collide with block ids either | Document (revision) | `_UniqueBlockIds` / `_UniqueLabels` / `_NoIdCollision` in `structured-latex/document.generated.ts` |
| I2 | Every reference (the target of a `ref`, a note's `targets`) resolves to an existing label | Document (revision) | `schema.ts` (`RefNode.target: Label`), `build-latex.ts` (aborts generation if even one is unresolved) |
| I3 | The document is not empty | Document (revision) | `_ContentIsNotEmpty` in `document.generated.ts`, `generate-index.ts` (errors on zero labels) |
| I4 | A heading has no body, and a theorem-like block has no `level`. A title has at least one of `text` or `tex` | Block | `schema.ts` |
| I5 | Notes do not leak into the published artifact | Artifact | `build-latex.ts` does not read `notes/`, `verify-no-notes-in-output.ts` |

The fact that I1–I3 **apply to the whole document** determines the conclusion about the unit of update in §9.

### 5.3 Criteria for blocks and nodes

"Block" and "node" are not distinguished by how the words feel. Listing **what only blocks have and nodes do not**
in the predecessor implementations, the boundary comes down to the following five points.

| | Block | Node |
|---|---|---|
| Does it occupy a position in document order? | **Yes** (the order of the array is the source of truth for document order; F1) | No (it is inside a block) |
| Does it have identity? | **Yes** (`id`; becomes an anchor) | No (a value replaced wholesale) |
| Can it be the **target** of a cross-reference? | **Yes** (declares `labels`) | No |
| Is it numbered? | **Yes** ("Theorem 2.7") | No |
| Can a note be attached to it? | **Yes** (`targets` points to a block's labels) | No |

That is, **a block = the smallest unit in the document that has a name, is pointed to, and is counted**,
and **a node = the content inside it, which has no identity**.

When adding new vocabulary, decide its placement against this table. The decision takes one question:

> **Is it pointed to from the body as "see ...", and does it have a number?**
> If so, it is a block; if not, a node.

Example application (figures): a figure that has a caption and a number and is pointed to as "see Figure 3" is a **block**.
An illustration with neither references nor a number can be a **node**. The conclusion actually adopted is in §7.5.

### 5.3.1 Types of structured text (core)

**The implementation is in `domain-model/structured-text/`. The following is a summary; the code is the source of truth.**

The part common to the two predecessor implementations is the core, and the parts that diverged (`habitat` etc.) are
accepted through the type parameter `M` as **a metadata extension slot**. This is solved by parameterization, not by copying (F8).
`L` is instantiated with the union type of "labels that actually exist in that document" (a generated file).

```typescript
// domain-model/structured-text/node.ts — the vocabulary is closed (only this system can extend it)
type TextNode        = { type: 'text'; value: string }
type MathNode        = { type: 'math'; tex: string }        // the subset LaTeX ∩ KaTeX (§7.3)
type DisplayMathNode = { type: 'displayMath'; tex: string }
type TodoNode        = { type: 'todo'; value: string }       // the fact that something is unfinished (semantics)
type ImageNode       = { type: 'image'; assetKey: string; alt: string }
type RefNode<L>      = { type: 'ref'; target: L; label?: string }
type ParagraphNode<L>= { type: 'paragraph'; children: readonly Node<L>[] }
type ListNode<L>     = { type: 'list'; items: readonly (readonly Node<L>[])[] }
type DiagramNode     = {                                       // a diagram of boxes, groups, and edges (§7.5)
  type: 'diagram'
  groups: readonly { id: string; title: readonly (TextNode | MathNode)[] }[]
  boxes:  readonly { id: string; title: readonly (TextNode | MathNode)[]; group?: string; column: number; row: number }[]
  edges:  readonly { from: string; to: string }[]
}
```

```typescript
// domain-model/structured-text/block.ts
type HeadingLevel    = 1 | 2 | 3 | 4 | 5 | 6
type TheoremLikeKind = 'theorem' | 'definition' | 'claim' | 'remark' | 'note' | 'overview'
// overview: a guide showing the goal and structure of a document or chapter. It neither claims nor defines, and its role also differs from a remark that supplements an argument
type BlockKind       = TheoremLikeKind | 'heading' | 'figure'

/** At least one of text or tex is required (I4 expressed in types). An empty {} fails at compile time. */
type TitleContent = { text: string; tex?: string } | { text?: string; tex: string }

/** Origin. Generalizes the predecessor implementations' sourcePath / sourceOrdinal. **Optional** (see the note below). */
type Origin = { path: string; ordinal: number }

/** The standing of a claim. Without a declaration it is subTheorem (the default is sub-theorem; see the note below). */
type TheoremStanding = 'mainTheorem' | 'subTheorem'

// A theorem-like block is the union of "claim types that can declare a standing" and "the others, which cannot".
type TheoremLikeCommon<L, M> = { id; labels: readonly L[]; origin?: Origin } & M & {
  title?: TitleContent | null
  statement: readonly Node<L>[]
  proof?: readonly Node<L>[]
  level?: never; content?: never; caption?: never; notes?: never   // fields of other kinds cannot be written
}

type StandingBearingBlock<L, M> = TheoremLikeCommon<L, M> & {
  kind: 'theorem' | 'claim'
  standing?: TheoremStanding
}

type UnrankedTheoremLikeBlock<L, M> = TheoremLikeCommon<L, M> & {
  kind: 'definition' | 'remark' | 'note' | 'overview'
  standing?: never                    // definitions, remarks, notes, and overviews are neither destinations nor tools
}

type TheoremLikeBlock<L, M> = StandingBearingBlock<L, M> | UnrankedTheoremLikeBlock<L, M>

type HeadingBlock<L> = { id; labels: readonly L[]; origin?: Origin } & {
  kind: 'heading'
  level: HeadingLevel
  title: TitleContent
  statement?: never; proof?: never; content?: never; caption?: never; notes?: never
}

type FigureBlock<L> = { id; labels: readonly L[]; origin?: Origin } & {
  kind: 'figure'
  content: readonly Node<L>[]        // besides image nodes, a diagram may be written with math or lists
  caption?: readonly Node<L>[]       // the caption is a **node sequence** (not a note; §7.5)
  statement?: never; proof?: never; level?: never; notes?: never
}

type Note<L> = {
  id: string
  targets: readonly [L, ...L[]]      // one or more (an empty tuple fails at compile time)
  title?: TitleContent | null
  origin?: Origin
  body: readonly Node<L>[]
}
```

**The metadata extension applies only to theorem-like blocks** to match what `integrable-lattice`
specifies: "`habitat` is required on body blocks. It cannot be written on headings".
It does not apply to figures either because there is not yet a single real case that needs it
(if it becomes necessary, `& M` can be added to `FigureBlock` too; the addition is purely additive).

**Standing (`standing`) is semantics, not presentation.** Applying the criterion of §7.2, a document that drops it
no longer claims "what was shown in that chapter" (this is the same kind of loss as dropping the heading hierarchy,
and is different from presentation settings such as folding or emphasis). It is therefore held not in the theme (§8.4) but
as a field of the input language, and carried all the way to the resolved document (§5.5). Nor is it project-specific metadata `M`,
because every document has "which is the destination of that chapter".

**The default when nothing is declared is sub-theorem** (`DEFAULT_THEOREM_STANDING`). Making a declaration mandatory for every claim
would, in a document of around 400 claims, produce a large number of classification decisions at once, and their quality could not be maintained.
With the form **only what is marked is a main theorem**, forgetting to mark falls on the "not a main theorem" side.

### Sections, element groups, and primary elements

With only a flat block sequence, the parent-child relation of headings, which section a block belongs to, and which central element a supporting element supports
can only be guessed from document order. Also, since `standing` is an absolute attribute of the claim itself, it cannot express a relative
primary/subordinate relation such as a lemma being central to a lower-level argument while subordinate to a higher-level one. Nor can a definition
be made a primary element.

Author input places a tree `DocumentStructure → Section → ElementGroup`.

- `Section.children` expresses both the nesting of sections and document order at the same time.
- `ElementGroup.focus` is exactly one of a theorem, a claim, or a definition.
- Membership in a section, `primary` / `supporting`, expresses the relative standing with respect to that section.
- Within a group, `prerequisiteDefinition` / `supportingClaim` / `subgroup` / `explanation` / `figure`
  express the role relative to the focus.
- Main theorems, main claims, and main definitions are derived from "the `focus` of a `primary` group", and do not hold separate truths.

The unit of storage and partial upload remains, as before, the block sequence of a segment.
`compileDocumentStructure` normalizes the tree into a flat block sequence and at the same time returns an index of section and group membership.
This does not break the update contract, and renderers do not need to re-infer membership. The existing documents' `heading.level` and
`standing` are kept as compatible input during the migration.

Author input for large documents calls `defineSection` per chapter and then exports them as an array of chapters. The generator reads this structure export
directly, and flattens it into the same document order with `compileDocumentStructure` at runtime and `BlocksOfSections` at the type level.
Because the context type is fixed per chapter, there is no need to structurally compare the whole document as a single literal.

**Making origin (`origin`) optional was a change made in M2.** The two predecessor implementations require it, but
this stems from a temporary circumstance, migration from a Typst original, and is not part of the input language's contract
(the source of truth holds even for a document with no original).

### 5.3.2 Localization

**Localization is a domain concept for separating the surfaces of a document, not a renderer option.**
The document ID, the source locale, and the correspondence between per-locale revisions are managed inside the aggregate. The structure of the source locale is the only
SSOT, and a translation is another surface belonging to the same document. Copying a translation as a separate document would split the identity of labels and
references and make it impossible to check the correspondence between the source text and the translation, so we do not do that.

```typescript
type LocalizedRevision<L, M> = {
  locale: Locale
  /** null for the source text; for a translation, the immediate translated-from locale. */
  translatedFrom: Locale | null
  /** The corresponding revision number in the translated-from locale. null for the source text. */
  translatedFromRevision: RevisionNumber | null
  revision: RevisionSnapshot<L, M>
}

type LocalizedRevisionSnapshot<L, M> = {
  documentId: string
  sourceLocale: Locale
  localizations: readonly LocalizedRevision<L, M>[]
}
```

Locales are checked at runtime to be in BCP 47 form and in **canonical notation** (e.g. `ja`, `en-US`).
Since BCP 47 is case-insensitive, `JA` and `en-us` are rejected rather than held as separate locales. Types alone
cannot guarantee the validity of strings in external JSON.
`availableLocales` is not the languages planned to be declared; it is derived only from locales that have passed correspondence with the source text, the structural check, and normal document resolution,
and are actually selectable.

| Category | Contents |
|---|---|
| Language-neutral | Document ID, segment keys and order, block / note IDs, labels, block kinds and heading levels, reference targets, the `tex` of math nodes, citation keys, image asset keys, note targets, semantic metadata |
| Locale-specific | Titles of documents, blocks, and notes; the wording of `text` / `todo`; reference display overrides; cited passages; image alt text |

A title's `TitleContent` is made locale-specific as a surface. This is because `tex` can include typesetting of human language,
and a rule that separates the "math part" from the string alone cannot be correctly defined. Values required to be shared as math
are limited to the `tex` of `math` / `displayMath` nodes, whose meaning is made explicit in the vocabulary.

Between the source text and a translation, the position, nesting, and value of non-text nodes are compared. Paragraphs and lists consisting purely of running text
allow natural reordering of words, but places containing math, references, citations, or images must match at the
same structural position within the same block. This allows the translation to rewrite the prose while detecting
mix-ups of math, references, and images as structural drift.

The invariants added are as follows.

| # | Invariant | Where checked |
|---|---|---|
| I6 | There is exactly one source locale, and `translatedFrom = translatedFromRevision = null` for it. The chain of translated-from locales reaches the source text and has no cycle | Localization check |
| I7 | Locales are unique within the document, and the requested locale exists among the available locales | Localization check / API boundary |
| I8 | A translation has the same segment, block, label, and shared node structure as the source text | Localization check |
| I9 | The resolved document states explicitly the selected locale, the source locale, the available locales, the translated-from locale, and the corresponding translated-from revision number | `ResolvedDocument` and the API contract |

The existing single-locale `RevisionSnapshot` is kept for compatibility. `asSingleLocaleRevision(snapshot,
'ja')` adapts it into a `LocalizedRevisionSnapshot` that has only the source locale, so the existing
Japanese `content/` / `notes/` are not changed.

#### Declaring intended divergences (`LocalizationAllowance`)

I8 is a default, not an absolute condition without exemptions. Real translations (submitted manuscripts) have **intended divergences**
such as adding sections not in the source text, dropping repository-internal names, or translating the contents of `\text{}` in math.
Letting these through by relaxing the check would let unintended omissions in translation through along with them.

Therefore divergences are passed **one at a time** to `LocalizationAllowance.explain`, and **only those that could not be explained**
remain as violations. The unit of exemption is not "a block" but "one diff" (block-level exemption
actually caused an incident on the consumer side that hid the loss of 11 math nodes).

| # | Invariant | Where checked |
|---|---|---|
| I8a | Segments and blocks that exist only in the translation are allowed only if the allowance gives a **non-empty reason**. Even if a segment is accepted, a reason is required for each block in it, one at a time | Localization check |
| I8b | A segment or block present in the source text being absent from the translation (loss) is not passed to the allowance. It cannot be justified by a declaration | Localization check |
| I8c | The relative order of segments and blocks that can be matched is the same as in the source text. Keys / ids are unique within the same locale | Localization check |
| I8d | Semantic metadata listed in `localeSpecificMetaKeys` is not compared by value, but **whether it is declared must match** | Localization check |

A locale that declares no allowance permits no divergence at all (I8 as before).

### 5.4 Extension points for project-specific data

What F8 shows is that "the schema itself can be shared, but the generated files (the union type of labels, the document aggregation module) are
tied to each project's `content/`". Therefore what this system provides is
**a schema factory and generators**, not the schema instance itself.

```typescript
// domain-model/structured-text/schema-factory.ts
const { defineBlocks, defineNotes, ref } = createStructuredTextSchema<Label, Meta>()
```

- **`defineBlocks` is a function that creates one segment.** This matches the predecessor implementations' "one array per file".
- The argument is an **intersection** `T & readonly Block<L, M>[] & …` because with only a `const` type argument,
  excess property checks (such as mistyping `proof` as `proofs`) stop working (measured; §type-coverage).
- The union type of labels `L`, and the aggregation module that asserts uniqueness across files, are
  **generated** by `codegen/structured-text-index/`. The generated files are placed on the project side.
- **`defineBlocks` does no runtime validation (a change in M2).** The predecessor implementations threw at definition time, but
  that splits the entry point of validation into two: "definition time" and "acceptance time". Runtime validation is
  consolidated in one place, `createRuntimeSchema`, and returns a Result (does not throw).

### 5.5 Resolved document (ResolvedDocument)

What F9 implemented twice is consolidated into one place. It is **neutral to output format**, and
by this point numbering, reference resolution, note placement, and fixing of document order are all complete.
The implementation is `domain-model/resolved/`.

```typescript
type BlockNumber = { path: readonly number[]; display: string }   // e.g. { path:[2,7], display:'2.7' }

type ResolvedRef = {
  type: 'ref'
  targetBlockId: string
  targetKind: BlockKind
  targetNumber: BlockNumber | null    // null when pointing to a heading that is not numbered
  targetTitle: TitleContent | null
  anchor: string
  overrideText: string | null
}

type ResolvedDocument = {
  documentId: string
  revision: RevisionNumber
  blocks: readonly ResolvedBlock[]                                  // document order (F1 is fixed here)
  notesByBlockId: Readonly<Record<string, readonly ResolvedNote[]>>  // always empty for publication (I5)
  outline: readonly OutlineEntry[]                                   // table of contents
}

const resolve: <L, M>(
  revision: RevisionSnapshot<L, M>,
  options: { numbering: NumberingPolicy; audience: Audience; anchorPrefix?: string },
) => Result<ResolvedDocument, ResolveError>
```

Contract:

- **`audience` carries I5 in types.** With `'publication'`, `notesByBlockId` is fixed to empty and
  notes are not placed. With `'working'` (web preview, etc.), they are placed.
  However, **note id uniqueness and the resolvability of targets are checked for either audience**
  (orphan notes are not allowed regardless of whether the document is published).
- **`numbering` (the numbering policy) is a declaration on the theme side.** However, the numbering result is fixed in the resolved document, so
  references in the body and numbers never disagree. Blocks in a stretch where no heading has appeared yet get no prefix
  (no numbers like "0.1" are produced).
- **`anchorPrefix` exists for document composition (open question A-3).** Block ids are unique only within a document, so
  composing "main document + commentary document" can make anchors collide. The composing side gives a different prefix per document.
- **The document-order key is the segment `key` in ascending order** (a generalization of the predecessor implementations' file-name ascending order).

```typescript
type ResolveError =
  | { code: 'duplicate_segment_key'; keys: readonly string[] }
  | { code: 'empty_document' }
  | { code: 'duplicate_block_id'; blockIds: readonly string[] }
  | { code: 'duplicate_label'; labels: readonly string[] }
  | { code: 'duplicate_note_id'; noteIds: readonly string[] }
  | { code: 'unresolved_reference'; references: readonly { fromBlockId: string; target: string }[] }
  | { code: 'orphan_note'; noteIds: readonly string[] }
```

**Three kinds (`duplicate_segment_key` / `duplicate_note_id` / duplicate segment keys) were added to the M1 list.**
The M1 list had missed "uniqueness of note ids and non-collision with block ids" from invariant I1.

The order of the checks is fixed as above (only the first failure is returned). Without fixing the order,
the code returned for the same input would change depending on implementation details.

### 5.6 Render targets, themes, and artifacts

```typescript
export type RenderTarget = 'latex' | 'pdf' | 'web' | 'book'

export const emit: <T extends RenderTarget>(
  document: ResolvedDocument,
  target: T,
  theme: ThemeFor<T>,
) => Result<Artifact, EmitError>
```

The type of themes is defined in §8.

### 5.7 What becomes an SSOT entity and what does not

The SSOT in [architecture-overview.md](./architecture-overview.md) is
"generating CRUD / DDL / API clients from the Entity Definition (ER model)".
Therefore **whether to make something an ER entity is decided by "should a CRUD endpoint be generated for that concept"**.

| Concept | ER entity? | Rationale |
|---|---|---|
| User / Document / DocumentLocale / Revision / Translation / Segment / Theme / Artifact | Yes | Has identity and a lifecycle, and is subject to CRUD. `DocumentLocale` holds the title and published revision; `Translation` holds the revision correspondence |
| Block / Node / Note | **No** | There is no API that updates a single block (the conclusion of §9). Node is a recursive structure without identity. These are placed in the SSOT as **values** held by Segment, as Zod schemas (isomorphic to the then `realtime-web-preview/domain-model/src/block.ts`; the current implementation is `domain-model/structured-text/`) |
| ResolvedDocument / LabelIndex | No (`projected`) | A projection derived from a revision and a numbering policy. Not persisted |
| Requester (the subject of authorization) | No (`projected`) | As instructed in [authorization-strategy.md](./authorization-strategy.md) §2 |
| Subscription | Yes (`in-memory`) | It does CRUD / pub-sub on an entity of its own domain, so it is a repository. [architecture-backend.md](./architecture-backend.md) states explicitly that "an in-memory read model is also a repository" |

**The implementation is in `domain-model/entities/` (the SSOT description using `entity()`) and
`codegen/config/storage.ts` (the storage declarations).** The generated files are in `domain-model/_gen/`
(JSON of entity definitions, relations, and storage assignments), produced by `codegen/entity-definitions/cli.ts`.
Storage declarations are cross-checked against the SSOT, and **undeclared, unknown, or duplicate entries fail with an error** (omissions are not silently let through).

After the introduction of localization there are 13 entities: `User` / `Account` / `Operator` / `Requester` (the subject of authorization, projected) /
`Document` / `DocumentInvitation` (open question C-2) / `DocumentLocale` / `Revision` / `Translation` / `Segment` /
`Theme` / `Artifact` / `Subscription`. `Document.title` was abolished because it is not language-neutral, and moved to the per-locale
`DocumentLocale.title`.

**The block sequence is stored as a JSON string as an ER column.** Blocks are a recursive structure (nodes contain nodes),
which cannot be expressed with ER property types (primitive / struct / reference)
(measured: both `z.array(z.unknown())` and `z.record(z.unknown())` result in "Unsupported schema type").
The source of truth for the shape is the types and Zod schemas in `domain-model/structured-text/`,
validated at the upload boundary by `createRuntimeSchema`.

---

## 6. Model of the `live-site` context

### 6.1 Aggregates

**The aggregate root is the live site LiveSite** (= the published face of a document). The boundary is "the revision number being served, and the set of subscriptions tied to it".

| Concept | Kind | Identity |
|---|---|---|
| LiveSite | entity (aggregate root) | `documentId` |
| Subscription | entity | `subscriptionId` (one connection) |
| DocumentManifest | value object | none (a snapshot of the revision number and the segment list) |
| RenderedFragment | value object | none |

Invariant: **the revision being served is always one of the "revisions settled as satisfying invariants I1–I3".**
A half-finished state (only some segments new) is never shown to viewers.

### 6.2 ACL to the `document` context

```typescript
// live-site/domain/interfaces/gateways/document-gateway.ts

export interface DocumentGateway {
  /** The manifest of the currently published revision (revision number + segment order and content hashes). */
  getManifest(documentId: string): Promise<Result<DocumentManifest, GetManifestError>>
  /**
   * The published manifest for the given locale. An unavailable translation is returned as `missing_translation`,
   * without implicitly falling back to the source text.
   */
  getLocalizedManifest(
    input: GetLocalizedManifestInput,
  ): Promise<Result<LocalizedDocumentManifest, GetLocalizedManifestError>>
  /** The Web-target artifact fragment for a given segment of a given revision. */
  getFragment(
    documentId: string,
    revision: RevisionNumber,
    key: SegmentKey,
  ): Promise<Result<RenderedFragment, GetFragmentError>>
}
```

`live-site` does not know `Block` / `Node`. This is the substance of "the ACL does not degenerate" stated in §4.1.

---

## 7. Design decision 1: which way to lean the representation of the source of truth

The detailed comparison table is in [design-notes/output-format-capabilities.md](./design-notes/output-format-capabilities.md).

### 7.1 Conclusion

**Lean toward neither. The source of truth holds only semantics, and none of the presentation specific to an output format.**

This is not a new policy but a statement of what the predecessor implementations already practice (F6).
`build-latex.ts` holds `documentclass`, packages, fonts, theorem environment names, the mapping from heading level → `\part`, and
`\fitdisplay` **all on the generator side**, and the `content/` side contains not a single one of them.
The web viewer side also decides its presentation independently from the same block sequence.
**The same source of truth is already mapped onto two presentations**, which is primary evidence that this principle holds.

### 7.2 Criteria for separating semantics from presentation

Do not separate them by vague feel. Decide with the following single question.

> **If that information is dropped and only the render target is swapped, does what the document claims change?**
> If it changes, it is semantics (source of truth); if not, it is presentation (theme).

Example applications:

| Information | Decision | Reason |
|---|---|---|
| Whether a block is a theorem or a definition | Semantics | Swapping changes the standing of the claim |
| Whether it is called "Theorem" or by its Japanese equivalent | Presentation | The claim does not change |
| The relation between labels and references | Semantics | Which claim was used changes |
| Whether a reference appears as "Theorem 2.7" or as an unnumbered link | Presentation | The target is the same |
| The heading hierarchy (level) | Semantics | The logical structure changes |
| Whether a claim is a main theorem or a sub-theorem | Semantics | Which is the destination of that chapter changes |
| Whether sub-theorems are shown collapsed or expanded | Presentation | Which is the destination does not change |
| Whether level 1 maps to `\part` or `\section` | Presentation | The hierarchical relation is the same |
| Whether theorem numbers reset per section or run continuously | Presentation | Which claim it is does not change (but the numbering result is fixed in the resolved document; §5.5) |
| Page breaks, columns, placement of floats | Presentation | The content does not change |
| Folding, search, expand-on-hover | Presentation | The content does not change |
| Whether a note is body or supplement | Semantics | Subject to I5. Whether it appears in the published output changes |
| That a TODO remains | Semantics | The very fact that something is unfinished |

### 7.3 The residue that cannot be neutralized: math

**Math alone cannot be neutralized.** `math` / `displayMath` are LaTeX strings (F3),
and that is the LaTeX dialect itself. We do not take the option of replacing it with a neutral math representation (MathML, etc.).
The rationale is that all three predecessor implementations agree on "LaTeX strings intended for KaTeX" (F3), and
that pure LaTeX output is a required feature (`README.md`).

It is therefore **stated explicitly as a constraint**: math that can be written in the source of truth is
**limited to "the subset that both LaTeX (tectonic + amsmath) and KaTeX can interpret".**
This is not a compromise but a necessary condition for the source of truth to be single, and it is subject to machine checks
(treated the same way as `build-latex.ts` already checking and failing on "zero characters missing from the font" and "zero lines overflowing the text block").

### 7.4 Convention for content expressible in only one format

When something is tempting to put into the source of truth, decide in the following order. **"Silently dropping" is always forbidden** (the philosophy of F7).

1. **Is the information semantics under the criterion of §7.2?** If it is presentation, it does not go into the source of truth. Express it on the theme / layout side. Done.
2. If it is semantics, **can every target express it, possibly degraded?** If so, put it into the source of truth, and
   **make it mandatory in types** that each target's theme has a degraded representation (if any target is not implemented,
   compilation fails). Example: a TODO node is a bold marker in LaTeX and highlighted on the web.
3. If some target cannot express it, **fail generation with an error.** Do not silently remove it from the output.
4. If it still cannot be neutralized and a raw representation is needed, **make alternative representations for all targets mandatory in types**.
   If even one is missing, the value cannot be constructed. This is the form in which "do not silently drop" from step 3 is guaranteed by types.

```typescript
/**
 * An element that cannot be neutralized and for which per-target raw representations are unavoidable (treated as an exception).
 * `render` does not type-check unless it covers every RenderTarget, so
 * "if it has a dedicated representation, alternatives for all formats must be provided" is enforced.
 */
export type RawNode = {
  type: 'raw'
  render: { [T in RenderTarget]: string | readonly Node[] }
}
```

**Things for which degradation suffices (step 2) do not go into the source of truth.** Things like multi-column layout, sidebars, and folding,
which "have a counterpart only in some targets, but whose meaning is complete without it", are held not in the source of truth but
as presentation hints on the theme / layout side, with the applicable medium embedded in the type.
Output formats divide into two media, and most of the differences in capability are explained along this axis.

```typescript
/** Medium. Paged layout (paged) or continuous flow (flowed). */
export type Medium = 'paged' | 'flowed'
export const MEDIUM_OF: Record<RenderTarget, Medium> = {
  latex: 'paged',
  pdf: 'paged',
  book: 'paged',
  web: 'flowed',
}

/** Presentation hint. Held by the theme / layout, not the source of truth. The applicable medium is restricted in types. */
export type PresentationHint =
  | { kind: 'columnBreak'; medium: 'paged' }
  | { kind: 'aside'; medium: 'paged'; body: readonly Node[] }
  | { kind: 'collapsible'; medium: 'flowed'; body: readonly Node[] }
```

### 7.5 Figures (settled in M2)

At the time of M1, no schema had a node for figures
(the vocabulary of `exact-solution-of-2d-ising-model/structured-latex/schema.ts` has 7 kinds, and
`tools/build-latex.ts` loads `graphicx` but **no node uses it**).
In M2, following the maintainer's decision, this was settled as follows.

**Conclusion: add only two things to the vocabulary. A figure is a **block**, an image is a **node**.**

```typescript
type ImageNode  = { type: 'image'; assetKey: string; alt: string }
type FigureBlock<L> = {
  id; labels: readonly L[]
  kind: 'figure'
  content: readonly Node<L>[]     // the body, containing image nodes
  caption?: readonly Node<L>[]    // the caption (paragraphs, math, and references can be written)
}
```

Rationale:

1. **That a figure is a block** follows from the criteria of §5.3. It occupies a position in document order, has an `id`,
   declares `labels` and becomes the target of "see Figure 3", and is numbered. A node (content without identity)
   cannot satisfy this. On the other hand, an illustration with neither references nor a number is adequately a node (`image`). **Both were provided**
   because real cases can lean either way.
2. **A caption is a node sequence, not a note (`Note`).** A note is a supplement that does not appear in the published output (I5),
   and placing the caption there would remove the figure's description from the published output. Making it a node sequence
   allows math and cross-references to be written inside the caption (reusing the existing vocabulary as is).
3. **The image itself is not placed in the source of truth.** In LaTeX it is a path relative to the build directory; on the web it is a delivery URL; the
   resolution rules differ. The source of truth holds only the asset name (`assetKey`), and per-target resolution is held by
   the asset resolver passed to the renderer. Without this, the source of truth would know about output formats and §7.1 would break.
4. **`alt` is required.** It is the minimum condition for satisfying step 2 of §7.4 (every target can express it, possibly degraded),
   so that no element that cannot be degraded into a text-only context enters the source of truth.

**The proposal "make LaTeX the source of truth and parse it at render time" is not adopted.** It is technically possible
(`unified-latex` / LaTeXML / tex4ht and the like exist), and consistent with math already being LaTeX strings, but
(a) TeX is a macro-expansion system, so only a "declared subset" can be handled, and the cost of maintaining that subset moves to the source-of-truth side,
(b) `\ref{}` becomes a mere string, and **unresolved references, mistyped fields, and type checking of project-specific metadata
are all lost** (the very mechanism by which the predecessor implementation protects 945 cross-references),
(c) even for figures alone, path resolution for `\includegraphics` is needed per target anyway, so
the concept of a figure does not disappear but merely gets **buried in strings without being declared**.
The desire to use LaTeX for its writing feel is satisfied on the side of the **input path**, not the representation of the source of truth (§16).

**Accepting and delivering assets (image files) is outside the scope of M2.** Resolution from `assetKey` to the actual file is
decided in M5 (web generation) and M7 (hosting). The contract on the source-of-truth side is closed as above, and adding
an asset entity later does not change the input language.

### 7.6 Diagrams

"Box, group, and edge" diagrams, such as chapter dependencies, are held in the source of truth as **structure**, not as image files.
One `diagram` node was added to the vocabulary (it is placed in the `content` of a figure block `figure`, and the caption and number are held by
the figure block).

```typescript
type DiagramNode = {
  type: 'diagram'
  groups: readonly { id; title: readonly (TextNode | MathNode)[] }[]          // groups (frames)
  boxes:  readonly { id; title; group?: string; column: number; row: number }[] // boxes and grid positions
  edges:  readonly { from: string; to: string }[]                              // edges (arrows)
}
```

Rationale:

1. **A diagram is a node.** The diagram itself is not pointed to as "see Figure 3" and has no number (the criterion of §5.3).
   What is pointed to and counted is the enclosing figure block.
2. **The author decides box positions on a grid (column, row). There is no automatic layout.** With automatic layout, small changes in the input
   move the placement a lot, and when edges get tangled the author has no means to fix it. If the author holds the positions,
   the author resolves tangles by changing positions. Columns allow fractions (to place boxes between columns), rows are integers, and
   **edges go from an upper row to a lower row** (rows are ranks along the direction of the edges).
3. **Coordinates are not held in the source of truth.** Coordinates, dimensions, and line widths are presentation (§7.2); the source of truth holds only
   boxes, groups, edges, and grid positions. Coordinates are computed in one place shared by the renderers
   (`renderers/diagram/layout.ts`), and HTML (SVG) and LaTeX (TikZ) only draw them.
   If coordinates were computed per output format, the same diagram would take a different shape in each output.
4. **Titles are only running text and inline math.** Allowing references, citations, or lists would require the resolved document to resolve
   references inside diagrams, but there is no real case of a box name pointing to another block.
5. **There is no alt text `alt`.** Listing box titles and both ends of each edge exhausts the content, so
   it can be degraded from the structure into a text-only context (§7.4 step 2).

Division of checks: that a box's group and both ends of an edge are declared ids is rejected by types (the `const` type argument of the `diagram`
constructor). Duplicate ids, duplicate positions, upward edges, and groups with no boxes are rejected by runtime validation
(`diagramIssuesOf`). Placements where an edge cannot be drawn without hitting an intermediate box, overlapping groups,
and edges overlapping a box or group title are returned as errors by the geometric computation (what cannot be drawn is not silently drawn; §7.4 step 3).

---

## 8. Design decision 2: what to open and what to keep closed for customization

Details are in [design-notes/customization-boundary.md](./design-notes/customization-boundary.md).

### 8.1 "Users" play three roles

| Role | What they do | What is opened to them |
|---|---|---|
| **Author** | Writes structured text (the source of truth) | Semantics. Blocks, nodes, labels, notes, and the **declaration** of project-specific metadata |
| **Integrator** | Embeds the renderer into their own document and decides the presentation | Presentation. Theme, layout, numbering policy |
| **Viewer** | Reads the live site | Nothing (static HTML is read-only) |

The "user" in "design and layout can be customized by the user" (`README.md`) is the **integrator**.

### 8.2 Criteria

Whether to open or not is decided by the conjunction of the following two conditions.

> **(a) It is presentation under the criterion of §7.2, and (b) swapping it cannot break invariants I1–I5.**

An example where (b) matters: "the display format of references" is presentation, so (a) holds, but
allowing a swap that **does not output** references would lose the meaning of I2. Therefore
"how to show a reference" is opened, and "whether to remove a reference" is not. A theme is
typed as a function that receives a `ResolvedRef` and always outputs something, and cannot omit it.

### 8.3 Conclusions per item

| Item | Open? | Reason |
|---|---|---|
| LaTeX preamble (documentclass / packages / fonts) | **Open** | Presentation. Exactly the part `build-latex.ts` holds as fixed values |
| Heading words of theorem environments ("Theorem" or its Japanese equivalent) | **Open** | Presentation |
| Numbering rules (reset per section / continuous / whether environments share counters) | **Open** | Presentation. `build-latex.ts` shares counters across 5 environments, but that is just one choice |
| Mapping from heading level → sectioning command | **Open** | Presentation. The decision in `build-latex.ts` to map level 1 to `\part` varies per document |
| CSS, color scheme, typography | **Open** | Presentation |
| Display components per block kind | **Open (per role)** | Presentation. But only within the container of §8.4 |
| Placement rules for columns and sidebars | **Open** | Presentation |
| Presence and depth of a table of contents | **Open** | Presentation |
| Math rendering engine (other than KaTeX) | **Open** | Presentation. But the input being the subset of §7.3 does not change |
| **Adding block kinds or node kinds** | **Closed** | Semantics. Adding one forces the renderers of all targets to support it (step 2 of §7.4 is enforced by types). Not accepted through the theme mechanism |
| **Adding project-specific metadata** | Open (but to the **author**, through a mechanism separate from themes) | A semantic extension. §8.5 |
| **Invariants I1–I5** | **Closed** | If broken, the source of truth is no longer a source of truth |
| **Document order** | **Closed** | F1 is the very definition of the source of truth |
| **Intervening upstream of the resolved document** | **Closed** | If a theme touches the source of truth, presentation leaks into semantics |

### 8.4 The theme container

**Themes are fundamentally declarative settings; arbitrary code is not allowed.**
The rationale is entropy minimization in [programming-philosophy.md](./programming-philosophy.md)
(reducing the number of choices) and the absolute requirement of type safety in [language-selection.md](./language-selection.md).
For text outputs (LaTeX / book), declarations alone suffice.

The web alone gets an exception, but it is confined to **"typed component replacement per role", not arbitrary code**.
The set of replaceable roles is a closed union, and the Props of each component are
fixed by the types of the resolved document. This is where "a theme cannot touch the source of truth" is guaranteed by types.

```typescript
/** The roles a theme can replace. A closed union (only the renderer itself can extend it). */
export type ThemeSlot =
  | 'document' | 'outline'
  | 'heading' | 'theoremLike' | 'statement' | 'proof' | 'note'
  | 'paragraph' | 'list' | 'inlineMath' | 'displayMath' | 'reference' | 'todo'

/** The declarative part common to all targets. */
export type CommonTheme = {
  numbering: NumberingPolicy
  /** kind → heading word. Required for every kind (omissions are rejected by types). */
  labels: Record<BlockKind, string>
  /** Display of references. Cannot be omitted ((b) of §8.2). */
  referenceFormat: 'number-with-kind' | 'number-only' | 'title'
}

export type LatexTheme = CommonTheme & {
  documentClass: string
  packages: readonly string[]
  fonts: { cjkMain?: string; cjkSans?: string }
  /** Heading level → sectioning command. All of 1..6 are required. */
  sectionCommands: Record<HeadingLevel, string>
  theoremEnvironments: Record<TheoremLikeKind, { env: string; sharesCounterWith?: TheoremLikeKind }>
}

export type WebTheme = CommonTheme & {
  tokens: StyleTokens
  /** Component replacement per role. Roles not specified use the default implementation. */
  components?: Partial<{ [S in ThemeSlot]: ComponentFor<S> }>
}

export type BookTheme = LatexTheme & {
  columns: 1 | 2
  /** Rules for inserting sidebars. Depends on an open question awaiting approval in §13. */
  columnPlacement: ColumnPlacementPolicy
}

export type ThemeFor<T extends RenderTarget> = T extends 'latex' | 'pdf'
  ? LatexTheme
  : T extends 'web'
    ? WebTheme
    : BookTheme
```

`Record<BlockKind, string>` / `Record<HeadingLevel, string>` are not made `Partial` in order to apply to themes as well
the resolver policy of [architecture-overview.md](./architecture-overview.md), "do not silently let omitted declarations through"
(only explicit declarations are correct; do not fill in with defaults).

### 8.5 Semantic extensions and presentation extensions are separate mechanisms

The metadata in F8 (`habitat` / `realEscape` / `verification` / `lean`) is
**semantics for verification**, not presentation. `integrable-lattice/structured-latex/README.md`
states explicitly that it exists to "enforce, in types, as required fields of body blocks rather than as prose conventions", and
it has no purpose of changing presentation.

Therefore:

- **Semantic extensions** are accepted through `blockMeta` in §5.4. The author declares them, and they participate in the source of truth's type checking and runtime validation.
- **Presentation extensions** are accepted through the theme in §8.4. The integrator declares them, and they take effect only downstream of the resolved document.
- **The two are not made the same mechanism.** Mixing them creates paths such as "adding metadata changes how it looks" and "changing the theme changes verification",
  breaking the separation of semantics and presentation (§7.1).
  This is why the resolved document's `meta` is carried as type `unknown` and renderers do not use it for presentation decisions.

---

## 9. Design decision 3: the unit of update in partial uploads

Details are in [design-notes/incremental-update-unit.md](./design-notes/incremental-update-unit.md).

### 9.1 Conclusion

- **The unit of upload (acceptance) is the segment (= the block sequence of one source file).**
- **The unit of publication (settling and delivery) is the revision of the whole document.**

Separating these two units is the substance of the conclusion.

### 9.2 Why not a single block

**The source of truth for document order is the order of the block array** (F1). A block itself does not hold "where it goes".
So sending a single block does not determine the insertion position, and deletion and reordering cannot be expressed either.
Making the block the unit would require giving the source of truth an order field (`order`),
which means rewriting F1 and breaks the premise of both predecessor implementations at once. Not adopted.

### 9.3 Why not the whole document

Because the requirement is to "upload structured text **partially**" (`README.md`).
Also, the old web viewer's approach (reload everything, F10) held only under the premise of a single local process, a single viewer, and a LAN.
With cloud publication and multiple viewers, the premise changes.

### 9.4 Why a segment

A segment is a unit that already exists in the predecessor implementations. `content/<file name>.ts`
default-exports one `defineBlocks` array, and **the ascending order of file names is the document-order key** (F1).
That is, a segment

- **has an order** (the key determines document order), so the insertion position is uniquely determined.
- **can express deletion** (remove the key).
- **can express reordering** (give the order of keys).
- is coarser than a block, so one upload is a self-contained chunk.

It is the smallest unit that satisfies all of these at once.

### 9.5 Position in DDD terms

| Question | Answer |
|---|---|
| Is a segment an entity or a value object? | **Entity**. Its identity is `(revisionId, key)`. Since the key carries the meaning of document order, it remains the same segment even if its contents are replaced |
| What is a block? | **An entity within the aggregate**. Its identity is `id`, but it has no independent lifecycle. It is replaced wholesale when its segment is replaced. Hence it is not made an ER entity (§5.7), and there is no CRUD API for a single block |
| Aggregate boundary | **One document** (§5.1). Because invariants I1–I3 apply to the whole document |
| Transaction boundary | **One document**. Concurrent uploads to the same document are serialized |
| When are invariants checked? | **Against the whole document resulting from applying the segments**. I1–I3 cannot be decided for an individual segment alone |
| Is it held by a repository or a gateway? | **Repository**. Documents, revisions, and segments are entities owned by its own domain, and it handles their CRUD and pub/sub of changes. [architecture-backend.md](./architecture-backend.md) states explicitly that "the criterion is whether it is CRUD (+ pub/sub) of entities owned by its own domain, not whether it is persisted" and "an in-memory read model is also a repository". In contrast, an external process such as the PDF builder (tectonic) is a gateway |

### 9.6 Why revisions are needed

**They are needed.** There are two reasons.

1. **To never show a half-finished state.** Even if uploads are accepted per segment, what may be published is only
   "the whole document whose applied result has been settled as satisfying I1–I3". This settled snapshot is the revision.
   An upload that fails the checks creates no revision, and **the already published revision is not broken**.
2. **So that viewers who arrive later and viewers already present converge to the same state.** Everyone fetches based on
   "the current latest revision number", so whether they join midway or miss something, they eventually settle on the same revision.

### 9.7 Delivery protocol

**Diffs are not sent. Only an invalidation notice "revision N has been published" is sent, and the client does the fetching.**

Rationale:

- If diffs were pushed, since each viewer's current revision differs, recovering missed events would require
  the server to keep a history of diffs. More state to keep = more entropy.
  With invalidation notices, all the server holds is "the latest revision number" and "per-segment hashes for each revision".
- The shape of the notice is isomorphic to the old web viewer's SSE `reload` (F10).
- A viewer always sees "the whole document at some revision". **It never holds a state mixed across revisions**, so
  the convergence decision is simply "if my revision < the notified revision, refetch".

**The fetch granularity is not a decision of the model.** The default is refetching the whole document (the same as the old web viewer).
Since the manifest holds per-segment content hashes,
it can later move to a differential pull that "fetches only the segments that changed", but that is a bandwidth optimization and
changes neither the unit of update (§9.1) nor the convergence guarantee (§9.6). Even with differential pull,
the state the server holds does not grow (only per-revision hashes), so it is introduced when it becomes necessary.

**Revision numbers are monotonically increasing numbers, not strings.** This is because the convergence guarantee of §9.6
depends on the ordering comparison "my revision < the notified revision", and the order must be readable from the type.

```typescript
// domain-model/api-contract/live-site.ts

export type RevisionNumber = number   // starts at 1, monotonically increasing
export type SegmentKey = string       // the document-order key

export type DocumentManifest = {
  documentId: string
  revision: RevisionNumber
  publishedAt: string
  /** In document order. Only segments whose contentHash changed need to be refetched. */
  segments: readonly { key: SegmentKey; contentHash: string }[]
}

/** Events pushed over SSE. They contain no diffs. */
export type LiveEvent =
  | { type: 'revision-published'; documentId: string; revision: RevisionNumber }
  | { type: 'heartbeat' }
```

```mermaid
sequenceDiagram
  participant A as Author
  participant API as Upload API
  participant R as Document repository
  participant S as Live site
  participant V1 as Viewer (connected)
  participant V2 as Viewer (joins later)

  A->>API: Replace segments (baseRevision = N)
  API->>R: Apply to revision N → check I1-I3 on the whole document
  alt Checks pass
    R-->>API: Settle revision N+1
    R->>S: Revision N+1 published (pub/sub)
    S-->>V1: LiveEvent revision-published (N+1)
    V1->>S: Fetch manifest → fetch only the segments that differ
  else Checks fail
    R-->>API: Error (no new revision; N stays published)
    Note over S,V1: The viewer's screen is unaffected
  end
  V2->>S: First access
  S-->>V2: Manifest of the latest revision = N+1 → fetch all segments
  Note over V1,V2: Both converge to revision N+1
```

### 9.8 Upload contract

```typescript
export type UploadSegmentsInput = {
  documentId: string
  /** Optimistic lock. Declares that the update is based on this revision. */
  baseRevision: RevisionNumber
  /** Full replacement per key (no partial merge; having no merge rules means fewer choices). */
  upserts: readonly { key: SegmentKey; blocks: readonly Block[]; notes?: readonly Note[] }[]
  deletes: readonly SegmentKey[]
}

/** Exhaustive per operation (error-handling-strategy.md §3). */
export type UploadSegmentsError =
  | { code: 'document_not_found' }
  | { code: 'forbidden' }
  | { code: 'revision_conflict'; currentRevision: RevisionNumber }
  | { code: 'validation_error'; issues: readonly ValidationIssue[] }
  | { code: 'duplicate_label'; labels: readonly string[] }
  | { code: 'duplicate_block_id'; blockIds: readonly string[] }
  | { code: 'unresolved_reference'; references: readonly { fromBlockId: string; target: string }[] }
  | { code: 'orphan_note'; noteIds: readonly string[] }
  | { code: 'empty_document' }
  | { code: 'unknown_segment_key'; keys: readonly SegmentKey[] }
  | { code: 'internal_error' }
```

The entry point that handles multiple locales does not change the existing single-locale contract, and holds `UploadLocalizedSegmentsInput` and
`LocalizedDocumentManifest` separately. The former holds `sourceLocale` / `locale` / `translatedFrom` /
`translatedFromRevision`,
and the latter adds `availableLocales` to that. The accepting side passes the per-locale segments together to
the localization check. Structural drift, translated-from inconsistencies, and invalid locales are not vaguely mixed into ordinary upload
errors, but returned as errors of the localization entry point.

`upserts` is **full replacement per key** because there are no partial merge rules
(having them would create multiple "ways of writing that produce the same result", increasing entropy).

---

## 10. Dependency direction and placement

```
domain-model/          ← depends on nothing (types of structured text, types of the resolved document, api-contract)
codegen/               ← depends on domain-model (generates label types, the document aggregation module, the CRUD set)
backend/
  document/            ← Context: accepting and checking the source of truth, settling revisions, output generation
  live-site/           ← Context: delivery (reaches document through a gateway)
frontend/
  _shared/             ← depends on domain-model
  web/                 ← depends on domain-model, _shared
infra/                 ← Terraform (hosting the live site)
```

Reverse direction and cycles are forbidden ([architecture-overview.md](./architecture-overview.md) §3).
In addition, this project adds one dependency rule of its own.

> **Themes must not depend on types upstream of the resolved document.**
> `LatexTheme` / `WebTheme` / `BookTheme` do not import `Block` / `Node` / `Segment`.
> This is where §8's "presentation does not leak into semantics" is guaranteed by types.

What `codegen/` generates is both the equivalent of the predecessor implementations' `tools/generate-index.ts`
(each project's `labels.generated.ts` / `document.generated.ts`) and
the CRUD set defined by [architecture-overview.md](./architecture-overview.md).
The former is placed in `codegen/structured-text-index/` as a generator specific to this project.

---

## 11. Error vocabulary

Following [error-handling-strategy.md](./error-handling-strategy.md),
errors propagate as Results rather than throws, and codes are exhaustive per operation.
The operations defined in this document are the following four.

| operation | Error type |
|---|---|
| Uploading segments | `UploadSegmentsError` (§9.8) |
| Resolution | `ResolveError` (§5.5) |
| Output generation | `EmitError` (not yet settled. Includes at least "there was an element the theme cannot express", "the PDF build failed", "overflowed the text block", and "there was a character missing from the font". The last two are actually checked by `build-latex.ts`) |
| Fetching the manifest / fragments | `GetManifestError` / `GetFragmentError` |

If `internal_error` is returned, it is an omission in the contract design (that document, §4).

---

## 12. Authorization

Following [authorization-strategy.md](./authorization-strategy.md), authorization is placed 100% in domain-model.
The subject of authorization is defined as a projected entity.

```typescript
export const Requester = entity({
  name: 'Requester',
  columns: {
    userId:     z.string().ref(User).nullable(),     // the subject for ownership decisions
    accountId:  z.string().ref(Account).nullable(),  // authenticated decision
    operatorId: z.string().ref(Operator).nullable(), // operator decision
  },
})
```

Policies (the convention is to list every resource entity explicitly; omitting an action means deny-by-default = admin only):

```typescript
export const policies: ResourcePolicy[] = [
  { entity: 'User',     read: ['owner', 'admin'], create: ['public'], update: ['owner', 'admin'] },
  { entity: 'Account',  read: ['owner', 'admin'], create: ['authenticated'] },
  { entity: 'Operator', read: ['admin'] },
  // Open question C-2: public / restricted is chosen per document. read is "public setting ∨ owner ∨ invited viewer".
  { entity: 'Document', read: ['visibility:public', 'owner', 'invitee'], create: ['authenticated'], update: ['owner'], delete: ['owner'] },
  { entity: 'DocumentInvitation', read: ['owner-of-document', 'invitee'], create: ['owner-of-document'], delete: ['owner-of-document'] },
  { entity: 'DocumentLocale', read: ['via:Document'], create: ['owner-of-document'], update: ['owner-of-document'], delete: ['owner-of-document'] },
  { entity: 'Revision', read: ['via:DocumentLocale'], create: ['owner-of-document'] },
  // Translation has two paths, via the source and the translated revision, so the source side is made explicit.
  { entity: 'Translation', read: ['via:sourceRevision'], create: ['owner-of-source-document'], delete: ['owner-of-source-document'] },
  { entity: 'Segment',  read: ['via:DocumentLocale'], create: ['owner-of-document'], update: ['owner-of-document'], delete: ['owner-of-document'] },
  { entity: 'Theme',    read: ['owner', 'admin'], create: ['authenticated'], update: ['owner'], delete: ['owner'] },
  { entity: 'Artifact', read: ['via:Document'] },
  { entity: 'Subscription', read: ['owner'], create: ['via:Document'], delete: ['owner'] },
]
```

The owner is resolved mechanically via FK paths in the relation graph (that document, §4).
It is the multi-hop path `Segment.revisionId → Revision.documentLocaleId → DocumentLocale.documentId → Document.ownerUserId → User`,
and since the path is unique,
the resolver can resolve it.

**However, `DocumentInvitation` has two FK paths to the owner subject**
(`documentId → Document.ownerUserId → User` and `inviteeUserId → User`).
Authorization strategy §4.2 specifies that "an entity whose path is not unique is an error", so
for this entity **the path is made explicit** (`owner-of-document` / `invitee` above).
This is made explicit so as not to hide an ambiguity in the design behind deny-by-default.

`Translation` also has two FK paths to the owner subject, since it references both the source and the translated Revision.
To avoid creating a permission to swap the translation target and attach it to another document, the policy makes **the source-side path** explicit
as `via:sourceRevision`. With this, adding `DocumentLocale` and `Translation` as CRUD entities
is consistent with the convention "list every resource entity explicitly in the policies".

`read: ['visibility:public', …]` follows from settling open question C-2 (public / restricted can be chosen per document).
The provisional "anyone can read" that M1 had placed meant that unfinished manuscripts would be readable by the whole world.

---

## 13. Questions that required the maintainer's decision (all settled)

This listed the things that were not uniquely determined by primary sources and could only be decided by the maintainer's value judgment.
**All were settled at the start of M2. Below are the settled contents and what the settlement determined.**
The comparison of options for each open question (the consequences of the options not taken) has been moved to
[design-notes/settled-questions.md](./design-notes/settled-questions.md).

| Open question | Settled | Effect on the model |
|---|---|---|
| A: Where book-format sidebars come from | **A-3**: A book is treated as the composition of two documents, "main document + commentary document", and the composition rules are held by the layout | Neither I5 nor §7.1 breaks. Instead, "document composition" is added to the model. In M2 it appears as `anchorPrefix` of `resolve` (so that anchors do not collide on composition) |
| B: Scope of web theme replacement | **B-2**: Typed component replacement is allowed only for a closed union of roles | The replaceable places are enumerated in types, and the Props are fixed by the types of the resolved document. Implemented in M4 |
| C: Visibility scope of the live site | **C-2**: Public / restricted can be chosen per document; when restricted, only invited viewers | `Document.visibility` and `DocumentInvitation` are added as entities, and the read policy becomes an OR (§12) |
| D: How to constrain the math dialect | **D-1**: Machine-check the common subset of LaTeX and KaTeX, and fail generation if anything falls outside it | The core types do not change (math is still LaTeX strings). The check is placed in the generation stage (M3) |
| E: Concurrent updates by multiple people | **E-1**: A single writer. Optimistic locking via `baseRevision` remains in the types | No merge rules are created. The contract stays as in §9.8. Future extension to seminar style is in §16 |
| Figures | **Add a `figure` block and an `image` node to the vocabulary** | §7.5 |
| Representation of the source of truth | **Stays declarative (§7.1 is kept). LaTeX is accepted as an input path (future)** | The latter half of §7.5 and §16 |

## 14. Implementation of M2 (settling the input contract)

What was implemented in M2, and where it lives. **The code is the source of truth; this document is a summary.**

| Implementation | Location | Corresponding section |
|---|---|---|
| Types of the input language (L1) | `domain-model/structured-text/{node,block}.ts` | §5.3.1 |
| Factory for metadata extension | `domain-model/structured-text/schema-factory.ts` | §5.4 |
| Type utilities for uniqueness | `domain-model/structured-text/uniqueness.ts` | I1 |
| Runtime validation (Zod, Result) | `domain-model/structured-text/validate.ts` | I4, unknown fields |
| Resolved document (L3) and `resolve` | `domain-model/resolved/` | §5.5 |
| Delivery and acceptance contracts | `domain-model/api-contract/live-site.ts` | §6, §9 |
| SSOT entities and storage | `domain-model/entities/`, `codegen/config/storage.ts` | §5.7 |
| Generator for label types and the document aggregation module | `codegen/structured-text-index/` | §5.4 |
| Generator for ER definitions | `codegen/entity-definitions/` | §5.7 |
| Usage example (the subject for demonstrating the generators and type checking) | `examples/minimal-document/` | — |

The checks all run together with `npm run check` (freshness of ER definitions → freshness of generated files → type checking → dependency direction →
unit tests → negative type tests). **The negative type tests confirm, over 16 cases × (correct / incorrect), that "type checking actually fails on incorrect input".**
The separation of what types reject and what they cannot reject, and its rationale, are recorded in
[type-coverage.md](./type-coverage.md).

Outside the scope of M2 (to be decided in later milestones):

- Theme types (§8.4) and the check of the math subset (D-1) … M3 / M4
- Accepting and delivering assets (image files) … M5 / M7
- Document composition rules (the composition itself of A-3) … M8. In M2 only the extension point was provided, as `anchorPrefix`

## 16. Future requirements (guarantees that the design does not exclude them)

Things not implemented now, for which **the design guarantees that they can be satisfied without breaking the contract**.

### 16.1 Seminar-style co-authoring (handing over edit rights)

Multiple authors write one paper together, but **only one person can edit at any time**, and edit rights are handed over.

The current contract (settled by E-1) is "**full replacement per key**, declaring a base revision", with no merge rules.
Adding edit rights to this is **purely additive**.

| What is added | What does not change |
|---|---|
| The set of authors of a document (a many-to-many relation) | The shape of the upload input (`UploadSegmentsInput`) |
| Edit rights (held by at most one person at any time; with an expiry) | The rule of full replacement (merge rules are still unnecessary) |
| One kind of upload error (does not hold edit rights) | The meaning of the optimistic lock (`baseRevision`) |

**Why no merging is needed**: edits are serialized by edit rights, so conflict resolution never arises.
That is, **E-1's decision "do not create merging" is itself the condition that makes the seminar style possible**.
The optimistic lock is not wasted; it works as a detector for the case where "after edit rights were handed over, the previous holder
submits based on an old revision".

**Constraints kept now so as not to exclude it**:

1. Do not fix the owner in types as "only one per document". `Document.ownerUserId` is ownership (the subject of billing and deletion),
   not the set of writers. The set of authors can be added later as a separate entity.
2. Keep upload errors as a closed union, so that adding a code is not a breaking change
   (by convention the FE maps codes to wording, so on addition any unhandled code is found at compile time).
3. Keep the acceptance of uploads in the order "authorization → validation → settling the revision". The edit-rights decision only enters the authorization stage,
   and does not touch validation or settling.

### 16.2 Accepting LaTeX as an input path

The representation of the source of truth stays declarative (§7.1), and **LaTeX is accepted as "an input convenience"**.
When the author pastes LaTeX, a conversion tool turns it into blocks / nodes (a conversion at writing time,
not parsing at render time). This has the same shape as the path by which the two existing projects migrated from a Typst original to structured text.

- Notation that cannot be converted becomes an error on the spot (not silently dropped).
- Once in the source of truth, all types and invariants apply.
- **LaTeX is not parsed at render time.** So as not to create a path whose interpretation varies per output.

## 15. Design notes

The detailed rationale for each decision (capability comparison tables, per-item decisions, comparison of candidates) is split out into the following.

| Note | Corresponding decision |
|---|---|
| [design-notes/output-format-capabilities.md](./design-notes/output-format-capabilities.md) | §7 (which way to lean the source of truth) |
| [design-notes/customization-boundary.md](./design-notes/customization-boundary.md) | §8 (the boundary of customization) |
| [design-notes/incremental-update-unit.md](./design-notes/incremental-update-unit.md) | §9 (the unit of update) |

The three notes were written independently, and all reach the same conclusions as this document
(the source of truth holds only semantics / presentation is opened only through declarations and closed slots / upload is per source file,
settling is per whole document, a repository, invalidation notices, and revisions are needed).
They differ only in terminology, and this document is authoritative. The notes' "source file `SourceFile` / `path`"
refers to the same thing as this document's "segment Segment / `key`"
(since a hosting environment cannot assume a file system, this document uses
terms that do not depend on file names).
