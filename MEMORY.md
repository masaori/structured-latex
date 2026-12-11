# MEMORY (structured-latex)

Handover notes. They record next steps, open problems, and completed work.

## Next steps

1. Move on to **M3 (rendering core and LaTeX / PDF output)**.
   Build `.tex` from the output of `resolve` and take it all the way to PDF with tectonic.
   The mechanical check that math is within the common subset of LaTeX ∩ KaTeX (open question D-1) is also implemented here.
   The goal is to move the conversion rules that each project's `tools/build-latex.ts` currently holds independently into a
   system-side renderer (the same rules being written twice is the same shape of problem as F9).
   The renderer goes inside the system. The default UI for static HTML has already been consolidated into `renderers/html/`, so
   the LaTeX renderer also goes on the system side. For the KaTeX rendering track record, each paper's
   `tools/build-html.ts` can be used as the primary source for the design.
2. Add the system-side gaps raised by each project during migration (see "Open problems" below)
   once there are 2 or more concrete instances.

## Open problems

- **System-side gaps raised by each project during migration** (each has a workaround, and the migration is complete):
  - `HeadingBlock` does not accept project-specific metadata `M`. Projects with heading-specific metadata
    cannot be migrated as is (Ising could drop it because the information was recoverable).
  - "Writing metadata on a heading fails the type check" is written by the consumer with an intersection with `never`
    (integrable-lattice). If the factory composed this, each consumer's workaround would disappear.
  - `Origin.ordinal` is required. It is natural for notes not to have a sequence number.
  - The "positive integer" constraint on `Origin.ordinal` is not in the type (runtime check only). Ising before migration caught it with types.
- **Ingestion and delivery of assets (image files) are not designed.** What has been decided is that the source of truth holds only `assetKey`, and
  resolving it to the actual file is the job of a per-target asset resolver (domain-model.md §7.5).
  The actual ingestion path and storage will be decided in M5 / M7.

## Done

- 2026-12-11: Published as open source in English, at the maintainer's request. Translated every document, comment, test name, and error / CLI message into English, and added the MIT license (`LICENSE`). Changes that consumers see when they move their pin: generated files (`labels.generated.ts`, `document.generated.ts`) now have English header comments, so consumers must regenerate them; the type-level duplicate keys are now `__duplicate_block_id` / `__duplicate_label` / `__duplicate_note_id`; and the reader-facing strings of the HTML default UI are now chosen by the consumer (`renderers/html/ui-text.ts`: `DEFAULT_UI_TEXT.en` is the default, `DEFAULT_UI_TEXT.ja` reproduces the previous Japanese output). The example project now declares `sourceLocale: 'en'` (`examples/minimal-document/locales.config.ts`).
- 2026-12-05: Split this repository, with its history, out of `structured-latex/` at the root of the `masaori/math` repository (`git subtree split`; the tree matches `structured-latex/` at `masaori/math` ad49aed7e). `masaori/math` reads this repository as a submodule pinned to a commit. Also added Actions (`.github/workflows/check.yml`) that run `npm run check` on pushes to main and on pull requests, and a `.gitignore` that ignores `node_modules/`.
- 2026-11-25: Upgraded zod from 3.25.76 to 4.6.6 (the fix for GHSA-mrhx-c7xc-m3w5, a vulnerability in which validating a huge array accumulates validation failures without limit and exhausts memory). Aligned the `package.json` and lockfiles of the system and all papers, and moved `@masaori/zod-to-entity-definitions` to 1.4.0, which accepts zod 4. Replaced `invalid_type_error`, which was removed in zod 4, with `error` (the message for misuse of `standing` on theorem-like blocks).
- 2026-11-01: At the maintainer's request, added the block kind overview `overview` (a guide that shows the goal and organization of a document or chapter; it neither claims nor defines anything), and updated every paper's renderer to support it (HTML heading words; LaTeX `\newtheorem{overview}` and `\crefname`). Also made it possible to declare the starting chapter number. The resolver's numbering policy has per-depth starting numbers `headingStartNumbers` (0 or 1), and for each paper's renderer `renderers/chapter-numbering.ts` was added (it produces the HTML chapter numbers and the initial value of the LaTeX counter from the same declaration). The first consumer is the complex-matrix version of the Ising paper (starting from chapter 0).

- 2026-10-31: Added the diagram node `diagram` (groups, boxes, edges; the author gives box positions on a grid) to the vocabulary.
  The geometry is computed in one place, `renderers/diagram/layout.ts`, and is shared by HTML (`renderers/html/diagram.ts`, SVG with HTML titles overlaid) and
  LaTeX (`renderers/latex/diagram.ts`, TikZ). Added `renderers/` to the dependency direction check.
  The other papers' renderers explicitly raise an error when they see a diagram node (they do not draw it yet).

