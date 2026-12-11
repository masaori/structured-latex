# Backend architecture

## Overview

The backend is designed on **Clean Architecture (a variant centered on dependency inversion)**.

The essence of this architecture is **using Dependency Inversion to control the mutual dependencies between the knowledge of multiple domains**. What is generally called "infrastructure" is, in substance, nothing other than an **external domain** (an external area of concern). The starting point of the design is therefore to describe precisely "which external domains our application domain may depend on, and to what extent".

### Two kinds of external domain

External domains are handled differently depending on whether they are a concern of the user.

| Kind | Examples | Handling |
|---|---|---|
| Technical detail | MySQL / OS / file system | The application domain must have no knowledge of it at all. Isolated in the adapter |
| User concern | Stripe / Google Analytics / LLM | The dependency itself is part of the domain. Describe it explicitly in domain-model (entities / api-contract) and make "we depend on it" visible |

> "Knowing nothing about the DB" and "making the dependency on Stripe explicit" do not contradict each other. The former is hiding a technical detail, the latter is making a concern explicit, and both express the same goal: "controlling dependencies on external domains as intended".

When the product has multiple [Bounded Contexts](./architecture-overview.md), each Context has its own directory, with its own domain / adapter layers. From the point of view of a Context, other Contexts are also external domains, and the dependency on them is made explicit through a gateway (described below).

## Layer design

### Role of each layer

- **domain**: On the premise that dependencies on external domains are already made explicit in domain-model, it **depends on no other layer at all**. It defines usecases and interfaces (repository / gateway).
- **adapter**: **The only layer that may depend on both** the application domain and external domains. It implements the domain's interfaces and calls external domains. In the program, a dependency on an external domain basically appears as **processing that crosses a process boundary**.
- **entrypoint**: In terms of dependency direction it is the same as the adapter (it knows both domain and adapter). The only difference is that it is the starting point that is **"called from the outside world"**. Through DI it injects adapter implementations into domain interfaces and calls usecases. Repositories and the like are called from usecases.

### Control flow and dependency direction are different things

The common single arrow `entrypoint → adapter → domain` conflates **control flow (who calls whom at runtime)** with **dependency direction (who has knowledge of whom at compile time)**, and is not accurate. The two are **inverted** particularly between domain and adapter. We show them separately.

| Participant | Control flow (whom it calls at runtime) | What it may reference as a dependency (knowledge) |
|---|---|---|
| Outside world / caller<br>(HTTP client / scheduler / trigger) | Calls the entrypoint | Does not depend on our code (the contract is only the api-contract) |
| **entrypoint** | Calls the domain's usecase | domain + adapter (creates implementations for DI) + calling protocol (HTTP framework, etc.) |
| **domain** | The usecase calls an interface (the actual object is the injected adapter) | Depends on nothing (only domain-model) |
| **adapter** | The interface implementation calls the external domain (crossing a process boundary) | domain (implements the interface) + external domain (SDK, etc.) |
| External domain / dependee<br>(MySQL / Stripe / LLM ...) | Is called by us | Does not depend on us |

- **Control flow** goes in one direction: `outside world → entrypoint → domain(usecase) → adapter(implementation) → external domain`.
- **Dependency direction** is inverted between domain and adapter. In control flow the usecase calls the repository, but in terms of knowledge **the adapter is the side that depends on the domain's interface**.
- This inversion (dependency inversion) is precisely the mechanism that **controls the degree of dependency on external domains through interface definitions on the domain side**.

> With this separation, the domain becomes independent of swapping external domains (changing the DB, changing the payment provider, changing the deployment target, etc.), and in tests it is enough to mock the interfaces.

### Directory layout (per Context)

```
<context>/
├── domain/
│   ├── interfaces/
│   │   ├── repositories/   # Persistence of entities owned by this domain (CRUD + pub/sub)
│   │   └── gateways/       # Interfaces to external domains (other Contexts / auth / payment / LLM, etc.)
│   └── usecases/           # Business logic
└── adapter/
    ├── repositories/       # Concrete implementations of the repositories interfaces
    └── gateways/           # Concrete implementations of the gateways interfaces

entrypoint/                 # Outermost layer (shared by all Contexts)
├── handlers/               # HTTP handlers (DI + routing)
└── middleware/             # Middleware such as authentication
```

