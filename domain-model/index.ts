/**
 * The public surface of the domain model. **It is the lowest layer of this system and depends on nothing.**
 *
 * It has three layers (docs/domain-model.md §5):
 *   L1 input language       ... structured-text/ (blocks, nodes, labels, notes)
 *   L2 document aggregate   ... entities/ and api-contract/ (documents, revisions, segments)
 *   L3 resolved document    ... resolved/ (a format-neutral intermediate representation after numbering and reference resolution)
 *
 * Renderers are modules that sit on top of this, not the other way around.
 */

export { assertNever, err, ok, type Result } from './result.ts'

// --- L1: input language ------------------------------------------------------
export {
  BLOCK_KINDS,
  DEFAULT_THEOREM_STANDING,
  HEADING_LEVELS,
  STANDING_BEARING_KINDS,
  THEOREM_LIKE_KINDS,
  THEOREM_STANDINGS,
  isHeadingBlock,
  standingOf,
  type Block,
  type BlockKind,
  type FigureBlock,
  type FigureKind,
  type HeadingBlock,
  type HeadingKind,
  type HeadingLevel,
  type Note,
  type Origin,
  type StandingBearingBlock,
  type StandingBearingKind,
  type TheoremLikeBlock,
  type TheoremLikeKind,
  type TheoremStanding,
  type UnrankedTheoremLikeBlock,
  type Title,
  type TitleContent,
} from './structured-text/block.ts'

export {
  BCP_47_LOCALE_PATTERN,
  canonicalLocaleOf,
  localeRuntimeSchema,
  type Locale,
} from './structured-text/locale.ts'

export {
  NODE_TYPES,
  cite,
  diagram,
  displayMath,
  image,
  list,
  math,
  paragraph,
  text,
  todo,
  type CiteNode,
  type DiagramBox,
  type DiagramEdge,
  type DiagramGroup,
  type DiagramLabelInput,
  type DiagramLabelNode,
  type DiagramNode,
  type DisplayMathNode,
  type ImageNode,
  type InlineInput,
  type ListNode,
  type MathNode,
  type Node,
  type NodeType,
  type ParagraphNode,
  type RefNode,
  type TextNode,
  type TodoNode,
} from './structured-text/node.ts'

export { diagramIssuesOf, type DiagramIssue } from './structured-text/diagram.ts'

export {
  createStructuredTextSchema,
  type StructuredTextSchema,
} from './structured-text/schema-factory.ts'

export {
  compileDocumentStructure,
  type AssertionBlock,
  type BlocksOfDocumentStructure,
  type BlocksOfElementGroup,
  type BlocksOfSection,
  type BlocksOfSections,
  type CompiledDocumentStructure,
  type CompiledElementGroup,
  type CompiledSection,
  type DefinitionBlock,
  type DocumentStructure,
  type DocumentStructureError,
  type ElementGroup,
  type ExpositoryBlock,
  type FocalBlock,
  type GroupMember,
  type GroupSupportRole,
  type RemarkBlock,
  type Section,
  type SectionGroupRole,
  type SectionMember,
} from './structured-text/document-structure.ts'

export {
  createRuntimeSchema,
  type RuntimeSchema,
  type ValidationIssue,
} from './structured-text/validate.ts'

export type {
  Assert,
  AssertNoDuplicate,
  BlockIdsOf,
  FindDuplicate,
  Identified,
  IdentifiedNote,
  LabelsOf,
  NoDuplicateBlockId,
  NoDuplicateLabel,
  NoDuplicateNoteId,
  NoteIdsOf,
} from './structured-text/uniqueness.ts'

// --- L3: resolved document ---------------------------------------------------
export {
  DEFAULT_NUMBERING_POLICY,
  type CounterKey,
  type HeadingStartNumber,
  type NumberingPolicy,
} from './resolved/numbering.ts'

export {
  resolve,
  resolveTolerantly,
  type ResolveDiagnostic,
  type ResolveError,
  type ResolveOptions,
  type Resolution,
  type RevisionSnapshot,
  type SegmentKey,
  type SegmentSnapshot,
} from './resolved/resolve.ts'

export {
  availableLocalesOf,
  asSingleLocaleRevision,
  structuralNodesOf,
  validateLocalizedRevision,
  validateLocalizedRevisionSnapshot,
  type DivergenceVerdict,
  type LocalizationAllowance,
  type LocalizationAllowances,
  type LocalizedRevision,
  type LocalizedRevisionSnapshot,
  type LocalizationIssue,
  type LocalizationValidationError,
  type MissingTranslationError,
  type StructuralNode,
  type TranslationDivergence,
} from './resolved/localized-revision.ts'

export {
  resolveLocalized,
  resolveLocalizedTolerantly,
  type LocalizedResolution,
  type LocalizedResolveError,
  type LocalizedResolvedDocument,
} from './resolved/resolve-localized.ts'

export type {
  Audience,
  BlockNumber,
  OutlineEntry,
  ResolvedBlock,
  ResolvedDocument,
  ResolvedFigure,
  ResolvedHeading,
  ResolvedNode,
  ResolvedNote,
  ResolvedRef,
  ResolvedTheoremLike,
  RevisionNumber,
  UnresolvedRef,
} from './resolved/resolved-document.ts'

// --- L2: delivery and upload contract of the live site ------------------------
export type {
  DocumentManifest,
  GetFragmentError,
  GetLocalizedManifestError,
  GetLocalizedManifestInput,
  GetManifestError,
  LocalizedDocumentManifest,
  LiveEvent,
  UploadLocalizedSegmentsError,
  UploadLocalizedSegmentsInput,
  UploadSegmentsError,
  UploadSegmentsInput,
} from './api-contract/live-site.ts'

export {
  parseGetLocalizedManifestInput,
} from './api-contract/live-site.ts'