- **Label collection for documents with more than a thousand blocks** (2026-10-04).
  The main text of the countable two-dimensional Ising paper reached 1,003 blocks, and the one-element-at-a-time recursion of `LabelsOf`, which builds the label sequence,
  hit TypeScript's expansion limit. It now processes two elements at a time, keeps a one-element recursion for the tail,
  and also keeps the labels of variadic tuples with a known head. Added to the regression targets: duplicates at the end of 1,003 and 1,004 blocks,
  empty label sequences, multiple labels, the order of accumulated labels, and detection of variadic tuples.
  The generated files, type, and dependency direction checks, 80 runtime tests, and the pass/fail pairs of 25 negative type test cases passed.
  The independent type checks for keeping labels of variadic tuples and for duplicate detection also passed.

- **Duplicate check for identifiers including 1,000 items** (2026-10-03).
  Concatenating the 970 blocks and 30 notes of the countable two-dimensional Ising main text made the one-element-at-a-time recursion of `FindDuplicate`
  hit TypeScript's expansion limit. Changed it to compare two elements in turn before recursing, keeping the meaning of returning the first
  duplicated value. For 1,003 and 1,004 items, confirmed in pairs that valid input passes and a duplicate at the end is rejected.
  Also checks duplicates within the same pair, across pairs, and with a given set of already-seen values. This is not a change that skips type checking.
  The generated files, type, and dependency direction checks, 80 runtime tests, and the pass/fail pairs of 23 negative type test cases all passed.
  The negative type tests were interrupted with exit code 143, after which all cases were rechecked by running them individually.

- **Added sections, element groups, and primary elements as first-class input structures** (2026-08-22).
  - A tree of `DocumentStructure → Section → ElementGroup` makes the chapter structure, membership, and primary vs. supporting within a group explicit.
    The group's focus `focus` accepts a theorem, claim, or definition, and from its combination with the section's `primary` membership,
    the main theorem, main claim, or main definition is derived. The existing `standing` was kept as the compatibility input for flat documents.
  - `compileDocumentStructure` produces, at the same time, the block sequence passed to the existing segment contract and the membership index, and
    rejects multiple memberships, duplicate structure IDs, and excessive section depth with Result. Runtime validation of external input was also added.
  - Added to the HTML default UI a renderer that takes primary elements only from explicit memberships and shows "main definitions" and "main theorems and claims"
    separately at the start of the section.
  - Huge documents can fix their types per chapter with `defineSection`. codegen reads the default export of `Section[]` /
    `DocumentStructure` directly and flattens it into a block sequence both at runtime and at the type level, so
    the ID and label checks over the whole document are kept even with the structure as the source of truth.

- **Added the main theorem / sub-theorem distinction to the input language** (2026-08-17).
  - Only `theorem` / `claim` can declare `standing: 'mainTheorem' | 'subTheorem'`. Without a declaration,
    it is a sub-theorem (`DEFAULT_THEOREM_STANDING`). Writing it on a definition, remark, note, heading, or figure fails
    the type check (`standing?: never`) and runtime validation (schemas split per kind; effective even with `passthrough`).
  - Standing is semantics, so it is carried all the way to `ResolvedTheoremLike.standing` and is not put into the project-specific metadata `meta`.
    It cannot be changed in a translation (`localized-revision.ts` checks it as structure).
  - The HTML default UI is `renderers/html/theorem-standing.ts`. It lists main theorems at the start of each heading and
    collapses sub-theorems by default with `details` / `summary` (no JavaScript dependency).
    Definitions and remarks have no standing, so they are not collapsed. The LaTeX / PDF output does not change.
  - The first consumer is `exact-solution-of-2d-ising-model-lambda` (marked the 17 results reached in each chapter).

- **Implemented localization as a first-class domain concept** (2026-08-01).
  - Separated the locale-neutral parts (document, block IDs, labels, math, reference targets, image asset keys) from the locale-specific parts
    (titles, body text, reference display text, citation annotations, image alt text). `LocalizedRevisionSnapshot` holds the source locale,
    the available locales, and the translated-from locale and translated-from revision.
  - Runtime checks reject a missing source text, non-canonical BCP 47 notation, duplicate locales, cycles in the translation chain, mismatched translated-from revisions, and drift of the shared
    structure. The source text automatically fits a single Japanese locale, so the input format of existing projects
    does not change.
  - Added the localized resolver, the live preview / live site APIs, the `DocumentLocale` and `Translation` entities,
    a generator that reads an optional `locales.config.ts`, and negative type tests. No translated text was added.
  - Recorded the design decisions, invariants, usage examples, and migration method in the README and the domain model document. Passed the existing single-locale
    verification of the system itself and of Ising and the integrable lattice.
- **M0**: Copied `docs/` from the template (software-development-docs-template), README, milestones.
- **M1**: [docs/domain-model.md](./docs/domain-model.md). There are 2 bounded contexts (`document` / `live-site`).
  The aggregate roots are the document and the live site. 3 design decisions (the source of truth holds only semantics / presentation is opened only through
  declarations and closed slots / uploads are per segment, while commit and delivery are per revision of the whole document).
  **All 5 open questions are settled by the requester's approval** (A-3 / B-2 / C-2 / D-1 / E-1).
