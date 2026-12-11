import { paragraph } from '../../../domain-model/index.ts'
import { defineNotes } from '../schema.ts'

/**
 * Notes are **not part of the document body** (I5). They are not placed in the publication target.
 * However, id uniqueness and the resolvability of targets are checked regardless of whether the document is published.
 */
export default defineNotes([
  {
    id: 'note_main_theorem_limit_background',
    targets: ['thm:limit'],
    title: { text: 'Background' },
    body: [paragraph(['A memo on how to introduce this theorem in the published text.'])],
  },
])
