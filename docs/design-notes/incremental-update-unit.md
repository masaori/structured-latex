# The "unit of update" for partial uploads and real-time updates

Among the design decisions of M1 "settling the domain model", this note settles, based on primary sources,
**"when structured text is partially uploaded and updated in real time, what is the unit of update"**.

Source of the requirement: `structured-latex-renderer/README.md` (L22–23: "Structured text can be partially
uploaded to update the screen. The intended use is for multiple people to view the same site
at the same time while the paper is updated in real time").

## 0. Conclusion (stated first)

- **The unit of upload (command) = the block sequence of one source file** (the `ConvertedBlock[]` defined by
  `defineBlocks`; a `SourceFile` whose identity is its path). Not a single block,
  and not the whole document.
- **The unit of consistency and delivery = a snapshot of the whole document**. The aggregate is the whole document,
  and one upload is one command on the aggregate. Invariants are checked on the whole composed document, then
  it is committed as one new revision, and only committed snapshots are delivered to viewers.
- What holds the uploaded structured text is a **repository** (not a gateway).
- Delivery **sends an invalidation notice (the new revision number) over SSE, and viewers refetch the whole document**.
  Diffs are not sent.
- To guarantee convergence, **a monotonically increasing revision over the whole document is introduced**.

## 1. Comparison of candidates

The candidates for the unit of update derived from the primary sources are the following three.

- **(A) A single block**: a single `ConvertedBlock`.
- **(B) The block sequence of one source file**: the `ConvertedBlock[]` received by `defineBlocks`
  (`defineBlocks` in `exact-solution-of-2d-ising-model/structured-latex/schema.ts`:
  "Defines the block sequence of one file. The order of the array is the canonical representation of document order").
- **(C) The whole document**: the block sequences of all files + all notes.

| Axis | (A) A single block | (B) One file | (C) The whole document |
|---|---|---|---|
| **(a) Consistency with the canonical representation of document order**<br>(the predecessor implementation defines document order as "ascending file name × array order within a file": the comment on `defineBlocks` in `schema.ts`, and `tools/generate-index.ts:181` "all blocks concatenated in document order (ascending file name × array order)") | A block alone has neither a file it belongs to nor an order. Unless the insertion position and membership are given by separate metadata, it cannot express where in the document it goes → order information leaks outside the canonical representation | The file is itself the unit of order. The file name expresses the order between files and the array the order within the file, self-contained. Matches the canonical representation | Order is fully preserved. But it is not a "partial" upload |
| **(b) Label uniqueness and cross-reference resolution** (invariants over the whole document. `labels.generated.ts` gives "the union of existing labels", and `ref` can point only to these. `document.generated.ts`: "uniqueness across files can only be done in this module, which sees both at the same time") | Whether the labels of the sent block collide with other files, and whether the `ref` targets exist, cannot be determined without looking at the whole document. The check boundary and the upload boundary diverge | Same as above (uniqueness across files cannot be preserved by a single file). However, the upload boundary = the boundary of the unit of order, so composing → checking the whole is straightforward | Everything is available at once, so checking is trivial. But it does not satisfy the requirement of partial updates |
| **(c) Expressing deletion, reordering, and changes in how files are split** | Deletion is possible. Reordering and splitting require separate order / membership metadata, increasing the means of expression | Expressed naturally by upsert / delete on the set of files (add = new path, delete = delete path, rename = change of order, split = 1 → 2 files). The old Web viewer also read `*.ts` in file name order, making the file the unit of order (now only in git history) | Everything can be expressed because everything is replaced every time, but it is not "partial" |
| **(d) Consistency during simultaneous viewing (never showing a half-done state)** | Reflecting per block can deliver a broken document in which label collisions or unresolved references temporarily exist | The same risk exists per file, but as described below, delivery is always limited to "snapshots that passed the whole-document check", so it can be avoided | Full replacement itself is consistent. However, the bandwidth and resend cost are large, contrary to the intent of multiple viewers and partial updates |

## 2. Conclusion and grounds

**The unit of upload is the block sequence of one source file (B)**, and **the unit of consistency and delivery is
a snapshot of the whole document (C)**. A single block (A) is not adopted.

Grounds:

1. **Order is self-contained (axis a)**. Document order is determined by "ascending file name × array order"
   (`generate-index.ts:181`, the comment on `defineBlocks` in `schema.ts`). The file is itself the unit of order, so
   a per-file upload can express order without additional metadata. A single block has neither a file it belongs to nor
   an order, so insertion position metadata would have to be attached externally, increasing the options
   (contrary to entropy minimization in `docs/programming-philosophy.md`).
2. **At any granularity, invariants can only be preserved over the whole document (axis b)**. Uniqueness of labels and ids and reference resolution are
   properties that span files, and `document.generated.ts` states explicitly that they "can only be judged in a module
   that sees both at the same time". Therefore committing is always a whole-document transaction. Given that,
   aligning the upload boundary with the unit of order (the file) is the most straightforward, and compose → check the whole → commit
   becomes a straight line.
3. **Deletion, reordering, and splitting can be expressed in a simple algebra (axis c)**. All operations can be expressed with
   only upsert / delete on the set of files, which is also continuous with the file loading and order model of the old Web viewer.

## 3. Position in DDD terms

### Entity / value object / aggregate boundary

- **`SourceFile` (one source file) is an entity**. Its identity key is the path. Even if its contents `ConvertedBlock[]`
  are replaced, it remains "the same file" (it has identity and a lifecycle).
- **`Document` (the whole document) is the aggregate root**. The aggregate boundary is
  **the whole document = all `SourceFile`s + all `Note`s**. Individual `ConvertedBlock`s / `Note`s are
  internal components of the aggregate and are not units referenced or updated on their own from outside the aggregate.
- A single file must not be made an aggregate. The invariants below span files, so shrinking the aggregate boundary to
  a file would make it impossible to close the invariants within the aggregate.

### Invariants

Conditions that must hold for the whole document (the aggregate). Each corresponds to a primary source:

1. **Global uniqueness of labels** (`document.generated.ts`: "asserts uniqueness across files").
2. **Global uniqueness of block ids / note ids** (same as above).
3. **Resolvability of cross-references**: every `ref.target` and `note.targets` resolves to an existing label
   (`labels.generated.ts` is the union of existing labels, and `ref` cannot point to anything else.
   Note resolution was at the time `buildLabelIndex`/`placeNotes` in
   `realtime-web-preview/domain-model/src/block.ts`: unresolved notes are not discarded but made visible as `orphans`.
   This resolution was later absorbed into the system, and now
   `resolveTolerantly` in `domain-model/resolved/resolve.ts` returns them as `orphanNotes`).
4. **The total order of document order is uniquely determined** (ascending file name × array order).

### Transaction boundary

**Transaction boundary = aggregate = whole document**. Uploading one file is one command on the aggregate.
Processing is "(1) compose the uploaded file into the existing set of files → (2) check invariants
1–4 on the whole composed document → (3) if they pass, commit atomically as a new revision; (4) if they fail, reject the whole upload and
do not partially apply it". By (4), a half-done document with remaining label collisions or unresolved references is never committed or delivered
(guaranteeing axis d).

### Repository or gateway

The criterion in `docs/architecture-backend.md` is **"whether it is CRUD (+pub/sub) of an entity owned by the domain itself
(→ repository) or access to some other external domain (→ gateway)"**, and the same file
states explicitly that **"repository vs. gateway must not be decided by whether there is persistence" and "even an in-memory read model
is a repository if it does CRUD/pub-sub on the domain's own entities"**.

- What holds the uploaded structured text **creates/updates/deletes the `Document`/`SourceFile` entities
  owned by this domain, and pub/subs the changes to deliver them to viewers**.
  This is exactly "CRUD + pub/sub of the domain's own entities" → **repository**.
- Even if the backing store is in-memory, the classification as a repository does not change (the decision does not depend on persistence).
  The choice of persistence target (in-memory / Cloud SQL / Redis, etc.) is a separate question of the storage settings in `codegen/config/storage.ts`
  (`docs/architecture-overview.md` §storage settings), and does not move the repository/gateway decision.

> **The decisive difference from the old Web viewer (`realtime-web-preview/` at the time of writing, now retired)**:
> that viewer only **read** the input source (read-only `.ts` files on the FS),
> so it had no owned entities and handled them with the **gateways**
> `BlockSourceGateway`/`SourceWatcherGateway` (its `docs/architecture.md` §5: "since it has no owned entities and
> does not persist, there is no repository, and external dependencies are gateways only"). This project
> **accepts, holds, and pub/subs uploads**, so the structured text is not an external source but
> an entity owned by the domain itself, and **repository** is correct.

## 4. Real-time delivery

### Can the current approach be generalized?

The approach of the old Web viewer was **fs.watch → SSE `reload` → refetch the whole document**:

- `backend/src/preview/adapter/gateways/fs-source-watcher-gateway.ts` watches a local
  dir with `fs.watch`, `entrypoint/handlers/events-handler.ts` pushes `event: reload` on change, and
  `frontend/.../fetch/use-document.ts`, on receiving `reload`, calls `invalidateQueries` → **refetches the whole document**
  with `GET /api/document`.

Under the conditions of cloud hosting, multiple viewers, and partial uploads, we separate **the parts that change** from
**the parts that can be generalized as is**.

- **The part that changes (the origin of change detection)**: the origin of a change is not a local FS edit but
  **a call to the upload API**. Therefore `fs.watch` (which assumes a single local machine) becomes unnecessary, and
  publishing changes is replaced by **the repository pub/subbing change events of its own entities when an upload is committed
  (the transaction commit of §3)** (pub/sub is included in the responsibilities of a repository:
  `docs/architecture-backend.md`).
- **The part that can be generalized as is (the delivery style)**: the style "send an invalidation notice over SSE, and viewers refetch the latest
  whole document" can be generalized. It avoids bringing diff computation, ordering, and resending of missed updates
  into the client, minimizing entropy (`docs/programming-philosophy.md`).
- **Scaling to multiple viewers**: SSE subscribers live in the memory of the delivery instance.
  The requirement (README L22–23) is "multiple people **view** at the same time" = multiple readers, and the writer is the person updating the paper,
  so it **can be satisfied by a single delivery instance (= single writer, in-memory repository)**. Avoiding premature splitting
  (`docs/programming-philosophy.md`), delivery from a single instance is the initial default.
  When a requirement to scale delivery instances horizontally arises, the only change is **extending pub/sub to
  a shared infrastructure outside the process** (closed within replacing the repository's pub/sub implementation = the adapter).

### The payload of delivery events (diff or invalidation notice)

**Only an invalidation notice is sent; diffs are not sent.** The payload carries only the new revision
(carrying diffs would require resynchronization logic that depends on client state, making convergence hard to guarantee).

```typescript
// domain-model/api-contract/*.ts — SSE event (invalidation notice)
export const DOCUMENT_CHANGED_EVENT = 'document-changed' as const

/** Pushed on every source change. Does not include a diff; notifies only the revision after the change. */
export type DocumentChangedEvent = {
  /** The document revision after the change. Viewers compare it with their own revision and refetch the whole document if theirs is older. */
  revision: DocumentRevision
}
```

## 5. Convergence guarantee and revisions

"Everyone's screen updates in real time while viewing" = guarantee that viewers who joined later and existing viewers
**converge to the same state**.

- What each viewer sees is always "**a snapshot of the whole document at some revision**". A new participant
  obtains the latest revision with `GET /api/document`, and existing viewers refetch on receiving `document-changed`.
  Both converge to "the whole document at the latest revision".
- **A revision is required**. Grounds:
  1. Even if another upload happens between the notice and the refetch, putting the revision in both the `GET` response and the SSE notice
     and following "refetch if my revision < the notified revision" allows **monotonic convergence to the latest**
     (without revisions, a viewer cannot determine which state it is looking at).
  2. There is **one revision for the whole document (the aggregate)**. Not per file; it increases monotonically on each transaction commit
     of the aggregate (§3). Aggregate boundary = transaction boundary = the unit to which revisions are assigned.
- The GET response follows `documentResponseSchema` in `realtime-web-preview/domain-model/src/api-contract.ts` at the time
  (`blocks` / `notes` / `generatedAt` / `sourceLabel`), and adds `revision` to it.
  The contract dedicated to the old viewer was retired together with the app. The contract of the live site is in
  `domain-model/api-contract/live-site.ts`.

```typescript
/** A unique revision identifier that increases monotonically on each commit of the whole document (the aggregate). */
export type DocumentRevision = string

/** Successful response of GET /api/document (adds revision to the DocumentResponseBody of realtime-web-preview at the time). */
export type DocumentResponseBody = {
  blocks: ConvertedBlock[]
  notes: Note[]        // notes for reference (not the document body)
  revision: DocumentRevision
  generatedAt: string
  sourceLabel: string
}
```

## 6. Types (equivalent to api-contract)

Error codes are enumerated exhaustively per operation following `docs/error-handling-strategy.md`
(`internal_error` exists in every operation, but "if it is actually returned, the contract has a design gap", so
the explicit codes below close the gaps). All invariant violations of §3 are mapped to explicit codes.

```typescript
// domain-model/api-contract/*.ts — upload (command) contract
// PUT    /api/source-files/{path}   upsert the block sequence of one file
// DELETE /api/source-files/{path}   delete a file
// Both check "the whole composed document" before committing (no partial application).

export type ValidationIssue = { path: string; message: string }

export type UploadSourceFileError =
  | { code: 'validation_error'; issues: ValidationIssue[] }              // block shape violates the schema
  | { code: 'duplicate_label'; labels: string[] }                        // invariant 1: global label uniqueness broken
  | { code: 'duplicate_id'; ids: string[] }                              // invariant 2: global id uniqueness broken
  | { code: 'unresolved_reference'; refs: { from: string; target: string }[] } // invariant 3: ref/targets unresolved
  | { code: 'revision_conflict'; currentRevision: DocumentRevision }     // optimistic lock mismatch (§7)
  | { code: 'internal_error' }                                           // indicator of a design gap

export type DeleteSourceFileError =
  | { code: 'source_not_found' }                                         // the target path does not exist
  | { code: 'unresolved_reference'; refs: { from: string; target: string }[] } // deletion breaks references from other files
  | { code: 'revision_conflict'; currentRevision: DocumentRevision }
  | { code: 'internal_error' }

/** Successful upload response: the committed new revision (used by the viewing side to judge convergence). */
export type UploadSourceFileResult = { revision: DocumentRevision }
```

### State transitions (upload → commit → delivery → convergence)

```mermaid
sequenceDiagram
  participant W as Updater (writer)
  participant H as entrypoint (handler)
  participant U as usecase
  participant R as DocumentRepository
  participant S as SSE (document-changed)
  participant V as Viewer (existing / new)

  W->>H: PUT /api/source-files/{path} (ConvertedBlock[])
  H->>U: uploadSourceFile(path, blocks)
  U->>R: compose into the existing set of files and build the whole document
  U->>U: check invariants 1–4 on the whole
  alt check fails (label collision / unresolved reference / duplicate id)
    U-->>H: Result.error (UploadSourceFileError)
    H-->>W: 4xx (no partial application)
  else check passes
    U->>R: commit atomically as a new revision
    R-->>U: revision (monotonically increasing)
    U-->>H: Result.ok({ revision })
    H-->>W: 200 { revision }
    R->>S: publish the change (pub/sub)
    S-->>V: event: document-changed { revision }
    V->>H: GET /api/document (if own revision < notified)
    H-->>V: snapshot of the whole document at the latest revision
  end
```

### Structure of the aggregate

```mermaid
graph TD
  Doc["Document (aggregate root / holds the revision)"]
  SF["SourceFile (entity, identity = path)"]
  Blk["ConvertedBlock (component, id / labels)"]
  Note["Note (component, targets)"]
  Doc -->|"* ordered by ascending file name"| SF
  SF -->|"* array order = document order within the file"| Blk
  Doc -->|"*"| Note
  Note -.->|"targets: resolved by label (buildLabelIndex)"| Blk
```

## 7. A point requiring the maintainer's decision (1 item)

The only point that is not uniquely determined by the primary sources and requires a value judgment is **whether to make conflict resolution of concurrent updates
by multiple writers mandatory from the start**.

- The requirement in README L22–23 is "multiple people **view** at the same time / the paper is updated in real time", and
  a requirement for multiple writers (people updating the paper) to write simultaneously is not stated. Therefore, under **the single-writer assumption**,
  convergence (§5) can be satisfied.
- On the other hand, the types in §6 **already include** `revision_conflict` (optimistic locking that detects lost updates by conditioning `PUT`/`DELETE` on
  "the revision at the time of reading", equivalent to HTTP `If-Match`).

**Recommendation: provide `revision_conflict` in the types, and make the initial implementation assume a single writer**
(do not go as far as building conflict merging for concurrent writes). The grounds are avoiding premature elaboration
(`docs/programming-philosophy.md`), and that even if concurrent writes become a requirement later, only enabling the revision comparison
is needed, without breaking the type contract. The only thing to confirm with the maintainer is whether simultaneous writes by multiple people are included in the requirements of M6.
