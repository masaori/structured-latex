/**
 * A **pure function** that maps a revision snapshot to a resolved document.
 *
 * This is the one place that stops "the repetition of F9 (label resolution written per output format)".
 * It is also the only place that can judge the invariants over the whole document (I1 uniqueness, I2 reference resolution, I3 non-emptiness);
 * they cannot be judged from one block or one segment (= the reason the aggregate boundary is one document).
 *
 * **The only implementation of resolution is `resolveTolerantly` in this file.**
 * There are two entry points for different kinds of output, but both go through the same implementation:
 *
 * | Entry point | Returns | Used by |
 * | --- | --- | --- |
 * | `resolve` | `Result<ResolvedDocument, ResolveError>` (returns no resolved document if broken) | Generating publications (must not output LaTeX/PDF containing unresolved references) |
 * | `resolveTolerantly` | Resolved document + list of diagnostics (returns the document even if broken) | Writing-support tools (keep drawing broken spots on screen) |
 *
 * The latter used to be missing, so the writing-support side had reimplemented label resolution and
 * note placement independently (the repetition of F9 survived in another form). That has been absorbed here.
 *
 * Does not throw. Errors are returned as a Result (docs/error-handling-strategy.md §1).
 */

import { err, ok, type Result } from '../result.ts'
import { standingOf } from '../structured-text/block.ts'
import type { Block, HeadingLevel, Note, Origin, TitleContent } from '../structured-text/block.ts'
import type { Node } from '../structured-text/node.ts'
import type { NumberingPolicy } from './numbering.ts'
import type {
  Audience,
  BlockNumber,
  OutlineEntry,
  ResolvedBlock,
  ResolvedDocument,
  ResolvedNode,
  ResolvedNote,
  RevisionNumber,
} from './resolved-document.ts'

/** The key in document order. Corresponds to the file name in the predecessor implementation (worded so as not to depend on a file system). */
export type SegmentKey = string

export type SegmentSnapshot<L extends string = string, M = unknown> = {
  key: SegmentKey
  blocks: readonly Block<L, M>[]
  notes?: readonly Note<L>[]
}

export type RevisionSnapshot<L extends string = string, M = unknown> = {
  documentId: string
  revision: RevisionNumber
  segments: readonly SegmentSnapshot<L, M>[]
}

export type ResolveOptions = {
  numbering: NumberingPolicy
  audience: Audience
  /**
   * Anchor prefix. Empty by default.
   *
   * The book format is treated as a composition of "main document + commentary document" (settled in open question A-3).
   * Block ids are **unique only within a document**, so composing two documents can make anchors collide.
   * The composing side prevents collisions by giving each document a different prefix.
   */
  anchorPrefix?: string
}

export type ResolveError =
  | { code: 'duplicate_segment_key'; keys: readonly string[] }
  | { code: 'empty_document' }
  | { code: 'duplicate_block_id'; blockIds: readonly string[] }
  | { code: 'duplicate_label'; labels: readonly string[] }
  | { code: 'duplicate_note_id'; noteIds: readonly string[] }
  | { code: 'unresolved_reference'; references: readonly { fromBlockId: string; target: string }[] }
  | { code: 'orphan_note'; noteIds: readonly string[] }

/**
 * A defect found during resolution, one per entry.
 *
 * Whereas `ResolveError` states "the reason the document must not be output" as one aggregated entry,
 * this is **material to show on screen instead of discarding**, so each is held independently.
 * `code` uses the same vocabulary as `ResolveError`, so the two can be matched against each other.
 */
export type ResolveDiagnostic =
  | { code: 'duplicate_segment_key'; key: SegmentKey }
  | { code: 'empty_document' }
  | { code: 'duplicate_block_id'; blockId: string }
  | { code: 'duplicate_label'; label: string }
  | { code: 'duplicate_note_id'; noteId: string }
  | { code: 'unresolved_reference'; fromBlockId: string; target: string }
  | { code: 'orphan_note'; noteId: string; targets: readonly string[] }

/** The result of tolerant resolution. **Always returns the document, even if broken**. */
export type Resolution = {
  document: ResolvedDocument
  /**
   * Notes whose targets did not resolve to the label of any block.
   * They do not appear in `document.notesByBlockId` (since their place cannot be determined), but
   * silently discarding them would go unnoticed, so they are collected here for the caller to display.
   */
  orphanNotes: readonly ResolvedNote[]
  diagnostics: readonly ResolveDiagnostic[]
}

