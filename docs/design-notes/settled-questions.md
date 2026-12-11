# Settled open questions (the options not taken and their consequences)

The list in [domain-model.md](../domain-model.md) §13 records only "what was decided".
This note records **the options not taken and their consequences**, so that when the same question comes up again,
it does not have to be traced back through the primary sources from scratch.

Settled: at the start of M2 (the maintainer's decision).

---

## Open question A: where the columns of the book format come from → **A-3**

The book format is "a reading text interspersed with multi-column layouts and columns" (`README.md`). Where should the content of those columns come from?
Using `notes/` looks obvious, but it **directly conflicts with I5 (notes do not appear in the publication)**.

| Option | Consequence |
|---|---|
| A-1: Add the column to the source of truth as a new block kind and declare its target output | The source of truth would know about output formats, which breaks §7.1. It falls under criterion 4 of §7.4 (treated as an exception), and every addition would force the renderers of all targets to support it |
| A-2: Promote `notes/` into the body only in the book format | I5 becomes conditional: "not shown in PDF/LaTeX but shown in the book". The criterion for writing notes ("if it is needed for correctness, it is not a note") becomes shaky, and authors can no longer decide |
| **A-3 (adopted)**: Treat the book as a composition of two documents, "main document + commentary document", with the layout owning the composition rule | Both I5 and §7.1 are preserved. The commentary document is itself structured text, so it can undergo the same checks (I1–I3). In exchange, the concept of "document composition" is added to the model |

Reason for adoption: it is the only option that breaks neither of two principles already settled by primary sources, I5 and §7.1.

How it shows up in M2: `anchorPrefix` of `resolve`. Block ids are unique only within a document, so
unless the composing side gives each document a different prefix, the anchors collide.

---

## Open question B: how far component replacement is allowed in Web themes → **B-2**

| Option | Consequence |
|---|---|
| B-1: Declarative settings only (no replacement at all) | Minimal entropy. However, consumers cannot add Web-specific interactivity (collapsing, expand on hover), and the renderer itself has to be modified for every request. This can contradict "the renderer itself does not have to be rewritten" (`README.md`) |
| **B-2 (adopted)**: Allow typed components only for a closed union of roles | The replaceable points are enumerated by type, and Props are fixed to the types of the resolved document. That a theme cannot touch the source of truth is guaranteed by types |
| B-3: Allow arbitrary rendering functions | Maximal expressiveness, but what a theme does cannot be predicted from types. It violates both entropy minimization and the absolute requirement of type safety |

Reason for adoption: it is the **minimal** opening that satisfies "the renderer itself does not have to be rewritten".

---

## Open question C: the visibility scope of the live site → **C-2**

| Option | Consequence |
|---|---|
| C-1: Fully public | Minimal implementation. Unfinished manuscripts become public |
| **C-2 (adopted)**: Public / restricted can be chosen per document. When restricted, only invited viewers | `Document` gains a visibility attribute, and the `read` policy becomes an OR. One more relationship, invitation, is added |
| C-3: Always restricted | No longer satisfies the requirement "a site that can be published on the Web" |

Reason for adoption: the requirements list both "publishing on the Web" and "sharing in real time while writing", and choosing only one of them leaves the other unsatisfied.

As a side effect, `DocumentInvitation` has two FK paths to the owner subject.
This falls under "if the path is not unique, it is an error" in the authorization strategy §4.2, so the policy states the path explicitly
(domain-model.md §12).

---

## Open question D: how to constrain the math dialect → **D-1**

| Option | Consequence |
|---|---|
| **D-1 (adopted)**: Mechanically check the common subset, and fail generation if anything falls outside it | "Silently disappearing" does not happen. Authors are restricted in the notation they can write |
| D-2: Treat LaTeX as authoritative, and degrade what the Web side cannot render (for example by turning it into images) | Authors get more freedom. Math on the Web partially becomes images and drops out of search, selection, and zoom |

Reason for adoption: all three predecessor implementations already operate with "LaTeX strings for KaTeX",
and a 173-page PDF containing 945 cross-references is actually generated under this assumption
(i.e., measurement confirms that the common subset is sufficient in practice).

---

## Open question E: whether to include simultaneous "updates" by multiple people in the requirements → **E-1**

| Option | Consequence |
|---|---|
| **E-1 (adopted)**: Assume a single writer. However, keep optimistic locking via `baseRevision` in the types | Lost updates can be detected, rejected, and reported to the writer. **Merging** of conflicts is not built |
| E-2: Support simultaneous updates by multiple writers from the start | Merge rules per segment are needed. They conflict with "full replacement per key" in §9.8 and increase the options |

Reason for adoption: the requirements state explicitly only that "multiple people view" the document; concurrency of writers is not in the primary sources.

**Later, the maintainer presented seminar-style co-authoring (handing over edit rights) as a future requirement.**
This does not reverse E-1. Edit rights serialize editing, so
the merge rules that E-1 decided "not to build" remain unnecessary (domain-model.md §16.1).

---

## Figures → **add a `figure` block and an `image` node to the vocabulary**

In M1 this was deferred on the grounds that "there are zero real examples, so the shape cannot be determined from primary sources".
In M2 it was settled by the criteria of §5.3 (does it have a name, is it referred to, is it numbered) and the maintainer's decision.
The reason for not adopting the option raised during the discussion, "make LaTeX the source of truth and parse it at render time", is
recorded in domain-model.md §7.5.
