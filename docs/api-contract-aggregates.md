# API aggregate definition

The policy for **declaring the shape of API responses (which related entities are included into one response) and generating the BE eager-load and the FE response types from the same definition**. This too is one application of the idea of "generating artifacts from the SSOT to minimize entropy" ([Programming philosophy](./programming-philosophy.md)).

- Inclusion such as "fetching an `Order` brings along its `User` and `OrderItem`s" is **part of the API contract itself**, so its home is the SSOT (`domain-model/api-contract/`) (treated the same as the [authorization policy](./authorization-strategy.md)).
- This declaration **governs the generation of both BE (repository eager-load) and FE (response types)**. Because both come from the same definition, the inclusion scope and the types do not drift apart. N+1 and over-fetching are both closed off at the design stage.

> The code examples use TypeScript, but the principle (declare the shape of responses on the relation graph and generate both sides) is independent of language and technology. Even if the generation target is another language, the response types for each language can be emitted from the same aggregate definition.

## 1. Aggregates declare inclusion for "index" and "detail"

For each entity, the aggregate definition declares the relations to include **separately** for list retrieval (`GET /<entities>`) and detail retrieval (`GET /<entities>/{id}`). Light for the list and deep for the detail is typical.

```typescript
// domain-model/api-contract/aggregates.ts
export type ChildInclude  = { child: string;  via?: string; as?: string; include?: Include[] }
export type ParentInclude = { parent: string; via?: string; as?: string; include?: Include[] }
export type Include = ChildInclude | ParentInclude

export type AggregateConfig = {
  entity: string
  index?: Include[]   // Relations included in GET /<entities> (list). If omitted, root only
  detail?: Include[]  // Relations included in GET /<entities>/{id} (detail). If omitted, root only
}
```

- **`child`** — `referredBy` (another entity references this entity with `.ref()`). One-to-many (one-to-one if the other side's FK is `unique`).
- **`parent`** — `referTo` (this entity references another entity with `.ref()`). Embeds the referenced entity as a single object.
- **`include`** — can be nested recursively (children of children, parents of parents, ...).
- **`via`** — when there are multiple relations to the same target, resolves the ambiguity by the FK property name (normally unnecessary).
- **`as`** — overrides the response field name (if omitted, derived mechanically from the entity name).
- **An entity with no definition has "no aggregate"** = simple CRUD with root only for both index and detail.

## 2. Example definition

```typescript
export const aggregates: AggregateConfig[] = [
  {
    entity: 'Product',
    index:  [{ parent: 'Category' }, { child: 'ProductImage' }],
    detail: [
      { parent: 'Category' },
      { child: 'ProductVariant', include: [{ child: 'PriceOffering' }] }, // Nest down to children of children
      { child: 'ProductImage' },
    ],
  },
  {
    entity: 'Order',
    index:  [{ parent: 'User' }],                                          // The list includes only the buyer
    detail: [
      { parent: 'User' },
      { child: 'OrderItem', include: [{ parent: 'Product' }] },           // Line items + the product of each line item
      { child: 'Payment' },
    ],
  },
]
```

## 3. Resolve by matching against the relation graph (same validation policy as storage / policy)

An aggregate definition is nothing more than strings of entity names. The generator (`codegen/_shared/`) **matches it against the SSOT's relation graph** and converts it into a "resolved aggregate" in which the following are fixed. The api-contract and repository generators both look only at this resolved form.

| Resolved item | Content |
|---|---|
| `cardinality` | For `child`, `one` if the other side's FK is `unique`, otherwise `many`. `parent` is always `one` |
| `propertyName` | The FK property name used for inclusion (for `child`, the FK on the other side; for `parent`, the FK on this entity's side) |
| `nullable` | For `parent`, determined by whether the FK is nullable. A one-to-one `child` may not exist, so it is nullable |
| `fieldName` | The response field name (as specified by `as`; otherwise derived from the entity name. Plural for `many`) |

The validation policy is shared with [storage / index](./architecture-overview.md#generator-settings-storage-and-index) and [policy](./authorization-strategy.md): **ambiguity and inconsistency are not filled in with defaults; they are errors**:

- A declared `child` / `parent` **does not exist** in the relation graph (there is no `.ref()`) → error.
- There are **multiple relations to the same target and none is uniquely determined** → error (require the FK property name to be stated explicitly with `via`).
- The config points to an **unknown entity** → error.

```typescript
// Essence of resolve (the child case)
const candidates = rel.referredBys.filter(
  (rb) => rb.entityName === target && (via === undefined || rb.propertyName === via),
)
if (candidates.length === 0) throw new Error(`"${cur}" has no child "${target}" (.ref() is required)`)
if (candidates.length > 1)  throw new Error(`"${cur}" has multiple child "${target}". Specify the FK with via`)
const edge = candidates[0]
const cardinality = edge.isUnique ? 'one' : 'many'   // A unique child is one-to-one
```

## 4. Generated artifacts: BE eager-load and FE response types from the same definition

From the detail definition of `Order` (§2), both sides are generated.

**FE response type** (root + resolved includes, nested):

```typescript
// generated: response type of GET /orders/{id} (detail)
export type OrderDetail = Order & {
  user: User                                  // parent (one)
  orderItems: (OrderItem & { product: Product })[]  // child (many) + nested parent
  payments: Payment[]                         // child (many)
}
```

**BE repository**: an implementation is generated that **eager-loads** (JOIN / batch fetch) only the relations this aggregate requires. Because it fetches exactly the declared scope, it causes neither N+1 (fetching each time) nor over-fetching (fetching relations that are not needed).

- **The BE is the authority on the final response shape.** The FE type is a projection generated from the same definition, and the two are guaranteed not to disagree.
- When you want to change the inclusion scope, **change this declaration and regenerate**. Both the repository and the response types follow at once. Do not write hand-written eager-loads or DTOs.

## 5. Where the api-contract declarations stand

The declarations whose home is `domain-model/api-contract/` all have the same shape: "declare the **API contract** as the SSOT, match it against the relation graph, and generate BE / FE". This contrasts with storage / index, which are placed in `codegen/config/` as backend concerns ([distinction of placement](./authorization-strategy.md#7-where-declarations-live-policy-storage-and-index)).

| Declaration | What it specifies | Generated artifacts |
|---|---|---|
| entities | Entities and relations (`.ref()`) | Types / repository / DDL / API client ... |
| policy ([authorization](./authorization-strategy.md)) | Who may do what to a resource | BE `authorize` / FE `can` |
| aggregate (this document) | Which relations to include in responses | BE eager-load / FE response types |

Every resolver treats **the SSOT's relation graph as the single truth**, and makes inconsistencies with the declaration (nonexistent relations, ambiguous paths, unknown entities) errors.

## 6. Summary of the design essence

1. Aggregate = **the shape of an API response**. Declare the relations to include for `index` (list) and `detail` (detail).
2. Its home is the **api-contract (SSOT)**. Framework-independent (only entity-name strings and types).
3. Follow relations with **`child` (referredBy) / `parent` (referTo)**, and nest recursively with `include`. Ambiguity with `via`, names with `as`.
4. The generator **matches against the relation graph** to resolve cardinality, FK, nullability, and field names. **Nonexistent / ambiguous / unknown are errors** (the same policy as storage and policy).
5. **Generate the BE eager-load and the FE response types from the same definition.** N+1, over-fetching, and type drift are closed off at the design stage.
