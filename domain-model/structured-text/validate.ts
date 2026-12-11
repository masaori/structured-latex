/**
 * **Runtime validation** of L1 (the input language). The single gate for values created without going through
 * the types (JSON received from outside, values that bypassed the type check with `as`, dynamically generated values).
 *
 * Division of responsibilities (recorded with evidence in docs/type-coverage.md):
 *   - What this checks is **the shape of one block** (I4, unknown fields, node kinds).
 *   - **Invariants over the whole document (I1 uniqueness, I2 reference resolution, I3 non-emptiness) are checked by `resolved/resolve.ts`**,
 *     because they cannot be judged from a single block.
 *
 * Does not throw. Uses `.safeParse()` instead of `.parse()` and returns a Result
 * (docs/error-handling-strategy.md §1, §5).
 */

import { z } from 'zod'

import { err, ok, type Result } from '../result.ts'
import { HEADING_LEVELS, STANDING_BEARING_KINDS, THEOREM_LIKE_KINDS, THEOREM_STANDINGS } from './block.ts'
import type { Block, Note, StandingBearingKind, TheoremLikeKind } from './block.ts'
import { diagramIssuesOf } from './diagram.ts'
import type { DocumentStructure } from './document-structure.ts'

export type ValidationIssue = { path: string; message: string }

const issuesOf = (error: z.ZodError, prefix: string): ValidationIssue[] =>
  error.issues.map((issue) => ({
    path: [prefix, ...issue.path.map(String)].filter((part) => part !== '').join('.'),
    message: issue.message,
  }))

/** The nodes that can be written in a diagram title (only running text and inline math). */
const diagramLabelSchema = z
  .array(
    z.discriminatedUnion('type', [
      z.object({ type: z.literal('text'), value: z.string() }).strict(),
      z.object({ type: z.literal('math'), tex: z.string() }).strict(),
    ]),
  )
  .min(1)

/** Nodes. States at runtime too that the vocabulary is closed. */
const nodeSchema: z.ZodType<unknown> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), value: z.string() }).strict(),
    z.object({ type: z.literal('math'), tex: z.string() }).strict(),
    z.object({ type: z.literal('displayMath'), tex: z.string() }).strict(),
    z.object({ type: z.literal('todo'), value: z.string() }).strict(),
    z
      .object({ type: z.literal('image'), assetKey: z.string().min(1), alt: z.string().min(1) })
      .strict(),
    z
      .object({ type: z.literal('ref'), target: z.string().min(1), label: z.string().optional() })
      .strict(),
    // Whether citation keys **exist** is the job of the renderer, which can read the `.bib`. Here only the shape is checked,
    // and only "a citation without a cited work" (an empty array) is rejected, since it is meaningless.
    z
      .object({
        type: z.literal('cite'),
        keys: z.array(z.string().min(1)).min(1),
        note: z.string().optional(),
      })
      .strict(),
    z.object({ type: z.literal('paragraph'), children: z.array(nodeSchema) }).strict(),
    z.object({ type: z.literal('list'), items: z.array(z.array(nodeSchema)) }).strict(),
    z
      .object({
        type: z.literal('diagram'),
        groups: z.array(z.object({ id: z.string().min(1), title: diagramLabelSchema }).strict()),
        boxes: z.array(
          z
            .object({
              id: z.string().min(1),
              title: diagramLabelSchema,
              group: z.string().min(1).optional(),
              column: z.number().finite().nonnegative(),
              row: z.number().int().nonnegative(),
            })
            .strict(),
        ),
        edges: z.array(z.object({ from: z.string().min(1), to: z.string().min(1) }).strict()),
      })
      .strict(),
  ]).superRefine((node, context) => {
    // References and uniqueness closed within the diagram (the shape has already been verified above).
    if (node.type !== 'diagram') return
    for (const issue of diagramIssuesOf(node)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: [...issue.path], message: issue.message })
    }
  }),
)

/** At least one of `text` and `tex` is required (I4). Same shape as the union on the type side. */
const titleContentSchema = z.union([
  z.object({ text: z.string(), tex: z.string().optional() }).strict(),
  z.object({ text: z.string().optional(), tex: z.string() }).strict(),
])

const originSchema = z.object({ path: z.string(), ordinal: z.number().int().positive() }).strict()

