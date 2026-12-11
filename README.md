# structured-latex

A system that keeps a single source of truth for proofs and papers as **structured text**, and generates artifacts for different purposes from it.
Because there is only one source of truth, the contents of different output formats structurally cannot drift apart.

| Output format | Purpose |
| --- | --- |
| Pure LaTeX | A format that can be submitted to arXiv and similar venues |
| PDF | Printing and distribution |
| Interactive website | Publishing on the web. Viewers can interact with it |
| Book format | Provided as reading material, with multi-column layout and interspersed columns |

In addition, it satisfies the following.

- **Design and layout can be customized on the consumer side.** Changing the look of the output does not require rewriting the system itself.
- **Infrastructure is built with Terraform,** so that the interactive site can be hosted.
- **Part of the structured text can be uploaded to update the screen.**
  The intended use is several people viewing the same site at the same time while a paper is being updated in real time.

## What this system owns

**The domain model is at the center, and the renderers are modules on top of it.**
This system alone owns the single source of truth for the input language (the vocabulary of structured text).
In the predecessor implementation, the same language was defined in 3 places and label resolution was written twice. Making it one is the reason this system exists.
**Resolution (numbering, reference resolution, note placement) is implemented only once, in `domain-model/resolved/resolve.ts`**;
both the strict `resolve` for publications and the tolerant `resolveTolerantly` for previews go through the same implementation.

```
structured-latex/
├── domain-model/          # Depends on nothing. Has 3 layers
│   ├── structured-text/   #   L1 input language (blocks, nodes, labels, notes)
│   ├── entities/          #   L2 document aggregate (SSOT; written with zod-to-entity-definitions)
│   ├── api-contract/      #   L2 delivery and ingestion contracts
│   │                      #     live-site.ts (live site)
│   ├── resolved/          #   L3 resolved document (intermediate representation after numbering and reference resolution)
│   └── _gen/              #   generated files (ER definitions, relations, storage assignments)
├── codegen/               # Generators. Depend only on domain-model
│   ├── structured-text-index/  #   label union types, document aggregate module
│   ├── entity-definitions/     #   ER definitions
│   └── config/                 #   storage declarations
├── renderers/             # Renderer modules. Depend only on domain-model
│   ├── diagram/           #   diagram geometry (coordinates of boxes, groups, edges). Shared by HTML and LaTeX
│   ├── html/              #   default UI shared by the static HTML output
│   └── latex/             #   parts shared by the LaTeX output (TikZ for diagrams)
├── examples/              # Usage examples (the subjects on which the generators and type checks are demonstrated)
├── tools/                 # Negative type tests, dependency direction check
├── tsconfig.base.json     # Shared compiler settings (inherited by the system itself and by each project)
└── docs/                  # Design documents
```

Dependencies go in one direction; backflow and cycles are forbidden (`npm run check:deps` reads the actual imports and checks them).
Each paper's `tools/build-html.ts` generates static HTML from `content/` and uses the default UI
from `renderers/html/`. The default UI consists of chapter navigation
(`chapter-navigation.ts`) and the presentation of main theorems and sub-theorems (`theorem-standing.ts`).
Chapter navigation is a side tree following the headings on wide screens, and a table-of-contents panel
opened and closed with a hamburger at smartphone width. **Both show headings at all levels, including nested ones**
(if mobile were thinned to the top level only, you could not jump directly to a section).
The reader-facing strings of the default UI ("Contents", "Main theorems in this section", …) are passed by the
consumer in the document's language: `DEFAULT_UI_TEXT.en` (the default) or `DEFAULT_UI_TEXT.ja` from
`renderers/html/ui-text.ts`, or any object of the same shape (`DefaultUiText`).

## Diagrams

Diagrams of boxes, groups, and edges, such as the dependencies between chapters, are written by placing a diagram node
`diagram(...)` in the `content` of a figure block `figure`. The author decides box positions on a grid (column `column`, row `row`),
and edges go from an upper row to a lower row. There is no automatic layout, so tangled edges are resolved by changing positions.

