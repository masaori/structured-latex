# Milestones

The structured text renderer, broken down into goal-sized units ordered by dependency.
**Each milestone is written as "the final state in which the requester can judge that it is satisfied".** Not as work steps.

## Dependencies

```mermaid
graph TD
  M0["M0 Development documents in place"]
  M1["M1 Domain model settled"]
  M2["M2 Input contract settled"]
  M3["M3 Rendering core and LaTeX / PDF output"]
  M4["M4 Mechanism for customizing design and layout"]
  M5["M5 Interactive site generation"]
  M6["M6 Partial upload and real-time updates"]
  M7["M7 Infrastructure and hosting with Terraform"]
  M8["M8 Book format (multi-column layout, columns)"]

  M0 --> M1 --> M2 --> M3
  M3 --> M4
  M2 --> M5
  M3 --> M5
  M5 --> M6
  M5 --> M7
  M4 --> M8
  M3 --> M8
```

## List

| # | Milestone | Satisfied state | Depends on |
| --- | --- | --- | --- |
| M0 | Development documents in place | The template's `docs/` has been copied and the premises specific to this project (the input is structured text; there are multiple output formats) have been added | — |
| M1 | Domain model settled | Concepts such as document, block, node, output format, and theme, and their relationships, are defined along the template's DDD policy, and the requester has approved them | M0 |
| M2 | Input contract settled | The contract of the structured text the renderer receives has been generalized using the two existing implementations (the Ising project's structured text and the former web viewer's domain-model) as primary sources, and is expressed in types | M1 |
| M3 | Rendering core and LaTeX / PDF output | From a single input, pure LaTeX that can be submitted to arXiv and a PDF can be generated, and the build actually succeeds with zero unresolved references | M2 |
| M4 | Mechanism for customizing design and layout | The presentation of the output can be changed with consumer-side definitions alone, without rewriting the renderer itself. A default theme and an example that replaces it both work | M3 |
| M5 | Interactive site generation | A website is generated from the same input, and viewers can interact with it (at least cross-links for references, a table of contents, and math display) | M2, M3 |
| M6 | Partial upload and real-time updates | Sending only part of the structured text updates the screens of everyone viewing. Several people can update a paper while viewing the same site at the same time | M5 |
| M7 | Infrastructure and hosting with Terraform | The hosting environment for the interactive site can be built with Terraform and actually published | M5 |
| M8 | Book format | Output as reading material with multi-column layout and interspersed columns can be generated | M3, M4 |

## How to proceed

- **One milestone = one session.** Work across milestones in parallel only when there is no dependency.
- When starting each milestone, review the design against the philosophy in `docs/` (especially the entropy
  minimization and fundamentalist DDD of `programming-philosophy.md`).
- **Always read the existing implementations as precedents.** Do not design from a blank slate.

## Current position

- M0: Done (copied the template's `docs/`, this file, README)
- M1: **Done** (the requester approved it)
  - Artifact: [domain-model.md](./domain-model.md); the rationale is in `design-notes/`
  - All 5 open questions that required approval are settled (A-3 / B-2 / C-2 / D-1 / E-1).
    The options not taken and their consequences are in [design-notes/settled-questions.md](./design-notes/settled-questions.md)
  - In addition, the name of the system was settled as `structured-latex` (the domain model is at the center, and
    the renderers are modules on top of it). This system alone owns the single source of truth for the input language
- M2: **Done**
  - Implemented the types of the input language (L1), the resolved document (L3), and the delivery contract; the generators for label types and the document aggregate module;
    the SSOT entity definitions (`zod-to-entity-definitions`); and the storage declarations
  - Added figures to the vocabulary (the `figure` block and the `image` node). The rationale is in domain-model.md §7.5
  - Recorded the split between what is caught by types and what is left to runtime in [type-coverage.md](./type-coverage.md)
  - `npm run check` passes every item (30 unit tests, 16 negative type test cases × pass/fail)
  - Recorded future requirements (seminar-style co-authoring, LaTeX input path) in domain-model.md §16
- M3–M8: **Not started**. M3 is next.
- The former web viewer has been retired and deleted. Only the tolerant resolution proven there was kept in the domain model.
- Each paper has a static HTML generator, and only the default UI for chapter navigation has been shared into `renderers/html/`.
  The generator as a whole and the resolution step still live on each paper's side, so M5's system-wide renderer is not done.

  | Item | Status |
  | --- | --- |
  | The implementation of resolution (numbering, reference resolution, note placement) exists only once in the system (F9 resolved) | **Done**. `domain-model/resolved/resolve.ts`. The strict `resolve` and the tolerant `resolveTolerantly` go through the same implementation |
  | Static HTML + KaTeX display, cross-links for `ref` | **Done**. Each paper's `tools/build-html.ts` |
  | Navigation through the table of contents | **Done**. Each static HTML generator shares `renderers/html/chapter-navigation.ts`. At smartphone width, a hamburger opens a table of contents with all levels, including nested ones |
  | A **system-wide generator** for the public website | **Not done**. The generator itself remains on each paper's side, so M5 is not done |
  | Updates via **partial** upload (segment-level ingestion API, revisions and optimistic locking) | **Not done**. M6 is not done |
  | Operation in which several people update while viewing the same site at the same time | **Not done** |
