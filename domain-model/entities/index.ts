/**
 * The list of SSOT entities. What is listed here is the whole of the ER model (the framework-agnostic
 * Entity Definition), and codegen takes only this as its input.
 *
 * **What is not made an entity** (the criterion is "should a CRUD endpoint be generated for it?"):
 *   - Block / Node / Note ... values held by a Segment. There is no CRUD API for a single block
 *   - ResolvedDocument / LabelIndex ... projections derived from a revision and a numbering policy. Not persisted
 */

export { Account, Operator, Requester, User } from './actors.ts'
export {
  DOCUMENT_VISIBILITIES,
  Document,
  DocumentInvitation,
  DocumentLocale,
  Revision,
  Segment,
  Translation,
} from './document.ts'
export { Artifact, RENDER_TARGETS, Subscription, Theme } from './output.ts'

import { Account, Operator, Requester, User } from './actors.ts'
import { Document, DocumentInvitation, DocumentLocale, Revision, Segment, Translation } from './document.ts'
import { Artifact, Subscription, Theme } from './output.ts'

/** The generator's input. **Lists all entities, no more and no fewer** (an omission becomes an error in storage resolution). */
export const allEntities = [
  User,
  Account,
  Operator,
  Requester,
  Document,
  DocumentInvitation,
  DocumentLocale,
  Revision,
  Segment,
  Translation,
  Theme,
  Artifact,
  Subscription,
]