```typescript
diagram({
  groups: [{ id: 'partition', title: ['Partition function'] }],
  boxes: [
    { id: 'trace', title: ['Representation by the transfer matrix'], group: 'partition', column: 0, row: 0 },
    { id: 'projection', title: ['Projection and ', math('V^{(+)}')], group: 'partition', column: 0, row: 1 },
  ],
  edges: [{ from: 'trace', to: 'projection' }],
})
```

- References to undeclared groups or boxes fail the type check. Duplicate ids or positions and upward edges fail runtime validation.
- Coordinates are computed only by `layoutDiagram` in `renderers/diagram/layout.ts`. Edges are orthogonal polylines and
  overlap neither the boxes in intermediate rows nor the group titles. A placement in which edges cannot be drawn without overlap is returned as an error.
- HTML is drawn by `renderers/html/diagram.ts` (SVG lines with HTML titles overlaid on top; shrinks to fit the width), and
  LaTeX by `renderers/latex/diagram.ts` (TikZ; scales coordinates and text by the same factor to fit the text width).
  How running text and math in titles are drawn is passed in as functions by the caller.

## Main theorems and sub-theorems

Theorem and claim blocks can declare their **standing** in the document.

```typescript
{ id: '…', kind: 'theorem', standing: 'mainTheorem', labels: […], statement: […] }
```

- Only `theorem` / `claim` can declare it. Writing it on a definition, remark, note, overview, heading, or figure
  fails both the type check and runtime validation.
- **Without a declaration, a block is treated as a sub-theorem.** Only the marked ones are main theorems.
- Standing is semantics, not presentation ([docs/domain-model.md](docs/domain-model.md) §7.2).
  The renderer decides how it is shown: the HTML default UI lists, at the start of each heading, the main theorems belonging to that heading,
  and shows sub-theorem blocks with only their titles, closed by default (it uses `details` / `summary`, so it does not depend
  on JavaScript). Definitions and remarks have no standing, so they are not closed. The LaTeX / PDF output does not change with standing.

This `standing` is the compatibility input for existing flat documents. In the new document structure, primary vs. supporting is not
an absolute attribute of the block itself, but is derived from section membership and element groups, described below.

## Sections and element groups

The chapter structure, the membership of elements, and primary vs. supporting can be declared as a tree in the input, instead of being inferred from document order.

```typescript
const structure = defineDocumentStructure({
  kind: 'documentStructure',
  sections: [{
    kind: 'section',
    id: 'transfer-matrix',
    labels: ['sec:transfer-matrix'],
    title: { text: 'Transfer matrix' },
    children: [{
      role: 'primary',
      element: {
        kind: 'elementGroup',
        id: 'transfer-matrix-definition-group',
        focus: {
          kind: 'definition',
          id: 'transfer-matrix-definition',
          labels: ['def:transfer-matrix'],
          statement: [],
        },
      },
    }],
  }],
})

const compiled = compileDocumentStructure(structure)
```

In large documents, each chapter is type-checked individually with `defineSection(...)`, and the array of those chapters is
the default export of `content/*.ts`. The generator reads the structure directly, normalizes it into a flat sequence of blocks at runtime,
and at type-check time flattens it into a tuple in the same order with `BlocksOfSections`. This avoids TypeScript's type computation limits
that would be hit by comparing the whole document as one huge literal, while keeping the global ID and label checks.

- The recursion of `section` is exactly the parent-child relationship of chapters, sections, and subsections; `level` is generated from the depth of the tree.
- `elementGroup.focus` is the focus of the group; a theorem, claim, or definition can be placed there.
- The focus of a group belonging to a section with `role: 'primary'` becomes a main theorem, main claim, or main definition.
- `role: 'supporting'` is a group that supports the primary elements of the section.
- Roles within a group express the relationship to the focus: definitions, auxiliary claims, subgroups, explanations, and figures.
- `beforeFocus` / `afterFocus` fix the presentation order while keeping a single focus.

`compileDocumentStructure` returns, at the same time, a flat `blocks` that can be passed to the existing segment contract and an index that
keeps section and group membership. Multiple memberships of the same block, duplicate structure IDs, and sections deeper than 6 levels are Result
errors. External JSON is checked against the same shape with `createRuntimeSchema().validateDocumentStructure`.

