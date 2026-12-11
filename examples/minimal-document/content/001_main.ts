import { image, math, paragraph, todo } from '../../../domain-model/index.ts'
import { defineBlocks, ref } from '../schema.ts'

export default defineBlocks([
  {
    id: 'main_heading',
    kind: 'heading',
    level: 1,
    labels: ['sec:main'],
    title: { text: 'Main result' },
  },
  {
    id: 'main_theorem_limit',
    kind: 'theorem',
    labels: ['thm:limit'],
    title: { text: 'Existence of the limit' },
    // Because the uncountable side is declared, the type requires a description of where the escape happens.
    habitat: 'uncountable',
    realEscape: 'ℝ is used where the limit of the free energy is taken',
    statement: [
      paragraph([
        'The limit ',
        math(String.raw`\lim_{n \to \infty} f_n`),
        ' of a quantity defined on ',
        ref('def:lattice'),
        ' exists.',
      ]),
    ],
    proof: [paragraph([todo('The proof will be written in M3')])],
  },
  {
    id: 'main_figure_lattice',
    kind: 'figure',
    labels: ['fig:lattice'],
    content: [image('lattice.png', 'A drawing of part of the two-dimensional lattice')],
    caption: [paragraph(['Part of ', ref('def:lattice'), '.'])],
  },
])