const blockBaseShape = {
  id: z.string().min(1),
  labels: z.array(z.string().min(1)),
  origin: originSchema.optional(),
}

const headingSchema = z
  .object({
    ...blockBaseShape,
    kind: z.literal('heading'),
    // The type side is a literal union of 1..6. At runtime it is checked as a range (the same set is not written in two ways).
    level: z
      .number()
      .int()
      .min(Math.min(...HEADING_LEVELS))
      .max(Math.max(...HEADING_LEVELS)),
    title: titleContentSchema,
  })
  .strict()

const figureSchema = z
  .object({
    ...blockBaseShape,
    kind: z.literal('figure'),
    content: z.array(nodeSchema),
    caption: z.array(nodeSchema).optional(),
  })
  .strict()

export type RuntimeSchema<L extends string, M> = {
  /** Validates one block. `where` is the location shown in diagnostics (a file name, etc.). */
  validateBlock: (value: unknown, where: string) => Result<Block<L, M>, ValidationIssue[]>
  /** Validates a block list. Collects and returns all errors (does not stop at the first one). */
  validateBlocks: (values: unknown, where: string) => Result<readonly Block<L, M>[], ValidationIssue[]>
  validateNote: (value: unknown, where: string) => Result<Note<L>, ValidationIssue[]>
  validateNotes: (values: unknown, where: string) => Result<readonly Note<L>[], ValidationIssue[]>
  /** Validates the recursive structure of sections and element groups. */
  validateDocumentStructure: (
    value: unknown,
    where: string,
  ) => Result<DocumentStructure<L, M>, ValidationIssue[]>
}

/**
 * Creates a runtime schema that incorporates the project-specific metadata `MetaShape`.
 *
 * Only the keys declared here are added to the allowed keys of the "unknown field" check.
 * Writing an undeclared key is rejected by `.strict()`. This blocks the accident where content is silently
 * discarded because of a typo (the same class of accident in which the predecessor implementation lost two proofs).
 */
export const createRuntimeSchema = <
  L extends string = string,
  M = unknown,
  MetaShape extends z.ZodRawShape = Record<string, never>,
