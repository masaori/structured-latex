# Architecture overview

Overall policy shared by BE / FE. For individual details, see:

- [Backend architecture](./architecture-backend.md)
- [Frontend architecture](./architecture-frontend.md)

## Monorepo layout

Regardless of language or technology, domain-model / backend / frontend are **always** managed together in a **monorepo (single repository)**. Since BE / FE artifacts are generated from the domain-model, which is the SSOT, splitting them into separate repositories would break consistency (this holds even when BE and FE use different languages).

```
<repo>/
├── domain-model/        # Entity definitions & API Contract (SSOT)
├── codegen/             # Generators that produce each artifact from the SSOT
├── backend/             # API (Clean Architecture)
├── frontend/
│   ├── _shared/         # Logic shared by Web/Mobile
│   ├── web/             # React Web app
│   └── mobile/          # bare React Native app
├── infra/               # Infrastructure definitions in Terraform (IaC; Google Cloud by default)
└── docs/
```

## Bounded Context (division into areas of concern)

A **Bounded Context** is **one independent area of concern** that makes up the product. "Where to draw the boundary of the domain", i.e. how to cut Contexts, is the **top-level design decision** in this architecture, and it determines the structure of both BE and FE.

- Each Context has its own domain-model (entities / api-contract) and implementation.
- **Contexts do not depend directly on each other's models.** From the point of view of one Context, other Contexts are also "external domains".
- Access between Contexts is done only through a gateway on the BE side ([Backend architecture](./architecture-backend.md#dependencies-between-contexts)), making the dependency explicit.

#### The criterion for splitting is dependency, not "whether the areas of concern differ"

Do not decide a split on the vague semantics of "whether the areas of concern are separate". Decide by **the dependencies of domain knowledge**. The original purpose of this architecture is "to control the mutual dependencies of knowledge across multiple domains" ([Backend architecture](./architecture-backend.md)), and Context splitting is nothing other than its top-level application.

- **When to split**: when the domain knowledge of two areas **must be isolated from each other**, that is, when one should not hold the other's model directly and should touch it only through a gateway (ACL) as an external domain.
- **When it is fine to keep them as one**: when the requirement to isolate them **cannot be logically established**. If the areas directly share the same ubiquitous language and the dependency is one-way (a DAG) with no mutual dependency (cycle), they can be direct references within the same Context. Forcing a gateway in between only creates an unnecessary ACL.
- While you cannot decide or the boundary is unclear, avoid premature splitting and keep it as **one Context**. A split can be introduced later, at the point when the dependencies actually start to demand isolation.
- Note that when something is **carved out into a separate process/service (a split driven by deployment)**, the physical boundary makes the other side an external domain, so a gateway is placed in between. This is a reason for splitting on a different axis from the "requirement to isolate domain knowledge" above.

> Note: dependencies on **external domains** such as tmux / payments / authentication / LLMs are handled with gateways, not with Context splitting ([Two kinds of external domains](./architecture-backend.md)). Context splitting is strictly the decision of "whether to divide **our domain** into several".

> "Bounded Context" is a term from DDD's strategic design. In this set of documents, plain **Context** refers to it. It is unrelated to React's Context used for FE state management ([Frontend](./architecture-frontend.md)).

## Design principles

### 1. Type Safety First

- Enable `strict: true` in every package (for TypeScript)
- The `any` type is completely forbidden
- Avoid `as` casts as much as possible; use runtime validation (Zod, etc.) or Type Predicates instead
- Guarantee exhaustiveness of Discriminated Unions with `assertNever`

### 2. Single Source of Truth (SSOT)

- Write all Entity definitions in `domain-model/entities/` and the API input/output types in `domain-model/api-contract/`, as the sole definitions.
- **Regardless of the technologies adopted, the domain-model is always written in TypeScript + [`@masaori/zod-to-entity-definitions`](https://github.com/masaori/zod-to-entity-definitions).** Even if the BE is Go / Rust or the client is C# (a game), the language for writing the SSOT is fixed to TypeScript. The reason is that Zod is the most expressive schema DSL, and its metadata extensions such as `.pk()` / `.unique()` / `.ref()` let you declare Entities / Relations declaratively. **Conversion to multiple languages is handled entirely by the generator side, not the authoring side.**
- Declare Entities / Relations by adding metadata extensions to Zod, and from them generate a **framework-agnostic Entity Definition (an ER model as JSON)**.
- This framework-agnostic definition is the SSOT, and everything that each BE / FE language and framework needs (type definitions, DB schema, Repository, API client, etc.) is generated automatically from it.

```
domain-model (written in zod + metadata extensions)
  └─ generate ─→ framework-agnostic Entity Definition (ER model / JSON)  ← SSOT
                  ├─ generate ─→ BE: types / Repository / DB schema ...
                  └─ generate ─→ FE: types / API client ...
```

> Because the intermediate representation is language-independent JSON, artifacts for each language can be generated from the same SSOT without breaking consistency, whether BE / FE use different languages (Go / Rust, etc.) or the context is a game (Unity / C#, etc.). The authoring DSL itself is TypeScript (Zod), but the generated definitions and their expansion into each language are language-independent.

### 3. Clear dependency direction

```
domain-model     ← depends on nothing
backend          ← depends on domain-model
frontend/_shared ← depends on domain-model
frontend/web     ← depends on domain-model, frontend/_shared
frontend/mobile  ← depends on domain-model, frontend/_shared
```

- Reverse dependencies are forbidden (e.g. backend depending on frontend)
- Circular dependencies are forbidden

### 4. Code quality

- Enforce a Linter / Formatter (Biome is recommended for TypeScript)
- Suppression comments such as `eslint-disable` / `@ts-ignore` / `biome-ignore` are completely forbidden
- Implement business logic as pure functions to ensure testability
- Catalog shared UI components with Storybook or similar

> **Tools are language-independent requirements; concrete tools are per-language implementation examples**
> Biome (lint / formatter), Zod / zod-to-entity-definitions (schema DSL), and `assertNever` / Type Predicates (helpers that guarantee type safety) in this document are all merely examples of how to achieve these in TypeScript.
> **Whatever language is adopted, provide an equivalent for each of the following categories wherever possible.**
>
> | Category | TypeScript example | Policy |
> |---|---|---|
> | lint / formatter | Biome | Always adopt it and enforce it in CI |
> | Schema DSL | Zod / zod-to-entity-definitions | Provide a means to write and generate the SSOT |
> | Helpers that guarantee type safety | `assertNever` / Type Predicates | Provide a means for exhaustiveness checks and type narrowing |
>
> If no existing tool exists for that language, use the best alternative that can be achieved.

## Code generation (generators)

Defines **where** and **how to write** the generators that produce each artifact from the SSOT (framework-agnostic Entity Definition). This is the implementation core of the policy "generate as much as possible automatically" ([Programming philosophy](./programming-philosophy.md)).

### Location

| Target | Location | Depends on |
|---|---|---|
| Input to generation (SSOT definitions) | `domain-model/` | Nothing (only zod-to-entity-definitions) |
| The generators themselves | `codegen/` (top-level workspace) | Depends on `domain-model`. Knows the conventions of each target (Clean Architecture / FSD) |
| Generated output | `_gen/` directory inside each package | — |

- **Do not put generators in `domain-model/`.** The domain-model must not know the conventions of the targets (backend / frontend) and must keep the "depends on nothing" principle. Holding the targets' conventions as code is the generators' responsibility.
- Generators output to multiple targets (backend and frontend), so they do not belong to any particular target. Collect them in `codegen/` so that the generation logic can be seen at a glance.

#### Contents of `codegen/`

1 artifact = 1 generator module. Shared processing (loading definitions, writing files, naming/formatting) goes in `codegen/_shared/`.

```
codegen/
├── _shared/                       # Loading definitions, writing files, naming/formatting, resolving config (storage/policy)
├── config/                        # backend/DB-specific settings that the SSOT cannot express (storage / index)
├── backend-repository-interface/  # → backend domain/interfaces/repositories/_gen/
├── backend-repository-impl/       # → backend adapter/repositories/_gen/
├── backend-crud-usecase/          # → backend domain/usecases/_gen/
├── backend-crud-handler/          # → backend entrypoint/handlers/_gen/
├── backend-authz/                 # → backend authz/_gen/ (generates authorize from policy)
├── db-schema/                     # → backend migrations/_gen/ (DDL; reflects the index config)
├── frontend-api-crud-client/      # → frontend/_shared backend-api-crud/_gen/
├── frontend-api-stream-client/    # → frontend/_shared backend-api-stream/_gen/
└── frontend-authz/                # → frontend/_shared authz/_gen/ (generates can from policy)
```

The order of generation is "load SSOT → resolve declarations (check storage / policy / [aggregate](./api-contract-aggregates.md) against the SSOT's relation graph and validate them) → each generator". Resolution runs first, so that omissions and ambiguities are caught at this stage before generation starts.

#### `_gen/` is distributed per output destination

`_gen/` is not a single location (a single directory such as `backend/_gen`). Generated files are co-located **with the handwritten code that wraps them** (in each layer / segment), so a `_gen/` appears for each output destination.

```
backend/src/<context>/domain/interfaces/repositories/_gen/
backend/src/<context>/domain/usecases/_gen/
backend/src/<context>/adapter/repositories/_gen/
backend/src/entrypoint/handlers/_gen/
frontend/_shared/fetch/backend-api-crud/_gen/
```

Why co-locate: handwritten code imports the neighboring `_gen/` and wraps it. Placing generated files inside the layer keeps imports local and preserves each layer's conventions. A single top-level `_gen/` breaks the locality of layers.

> FE generated files basically go to `frontend/_shared` (shared by web / mobile). A package-specific `_gen/` such as `frontend/web/_gen` only appears when a generator dedicated to that package is added.

### How to write

- Implement a generator as a **pure script** that takes the framework-agnostic Entity Definition output by `domain-model` as input and writes out files.
- **Determinism and idempotence**: the same input always gives the same output (zero entropy). Do not depend on time, randomness, or execution order.
- **Isolate output in `_gen/`**: generated files are written only under each package's `_gen/`, and are **never edited by hand**. Fixes are always made on the generator side, followed by regeneration. The source of truth for generated files is always the generator.
- **Handwritten code wraps generated code**: individual requirements are added not by rewriting generated code directly, but by handwritten code that imports and wraps it. This minimizes the places where entropy increases ([Programming philosophy](./programming-philosophy.md)).
- 1 generator = 1 artifact (e.g. the BE Repository implementation, the FE API client).

### Generator settings: storage and index

Generators receive, as settings, **backend / DB-specific requirements** that cannot be expressed by the SSOT alone. These are not held in the framework-independent SSOT (domain-model) but declared in `codegen/config/`.

The resolver's validation policy is the same for all settings: **only explicit declarations are valid; nothing is implicitly filled in by default. Check against the SSOT, and make unknown entities, duplicate declarations, omissions, and ambiguities all errors.** By not silently letting "forgot to write it" through, the settings stay load-bearing.

#### storage settings (where to store an entity)

An entity is "a concept with identity and a lifecycle" and is independent of "where it is stored". However, the generated code (persistence code) differs per storage destination. Which entity goes where is a **backend concern**, so it is declared not in the SSOT but in `codegen/config/storage.ts`.

```typescript
// codegen/config/storage.ts
// The storage enum is "project-specific". Define only what you use (no premature generalization).
// The following is an example; the enum itself is decided by each project.
export type StorageBackend = 'cloud-sql' | 'redis' | 'projected'

export const storageAssignments: EntityStorage[] = [
  { entity: 'User',      backend: 'cloud-sql' },
  { entity: 'Order',     backend: 'cloud-sql' },
  { entity: 'Session',   backend: 'redis' },       // non-persistent temporary state
  { entity: 'Requester', backend: 'projected' },   // projected type that is not persisted
  // ...list every entity in the SSOT explicitly, with nothing missing and nothing extra
]
```

- **A storage destination must be declared explicitly for every entity.** The resolver verifies that every entity in the SSOT is declared exactly once, and makes undeclared, unknown, and duplicate entries errors.
- **`projected` (a non-persistent projected type)** is a derived type computed from other entities; no DDL / repository / handler / CRUD client is generated for it, **only the type (a struct / type in each language)** (e.g. the authorization principal `Requester`; see [Authorization strategy](./authorization-strategy.md)).
- **Define the storage enum per project.** `cloud-sql` / `redis` / `projected` are only examples. **Do not make backends concrete before you use them.** Add the literal, settings type, and generator for a backend at the point when it is actually needed.
- **Make unsupported backends a hard error.** If an entity is assigned to a backend whose generator does not exist yet, fail the generation rather than silently skipping. This keeps the settings load-bearing and prevents "declared but not generated".

#### index settings (DB-specific indexes / constraints)

**DB-specific requirements** such as partial unique indexes and index types (btree / gin, etc.) cannot be expressed in the framework-independent SSOT. Instead of **escaping into handwritten migrations**, declare them in `codegen/config/indexes.ts` and have the DB schema generator turn them into DDL.

```typescript
// codegen/config/indexes.ts — example: express "at most one successful payment per order" as a partial unique index
export const indexes: EntityIndexes[] = [
  {
    entity: 'Payment',
    indexes: [
      { columns: ['orderId'], unique: true, where: [{ column: 'status', operator: '=', value: 'succeeded' }] },
    ],
  },
]
```

- For full uniqueness on a single column, use the SSOT's `.unique()`; for full composite uniqueness, use `uniques` in the entity definition. This place (config) is limited to **DDL-specific things such as conditional constraints or index-type specifications**.
- Column names are written as entity property names, and the generator converts them to the DB naming convention (snake_case, etc.). Naming is not managed twice, once on the SSOT side and once on the settings side.

#### policy / aggregate (API contract) belong on the SSOT side

Authorization policies and [aggregates](./api-contract-aggregates.md) have the same shape as storage / index in that "auxiliary information is declared on entities, checked against the SSOT, and used for generation", but **their home is different**. Both are **API contracts** — "who may do what to a resource" and "which relations to include in a response" — so they are placed in `domain-model/api-contract/`, not `codegen/config/`. For details, see [Authorization strategy](./authorization-strategy.md) / [API contract aggregates](./api-contract-aggregates.md).

## Standard flow for adding a new feature

1. **domain-model**: define / update the Entity schema (TypeScript + zod-to-entity-definitions)
2. **domain-model**: define the API Contract, policy ([authorization](./authorization-strategy.md)), and aggregate ([aggregates](./api-contract-aggregates.md))
3. **codegen/config**: declare the storage assignment (and index if needed) for the new entity
4. **codegen**: regenerate (CRUD / repository / handler / authz / DDL / API client)
5. **backend**: add, by hand, individual UseCases that automatic generation cannot cover (wrapping the generated code)
6. **frontend/_shared**: implement the API client and shared fetch hooks
7. **frontend/web** or **mobile**: implement pages and components (use the generated `can` for display decisions)
