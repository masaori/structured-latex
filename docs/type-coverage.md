# What is rejected by types, and what is left to run time

The policy is to **reject errors in the input language at compile time (`tsc`) wherever possible**.
This memo records "what is currently rejected by types" and **why** what cannot be rejected by types cannot be,
together with the results of actually writing the types to confirm it. **Nothing below is speculation; all of it is based on measurement.**

Corresponding proof test: `tools/negative-type-test.ts` (confirms in pairs that `tsc` actually fails on incorrect input,
and **does not fail on correct input**; 27 cases × 2).
It runs in pairs so as not to mistake "it is only failing all the time because of a misconfiguration" for correct behavior.

The invariant numbers (I1–I5) correspond to [domain-model.md](./domain-model.md) §5.2.

## 1. What is rejected by types (at compile time)

| Check | Corresponding invariant | Mechanism | Diagnostic on error |
|---|---|---|---|
| `ref()` points to a label that does not exist | I2 | `ref(target: L)`. `L` is a union type generated from the content | With candidates of similar spelling (TS2820) |
| A note's `targets` points to a label that does not exist | I2 | `targets: readonly [L, ...L[]]` | Same as above |
| A note's `targets` is empty | I2 | A tuple type requiring at least one element | `Source has 0 element(s) but target requires 1` |
| A block declares an unregistered label | I1 | `labels: readonly L[]` (= detects a missed regeneration of the generated files) | TS2820 |
| Duplicate block ids **within the same file** | I1 | The `const` type parameter of `defineBlocks` + a duplicate-detection type | `__duplicate_block_id: "<id>"` |
| Duplicate labels **within the same file** | I1 | Same as above | `__duplicate_label: "<label>"` |
| Duplicate note ids **within the same file** | I1 | The same kind of type in `defineNotes` | `__duplicate_note_id: "<id>"` |
| Duplicate ids / labels / note ids **across files** | I1 | The generated `document.generated.ts` (imports all files, concatenates them into a single tuple, and rejects duplicates with a `never` constraint) | `does not satisfy the constraint 'never'` |
| A note id collides with a block id | I1 | Same as above (concatenates both and checks for duplicates) | Same as above |
| The document is empty | I3 | Same as above (`_ContentIsNotEmpty`) | Same as above |
| A heading has a body (`statement` / `proof`) | I4 | `statement?: never` in `HeadingBlock` | TS2322 |
| A theorem-like block has the heading-only `level` | I4 | `level?: never` in `TheoremLikeBlock` | TS2322 |
| A figure has theorem-like fields | I4 | `statement?: never` and others in `FigureBlock` | TS2322 |
| A diagram box belongs to an undeclared group, or an edge points to an undeclared box | — | The `const` type parameter of the `diagram` constructor (infers the union of group ids and box ids, and binds the referring side with `NoInfer`) | TS2322 |
| A block that is not a claim-like block (definition, remark, note, overview, heading, figure) declares the standing `standing` | I4 | Theorem-like blocks are split into a union of "claim-like blocks that can declare a standing" and "the rest (`standing?: never`)" | TS2322 |
| The standing `standing` has a value outside the vocabulary | I4 | `TheoremStanding = 'mainTheorem' \| 'subTheorem'` | TS2322 |
| The focus of an element group is something other than a theorem, claim, or definition | I4 | `ElementGroup.focus: FocalBlock` | TS2322 |
| The role within a section does not match the element kind | I4 | The discriminated union `SectionMember` | TS2322 |
| The role within a group does not match the element kind | I4 | The discriminated union `GroupMember` | TS2322 |
| A heading's `level` is outside 1 to 6 | I4 | `HeadingLevel = 1 \| … \| 6` | TS2322 |
| A title has neither `text` nor `tex` | I4 | A union requiring "at least one of them" | TS2322 |
| A body block has `notes` | I5 | `notes?: never` (closes the entry point for mixing in notes by type) | TS2322 |
| A misspelled field name (`proof` → `proofs`) | — | Excess property checking | `Did you mean to write 'proof'?` |
| A violation of a condition on project-specific metadata (e.g., declared uncountable but has no escape point) | — | Metadata `M` received as a discriminated union | TS2322 |
| The generated label list is out of sync with the content (in either direction) | I1 | The `Exclude` assertion in `document.generated.ts` | `does not satisfy the constraint 'never'` |
| A per-locale input declares or references a label that does not exist | I1 / I2 | The translation side also instantiates `createStructuredTextSchema` with the same `Label` type generated from the source text | TS2820 |

