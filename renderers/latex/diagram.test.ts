import assert from 'node:assert/strict'
import { test } from 'node:test'

import { diagram, math } from '../../domain-model/structured-text/node.ts'
import { layoutDiagram, type DiagramLayout } from '../diagram/layout.ts'
import { DIAGRAM_TIKZ_PREAMBLE, renderDiagramTikz } from './diagram.ts'

const layout = ((): DiagramLayout => {
  const result = layoutDiagram(
    diagram({
      groups: [{ id: 'g', title: ['Part'] }],
      boxes: [
        { id: 'a', title: ['Chapter ', math('V^{(+)}')], group: 'g', column: 0, row: 0 },
        { id: 'b', title: ['Next chapter'], group: 'g', column: 1, row: 1 },
      ],
      edges: [{ from: 'a', to: 'b' }],
    }),
  )
  if (!result.success) assert.fail(JSON.stringify(result.error))
  return result.data
})()

const renderLabel = (title: Parameters<Parameters<typeof renderDiagramTikz>[1]>[0]): string =>
  title.map((part) => (part.type === 'text' ? part.value : `$${part.tex}$`)).join('')

test('uses the same coordinates as HTML directly as TikZ coordinates with the y axis pointing down', () => {
  const tikz = renderDiagramTikz(layout, renderLabel, { maxWidthPt: 10_000, maxHeightPt: 10_000 })
  assert.match(tikz, /^\\begin\{tikzpicture\}\[x=1pt,y=-1pt/)
  const edge = layout.edges[0]
  assert.ok(edge !== undefined)
  const shaft = edge.shaft.map((point) => `(${point.x},${point.y})`).join(' -- ')
  assert.ok(tikz.includes(`\\draw ${shaft};`))
  assert.match(tikz, /\$V\^\{\(\+\)\}\$/)
  assert.match(tikz, /\\end\{tikzpicture\}$/)
})

test('when wider than the type area, coordinates and font size are shrunk by the same factor', () => {
  const maxWidthPt = layout.width / 2
  const tikz = renderDiagramTikz(layout, renderLabel, { maxWidthPt, maxHeightPt: 10_000 })
  assert.match(tikz, /\[x=0\.5pt,y=-0\.5pt/)
  const size = layout.metrics.labelFontSize / 2
  assert.ok(tikz.includes(`\\fontsize{${size}}`))
})

test('when taller than the type area, everything is likewise shrunk by the same factor to fit the height', () => {
  const tikz = renderDiagramTikz(layout, renderLabel, { maxWidthPt: 10_000, maxHeightPt: layout.height / 4 })
  assert.match(tikz, /\[x=0\.25pt,y=-0\.25pt/)
})

test('box titles go through the line-balancing definition and do not use the alignment (center) that scatters Japanese inter-character spacing', () => {
  const tikz = renderDiagramTikz(layout, renderLabel, { maxWidthPt: 10_000, maxHeightPt: 10_000 })
  const box = layout.boxes[0]
  assert.ok(box !== undefined)
  assert.ok(tikz.includes(`{\\sldiagramlabel{${box.textRect.width}pt}{Chapter $V^{(+)}$}}`))
  assert.doesNotMatch(tikz, /align=center/)
  assert.match(DIAGRAM_TIKZ_PREAMBLE, /\\newcommand\{\\sldiagramlabel\}\[2\]/)
})

test('does not depend on libraries (arrowheads fill precomputed triangles)', () => {
  const tikz = renderDiagramTikz(layout, renderLabel, { maxWidthPt: 400, maxHeightPt: 400 })
  assert.doesNotMatch(tikz, /->|-Stealth|-latex/)
  assert.match(tikz, /\\fill \([^)]*\) -- \([^)]*\) -- \([^)]*\) -- cycle;/)
})
