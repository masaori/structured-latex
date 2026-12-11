# Authoring notes (pitfalls consumers run into, and how to avoid them)

This collects the pitfalls actually encountered when writing documents with this system, and when
rewriting documents mechanically, together with the procedures for avoiding them. **This is not a design decision; it is the source of truth
for procedures on the consumer side** (the rationale for the design is in [domain-model.md](domain-model.md), and the division between types and runtime checks is in
[type-coverage.md](type-coverage.md)).

Each item records **where it was encountered (project and date)**. This is so that, if it recurs, one can tell
whether it is the same issue or a different one.

## Fix the types of a large document chapter by chapter

**Symptom.** If the whole body is passed to `defineDocumentStructure` as a single literal, TypeScript cannot
finish comparing the structure and reports **a mismatch that does not exist**. Typically it becomes an
impossible error saying that the second element of a group's `beforeFocus` array does not match
the type of the first element (it behaves as if the element type of the array were fixed to the type of the first element).

**How to tell.** If you cut out each chapter and type-check one chapter at a time, every chapter passes with 0 errors.
If it fails only when they are put together, it is this symptom. The input itself is correct.

**How to avoid it.** Pass one chapter to `defineSection(...)` to fix its type, and make the
default export of `content/*.ts` the **array of chapters**. The generator reads the structure directly, and in type checking
`BlocksOfSections` flattens it into a tuple in the same order, so the global uniqueness checks on IDs and labels
still work.

**What not to do.** After fixing the types chapter by chapter, bundle them again with `defineDocumentStructure`.
As soon as they are bundled again, the whole document is compared once more as a single literal, and the same symptom appears.
Bundling is the job of the reading side (generators and renderers).

- Encountered in: `exact-solution-of-2d-ising-model-lambda` (body of 567 blocks), 2026-08-22

## Keep the default export as a tuple

`BlocksOfSections` / `BlocksOfDocumentStructure` can check the uniqueness of block IDs and labels only when
the default export has a **tuple type**. If it widens to an array type (`Section[]`), the flattened result
becomes an empty tuple, and the check "the generated labels match the body" silently passes.

Therefore, put `as const` on the array that lists the chapter constants. Also, do not call
`compileDocumentStructure` inside `content/*.ts` and **default-export its result** (the result has an array type, so
the check stops working for the same reason).

- Encountered in: same as above

## Do not extract blocks into named constants

If a block literal is extracted as in `const d1 = { ... }`, node constructors such as `paragraph([...])`
**lose their contextual type**. The union type of labels is not propagated, the node becomes `ParagraphNode<string>`, and
a type error occurs as soon as the block is put into the tree. Write blocks directly inside the tree, or give them a contextual type through
`defineElementGroup` / `defineSection`.

- Encountered in: same as above

## When rewriting the tree mechanically, do not touch the lines inside template literals

**Symptom.** If you write processing that strips the beginning of each line to align indentation, it also strips the **lines inside** a multi-line
`` String.raw`...` ``. A `\begin{cases}` at the start of a math line becomes
`egin{cases}`, and `\kappa` becomes `appa`. **Since only the backslash disappears,
you will almost never notice it by eye.**

**How to avoid it.** In processing that rewrites lines, count the opening and closing backticks to determine whether a line is inside a template literal,
and do not change a single character of lines inside one.

**How to check.** Before and after the rewrite, extract the contents of every `` String.raw`...` `` in the source and
compare them. Confirm that the count and the contents match exactly before moving on. Math cannot be
inspected visually, so do not skip this comparison.

- Encountered in: same as above (broke several dozen of 13036 formulas; detected by the comparison)

## Before adding a symbol, check that the symbol is free

To keep the discipline of fixing one symbol to one meaning, **before introducing a new symbol, you must check whether that character is
already used somewhere in the document**. There has actually been an accident in which the set of all column vectors and
the vertex set of the lattice both had the same symbol $V_L$.

The way to check is to extract only the contents of `` String.raw`...` `` in the source and count the places where the character
appears as an independent token (if prose and comments are searched together, the results are flooded with false positives
such as the `R` in `String.raw` itself).

- Encountered in: same as above (the $V_L$ collision; resolved when generalizing the index set)

## After mechanically replacing a variable name in math, check that it has not fused with a preceding control sequence

**Symptom.** Replacing `\tau` with `u` in bulk turns `\ne\tau` into `\neu`. To TeX,
this is "the undefined control sequence `\neu`", and it **fails only at the typesetting stage**. The structured text checks
do not interpret the contents of math as TeX, so it is not caught there.

**How to avoid it.** After the replacement, search the changed range for the form `\<sequence of letters><new variable name>`, and
confirm that each control sequence that appears actually exists. If it has fused, insert one space (`\ne u`).
When the variable name being replaced does not start with a backslash (`R_L` → `\mathcal{J}`, etc.),
this problem does not occur. It occurs **only when changing a name that starts with a backslash to a name that does not**.

**How to check.** Actually typeset the PDF. It cannot be detected by the structured text checks and type checking alone.

- Encountered in: `exact-solution-of-2d-ising-model-lambda`, 2026-08-22 (13 places)
