/**
 * The means of propagating expected errors (docs/error-handling-strategy.md §1).
 * They are not propagated by throw. A discriminated union that forces the caller to handle them.
 */

export type Result<T, E> = { success: true; data: T } | { success: false; error: E }

export const ok = <T>(data: T): Result<T, never> => ({ success: true, data })

export const err = <E>(error: E): Result<never, E> => ({ success: false, error })

/**
 * Guarantees exhaustiveness of a discriminated union at compile time (docs/architecture-overview.md design principle 1).
 * If a branch is forgotten, this call becomes a type error.
 */
export const assertNever = (value: never): never => {
  throw new Error(`unreachable: ${JSON.stringify(value)}`)
}