HTML uses `renderers/html/primary-elements.ts`. `primaryElementEntriesOf` extracts primary elements from the explicit
memberships, and `renderPrimaryElementsLead` shows "the main definitions of this section" and
"the main theorems and claims of this section" separately at the start of the section.

## What the consumer does

```typescript
// 1. Receive the generated Label (a union type of the labels that actually exist),
// 2. declare project-specific metadata (omit it if not needed),
// 3. and instantiate the factory
const { defineBlocks, defineNotes, defineDocumentStructure, defineSection, ref } = createStructuredTextSchema<Label, Meta>()
```

After that, just write block sequences in `content/*.ts`, and the following **fail the type check the moment you write them**.

- References to labels that do not exist (with suggestions of similar spellings)
- Duplicate block ids, labels, and note ids (even across files)
- Fields not allowed for a given kind (body text on a heading, `level` on a theorem-like block, etc.)
- Misspelled field names (`proof` → `proofs`; this closes off the accident of a proof silently disappearing)
- Violations of the conditions on project-specific metadata

What fails the type check and what is left to runtime checks is in [docs/type-coverage.md](docs/type-coverage.md) (with rationale).

## Checks

```sh
pnpm install   # first time only (requires Node 22.18 or later)
npm run check  # ER definitions freshness → generated files freshness → type check → dependency direction → unit tests → negative type tests
```

Actions (`.github/workflows/check.yml`) runs the same `npm run check` on pushes to main and on pull requests.

## How consumers read this system

Consumers (repositories that hold papers, such as `masaori/math`) include this repository as a git submodule and
**read it pinned to a commit.** Papers point to the submodule's location by path (inheriting `tsconfig.base.json`,
invoking `codegen/structured-text-index/cli.ts`, importing from `domain-model/` and `renderers/`).

