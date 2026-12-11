/**
 * Storage configuration (docs/architecture-overview.md, "Generator configuration").
 *
 * An entity is "a concept with identity and a lifecycle" and is independent of "where it is stored".
 * Where it is stored is a backend concern, so it is declared here rather than in the SSOT.
 *
 * Convention: **list every SSOT entity explicitly, no more and no less.** Undeclared, unknown, and duplicate entries are
 * errors raised by the resolver (`resolveStorage`). Not silently accepting omissions keeps this configuration load-bearing.
 * Do not concretize backends before they are used.
 */

/** Storage destination. Project-specific. List only those actually needed. */
export type StorageBackend = 'cloud-sql' | 'object-storage' | 'in-memory' | 'projected'

export type EntityStorage = { entity: string; backend: StorageBackend }

export const storageAssignments: readonly EntityStorage[] = [
  { entity: 'User', backend: 'cloud-sql' },
  { entity: 'Account', backend: 'cloud-sql' },
  { entity: 'Operator', backend: 'cloud-sql' },
  // The authorization principal is a projection computed from other entities. No DDL / repository / handler is generated.
  { entity: 'Requester', backend: 'projected' },
  { entity: 'Document', backend: 'cloud-sql' },
  { entity: 'DocumentInvitation', backend: 'cloud-sql' },
  { entity: 'DocumentLocale', backend: 'cloud-sql' },
  { entity: 'Revision', backend: 'cloud-sql' },
  { entity: 'Translation', backend: 'cloud-sql' },
  // The block sequence is stored as a JSON column (the source of truth for its shape is the structured-text Zod schema).
  { entity: 'Segment', backend: 'cloud-sql' },
  { entity: 'Theme', backend: 'cloud-sql' },
  // The actual PDF / tex / static web artifacts.
  { entity: 'Artifact', backend: 'object-storage' },
  // Not persisted, but an entity owned by this domain, so a repository holds it.
  { entity: 'Subscription', backend: 'in-memory' },
]
