# Authorization strategy

The policy for **mechanically generating both BE and FE authorization checks from configuration (the policy)**. Instead of scattering hand-written `if`s across usecases and components, decisions are made by a single rule generated from the SSOT ([domain-model](./architecture-overview.md#2-single-source-of-truth-ssot)). This too is one application of the idea of "auto-generating as much as possible to minimize entropy" ([Programming philosophy](./programming-philosophy.md)).

- **BE**: Each usecase calls `authorize(actor, action, resource)` at its start.
- **FE**: Whether UI is shown or hidden is decided with `can(action, resource, actor)`.
- Both are **generated from the same policy**, so the server and the client do not disagree on decisions.

> The code examples here use TypeScript / Zod / Go, but the principle described (deriving authorization mechanically from the relation graph) is independent of language and technology. Even if the generation target is another language, decision code for each language can be emitted from the same policy.

## 1. Separate authentication from authorization

Confusion comes from mixing up "authentication (who)" and "authorization (what they may do)". First, separate them.

| | Authentication (authn) | Authorization (authz) |
|---|---|---|
| Question | Who is this request from? | May this person perform this operation? |
| Owner | **IdP (OIDC provider)** | **domain-model (SSOT)** |
| Output | External ID (e.g. `userId`) = who | allow / deny |

Principles:

- **Delegate authentication to the IdP.** Do not implement login, passwords, MFA, email verification, or token issuance yourself. Authentication is abstracted by a gateway (`auth-gateway` in [Backend architecture](./architecture-backend.md)) and does not depend specifically on any particular IdP. From the IdP we receive only the "external ID (who)".
- **Authorization is held 100% by the domain-model.** Do not use the IdP's role / grant features. Using them would split the SSOT of authorization between the IdP and the domain. Actor categories, state, owner, and admin are all expressed with the domain's entities / relations.

## 2. The actor model and "the subject of authorization" = projected entity

The subject of authorization (principal) is defined in the domain-model as a **projected entity** (a projection type that is not persisted; see [storage settings](./architecture-overview.md#generator-settings-storage-and-index)). The authentication middleware resolves the external ID and assembles it.

```typescript
// domain-model/entities/*.ts — the acting subject of authorization (a projected type that is not persisted)
export const Requester = entity({
  name: 'Requester',
  columns: {
    // Reference to the subject of ownership checks (owner subject). Includes anonymous
    userId: z.string().ref(User).nullable(),
    // Reference indicating that the requester is authenticated (used for the authenticated check)
    accountId: z.string().ref(Account).nullable(),
    // Reference on the operator side (used for the admin check)
    operatorId: z.string().ref(Operator).nullable(),
  },
})
```

- **Do not create the subject as an ad-hoc type (`AuthzActor`, etc.).** Define it in the SSOT as a projected entity, and generate the BE (Go struct) / FE (TS type) from it. Authorization decisions are evaluated with this type as the subject.
- Derived predicates (`isAuthenticated` / `isAdmin`) are **derived from whether the references are present**. Do not hold redundant ad-hoc bools (`accountId != null` ⇒ authenticated, `operatorId != null` ⇒ admin).
- Customer-side actors and operator-side actors are separated into **different entities** (both are authenticated by the IdP, but their roles differ). At authorization time, branch on which entity the external ID is in.

## 3. Two axes of permission: attributes (ABAC) × relationships (ReBAC)

| | ABAC (attribute-based) | ReBAC (relationship-based) = owner |
|---|---|---|
| What decides it | **The actor's role and state** (who they are) | **The relationship to the data** (whether the resource is tied to them) |
| Depends on the resource | No (applies across the board by role) | Varies per instance |
| Decision | Actor attributes (presence of references) | Follow a relation path |
| Which side it belongs to | Mainly the operator side (admin) | The user side (owner) |

Actor kinds are combined with OR (permission is granted if any is satisfied). Typical examples:

- `public` — anyone (including unauthenticated)
- `authenticated` — authenticated (has an `accountId`)
- `owner` — the resource belongs to the actor (owner subject). **Decided by an FK path in the relation graph**
- `admin` — the operator (has an `operatorId`)

Example: `read Order = owner ∨ admin` (the person themselves sees only their own orders; admin sees all of them).

## 4. Resolve owner mechanically from the relation graph (the core of this strategy)

Owner rules are derived mechanically by following, in the relation graph, **the FK path from the resource entity to the owner subject entity**. This is what "authorization depends on the structure of domain-model/entities" means in substance, and it is the reason owner checks are not written by hand.

### 4.1 FK path to the owner subject

The `.ref()` (FK) in an entity definition becomes an edge of the relation graph. All paths leading to the owner subject (`User` in the example) are enumerated, and **only a uniquely determined path is adopted as the owner path**.

```
Order.userId → User                          (owner, 1 hop)
OrderItem.orderId → Order.userId → User      (owner, 2 hops = via the parent)
Payment.orderId → Order → User               (owner, multiple hops)
Address.userId → User                        (owner, 1 hop)
```

- **self** (the entity itself is the owner subject) has path length 0. The resource's id is compared with `actor.userId`.
- **Multiple hops** follow the FKs while loading the parent entities, and compare the final FK with `actor.userId`.
- When owner is given to a child entity (`OrderItem`, etc.), ownership is automatically decided through the multi-hop path via the parent (`Order`). There is no need to write it by hand.

### 4.2 Make it an error when the path is not unique

For an entity that has **multiple** FK paths leading to the owner subject, there is no unique answer to which route should be used to decide "ownership". This is a design ambiguity that deny-by-default cannot hide, so the generator **fails with an error**.

```
// There are two routes to the owner subject (unclear which one should decide ownership)
ShipmentItem.shipmentId → Shipment → ... → User
ShipmentItem.orderItemId → OrderItem → Order → User
→ owner is ambiguous. Specify the route explicitly, or fall back to admin.
```

- 0 paths (owner is used but the owner subject cannot be reached) → error.
- 2 or more paths → error. Either the caller specifies the route explicitly, or owner is given up for that resource and it becomes admin.

> The resolver's approach is shared with the storage / index configuration: "match against the SSOT; do not fill in ambiguities or omissions with defaults, make them errors" ([Generator settings](./architecture-overview.md#generator-settings-storage-and-index)).

### 4.3 Essence of owner path resolution (pseudocode)

```typescript
// Enumerate all referTo (FK) paths from the resource entity to the owner subject
function findOwnerPaths(ssot, entity, visited): Step[][] {
  if (entity === OWNER_SUBJECT) return [[]]           // self / terminal
  const paths = []
  for (const fk of ssot.getRelation(entity).referTos) { // Edges created by .ref()
    if (visited.has(fk.entityName)) continue            // Avoid cycles
    for (const sub of findOwnerPaths(ssot, fk.entityName, visited.add(entity))) {
      paths.push([{ from: entity, fk: fk.propertyName, to: fk.entityName }, ...sub])
    }
  }
  return paths
}

function resolveOwnerPath(ssot, entity): Step[] {
  if (entity === OWNER_SUBJECT) return []
  const paths = findOwnerPaths(ssot, entity, new Set())
  if (paths.length === 0) throw new Error(`${entity}: uses owner but has no FK path to the owner subject`)
  if (paths.length > 1)  throw new Error(`${entity}: the FK path to the owner subject is not unique (ambiguous)`)
  return paths[0]
}
```

## 5. Declaring the policy (API access contract = placed in the SSOT)

A policy, "who may do what to a resource", is **an API contract**, so its home is on the SSOT side (`domain-model/api-contract/`). This contrasts with storage / index, which are placed in the generator configuration as backend concerns ([distinction of placement](#7-where-declarations-live-policy-storage-and-index)).

```typescript
// domain-model/api-contract/policies.ts
export type PolicyActor = 'public' | 'authenticated' | 'owner' | 'admin'

export type ResourcePolicy = {
  entity: string
  read?: PolicyActor[]
  create?: PolicyActor[]
  update?: PolicyActor[]
  delete?: PolicyActor[]
}

export const policies: ResourcePolicy[] = [
  { entity: 'User',    read: ['owner', 'admin'], create: ['public'],  update: ['owner', 'admin'] },
  { entity: 'Account', read: ['owner', 'admin'], create: ['authenticated'] },
  { entity: 'Order',   read: ['owner', 'admin'], create: ['owner'] },   // update/delete omitted ⇒ admin only
  { entity: 'OrderItem', read: ['owner', 'admin'] },                     // owner is resolved via Order
  { entity: 'Address', read: ['owner'], create: ['owner'], update: ['owner'], delete: ['owner'] },
  { entity: 'Product', read: ['public'] },                               // create/update/delete ⇒ admin only
  // ...declare every resource entity explicitly (rules below)
]
```

Declaration rules:

- **An omitted action is deny-by-default** (`['admin']` = operator only). Operations that are not stated are not opened implicitly.
- **The policy of every resource entity must be stated explicitly.** The resolver verifies that every entity in the SSOT (excluding projected ones) is declared exactly once, and makes unregistered, unknown, duplicate, and double declarations all errors. This is to detect "forgetting to write it"; even with deny-by-default, omission is not allowed.
- **A projected entity is not a resource**, so it has no policy (having one is an error). This is because no DDL/handler is generated for it and it does not become an API resource.

## 6. Generated artifacts: BE and FE from the same policy

From the same `policies`, the BE `authorize` (the actual authority) and the FE `can` (display decision) are generated. Decisions do not disagree.

- **BE `Authorize<Action><Entity>(actor, resource) (bool, error)`** — called at the start of a usecase. For owner, it **follows the FK path resolved in 4 through the repository** (loading parents for multiple hops) and compares with `actor.userId`. Attribute-based checks are decided by the presence of references.
- **FE `can<Action><Entity>(actor, ownerId?) bool`** — used to show/hide UI. The FE cannot follow relations, so for owner checks the contract is that **the caller passes the resource owner's id (`ownerId`)** (for 1 hop, `resource.userId`; for self, `resource.id`; for multiple hops, the id held by the parent context being displayed).
- **The final authorization is always performed by the BE.** The FE `can` is an early check for a better experience and is not authoritative.

> Owner for `create` means "create it as one's own", so there is no resource instance. Permission is granted on the basis that the actor has an owner subject (`userId != null`).

## 7. Where declarations live (policy, storage, and index)

Authorization, storage, and indexes all have the same shape, "declare accompanying information for an entity, match it against the SSOT, and generate", but **their homes differ**. The home is determined by whose concern it is.

| Declaration | Home | Reason |
|---|---|---|
| policy (who may do what) | `domain-model/api-contract/` | **An API contract.** An agreement with the client, and part of the SSOT |
| aggregate ([what to include in responses](./api-contract-aggregates.md)) | `domain-model/api-contract/` | **An API contract** (the shape of responses). Like policy, part of the SSOT |
| storage (where to store) | `codegen/config/` | **A backend concern.** Not given to the framework-independent SSOT |
| index (DB-specific indexes / constraints) | `codegen/config/` | **DB-specific.** Cannot be expressed in the SSOT |

Every resolver shares the same validation policy: "Only explicit declarations are authoritative, and nothing is filled in with defaults. Match against the SSOT, and make unknown, duplicate, missing, and ambiguous all errors."

## 8. Future-proofing: the owner scope widens naturally along the relation path

If owner is decided by a relation path, the authorization logic does not need to be rewritten as the model grows. An example of extending from individual to organization:

```
Now:     Account → User (individual)   → own Orders
Future:  Account → User (organization) → all of the organization's Orders (colleagues' orders are visible too)
```

The owner scope **widens naturally by extending the path**. This is the greatest advantage of "generating authorization from the relation graph", and the reason to build on relations from the start.

## 9. Summary of the design essence

1. **Separate authn from authz**, and put authz 100% in the domain-model (do not use the IdP's roles).
2. Define the subject of authorization in the SSOT as a **projected entity** (`Requester`), and do not create ad-hoc types.
3. Permission has two axes, **ABAC (attributes) × ReBAC (owner = relation path)**. Actors are combined with OR.
4. **Owner is resolved mechanically from the relation graph formed by the entities' FKs (`.ref()`).** Multiple hops are allowed. **If it is not uniquely determined, it is an error** (ambiguity is not silently filled in).
5. The policy is **declared in the SSOT as an API contract**. An omitted action is deny-by-default, and every resource entity must be stated explicitly.
6. **Generate the BE `authorize` (authority) and the FE `can` (display) from the same policy**, eliminating disagreement between decisions.