const titleOf = (title: TitleContent | null | undefined): TitleContent | null => title ?? null

const originOf = (origin: Origin | undefined): Origin | null => origin ?? null

/** Ascending key order of segments is document order (a generalization of "ascending file name order" in F1). */
const byKey = (a: SegmentSnapshot, b: SegmentSnapshot): number =>
  a.key < b.key ? -1 : a.key > b.key ? 1 : 0

const duplicatesOf = (values: readonly string[]): string[] => {
  const seen = new Set<string>()
  const duplicated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) duplicated.add(value)
    seen.add(value)
  }
  return [...duplicated]
}

/**
 * Maps a revision snapshot to a resolved document. **Resolution does not stop even if there are defects.**
 *
 * Defects are collected in `diagnostics`, and the document "represents them as broken" as follows:
 *   - unresolved reference ... stays as an `unresolvedRef` node (not removed from the body)
 *   - orphan note ... stays in `orphanNotes` (only its placement is undetermined; its content is resolved)
 *   - duplicate id / label ... resolved with the last one winning, and the duplication is recorded in diagnostics
 *   - empty document ... returns a document with 0 blocks
 */
export const resolveTolerantly = <L extends string, M>(
  revision: RevisionSnapshot<L, M>,
  options: ResolveOptions,
): Resolution => {
  const anchorPrefix = options.anchorPrefix ?? ''
  const anchorOf = (id: string): string => `${anchorPrefix}${id}`
  const diagnostics: ResolveDiagnostic[] = []

  for (const key of duplicatesOf(revision.segments.map((segment) => segment.key))) {
    diagnostics.push({ code: 'duplicate_segment_key', key })
  }

  const ordered = [...revision.segments].sort(byKey)
  const blocks: Block<L, M>[] = []
  const notes: Note<L>[] = []
  for (const segment of ordered) {
    blocks.push(...segment.blocks)
    // Notes are **subject to validation** regardless of audience (id uniqueness and resolvability of targets are
    // conditions that should hold whether or not they appear in the publication; orphan notes are not tolerated silently).
    // What is dropped for publication targets is only **placement** (I5).
    notes.push(...(segment.notes ?? []))
  }

  if (blocks.length === 0) diagnostics.push({ code: 'empty_document' })

  for (const blockId of duplicatesOf(blocks.map((block) => block.id))) {
    diagnostics.push({ code: 'duplicate_block_id', blockId })
  }

  for (const label of duplicatesOf(blocks.flatMap((block) => [...block.labels]))) {
    diagnostics.push({ code: 'duplicate_label', label })
  }

  // Note ids do not collide with block ids either (a collision would make anchors ambiguous).
  const duplicatedNoteIds = duplicatesOf([
    ...notes.map((note) => note.id),
    ...blocks.map((block) => block.id),
  ]).filter((id) => notes.some((note) => note.id === id))
  for (const noteId of duplicatedNoteIds) {
    diagnostics.push({ code: 'duplicate_note_id', noteId })
  }

  // --- Numbering (pass 1) ----------------------------------------------------
  const { numbering } = options
  // At each depth, how many headings have appeared under the same parent. The number is start + (count - 1).
  // It is held as a count to distinguish number 0 from "not yet appeared" when the start is 0.
  const headingCounts = [0, 0, 0, 0, 0, 0]
  const headingPath = (depth: number): number[] =>
    headingCounts
      .slice(0, depth)
      // A depth whose ancestor heading has not yet appeared is 0 (the same as the existing display for documents starting at 1).
      .map((count, index) =>
        count === 0 ? 0 : numbering.headingStartNumbers[(index + 1) as HeadingLevel] + count - 1,
      )
  const runningCounters = new Map<string, number>()
  const numberByBlockId = new Map<string, BlockNumber | null>()
  const outline: OutlineEntry[] = []

  const displayOf = (path: readonly number[]): string => path.join(numbering.separator)

  for (const block of blocks) {
    if (block.kind === 'heading') {
      const level: HeadingLevel = block.level
      headingCounts[level - 1] = (headingCounts[level - 1] ?? 0) + 1
      for (let deeper = level; deeper < headingCounts.length; deeper += 1) {
        headingCounts[deeper] = 0
      }
      const number: BlockNumber | null =
        level <= numbering.numberedHeadingDepth
          ? { path: headingPath(level), display: displayOf(headingPath(level)) }
          : null
      numberByBlockId.set(block.id, number)
      outline.push({
        blockId: block.id,
        level,
        number,
        title: block.title,
        anchor: anchorOf(block.id),
      })
      continue
    }

    // In a stretch where no heading has appeared yet, no prefix is added (do not create numbers like "0.1").
    const resetAt = numbering.resetAt
    const prefix =
      resetAt === null || (headingCounts[resetAt - 1] ?? 0) === 0
        ? []
        : headingPath(resetAt)
    const counterKey = numbering.counters[block.kind]
    const runningKey = `${counterKey}|${prefix.join(',')}`
    const next = (runningCounters.get(runningKey) ?? 0) + 1
    runningCounters.set(runningKey, next)
    const path = [...prefix, next]
    numberByBlockId.set(block.id, { path, display: displayOf(path) })
  }

  // --- Reference resolution (pass 2) -----------------------------------------
  const blockByLabel = new Map<string, Block<L, M>>()
  for (const block of blocks) {
    for (const label of block.labels) blockByLabel.set(label, block)
  }

  const resolveNodes = (nodes: readonly Node<L>[], fromBlockId: string): ResolvedNode[] =>
    nodes.map((node): ResolvedNode => {
      switch (node.type) {
        case 'paragraph':
          return { type: 'paragraph', children: resolveNodes(node.children, fromBlockId) }
        case 'list':
          return {
            type: 'list',
            items: node.items.map((item) => resolveNodes(item, fromBlockId)),
          }
        case 'ref': {
          const target = blockByLabel.get(node.target)
          if (target === undefined) {
            diagnostics.push({
              code: 'unresolved_reference',
              fromBlockId,
              target: node.target,
            })
            // Keep it in the body together with the fact that it is unresolved, instead of removing it.
            // For publication targets, `resolve` then reports an error, so it never reaches the output.
            return {
              type: 'unresolvedRef',
              target: node.target,
              fromBlockId,
              overrideText: node.label ?? null,
            }
          }
          return {
            type: 'ref',
            targetBlockId: target.id,
            targetKind: target.kind,
            targetNumber: numberByBlockId.get(target.id) ?? null,
            targetTitle: target.kind === 'figure' ? null : titleOf(target.title),
            anchor: anchorOf(target.id),
            overrideText: node.label ?? null,
          }
        }
        default:
          return node
      }
    })

  const resolvedBlocks: ResolvedBlock[] = blocks.map((block): ResolvedBlock => {
    const anchor = anchorOf(block.id)
    const labels = [...block.labels]
    const origin = originOf(block.origin)
    if (block.kind === 'heading') {
      return {
        kind: 'heading',
        blockId: block.id,
        level: block.level,
        number: numberByBlockId.get(block.id) ?? null,
        title: block.title,
        anchor,
        labels,
        origin,
      }
    }
    // Everything other than headings always has a number (the numbering pass sets all of them).
    const number = numberByBlockId.get(block.id) ?? { path: [], display: '' }
    if (block.kind === 'figure') {
      return {
        kind: 'figure',
        blockId: block.id,
        number,
        content: resolveNodes(block.content, block.id),
        caption: block.caption === undefined ? null : resolveNodes(block.caption, block.id),
        anchor,
        labels,
        origin,
      }
    }
    const {
      id: _id,
      labels: _labels,
      kind,
      title,
      statement,
      proof,
      origin: _origin,
      // standing is a first-class field of the input language, not project-specific metadata.
      // If not extracted here it would slip into `meta` and could not be read by renderers in a meaningful form.
      standing: _standing,
      ...meta
    } = block
    return {
      kind,
      standing: standingOf(block),
      blockId: block.id,
      number,
      title: titleOf(title),
      statement: resolveNodes(statement, block.id),
      proof: proof === undefined ? null : resolveNodes(proof, block.id),
      anchor,
      labels,
      origin,
      meta,
    }
  })

  // --- Note placement ---------------------------------------------------------
  const notesByBlockId: Record<string, ResolvedNote[]> = {}
  const orphanNotes: ResolvedNote[] = []
  for (const note of notes) {
    const targetBlockIds = new Set<string>()
    for (const target of note.targets) {
      const block = blockByLabel.get(target)
      if (block !== undefined) targetBlockIds.add(block.id)
    }
    const resolvedNote: ResolvedNote = {
      noteId: note.id,
      title: titleOf(note.title),
      // The body is resolved even for publication targets (so as not to miss unresolved references inside notes).
      //
      // This is **one point deliberately changed from the predecessor implementation**. It used to skip the body
      // of orphan notes (notes whose targets resolve to no block) without resolving it, so unresolved references
      // in "a note that is orphaned and whose body contains an unresolved reference" were not detected.
      // Now the body is resolved whether or not the note is orphaned, so those unresolved references also appear in diagnostics.
      // As a side effect, because of the priority order of `firstErrorOf`, the error kind returned by `resolve` when
      // such a note exists changes from `orphan_note` to `unresolved_reference`.
      // The change reduces missed detections, and publication stops either way, so this is the one adopted.
      body: resolveNodes(note.body, note.id),
      anchor: anchorOf(note.id),
      targets: [...note.targets],
      origin: originOf(note.origin),
    }
    if (targetBlockIds.size === 0) {
      diagnostics.push({
        code: 'orphan_note',
        noteId: note.id,
        targets: [...note.targets],
      })
      orphanNotes.push(resolvedNote)
      continue
    }
    // For publication targets, **do not place** them (`notesByBlockId` is fixed as empty; I5).
    if (options.audience === 'publication') continue
    for (const blockId of targetBlockIds) {
      const bucket = notesByBlockId[blockId]
      if (bucket === undefined) notesByBlockId[blockId] = [resolvedNote]
      else bucket.push(resolvedNote)
    }
  }

  return {
    document: {
      documentId: revision.documentId,
      revision: revision.revision,
      blocks: resolvedBlocks,
      notesByBlockId,
      outline,
    },
    orphanNotes,
    diagnostics,
  }
}