## Domain layer

The domain layer defines only two kinds of interface: **repository** and **gateway**. There is only one criterion: **is it moving entities owned by this domain in and out (→ repository), or is it access to some other external domain (→ gateway)**.

### interfaces/repositories/

Handles CRUD of **entities owned by this domain**, and pub/sub of their change events. The backing store (MySQL, etc.) is hidden as a technical detail, and the domain sees only its own entities.

> **The criterion is "is it CRUD (+ pub/sub) of entities owned by this domain", not whether something is persisted.** "Persistence" is ambiguously defined (there is no unique answer to over which time scale something must survive to count as persisted), so it cannot be the boundary between repository and non-repository. Whether the backing store is an RDB, a KVS, or **in-memory**, that is merely an implementation detail of the adapter and does not change the domain's classification. For example, "an in-memory read model that holds live state and does pub/sub" is also a repository, because it does CRUD/pub-sub of this domain's entities (and if the entities survive for the lifetime that pub/sub requires, one can say they are persisted on that time scale). Do not separate repository from gateway by whether something is persisted.

```typescript
export interface UserRepository {
  findById(id: string): Promise<User | undefined>
  findAll(query: ListQuery): Promise<PaginatedResult<User>>
  create(input: CreateUserInput): Promise<User>
  update(id: string, input: UpdateUserInput): Promise<User>
  delete(id: string): Promise<void>
  // In addition to CRUD, publish / subscribe of entity change events also belongs here
}
```

### interfaces/gateways/

Access to **another domain outside this domain**. It is an anti-corruption layer that translates the other side's model into this domain's language, and it crosses a process boundary. Other Contexts, authentication / identity platforms, payment, LLM, sending email, external storage, and so on: **every external dependency that is not entity persistence belongs here**.

```typescript
// Gateway to the authentication platform (an external domain)
export interface AuthGateway {
  verifyToken(token: string): Promise<AuthUser>
  createUser(email: string, password: string): Promise<string>
}
```

> **Why there is no "service"**
>
> We considered separating out "stateless capabilities that access an external system but have no model to translate" as a `service`, but there was no non-trivial concrete example that was neither a repository nor a gateway.
>
> - Authentication / payment / sending email / LLM / external storage → the other side has a clear model that requires translation → **gateway**
> - ID numbering → the responsibility of fixing an entity's identity at persistence time → **contained in repository.create**
> - Current time / random numbers → not "another domain" the domain depends on, but a seam of nondeterminism. Passing them as values or a trivial seam is enough; they are not something to build a layer for
> - Hashing, etc. → pure functions that do not cross a process boundary. Not even external domain access; pure functions / shared utilities inside the domain
>
> Therefore **every external dependency that does not go into a repository is a gateway**, and there is no `service`.

### usecases/

Business logic. Receives Repository / Gateway interfaces as arguments (DI). Does not throw; returns a Result type ([Error handling strategy](./error-handling-strategy.md)). Operations that require authorization call the generated `authorize` ([Authorization strategy](./authorization-strategy.md)) at the start, instead of scattering hand-written permission `if`s.

```typescript
export const getCurrentUser = async (
  authGateway: AuthGateway,
  userRepository: UserRepository,
  token: string,
): Promise<Result<User, GetCurrentUserError>> => {
  const authUser = await authGateway.verifyToken(token)
  const user = await userRepository.findById(authUser.uid)
  if (!user) {
    return { success: false, error: { code: 'not_found' } }
  }
  return { success: true, data: user }
}
```

## Adapter layer

