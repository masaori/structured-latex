/**
 * L1 (input language): the nodes that make up the body of a block.
 *
 * The vocabulary is closed. **Only this system can add node kinds**; consumers
 * (themes, project-specific metadata) cannot (docs/domain-model.md §8.3),
 * because adding one forces every render target to support it.
 *
 * The type parameter `L` is instantiated with the union type of "the labels that actually exist in the document".
 * The default `string` is a loose form for contexts without label binding (the receiving side, the validating side);
 * in the context where authors write, it is always instantiated with the generated union type.
 */

export type TextNode = { type: 'text'; value: string }
export type MathNode = { type: 'math'; tex: string }
export type DisplayMathNode = { type: 'displayMath'; tex: string }
export type TodoNode = { type: 'todo'; value: string }

/**
 * Image. **The content lives outside the source of truth**, so the source of truth holds only the asset name (`assetKey`).
 * A path relative to the LaTeX build directory and a Web delivery URL follow different resolution rules,
 * so resolution belongs to the asset resolver passed to the renderer (a separation so that the source of truth does not know output formats; §7.1).
 *
 * `alt` is required, so that no element that cannot degrade to a text-only context enters the source of truth
 * (§7.4 criterion 2: every target can express it, with degradation).
 */
export type ImageNode = { type: 'image'; assetKey: string; alt: string }

/** Cross-reference. The target is only an existing label (a nonexistent label fails at compile time). */
export type RefNode<L extends string = string> = {
  type: 'ref'
  target: L
  /** Overrides the display text of the reference. When omitted, the theme's numbering rules decide. */
  label?: string
}

/**
 * Bibliographic citation. **The target is outside the document** (a key in a BibTeX database), so it is a kind separate from `RefNode`.
 * The target of a `RefNode` is a label that exists in the same document and can be bound by the type. A citation key belongs
 * to a `.bib` outside the source of truth, so it cannot be bound by the type; checking that it exists is the job of the renderer (which can read the `.bib`).
 *
 * `keys` **cannot be empty** (a citation without a cited work is meaningless; runtime validation rejects it).
 * Multiple keys are output together as one citation (LaTeX's `\cite{a,b}`).
 *
 * `note` is a location specifier ("Theorem 3.1", etc.). It corresponds to the optional argument of LaTeX's `\cite[note]{keys}`.
 */
export type CiteNode = { type: 'cite'; keys: readonly string[]; note?: string }

export type ParagraphNode<L extends string = string> = {
  type: 'paragraph'
  children: readonly Node<L>[]
}

export type ListNode<L extends string = string> = {
  type: 'list'
  items: readonly (readonly Node<L>[])[]
}

/**
 * The nodes that can be written in a diagram title: only running text and inline math.
 *
 * Cross-references, citations, and lists cannot be placed in a title because a title is a short name that fits in a box.
 * Allowing references would force the resolved document (`resolved/`) to resolve references inside diagrams,
 * but there is no actual case of a box name pointing to another block.
 */
export type DiagramLabelNode = TextNode | MathNode

/** A diagram group. Encloses several boxes together and gives them a title. */
export type DiagramGroup = {
  id: string
  title: readonly DiagramLabelNode[]
}

/**
 * A diagram box. **The author decides its position on a grid** (`column` is the column, `row` is the row; rows are 0, 1, 2, ... from the top).
 * There is no automatic layout because if the author decides the arrangement of edges, no twisting occurs.
 * A column may be fractional (to place a box between columns). A row is an integer, and edges go from an upper row to a lower row.
 */
export type DiagramBox = {
  id: string
  title: readonly DiagramLabelNode[]
  /** The id of the group it belongs to. Omitted for a box not in any group. */
  group?: string
  column: number
  row: number
}

/** A diagram edge. Goes from the `from` box to the `to` box. */
export type DiagramEdge = { from: string; to: string }

/**
 * A diagram made of boxes, groups, and edges. The content is written as structure and holds no coordinates.
 * The coordinates are computed from the author's grid positions in one place shared by the renderers (`renderers/diagram/`).
 *
 * It can degrade to a text-only context (listing the box titles and the ends of the edges exhausts its content),
 * so it has no alternative text `alt` like an image node does (docs/domain-model.md §7.4 criterion 2).
 */
export type DiagramNode = {
  type: 'diagram'
  groups: readonly DiagramGroup[]
  boxes: readonly DiagramBox[]
  edges: readonly DiagramEdge[]
}