/**
 * Folds the list of diagnostics into one reason to stop publication.
 *
 * The order of judgment is "the shape of the document is broken -> references in the content are broken",
 * and only the kind found first is returned (aggregated per kind so that defects of the same kind are fixed together).
 */
const firstErrorOf = (diagnostics: readonly ResolveDiagnostic[]): ResolveError | null => {
  const keys = diagnostics.flatMap((d) => (d.code === 'duplicate_segment_key' ? [d.key] : []))
  if (keys.length > 0) return { code: 'duplicate_segment_key', keys }

  if (diagnostics.some((d) => d.code === 'empty_document')) return { code: 'empty_document' }

  const blockIds = diagnostics.flatMap((d) => (d.code === 'duplicate_block_id' ? [d.blockId] : []))
  if (blockIds.length > 0) return { code: 'duplicate_block_id', blockIds }

  const labels = diagnostics.flatMap((d) => (d.code === 'duplicate_label' ? [d.label] : []))
  if (labels.length > 0) return { code: 'duplicate_label', labels }

  const duplicatedNoteIds = diagnostics.flatMap((d) =>
    d.code === 'duplicate_note_id' ? [d.noteId] : [],
  )
  if (duplicatedNoteIds.length > 0) return { code: 'duplicate_note_id', noteIds: duplicatedNoteIds }

  const references = diagnostics.flatMap((d) =>
    d.code === 'unresolved_reference' ? [{ fromBlockId: d.fromBlockId, target: d.target }] : [],
  )
  if (references.length > 0) return { code: 'unresolved_reference', references }

  const orphanNoteIds = diagnostics.flatMap((d) => (d.code === 'orphan_note' ? [d.noteId] : []))
  if (orphanNoteIds.length > 0) return { code: 'orphan_note', noteIds: orphanNoteIds }

  return null
}

/**
 * Strict resolution. If there is even one defect, **no resolved document is returned**.
 *
 * Generating publications (LaTeX / PDF / live site) uses this, because a broken document must not be output.
 * The side that "keeps displaying even when broken", such as the writing screen, uses `resolveTolerantly`.
 */
export const resolve = <L extends string, M>(
  revision: RevisionSnapshot<L, M>,
  options: ResolveOptions,
): Result<ResolvedDocument, ResolveError> => {
  const resolution = resolveTolerantly(revision, options)
  const error = firstErrorOf(resolution.diagnostics)
  return error === null ? ok(resolution.document) : err(error)
}