### Implementation notes (so as not to repeat the same mistakes)

- **A `const` type parameter alone disables excess property checking.** Measured in the predecessor implementation: with the form
  `defineBlocks<const T>(b: T)`, the misspelling `proofs:` slipped through. Making it `b: T & readonly Block<L, M>[]`,
  **an intersection with a concrete type**, makes literal type inference (needed for duplicate detection) and excess property checking coexist.
- **Write the recursive type for duplicate detection as tail recursion.** The naive `[...H['labels'], ...LabelsOf<R>]` hits
  TS2589 (Type instantiation is excessively deep) at the scale of 173 blocks. In that case `tsc` itself fails, but
  **the diagnostic turns into TS2589 and the report "there is a duplicate" no longer appears**; that is, it becomes useless as a check.
  The tail-recursive form with an accumulator argument passes. **When TS2589 appears, read it as "the check is broken".**
- **Duplicate detection reads two identifiers per recursion step.** It compares the first and then the next element against the set seen so far,
  and returns the first duplicated value. The negative tests confirm that valid sequences of 1,003 and 1,004 elements pass, and that a sequence whose
  last element is changed to an already-seen value fails as a duplicate. This is not a mechanism that removes the type recursion limit itself.
- **Do not use `Block<L, M>` in the constraint of the uniqueness utilities.** An instantiation such as `Block<string, never>`
  collapses the intersection (`X & never = never`), so it no longer works as a constraint. Require only the minimal
  shape `{ id; labels }` (`Identified`).
- **If the generated aggregate module is excluded from type checking, the check silently disappears.** This accident actually happened in the predecessor implementation.
  If the project has a `tsconfig.json`, the generator checks that the two kinds of generated files are listed in `include`.
- **An "assertion" without a constraint checks nothing.** `export type X = A extends B ? true : never` does not produce an error even if the condition is false;
  it merely defines an alias for `never`. It only fails once it is written as a **constraint**,
  such as `Assert<T extends true>`.

## 2. What cannot be rejected by types (left as run-time checks)

### 2.1 Values created without going through types

JSON received from outside (uploads), values that bypass type checking with `as`, and dynamically generated values are naturally
not protected by types. `domain-model/structured-text/validate.ts` (Zod, Result) is the only gate on this path, and it
checks **the shape of a single block** (I4, unknown fields, node kinds).

- With `.strict()`, **undeclared keys are rejected**. For project-specific metadata keys,
  only the declarations passed to the factory are added to the allowed keys.
- However, **readers that do not own the vocabulary** (such as a generic viewer that reads documents of any project)
  use `unknownBlockMeta: 'passthrough'`. For a reader that has no way of knowing the key names, rejecting unknown keys
  does not detect misspellings; it only makes correct documents unreadable. Even in this case,
  **values are not dropped** (stripping would make metadata silently disappear before it reaches the screen). The default is `reject`;
  "the looser check is the default" is not adopted.
- **The standing `standing` is a key belonging to the vocabulary, so it can be judged even with `passthrough`.** The schemas of blocks
  that are not claim-like explicitly declare `standing` as "a key that must not have a value", so
  even a reader that lets unknown keys through rejects an input in which "a definition carries the main-theorem mark".
- **Errors are returned in full instead of stopping at the first one** (so the receiving side can fix them all at once).
- `.parse()` is not used (because it throws). The result of `.safeParse()` is converted to a Result.

