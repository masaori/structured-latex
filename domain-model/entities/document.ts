/**
 * Entities of Context `document` (docs/domain-model.md §5.1, §5.7).
 *
 * Whether something becomes an ER entity is decided by "should a CRUD endpoint be generated for this concept?".
 * Therefore **Block / Node / Note are not entities**. There is no API that updates a single block
 * (the unit of update is the segment), and a Node has no identity. These are **values** held by a Segment,
 * and `domain-model/structured-text/` is the source of truth for their types and runtime schemas.
 */

import { entity } from '@masaori/zod-to-entity-definitions'
import { z } from 'zod'

import { User } from './actors.ts'

/**
 * Document visibility (corresponds to settling open question C-2).
 * `public` can be read by anyone. `invited` can be read only by the owner and invited viewers.
 */
export const DOCUMENT_VISIBILITIES = ['public', 'invited'] as const

/**
 * Aggregate root. The scope of label uniqueness, reference resolution, and locale correspondence.
 *
 * The title differs per locale, so it is not placed here. `DocumentLocale` holds it.
 */
export const Document = entity({
  name: 'Document',
  description: 'One paper or book. The unit of the source locale and translation correspondence, and the scope of invariants I1-I3',
  columns: {
    id: z.string().pk(),
    ownerUserId: z.string().ref(User),
    /** The source locale, the source of truth for the structure. Localization validation is responsible for the validity of the value and the correspondences. */
    sourceLocale: z.string(),
    /** Visibility. Follows from settling open question C-2 (public / restricted can be chosen per document). */
    visibility: z.enum(DOCUMENT_VISIBILITIES),
  },
})

/**
 * One locale of a document.
 *
 * The title is a translated surface, so it is separated from the document's identity. `translatedFromLocale`
 * is a value that states the translated-from locale (the source text or another translation); the actual
 * correspondence between revisions is held by `Translation`.
 */
export const DocumentLocale = entity({
  name: 'DocumentLocale',
  description: 'The per-locale surface of a document. Holds the title, the published revision number, and the translated-from locale',
  columns: {
    id: z.string().pk(),
    documentId: z.string().ref(Document),
    locale: z.string(),
    /** null for the source locale. For a translation, the translated-from locale. */
    translatedFromLocale: z.string().nullable(),
    title: z.string(),
    /** The revision number currently published in this locale. null if unpublished. */
    publishedRevisionNumber: z.number().int().nullable(),
  },
})

/**
 * A viewer invited to a restricted document (open question C-2).
 *
 * This entity has two FK paths to the owner subject (User)
 * (`documentId → Document.ownerUserId → User` and `inviteeUserId → User`).
 * Per the authorization strategy §4.2, the generator reports an error for the owner of an entity whose path is not unique.
 * Therefore **the policy side states the path explicitly** (docs/domain-model.md §12).
 */
export const DocumentInvitation = entity({
  name: 'DocumentInvitation',
  description: 'A viewer invited to a restricted document',
  columns: {
    id: z.string().pk(),
    documentId: z.string().ref(Document),
    inviteeUserId: z.string().ref(User),
  },
})

/**
 * Revision. A committed snapshot of one locale at a point in time.
 * Immutable once committed. Numbers start at 1 and increase monotonically (not a string, because convergence is judged by order comparison).
 */
export const Revision = entity({
  name: 'Revision',
  description: 'A committed snapshot of a document locale. Satisfies invariants I1-I3 and matches the structure of the source text',
  columns: {
    id: z.string().pk(),
    documentLocaleId: z.string().ref(DocumentLocale),
    number: z.number().int(),
    publishedAt: z.date(),
  },
})

/**
 * The correspondence between a source revision and a translated revision.
 *
 * That source/translated belong to the same Document, that source eventually reaches the source locale,
 * and that the structures match are compound-reference / graph conditions, so localization validation checks them.
 */
export const Translation = entity({
  name: 'Translation',
  description: 'A revision correspondence from the source text or a translation to a translation. Structural match is verified at upload',
  columns: {
    id: z.string().pk(),
    sourceRevisionId: z.string().ref(Revision),
    translatedRevisionId: z.string().ref(Revision),
  },
})

/**
 * Segment. **The unit of partial upload**; `key` is the key in document order.
 *
 * The block list and note list are values held here, but **as ER columns they are JSON strings**.
 * Reason: blocks are a recursive structure (nodes contain nodes), which ER property types
 * (primitive / struct / reference) cannot express. Measured as well:
 * `z.array(z.unknown())` / `z.record(z.unknown())` yields "Unsupported schema type".
 * The source of truth for the shape is the types and Zod schemas in `domain-model/structured-text/`,
 * verified at the boundary (when accepting an upload) by `createRuntimeSchema`.
 */
export const Segment = entity({
  name: 'Segment',
  description: 'The unit of upload. key is the key in document order. The content is structured text JSON',
  columns: {
    id: z.string().pk(),
    revisionId: z.string().ref(Revision),
    key: z.string(),
    /** Content hash. Used by the manifest to "refetch only the segments that changed". */
    contentHash: z.string(),
    /** JSON of the block list. The source of truth for its shape is the structured-text Zod schema. */
    blocksJson: z.string(),
    /** JSON of the note list. Not read by publication targets (I5). */
    notesJson: z.string(),
  },
})