export type Node<L extends string = string> =
  | TextNode
  | MathNode
  | DisplayMathNode
  | TodoNode
  | ImageNode
  | RefNode<L>
  | CiteNode
  | ParagraphNode<L>
  | ListNode<L>
  | DiagramNode

/** All node kinds. Used by runtime validation and to state that the vocabulary is closed. */
export const NODE_TYPES = [
  'text',
  'math',
  'displayMath',
  'todo',
  'image',
  'ref',
  'cite',
  'paragraph',
  'list',
  'diagram',
] as const satisfies readonly Node['type'][]

export type NodeType = (typeof NODE_TYPES)[number]

/** An input type that allows plain strings to be written as children of paragraphs and lists. */
export type InlineInput<L extends string = string> = string | Node<L>

export const text = (value: string): TextNode => ({ type: 'text', value })

/**
 * Inline math. `tex` must be in **the common subset of LaTeX and KaTeX**
 * (docs/domain-model.md §7.3 / open question D-1). Input outside the subset is rejected at the generation stage.
 */
export const math = (tex: string): MathNode => ({ type: 'math', tex })

/** Display math. The constraints are the same as for `math`. */
export const displayMath = (tex: string): DisplayMathNode => ({ type: 'displayMath', tex })

/** The fact of being unfinished itself. It is semantics, not presentation, so it is in the source of truth (§7.2). */
export const todo = (value: string): TodoNode => ({ type: 'todo', value })

/** Image. `assetKey` is the asset name; where the content lives is resolved per target. */
export const image = (assetKey: string, alt: string): ImageNode => ({
  type: 'image',
  assetKey,
  alt,
})

/**
 * Bibliographic citation. `keys` are BibTeX keys. **An empty array is forbidden** (runtime validation rejects it.
 * The type does not forbid an empty array because, other than rest parameters, there is no type that plainly
 * expresses non-emptiness of `readonly string[]`, and with rest parameters `note` could no longer come after).
 */
export const cite = (keys: readonly string[], note?: string): CiteNode =>
  note === undefined ? { type: 'cite', keys } : { type: 'cite', keys, note }

const normalize = <L extends string>(children: readonly InlineInput<L>[]): readonly Node<L>[] =>
  children.map((child) => (typeof child === 'string' ? text(child) : child))

export const paragraph = <L extends string = string>(
  children: readonly InlineInput<L>[],
): ParagraphNode<L> => ({ type: 'paragraph', children: normalize(children) })

export const list = <L extends string = string>(
  items: readonly (readonly InlineInput<L>[])[],
): ListNode<L> => ({ type: 'list', items: items.map(normalize) })

/** Input for a diagram title. A plain string is treated as running text. */
export type DiagramLabelInput = string | DiagramLabelNode

/** A title has one or more nodes (a box or group with an empty title points to nothing). */
type DiagramTitleInput = readonly [DiagramLabelInput, ...DiagramLabelInput[]]

const normalizeDiagramLabel = (
  title: readonly DiagramLabelInput[],
): readonly DiagramLabelNode[] =>
  title.map((part) => (typeof part === 'string' ? text(part) : part))

/**
 * Diagram. **References to group and box ids are bound by the type**:
 * a box's `group` can only be the id of a declared group, and an edge's `from` / `to` only the id of a declared box
 * (a typo fails at compile time with TS2322).
 *
 * Duplicate ids, duplicate positions, and upward edges are not rejected by the type but by runtime validation (`diagramIssuesOf`).
 * Rejecting them by type would require writing duplicate detection over the whole id list as a recursive type, taking on
 * the same depth problem (TS2589) as duplicate detection in `defineBlocks` for every diagram.
 */
export const diagram = <const GroupId extends string, const BoxId extends string>(spec: {
  groups: readonly { id: GroupId; title: DiagramTitleInput }[]
  boxes: readonly {
    id: BoxId
    title: DiagramTitleInput
    group?: NoInfer<GroupId>
    column: number
    row: number
  }[]
  edges: readonly { from: NoInfer<BoxId>; to: NoInfer<BoxId> }[]
}): DiagramNode => ({
  type: 'diagram',
  groups: spec.groups.map((group) => ({ id: group.id, title: normalizeDiagramLabel(group.title) })),
  boxes: spec.boxes.map((box) => ({
    id: box.id,
    title: normalizeDiagramLabel(box.title),
    ...(box.group === undefined ? {} : { group: box.group }),
    column: box.column,
    row: box.row,
  })),
  edges: spec.edges.map((edge) => ({ from: edge.from, to: edge.to })),
})