It is not distributed as an npm package. The system runs its TypeScript sources directly using Node's type stripping,
and Node does not strip types from `.ts` files under `node_modules` (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`).

A change merged into main takes effect for a consumer when the consumer advances the submodule's pinned commit to that commit.
Changing the input language, the generators, `tsconfig.base.json`, or `renderers/` can break consumers' papers, so
whoever advances the pinned commit confirms that the consumers' paper checks also pass before advancing it.

## Localization

Localization is not a renderer concern but a first-class concept of the document aggregate. **A single document has exactly one
language-neutral structure, and the source locale is the source of truth for that structure.** A translation is not a separate document or a separate label set,
but a per-locale surface over the same segments, blocks, and references.

- Shared: document ID, segment order, block / note IDs, labels, block kinds, numbering inputs,
  LaTeX of math nodes, reference targets, citation keys, image asset keys, project-specific semantic metadata.
- Changeable per locale: titles of documents, blocks, and notes; running text; TODO wording; reference display text;
  citation locators; image alt text.
- The source locale, the available locales, and the translated-from locale of each translation are explicit. Available means locales that
  pass the structure checks and can be resolved; planned or missing translations are not included.

`resolveLocalized` carries the selected locale into the resolved document and checks the structure of the source text against the translations.
Invalid or non-canonical locale tags, a missing source text, cycles or inconsistencies in translated-from, a missing requested locale, and structural drift of segments / blocks /
labels / shared nodes are detected as Result errors. When a translation's text does not exist yet,
it does not silently fall back to the source text.

Existing projects with `content/` and `notes/` can be treated, without changes, as documents that have only the source locale `ja`.
So the Japanese text of Ising and the integrable lattice does not need to be moved. Only when adding an English version
are per-locale snapshots that use the same label type bundled into a `LocalizedRevisionSnapshot`.
Writing the translated text is outside the scope of this system change.

```typescript
const localized = {
  documentId: 'example',
  sourceLocale: 'ja',
  localizations: [
    {
      locale: 'ja',
      translatedFrom: null,
      translatedFromRevision: null,
      revision: { documentId: 'example', revision: 1, segments: japaneseSegments },
    },
    {
      locale: 'en',
      translatedFrom: 'ja',
      translatedFromRevision: 1,
      revision: { documentId: 'example', revision: 1, segments: englishSegments },
    },
  ],
} as const

const result = resolveLocalized(localized, 'en', {
  numbering: DEFAULT_NUMBERING_POLICY,
  audience: 'publication',
})
```

On the translation side, only strings change; math, reference targets, image assets, and block correspondence do not. Even when the input does not go through
TypeScript, the runtime schema and the localization checks enforce the same rules.

The translation sources can also be given to the generator explicitly. Existing projects without the setting implicitly have only the source `ja`.

```typescript
// locales.config.ts
export default {
  sourceLocale: 'ja',
  translations: [
    {
      locale: 'en',
      translatedFrom: 'ja',
      contentDir: 'locales/en/content',
      notesDir: 'locales/en/notes',
    },
  ],
}
```

`npm run gen` / `--check` generates the label type of the source text and checks every configured translation against the source
structure. The translations also use the same generated `Label`, so if a translation declares an unregistered label
or references a label that does not exist, the type check stops it. Only the labels of blocks that exist only in a translation (below)
are generated separately as `TranslationOnlyLabel`, and `AnyLocaleLabel = Label |
TranslationOnlyLabel` is the entry type for the translation side. **The source text does not use this type**
(if the source text pointed to a translation-only label, it would be an unresolved reference when resolving the source text).

### Declaring intended divergences (allowance)

The default is "a translation has the same structure as the source text", and every divergence is a violation. However, real submitted manuscripts
can have **intended divergences** (adding a section not in the source text, dropping repository-internal path notation,
translating the contents of `\text{}` in math, adding citation nodes, etc.). Letting these through by "loosening the check"
would also let unintended omissions in translation through.

So each divergence is passed one at a time to a `LocalizationAllowance`, and **only those that could not be explained** become violations.

```typescript
// locales.config.ts
export default {
  sourceLocale: 'ja',
  translations: [
    {
      locale: 'en',
      translatedFrom: 'ja',
      contentDir: 'locales/en/content',
      allowance: {
        // Metadata whose values may be translated, but **whose presence or absence must match**.
        localeSpecificMetaKeys: ['realEscape'],
        // Called once per divergence. If it explains the divergence, it must return a non-empty reason.
        explain: (divergence) => ({ explained: true, reason: '…why this is not a missed translation…' }),
      },
    },
  ],
}
```

The divergences `explain` receives are of 4 kinds (`TranslationDivergence`).

| Kind | When it is raised |
| --- | --- |
| `translation_only_segment` | A file that exists only in the translation. **Even if accepted, each block inside still requires its own reason** |
| `translation_only_block` | A block that exists only in the translation |
| `node_structure` | The skeleton of math, references, citations, or images (values, positions, and nesting) differs from the source text |
| `block_meta` | Semantic metadata differs from the source text (excluding `localeSpecificMetaKeys`) |

When something in the source text has disappeared from the translation (`missing_translated_segment` /
`missing_translated_block`), it is not passed to the allowance. **A loss cannot be justified by a declaration.**
If the answer is "explained" but the reason is empty, it is a violation as `empty_divergence_reason`.

## Development philosophy

`docs/` is derived from the maintainer's software-development docs template,
and **development follows it strictly**.

- Give top priority to minimizing entropy (the number of choices) (`docs/programming-philosophy.md`)
- Fundamentalist DDD. The domain model runs consistently from the BE to the FE UI structure
- Strictly control dependencies (Clean Architecture / FSD)
- Type safety is an absolute requirement (`docs/language-selection.md`)
- Infrastructure is IaC with Terraform (`docs/infrastructure.md`)

## Documents

| Document | Contents |
| --- | --- |
| [docs/domain-model.md](docs/domain-model.md) | The source of truth for the domain model. Concepts, aggregates, invariants, settled design decisions |
| [docs/type-coverage.md](docs/type-coverage.md) | The split between what is caught by types and what is left to runtime, with rationale |
| [docs/domain-model.md](docs/domain-model.md#532-localization) | Source text, translations, structural SSOT, invariants |
| [docs/milestones.md](docs/milestones.md) | Milestones |
| [docs/authoring-notes.md](docs/authoring-notes.md) | Authoring notes. Pitfalls consumers have hit and how to avoid them |
| [docs/design-notes/](docs/design-notes/) | Detailed rationale for individual design decisions |
| [MEMORY.md](MEMORY.md) | Handover notes |

## License

[MIT](LICENSE)
