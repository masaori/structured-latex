import { math, paragraph } from '../../../domain-model/index.ts'
import { defineBlocks } from '../schema.ts'

export default defineBlocks([
  {
    id: 'intro_heading',
    kind: 'heading',
    level: 1,
    labels: ['sec:introduction'],
    title: { text: 'Introduction' },
  },
  {
    id: 'intro_definition_lattice',
    kind: 'definition',
    labels: ['def:lattice'],
    title: { text: 'Lattice' },
    habitat: 'countable',
    statement: [
      paragraph(['The set of pairs of integers ', math(String.raw`\mathbb{Z}^2`), ' is called the lattice.']),
    ],
  },
])
