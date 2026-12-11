# Language selection

## Basic principle

**Do not use languages whose type safety is not guaranteed by static analysis.**

The ability of a compiler / type checker to verify type consistency before execution is an absolute requirement for choosing a language. This is a prerequisite for the "entropy minimization" of the [Programming philosophy](./programming-philosophy.md) and for making errors visible through the type system ([Error handling strategy](./error-handling-strategy.md)).

However, the BCP 47 value range of locales, and the correspondence and structural match between source text and translations, are
all just strings / JSON when they arrive as external input. This boundary, which static types alone cannot express, is placed in
runtime checks with Zod and Result; unchecked strings are not let through in the name of type safety.

Basic options as of 2026/06:

| Language | Main use |
|---|---|
| TypeScript | FE / BE API / full stack |
| Go | BE / CLI / infrastructure tools |
| Rust | Areas that demand performance and safety |

> Areas where the criteria above do not apply, such as games, are outside the scope of this document.

## Frontend

### Web

**TypeScript + React, no alternatives.**

- The design framework is chosen according to the requirements at the time.
- As of 2026/06, choosing **Tailwind CSS + shadcn/ui** is fine.

### Mobile

**Adopt React Native without Expo (bare).**

- Do not depend on Expo / EAS.
- Signed native builds are configured on top of the React Native CLI / Xcode / Gradle.

## Backend (API)

**Unless there is a specific reason, TypeScript + Node is fine.**

- Whatever language you choose, **do not adopt a large web framework**.
- Adopt only a lightweight routing / HTTP layer such as Fastify, and keep business logic independent of the framework (see [Backend architecture](./architecture-backend.md)).

> The choice of infrastructure / cloud is on a different axis and is defined separately in [Infrastructure](./infrastructure.md).
