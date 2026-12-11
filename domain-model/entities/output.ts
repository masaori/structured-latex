/**
 * Output-side entities (themes, artifacts) and delivery-side entities (subscriptions).
 *
 * A theme **takes effect only downstream of the resolved document**. The contents of a theme (preamble,
 * heading words, numbering policy, component replacement) are held not as ER columns but as a declaration
 * JSON. The type of the contents is defined in M4 in `domain-model/theme/` (open question B-2: replacement
 * is allowed only within a closed union of roles).
 */

import { entity } from '@masaori/zod-to-entity-definitions'
import { z } from 'zod'

import { User } from './actors.ts'
import { Document, Revision } from './document.ts'

/** Render targets. Only this system can add more (consumers cannot). */
export const RENDER_TARGETS = ['latex', 'pdf', 'web', 'book'] as const

export const Theme = entity({
  name: 'Theme',
  description: 'A declaration of presentation. Owned by an integrator; takes effect only downstream of the resolved document',
  columns: {
    id: z.string().pk(),
    ownerUserId: z.string().ref(User),
    name: z.string(),
    target: z.enum(RENDER_TARGETS),
    /** The declaration JSON. The source of truth for its shape is the theme type defined in M4. */
    declarationJson: z.string(),
  },
})

export const Artifact = entity({
  name: 'Artifact',
  description: 'Output generated from a given revision, target, and theme',
  columns: {
    id: z.string().pk(),
    revisionId: z.string().ref(Revision),
    themeId: z.string().ref(Theme),
    target: z.enum(RENDER_TARGETS),
    /** Where the content is stored (the object storage key). */
    location: z.string(),
  },
})

/**
 * Subscription. One connection of a client viewing the live site (Context `live-site`).
 * Not persisted (storage: in-memory), but since it is an entity owned by this domain, a repository holds it.
 */
export const Subscription = entity({
  name: 'Subscription',
  description: 'One viewing connection to the live site. Receives notifications of published revisions',
  columns: {
    id: z.string().pk(),
    documentId: z.string().ref(Document),
    /** The revision number the viewer has already fetched. If a notified revision is newer, it fetches again. */
    knownRevisionNumber: z.number().int().nullable(),
    connectedAt: z.date(),
  },
})
