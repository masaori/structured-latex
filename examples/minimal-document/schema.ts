/**
 * The minimal usage example (= the target that demonstrates the generator and type checking).
 *
 * This is all a project has to do:
 *   1. Receive the generated `Label` (the union type of the labels that exist)
 *   2. Declare project-specific metadata `M` (can be omitted if not needed)
 *   3. Instantiate the factory to obtain `defineBlocks` / `defineNotes` / `ref`
 *
 * The input language itself (the vocabulary of blocks and nodes) lives in the system and is not duplicated here.
 */

import { createStructuredTextSchema, createRuntimeSchema } from '../../domain-model/index.ts'
import { z } from 'zod'

import type { Label } from './labels.generated.ts'

/**
 * Example of project-specific metadata.
 * It is a discriminated union, so "declaring the uncountable side without describing where the escape happens"
 * fails at compile time (the same shape as `habitat` / `realEscape` in integrable-lattice).
 */
export type Habitation =
  | { habitat: 'countable'; realEscape?: never }
  | { habitat: 'uncountable'; realEscape: string }

export const { defineBlocks, defineNotes, ref } = createStructuredTextSchema<Label, Habitation>()

/** Runtime validation. Metadata keys must also be declared here, or `.strict()` rejects them. */
export const runtimeSchema = createRuntimeSchema<Label, Habitation, { habitat: z.ZodTypeAny; realEscape: z.ZodTypeAny }>({
  blockMeta: {
    habitat: z.enum(['countable', 'uncountable']),
    realEscape: z.string().min(1).optional(),
  },
})