- **M2**: Settling and implementing the input contract.
  - **Renamed to `structured-latex`** (formerly `structured-latex-renderer`). Settled with the requester the framing that the domain model is at the center and
    the renderers are modules on top of it.
  - Settled that **this system alone owns the single source of truth for the input language**, and migrated the 3 existing projects.
  - Implementation: `domain-model/structured-text/` (L1), `domain-model/resolved/` (L3),
    `domain-model/entities/` + `api-contract/` (L2), `codegen/structured-text-index/` (generator for label types and the
    document aggregate module), `codegen/entity-definitions/` (generator for ER definitions),
    `examples/minimal-document/` (the demonstration subject), `tools/` (negative type tests, dependency direction check).
  - **Added figures to the vocabulary**: the `figure` block (a block, because it has a name, is pointed to, and is counted) and
    the `image` node (for illustrations, with no reference and no number). The caption is a node sequence (not a note,
    because a note would disappear from publications). The actual image is referenced by `assetKey` and resolved per target.
  - **The proposal "make LaTeX the source of truth and parse it at render time" was rejected** (rationale in domain-model.md §7.5).
    The requirement to use LaTeX for its writing feel is satisfied by an input path, not by the source of truth (recorded as a future requirement in §16.2).
  - Intentional changes from the predecessor implementation: decoupled the document order key from file names / `defineBlocks`
    does not throw at runtime (validation is consolidated in one place and returns a Result) / made the origin (`origin`) optional /
    added 3 kinds to `ResolveError` (filling what I1 missed).
  - **Eliminated the triple definition of the input language** (done as part of M2).
    `exact-solution-of-2d-ising-model` / `integrable-lattice` / `realtime-web-preview`
    (a top-level app at the time; now `structured-latex/live-preview/`) all became
    consumers of the system, and each project's `schema.ts` became just an entry point that "receives the generated Label,
    declares its own metadata, and instantiates the factory".
    Verification: Ising with 300 blocks, 252 labels, and 1853 references, and the integrable lattice with 32 blocks, 26 labels, and 27 references,
    matched before and after migration, and the content diff had zero residue other than rewrites of the origin field.
    Confirmed end to end that the preview could actually read the migrated Ising text (300 blocks, 38 notes,
    project-specific metadata also preserved).
  - **Added `unknownBlockMeta` to `createRuntimeSchema`.** A reader that does not own the vocabulary (a generic viewer) can
    pass unknown metadata through without dropping it. This made it possible to delete entirely the channel on the preview side that
    "passes the allowed key names through settings" (env / CLI / API response).
  - **Recorded future requirements**: seminar-style co-authoring (handing over edit rights; §16.1 shows that it can be satisfied purely additively
    without breaking E-1's optimistic locking and full-replacement contract), and the LaTeX input path (§16.2).
- **Deleted the retired real-time web preview and shared the default UI for static HTML** (2026-08-15).
  - **Placed the tolerant resolution `resolveTolerantly` in the system** (`domain-model/resolved/resolve.ts`).
    It returns "resolved document + orphan notes + list of diagnostics", and returns the document even when it is broken.
    The strict `resolve` now just goes through the same implementation and folds the diagnostics into a single error.
    → With this, **F9 (label resolution implemented twice, independently) is resolved**. This one file is the only implementation of resolution.
  - The one intentional change from the predecessor implementation: the body text of orphan notes is also resolved (it used to be skipped).
    As a result, for "a note that is orphaned and whose body contains an unresolved reference", the kind returned by `resolve` changes from
    `orphan_note` to `unresolved_reference`. This reduces missed detections, so it was adopted, and
    a regression test was put in `domain-model/resolved/resolve.test.ts`.
  - Deleted the retired app itself, its dedicated API contract, CI, and startup instructions. Tracked files can be restored from git history,
    and `node_modules` and build outputs can be regenerated.
  - The shared compiler settings are inherited by the system itself and by each project's structured text.
  - Added to `renderers/html/` the chapter navigation shared by each paper's static HTML generator.
    On PC, a sticky side tree following the heading levels;
    on mobile, a fixed sticky horizontally scrolling tab bar with only the top-level headings. In both, links jump to the body text.
    Unit tests were added for the heading tree and the determination of the top-level ancestor.
  - **M5 / M6 are not done.** For their position, see the current position in [docs/milestones.md](./docs/milestones.md).
- **Changed the table of contents at smartphone width from top-level-only horizontal tabs to a hamburger + all-levels panel** (2026-09-05).
  - Previously, only on mobile, `roots.map` showed the top-level headings side by side, and you could not jump directly to sections or subsections.
    Now the same tree as on PC (`renderTree(roots)`) is shown in a panel, opened and closed by a hamburger `button`.
  - The `button` has `aria-expanded` / `aria-controls`, and the panel closes on Escape, on selecting an item, on interaction outside the table of contents, and
    when the screen becomes wider. While closed, the name of the current heading is shown in the bar.
  - Confirmed on an actual screen (loaded in a 390px-wide frame; confirmed opening and closing, jumping from nested items, Escape, interaction outside, and
    scroll tracking). The static verification is in `scripts/verify-structured-latex-mobile-toc-artifacts.sh`,
    and with `--published` it can also check all published HTML.
  - The shared renderer's unit tests had never run in CI, so the system-side `npm run check` was added to the
    `structured-latex check` workflow.
