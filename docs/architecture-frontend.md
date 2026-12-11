# Frontend architecture

## Overview

The frontend adopts an architecture that customizes **Feature Sliced Design (FSD)**.
Web (React) and Mobile (bare React Native) are developed while sharing code through a common package (`_shared`).

The languages and frameworks follow [Language selection](./language-selection.md).

## FSD layers

### Layer hierarchy

```
app → pages → widgets → features → shared → frontend-shared (common package)
```

Upper layers may depend on lower layers; the reverse is forbidden.

### Segment structure

Each slice (pages, widgets, features) consists of three segments, **model / fetch / ui**, plus `index`. This is an improved version of FSD, and its essence is to **separate two kinds of complexity and allow their mutual dependency only through `model`**.

| Segment | Complexity it takes on |
|---|---|
| `ui/` | Complexity of rendering screen elements and handling user actions |
| `fetch/` | Complexity of accessing outside-world protocols (crossing a process boundary) |
| `model/` | The contract between the two above. Depends on neither kind of complexity |

```
<slice-name>/        # Mainly a page (see "Implementation policy")
├── model/     # PageDomainModel (what is displayed + allowed Actions) and validation
├── fetch/     # Outside-world access hooks. Return the PageDomainModel
├── ui/        # React components that receive the PageDomainModel as Props
└── index.tsx  # Glue code that only connects router option → fetch → ui
```

#### Dependency rule

```
fetch → model ← ui
```

`fetch` and `ui` **depend only on `model`**, and **do not depend on each other at all** (they do not import each other directly). This lets `ui` (screen complexity) and `fetch` (outside-world complexity) grow independently, and lets `ui` remain unaware of the outside world.

#### model/

We do not describe `model/` as "the place to put Props types". "Props" is a React-specific term and is too coarse-grained, so in the end it does not determine what should be written. `model/` is the place that defines the following two things, and the part of them that is passed to `ui` ends up being the Props.

**1. PageDomainModel** — a ts type that depends only on `domain-model/entities`. It declares the information a page handles, in "the language of the domain", from both sides: what is displayed and what can be done.

*What this page displays:*

- **A single entity** is represented in the type including loading, failure, and absence (`null`). Because we want to force the caller to handle "it may not exist yet", we hold it not as a raw `Company` but in a shape like `Loadable<Company | null>`.
- **A set of entities** is held in a form that makes clear what scope the set has (e.g. "the members belonging to this company").
- **Nesting between entities** is represented as a type, not flattened.

*What operations this page allows the user:*

- List them as handlers whose names alone tell "which operation on which entity". The guideline is `on{Operation}{Entity}{Element}{Action}` (e.g. `onRemoveMemberButtonClick`).
- Include **only operations that affect the outside world**. Operations that are complete within the screen, such as opening/closing a dialog or expanding an accordion, are not exposed in `model`; `ui` keeps them itself (the line is drawn by the Storybook criterion described below).

```typescript
// pages/company-detail/model/page-domain-model.ts
import type { Company, User, Role } from 'domain-model/entities'

// Make nesting explicit as a type (do not flatten "member = User with a Role attached")
type CompanyMember = {
  user: User
  role: Role
}

export type CompanyDetailPageDomainModel = {
  // What is displayed
  company: Loadable<Company | null>     // Force absence (null), loading, and failure through the type
  members: Loadable<CompanyMember[]>    // Scope: "the members belonging to this company"

  // Allowed operations (only those that affect the outside world)
  onRenameCompanySubmit: (input: { name: string }) => void
  onRemoveMemberButtonClick: (memberId: User['id']) => void
}
```

If a nesting like `CompanyMember` reappears on multiple pages, extract it into `pages/_shared/model/` and define it in one place (e.g. when the company list page and the company detail page display the same "company + its members").

**2. validation** — validation rules for form input and the like, written in zod. This is merely a protocol between `ui` (input) and `fetch` (submission), so it does not need to reference `domain-model/entities`. For example, input rules specific to that screen, such as "the company name is 1 to 50 characters", go here.

#### ui/

- **Receives the `PageDomainModel` as Props** and realizes it with React components.
- For the division of responsibility with `fetch` (where to put state and processing), **the only criterion is "the `ui` layer works self-contained in the Storybook process without mocking"**. As long as this is satisfied, state and processing may go in either.

#### fetch/

- **Hooks that access the outside world to gather data and return the `PageDomainModel` as a Props object.**
- The division of responsibility with `ui` is as described above. However, **outside-world access (processing that crosses a process boundary) always goes in `fetch`**.
- It is also responsible for receiving errors that occur in outside-world access and reflecting them in the `PageDomainModel` (turning them into error state). `ui` only displays it, and `index` only passes it through ([Error handling strategy](./error-handling-strategy.md)).

#### index.ts

- **Pure glue code.** It only passes the option from the router as-is as the hooks' arguments, passes the returned props as-is to the `ui` component, and returns it.
- **It must contain no processing at all, such as error handling.**

## Implementation policy

- **Implement in `pages/` by default**
  - New features are first implemented in a form closed within `pages/`
  - Do not extract into `widgets/` / `features/` until reuse has been confirmed
- **Prioritize "ease of understanding" over "readability"**
  - Unnecessary abstraction and premature sharing are forbidden ([Programming philosophy](./programming-philosophy.md))
  - Use naming that follows the domain model

## Sharing between Web and Mobile

```
frontend/
├── _shared/   # Common package for Web/Mobile
│   └── fetch/
│       ├── backend-api-crud/_gen/    # CRUD API client (generator output, no hand edits)
│       ├── backend-api-stream/_gen/  # Stream API client (generator output, no hand edits)
│       └── auth/                     # Authentication hooks
├── web/
└── mobile/
```

- API clients are auto-generated from the domain-model's API Contract by the generators in `codegen/` and placed under `_gen/` in `_shared` (not edited by hand; see [code generation](./architecture-overview.md)).
- Platform-independent logic such as authentication is also shared in `_shared`.

## Web application

### Tech stack

- React + Vite
- TanStack Router (type-safe routing)
- TanStack Query (data fetching and caching)
- Tailwind CSS + shadcn/ui
- Storybook (UI catalog)

### Routing

- File-based routing
- Layouts branch on whether authentication is required, with automatic redirects depending on authentication state

## Mobile application

### Tech stack

- bare React Native (Expo / EAS are not used)
- React Navigation
- StyleSheet (React Native standard)
- Storybook (UI catalog)

### Build and distribution

- Signed native builds are set up on the basis of React Native CLI / Xcode / Gradle
- Deep links register a custom URL scheme in the iOS / Android native manifest

## Component design

### Principles

1. **Naming that follows the domain model**: UI component names reflect Entities and operations
2. **What is displayed and the allowed Actions are gathered in `model/` (PageDomainModel)**: `ui`'s Props are derived from it
3. **Data is fetched at the slice level and passed to child components as props**
4. **Shared UI is cataloged in Storybook**

### State management

- **Server state**: Managed with TanStack Query (caching, refetching, optimistic updates)
- **Authentication state**: Authentication provider + React Context
- **Local UI state**: React useState / useReducer