**Consistency that is closed within a diagram node** (duplicate group/box ids, duplicate grid positions, upward edges,
groups without boxes, references to undeclared groups/boxes) is checked by `diagramIssuesOf` after the node shape check.
Duplicate ids are not rejected by types because doing so would require each diagram to carry the same recursive type as the duplicate detection in `defineBlocks`,
increasing the risk of TS2589 (the state in which the check is broken). Reference binding is also done by types (table above).

### 2.2 Invariants over the whole document (upload path)

Only "documents the author wrote in TypeScript" are rejected by types. Documents received via upload have
no generated files (the label union type, the aggregate module), so I1–I3 can only be judged at run time.
This is the job of `resolve`; to **avoid writing the same judgment in two places**, there is no separate validation-only function
(unresolved references, duplicates, and empty documents are all returned as `ResolveError`).

For the recursive structure of sections and element groups, `compileDocumentStructure` checks across the whole document that the same block does not belong to multiple places,
that structure IDs are not duplicated, and that sections do not nest deeper than 6 levels. None of these can be
judged from the type of a single element alone. The shape of input that does not go through types is checked by `validateDocumentStructure`.
The literal types of the IDs and labels in the author's input are preserved into a flat tuple by `defineSection` per chapter and by
`BlocksOfSections` / `BlocksOfDocumentStructure`, which the generated files use. Therefore, even with the structure as
the source of truth, duplicates across files and consistency checks against the generated labels still produce type errors as before.

### 2.3 That math is within the common subset of LaTeX and KaTeX (D-1)

**What prevents this from being written in types is not the constraint but the fact that the input is not a literal type.**
A constraint "reject strings containing a particular substring" can be written with template literal types (measured in the predecessor implementation).
However, math is written with `String.raw` tagged templates, and **their return type is `string` (not a literal type)**,
so the constraint has no effect. Even with a custom tagged template function, the `raw` of `TemplateStringsArray`
collapses to element type `string`, so no literal is obtained even with a `const` type parameter (measured).
→ **Implemented as a mechanical check in the generation stage (M3).**

### 2.4 That assets (`assetKey`) exist

The type system can reference neither the file system nor object storage.
Resolving an `assetKey` to its entity differs per target (LaTeX: relative to the build directory; Web: the delivery URL).
→ The asset resolver passed to the renderer **raises an error** for an `assetKey` it cannot resolve (it does not silently drop it). M5 / M7.

### 2.5 Agreement between the generated files and the file list

`document.generated.ts` guarantees by type the contents of "the enumerated files", but
it cannot detect by type that **a file added to the directory is missing from the enumeration**
(the type system cannot enumerate directories).
→ `codegen/structured-text-index/cli.ts --check` checks that the regenerated result matches what is on disk
(the first step of `npm run check`). The ER definition side has `--check` in the same form.

### 2.6 Dependency direction

The direction of imports cannot be expressed in types (anything can be imported from any file).
→ `tools/check-dependency-direction.ts` reads the actual imports and checks them.

### 2.7 Locale correspondence and translation structure

A locale tag is just a `string` in external input, and the BCP 47 format, duplicates, and correspondence with the source locale
cannot be checked by TypeScript types alone. Also, since the word order and sentence splitting of a translated paragraph body can change,
the semantic identity of the source text and the translation cannot be reduced to an equality comparison of types.

→ `validateLocalizedRevision` checks I6–I8 at run time. A missing source locale, duplicate locales,
an invalid or cyclic translated-from, a missing required locale, and structural drift of segments / blocks / labels / math / reference targets /
citation keys / image assets are returned as Result errors. `resolveLocalized` passes only the selected locale that passed this check
to the existing `resolve`, so the check rules are not duplicated per renderer.
`domain-model/` must not depend on other layers or on Node built-in modules (it is kept pure).

## 3. How to run the checks

```sh
cd structured-latex
pnpm install      # first time only
npm run check     # ER definition freshness → generated files freshness → type check → dependency direction → unit tests → negative type tests
```

When you add or remove labels or blocks, regenerate the generated files with `npm run gen:example` (on the project side,
`node <system>/codegen/structured-text-index/cli.ts --project <dir>`).
If you forget, type checking fails, so nothing slips through.