>(config?: {
  blockMeta?: MetaShape
  /**
   * How to treat undeclared metadata keys. The default is `reject`.
   *
   * `reject` ... rejects unknown keys. **This is for the side that owns the vocabulary (the author's project).**
   *            The purpose is to block the accident where `proof` is mistyped as `proofs` and the content is silently discarded.
   * `passthrough` ... passes unknown keys through as is. **This is for the side that does not own the vocabulary (a generic
   *            viewer, etc., which reads documents from any project).** It has no way of knowing the key names, so
   *            rejecting would not detect typos; it would only make correct documents unreadable.
   *            Values are not checked (interpreting their meaning is the job of the vocabulary owner's validation tools).
   *
   * The default is `reject` so that "the looser check" does not become the default.
   */
  unknownBlockMeta?: 'reject' | 'passthrough'
}): RuntimeSchema<L, M> => {
  const metaShape = config?.blockMeta ?? ({} as MetaShape)

  const theoremLikeBaseShape = {
    ...blockBaseShape,
    ...metaShape,
    title: titleContentSchema.nullish(),
    statement: z.array(nodeSchema),
    proof: z.array(nodeSchema).optional(),
  }

  // Only claim-like kinds can declare a standing (main theorem / sub-theorem). In the schema for definitions,
  // remarks, and notes, `standing` is explicitly declared as "a key that must not have a value".
  // Leaving it to `.strict()` would let it slip through under `passthrough` (a reader that does not own the vocabulary).
  const standingBearingObject = z.object({
    ...theoremLikeBaseShape,
    kind: z.enum(STANDING_BEARING_KINDS),
    standing: z.enum(THEOREM_STANDINGS).optional(),
  })
  const unrankedObject = z.object({
    ...theoremLikeBaseShape,
    kind: z.enum(
      THEOREM_LIKE_KINDS.filter(
        (kind): kind is Exclude<TheoremLikeKind, StandingBearingKind> =>
          !STANDING_BEARING_KINDS.includes(kind as StandingBearingKind),
      ) as unknown as [string, ...string[]],
    ),
    standing: z
      .undefined({
        error: `only ${STANDING_BEARING_KINDS.join(' / ')} can declare standing (the main theorem / sub-theorem standing)`,
      })
      .optional(),
  })
  // Headings and figures are designed not to have metadata, so they always stay strict.
  // Unknown keys are passed through only for "theorem-like blocks that can carry metadata".
  const relaxed = config?.unknownBlockMeta === 'passthrough'
  const standingBearingSchema = relaxed
    ? standingBearingObject.passthrough()
    : standingBearingObject.strict()
  const unrankedSchema = relaxed ? unrankedObject.passthrough() : unrankedObject.strict()

  const noteSchema = z
    .object({
      id: z.string().min(1),
      targets: z.array(z.string().min(1)).min(1),
      title: titleContentSchema.nullish(),
      origin: originSchema.optional(),
      body: z.array(nodeSchema),
    })
    .strict()

  const validateBlock = (value: unknown, where: string): Result<Block<L, M>, ValidationIssue[]> => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return err([{ path: where, message: 'a block must be an object' }])
    }
    const kind = (value as { kind?: unknown }).kind
    const id = (value as { id?: unknown }).id
    const at = typeof id === 'string' ? `${where}:${id}` : where
    // Dispatch on kind first. Parsing as a union yields a diagnostic "matches none of the candidates",
    // which makes it impossible to tell which field is wrong.
    const parsed =
      kind === 'heading'
        ? headingSchema.safeParse(value)
        : kind === 'figure'
          ? figureSchema.safeParse(value)
          : STANDING_BEARING_KINDS.includes(kind as StandingBearingKind)
            ? standingBearingSchema.safeParse(value)
            : unrankedSchema.safeParse(value)
    if (!parsed.success) return err(issuesOf(parsed.error, at))
    return ok(parsed.data as Block<L, M>)
  }

  const validateNote = (value: unknown, where: string): Result<Note<L>, ValidationIssue[]> => {
    const id = (value as { id?: unknown } | null)?.id
    const at = typeof id === 'string' ? `${where}:${id}` : where
    const parsed = noteSchema.safeParse(value)
    if (!parsed.success) return err(issuesOf(parsed.error, at))
    // At runtime the label union type `L` does not exist (types are erased). Here we verify at runtime only
    // "one or more strings", and the narrowing to `L` happens only in this one place at the boundary.
    // Whether the labels exist is judged by `resolve`, which looks at the whole document (I2).
    return ok(parsed.data as unknown as Note<L>)
  }

  const validateEach = <T>(
    values: unknown,
    where: string,
    validateOne: (value: unknown, where: string) => Result<T, ValidationIssue[]>,
  ): Result<readonly T[], ValidationIssue[]> => {
    if (!Array.isArray(values)) {
      return err([{ path: where, message: 'must be an array' }])
    }
    const data: T[] = []
    const issues: ValidationIssue[] = []
    values.forEach((value, index) => {
      const result = validateOne(value, `${where}[${index}]`)
      if (result.success) data.push(result.data)
      else issues.push(...result.error)
    })
    return issues.length > 0 ? err(issues) : ok(data)
  }

  const validateDocumentStructure = (
    value: unknown,
    where: string,
  ): Result<DocumentStructure<L, M>, ValidationIssue[]> => {
    const issues: ValidationIssue[] = []
    const recordOf = (candidate: unknown, path: string): Record<string, unknown> | null => {
      if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
        issues.push({ path, message: 'must be an object' })
        return null
      }
      return candidate as Record<string, unknown>
    }
    const exactKeys = (record: Record<string, unknown>, allowed: readonly string[], path: string): void => {
      for (const key of Object.keys(record)) {
        if (!allowed.includes(key)) issues.push({ path: `${path}.${key}`, message: 'unknown field' })
      }
    }
    const validateTitle = (title: unknown, path: string): void => {
      const result = validateBlock(
        { id: '__title__', kind: 'heading', level: 1, labels: [], title },
        path,
      )
      if (!result.success) issues.push(...result.error.map((issue) => ({ ...issue, path })))
    }
    const validateBlockAt = (
      candidate: unknown,
      path: string,
      permittedKinds: readonly string[],
    ): void => {
      const result = validateBlock(candidate, path)
      if (!result.success) {
        issues.push(...result.error)
        return
      }
      if (!permittedKinds.includes(result.data.kind)) {
        issues.push({ path: `${path}.kind`, message: `must be one of ${permittedKinds.join(' / ')}` })
      }
    }
    const validateGroupMember = (candidate: unknown, path: string): void => {
      const member = recordOf(candidate, path)
      if (member === null) return
      exactKeys(member, ['role', 'element'], path)
      if (member.role === 'subgroup') validateGroup(member.element, `${path}.element`)
      else if (member.role === 'prerequisiteDefinition') validateBlockAt(member.element, `${path}.element`, ['definition'])
      else if (member.role === 'supportingClaim') validateBlockAt(member.element, `${path}.element`, ['theorem', 'claim'])
      else if (member.role === 'explanation') validateBlockAt(member.element, `${path}.element`, ['remark', 'note', 'overview'])
      else if (member.role === 'figure') validateBlockAt(member.element, `${path}.element`, ['figure'])
      else issues.push({ path: `${path}.role`, message: 'unknown role within a group' })
    }
    const validateMembers = (candidate: unknown, path: string): void => {
      if (candidate === undefined) return
      if (!Array.isArray(candidate)) {
        issues.push({ path, message: 'must be an array' })
        return
      }
      candidate.forEach((member, index) => validateGroupMember(member, `${path}[${index}]`))
    }
    const validateGroup = (candidate: unknown, path: string): void => {
      const group = recordOf(candidate, path)
      if (group === null) return
      exactKeys(group, ['kind', 'id', 'title', 'beforeFocus', 'focus', 'afterFocus'], path)
      if (group.kind !== 'elementGroup') issues.push({ path: `${path}.kind`, message: 'must be elementGroup' })
      if (typeof group.id !== 'string' || group.id.length === 0) issues.push({ path: `${path}.id`, message: 'must be a non-empty string' })
      if (group.title !== undefined) validateTitle(group.title, `${path}.title`)
      validateMembers(group.beforeFocus, `${path}.beforeFocus`)
      validateBlockAt(group.focus, `${path}.focus`, ['theorem', 'claim', 'definition'])
      validateMembers(group.afterFocus, `${path}.afterFocus`)
    }
    const validateSectionMember = (candidate: unknown, path: string): void => {
      const member = recordOf(candidate, path)
      if (member === null) return
      exactKeys(member, ['role', 'element'], path)
      if (member.role === 'subsection') validateSection(member.element, `${path}.element`)
      else if (member.role === 'primary' || member.role === 'supporting') validateGroup(member.element, `${path}.element`)
      else if (member.role === 'exposition') validateBlockAt(member.element, `${path}.element`, ['remark', 'note', 'overview', 'figure'])
      else issues.push({ path: `${path}.role`, message: 'unknown role within a section' })
    }
    const validateSection = (candidate: unknown, path: string): void => {
      const section = recordOf(candidate, path)
      if (section === null) return
      exactKeys(section, ['kind', 'id', 'labels', 'title', 'children'], path)
      if (section.kind !== 'section') issues.push({ path: `${path}.kind`, message: 'must be section' })
      const headingResult = validateBlock(
        { id: section.id, kind: 'heading', level: 1, labels: section.labels, title: section.title },
        path,
      )
      if (!headingResult.success) issues.push(...headingResult.error)
      if (!Array.isArray(section.children)) issues.push({ path: `${path}.children`, message: 'must be an array' })
      else section.children.forEach((member, index) => validateSectionMember(member, `${path}.children[${index}]`))
    }

    const document = recordOf(value, where)
    if (document !== null) {
      exactKeys(document, ['kind', 'sections'], where)
      if (document.kind !== 'documentStructure') issues.push({ path: `${where}.kind`, message: 'must be documentStructure' })
      if (!Array.isArray(document.sections)) issues.push({ path: `${where}.sections`, message: 'must be an array' })
      else document.sections.forEach((section, index) => validateSection(section, `${where}.sections[${index}]`))
    }
    return issues.length > 0 ? err(issues) : ok(value as DocumentStructure<L, M>)
  }

  return {
    validateBlock,
    validateBlocks: (values, where) => validateEach(values, where, validateBlock),
    validateNote,
    validateNotes: (values, where) => validateEach(values, where, validateNote),
    validateDocumentStructure,
  }
}