- **repositories/**: Repository implementations using a concrete DB (RDB / KVS / document DB, etc.). Includes conversion between Entity and DB record.
- **gateways/**: Implementations that wrap the APIs of external domains (other Contexts / authentication platform / payment / LLM / external storage, etc.) and translate them into this domain's language.

## Entrypoint layer

The outermost layer. Implemented as HTTP handlers (a lightweight framework, or serverless functions), it is responsible for the following.

- Token verification by authentication middleware
- Injecting the adapter-layer implementations into the domain-layer interfaces via DI and calling the usecase
- Serializing the usecase's Result into a response that conforms to the api-contract

```typescript
// Example of DI wiring
app.get('/users/me', async (req, reply) => {
  const token = extractToken(req)
  if (!token) {
    return reply.code(401).send({ error: { code: 'unauthorized' } })
  }
  const result = await getCurrentUser(
    authGatewayImpl,    // adapter layer
    userRepositoryImpl, // adapter layer
    token,
  )
  return serialize(reply, result)
})
```

> Keep the entrypoint thin. Give it no business branching, and limit it to "authentication → DI → usecase call → serialization". Confine the dependency on the HTTP framework (Fastify, etc.) to this layer alone ([Language selection](./language-selection.md)).

## API endpoint design

**The principle is RESTful.** Entities are treated as resources, and their CRUD is provided as standard endpoints. Only operations that do not fit within the RESTful frame (authentication, aggregation, etc.) get individually hand-written endpoints.

### Standard: entity CRUD (auto-generated)

CRUD endpoints for each entity are auto-generated from the domain-model's Entity Definition ([SSOT](./architecture-overview.md#2-single-source-of-truth-ssot)). These make up the majority of endpoints.

| Operation | Method | Path | Corresponding UseCase |
|---|---|---|---|
| List | `GET` | `/users` | list (paging / filter / sort via query) |
| Get | `GET` | `/users/{id}` | get |
| Create | `POST` | `/users` | create |
| Update | `PUT` / `PATCH` | `/users/{id}` | update |
| Delete | `DELETE` | `/users/{id}` | delete |

- The resource name is the plural of the entity name.
- **The shape of list / get responses (which related entities are included) is specified by the [aggregate definition](./api-contract-aggregates.md).** The repository's eager-load and the FE response type are generated from the same definition.
- The scope of auto-generation, where it lives, and the ban on editing follow [Code generation](#code-generation).

### Hand-written: operations that do not fit RESTful

Operations that cannot be expressed as CRUD on a resource are hand-written as individual endpoints. Typical examples:

- **Authentication / session** — `POST /auth/login`, `POST /auth/token/refresh`, etc. Not entity CRUD, but operations on an external domain (the authentication platform) through a gateway.
- **Aggregation / reports** — cross-entity aggregation, rankings, dashboard data, etc. They return derived values rather than the state of a single resource.
- **Other domain-specific operations** — things that cannot be expressed naturally in the vocabulary of CRUD, such as commands that involve a state transition (e.g. `POST /orders/{id}/cancel`).

> Hand-written endpoints have the same entrypoint-layer responsibility (authentication → DI → usecase call → serialization) and the same principle of thinness. The only difference is that "the handler and the UseCase are written by hand rather than auto-generated".

## Dependencies between Contexts

Contexts do not depend on each other directly. When accessing another Context or an external service, **define an interface in domain/interfaces/gateways/ and put the implementation in adapter/gateways/**.

```
context-a/
  domain/interfaces/gateways/
    └── context-b-gateway.ts     # IContextBGateway
  adapter/gateways/
    └── context-b-gateway.ts     # ContextBGateway implements IContextBGateway
```

Internal Contexts and external services are handled with the same structure. This is a layer for expressing the conceptual boundary between domains, regardless of whether there is a process boundary. As a result, if a Context is later split out into a separate service, only the gateway implementation needs to be swapped.

## Code generation

The following are auto-generated from the domain-model's framework-agnostic Entity Definition ([SSOT](./architecture-overview.md#2-single-source-of-truth-ssot)), to minimize entropy ([Programming philosophy](./programming-philosophy.md)).

- Repository interfaces (domain/interfaces/repositories/)
- CRUD UseCases (domain/usecases/)
- Repository implementations (adapter/repositories/)
- CRUD handlers (entrypoint/)
- Authorization check `authorize` (generated from the policy. [Authorization strategy](./authorization-strategy.md))
- DB schema / DDL (reflecting the storage and index settings. [Generator settings](./architecture-overview.md#generator-settings-storage-and-index))

Auto-generation covers nearly all simple CRUD / RESTful APIs, and only the places where individual implementation requirements arise are written by hand.

For where generators live and how to write them, see [code generation in the architecture overview](./architecture-overview.md). Generated files are isolated in each package's `_gen/` and are not edited by hand.

## Testing strategy

- **Unit tests**: Test UseCases with mocks of Repository / Gateway (easy because the domain layer is pure)
- **Integration tests**: End-to-end tests using real infrastructure (or emulators)
