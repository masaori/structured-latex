/**
 * Entities around the subjects of authorization (docs/authorization-strategy.md §1, §2).
 *
 * Authentication is delegated to the IdP; domain-model holds only references that point to "someone".
 * Customer-side actors (User / Account) and operator-side actors (Operator) are separate entities.
 */

import { entity } from '@masaori/zod-to-entity-definitions'
import { z } from 'zod'

/** The subject of ownership checks (owner subject). Owns documents and themes. */
export const User = entity({
  name: 'User',
  description: 'An author or integrator. The owner of documents and themes',
  columns: {
    id: z.string().pk(),
    displayName: z.string(),
  },
})

/** The entity representing being authenticated. Receives the IdP's external ID. */
export const Account = entity({
  name: 'Account',
  description: 'A user account authenticated by the IdP. externalId is the identifier on the IdP side',
  columns: {
    id: z.string().pk(),
    userId: z.string().ref(User),
    externalId: z.string().unique(),
  },
})

/** The operator-side actor. Used for admin checks. */
export const Operator = entity({
  name: 'Operator',
  description: 'The operator. The subject of admin checks',
  columns: {
    id: z.string().pk(),
    externalId: z.string().unique(),
  },
})

/**
 * The acting subject of authorization. **A projected entity that is not persisted** (storage: projected).
 * The authentication middleware resolves the external ID and assembles it.
 * Derived predicates are derived from the presence of references (`accountId != null` => authenticated, etc.).
 */
export const Requester = entity({
  name: 'Requester',
  description: 'The acting subject of authorization (projected; not persisted)',
  columns: {
    userId: z.string().ref(User).nullable(),
    accountId: z.string().ref(Account).nullable(),
    operatorId: z.string().ref(Operator).nullable(),
  },
})
