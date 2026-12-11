# User-first error handling strategy

## Core idea

An error is "an event that affects the user's operation". If there is no effect, it is not an error.

Therefore:

- **There is no error that does not need to be communicated** — if an error occurred, tell the user
- **Silent catches are forbidden** — handling that ends with `console.error` only postpones the problem, and is forbidden
- **The same goes for fire-and-forget failures** — if the failure of cleanup or the like affects the user, communicate it. If it does not, reconsider the design of that processing itself

---

## Principles

### 1. Propagate with a Result type

Every expected error is represented with a Result type (Discriminated Union), forcing the caller to handle it.

```typescript
type Result<T, E> = { success: true; data: T } | { success: false; error: E }
```

Propagation by throw is not used. With the Result type, the existence of errors becomes visible in the type system, and missed handling is detected at compile time.

### 2. try/catch only at the boundary with the outside world

The places where try/catch is allowed are limited to **the boundary with the outside world**.

- Receiving HTTP requests (Handler)
- Calling external services (Repository / Adapter)
- Browser APIs (fetch, localStorage, etc.)

At these boundaries, external errors are caught and converted into the Result type. A situation in which try/catch becomes necessary in any other layer means the types are being used wrongly. What needs fixing is not the catch but the type definitions.

### 3. The api-contract is the shared vocabulary of errors

The representation of errors between BE and FE is defined exhaustively in the api-contract.

- **Responsibility of the BE**: Classify errors and return the codes defined in the contract
- **Responsibility of the FE**: Convert codes into user-facing messages
- **Responsibility of the api-contract**: Define the error codes for each operation as a discriminated union

```typescript
// api-contract: define errors exhaustively per operation
type CreateResourceError =
  | { code: 'validation_error'; fields: Record<string, string> }
  | { code: 'already_exists' }
  | { code: 'internal_error' }

// FE: force handling of every code through the type
const messages: Record<CreateResourceError['code'], string> = {
  validation_error: 'Please check your input',
  already_exists: 'This is already registered',
  internal_error: 'Something went wrong. Please try again later',
}
```

### 4. internal_error is a design omission

`internal_error` always exists for every operation. However, a situation in which it is actually returned means **an omission in the contract's design**.

- When it occurs, extend the contract and add an appropriate error code
- The frequency of `internal_error` is an inverse indicator of the contract's maturity

### 5. Data validation uses Zod

For runtime validation, use Zod's `safeParse` and convert the result into the Result type. Do not use `.parse()` (the one that throws).

---

## Responsibilities of each layer

### Backend

```
External service → Repository/Adapter → UseCase → Handler → Response
                   try/catch here       Propagate   Return the contract's code
                   → convert to Result  with Result
```

- **Repository / Adapter**: Catch errors from external services with try/catch and convert them into the Result type. Do not leak infrastructure error types into the domain layer
- **UseCase**: Receive the Result type, and judge and propagate errors based on business logic. Do not write try/catch
- **Handler**: Convert the UseCase's Result into a response that conforms to the api-contract

### Frontend

```
Backend Response → api-crud/api-stream → entities hooks → page fetch → Page Component
                   Convert to Result     Propagate with   Always       Display in UI
                                         Result           handle
                                                          onError
```

- **api-crud / api-stream (frontend/_shared)**: Convert responses into the Result type. The try/catch as the boundary with the outside world is here
- **entities hooks**: Propagate the Result type as-is
- **page fetch**: **Always** handle TanStack Query's `onError`. Expose the error state to the page as the I/F
- **Page Component**: Receive the error state and display it to the user

---

## Prohibitions

| Prohibited | Reason |
|------|------|
| `.catch(() => {})` / `.catch(console.error)` | Loss of error information. Postpones the problem |
| try/catch anywhere other than the outside-world boundary | Hides misuse of types |
| `.parse()` (Zod) | Because it throws. Use `.safeParse()` |
| Omitting the onError handler (TanStack Query mutation) | Missing feedback to the user |
| Returning an error code not defined in the api-contract | Breaks the shared vocabulary |
