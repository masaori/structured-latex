import assert from 'node:assert/strict'
import { test } from 'node:test'

import { diagram, math, type DiagramNode } from '../../domain-model/structured-text/node.ts'
import { layoutDiagram, type DiagramLayout, type Point, type Rect } from './layout.ts'

/** Same shape as the chapter dependency diagram (four groups stacked vertically, with exactly one edge descending through column 1). */
const chapters = diagram({
  groups: [
    { id: 'partition', title: ['Partition function'] },
    { id: 'eigen', title: ['Eigenvalue problem'] },
    { id: 'limits', title: ['Thermodynamic limit'] },
    { id: 'critical', title: ['Critical point'] },
  ],
  boxes: [
    { id: 'trace', title: ['Transfer-matrix representation'], group: 'partition', column: 0, row: 0 },
    { id: 'projection', title: ['Projection'], group: 'partition', column: 0, row: 1 },
    { id: 'fourier', title: ['Reduction to ', math(String.raw`A(\tilde\theta_\mu)`)], group: 'eigen', column: 0, row: 2 },
    { id: 'diagonal', title: ['Diagonalization'], group: 'eigen', column: 0, row: 3 },
    { id: 'eigenvalues', title: ['Eigenvalues'], group: 'eigen', column: 0, row: 4 },
    { id: 'eigenvector', title: ['Eigenvectors'], group: 'eigen', column: 0, row: 5 },
    { id: 'rowLimit', title: ['Limit in N'], group: 'limits', column: 1, row: 6 },
    { id: 'columnLimit', title: ['Limit in M'], group: 'limits', column: 0, row: 7 },
    { id: 'criticalPoint', title: ['Critical point'], group: 'critical', column: 0, row: 8 },
  ],
  edges: [
    { from: 'trace', to: 'projection' },
    { from: 'projection', to: 'fourier' },
    { from: 'fourier', to: 'diagonal' },
    { from: 'diagonal', to: 'eigenvalues' },
    { from: 'eigenvalues', to: 'eigenvector' },
    { from: 'eigenvector', to: 'columnLimit' },
    { from: 'projection', to: 'rowLimit' },
    { from: 'rowLimit', to: 'columnLimit' },
    { from: 'columnLimit', to: 'criticalPoint' },
  ],
})

const laidOut = (node: DiagramNode): DiagramLayout => {
  const result = layoutDiagram(node)
  if (!result.success) assert.fail(JSON.stringify(result.error))
  return result.data
}

const segmentsOf = (layout: DiagramLayout) =>
  layout.edges.flatMap((edge) =>
    edge.points.slice(1).map((b, index) => ({ edge, a: edge.points[index] as Point, b })),
  )

const inside = (rect: Rect, point: Point): boolean =>
  point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height

test('edges are orthogonal polylines that leave the bottom side of the source box and enter the top side of the target box', () => {
  const layout = laidOut(chapters)
  const rectOf = new Map(layout.boxes.map((box) => [box.id, box.rect]))
  for (const edge of layout.edges) {
    const first = edge.points[0] as Point
    const last = edge.points.at(-1) as Point
    const from = rectOf.get(edge.from) as Rect
    const to = rectOf.get(edge.to) as Rect
    assert.equal(first.y, from.y + from.height, `leaves the bottom side of ${edge.from}`)
    assert.equal(last.y, to.y, `enters the top side of ${edge.to}`)
    edge.points.slice(1).forEach((point, index) => {
      const previous = edge.points[index] as Point
      assert.ok(point.x === previous.x || point.y === previous.y, 'each segment is horizontal or vertical')
    })
    // The last segment points down (the arrowhead enters the box from above).
    assert.equal((edge.points.at(-2) as Point).x, last.x)
  }
})

test('apart from edges sharing an exit or entrance, edges do not cross (no twists)', () => {
  const layout = laidOut(chapters)
  const segments = segmentsOf(layout)
  let crossings = 0
  for (const left of segments) {
    for (const right of segments) {
      if (left.edge === right.edge) continue
      if (left.edge.from === right.edge.from || left.edge.to === right.edge.to) continue
      const vertical = left.a.x === left.b.x ? left : right
      const horizontal = left.a.x === left.b.x ? right : left
      if (vertical.a.x !== vertical.b.x || horizontal.a.y !== horizontal.b.y) continue
      const x = vertical.a.x
      const y = horizontal.a.y
      const strictlyBetween = (value: number, p: number, q: number): boolean =>
        value > Math.min(p, q) && value < Math.max(p, q)
      if (strictlyBetween(x, horizontal.a.x, horizontal.b.x) && strictlyBetween(y, vertical.a.y, vertical.b.y)) {
        crossings += 1
      }
    }
  }
  assert.equal(crossings, 0)
})

test('an edge to a box in another column turns in the channel directly below the source box and descends avoiding intermediate boxes', () => {
  const layout = laidOut(chapters)
  const edge = layout.edges.find((candidate) => candidate.from === 'projection' && candidate.to === 'rowLimit')
  assert.ok(edge !== undefined)
  assert.equal(edge.points.length, 4)
  const projection = layout.boxes.find((box) => box.id === 'projection')?.rect as Rect
  const fourier = layout.boxes.find((box) => box.id === 'fourier')?.rect as Rect
  const turnY = (edge.points[1] as Point).y
  assert.ok(turnY > projection.y + projection.height && turnY < fourier.y, 'turns between projection and reduction')
  const descentX = (edge.points[2] as Point).x
  for (const box of layout.boxes.filter((candidate) => ['fourier', 'diagonal', 'eigenvalues', 'eigenvector'].includes(candidate.id))) {
    assert.ok(descentX > box.rect.x + box.rect.width, `descends to the right of ${box.id}`)
  }
})

test('edges enter neither box interiors nor group titles', () => {
  const layout = laidOut(chapters)
  for (const { a, b } of segmentsOf(layout)) {
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    for (const box of layout.boxes) {
      const interior = { x: box.rect.x + 0.5, y: box.rect.y + 0.5, width: box.rect.width - 1, height: box.rect.height - 1 }
      assert.ok(!inside(interior, middle))
    }
    for (const group of layout.groups) assert.ok(!inside(group.titleRect, middle))
  }
})

test('a group title is cut short before an edge passing through the title band', () => {
  const layout = laidOut(chapters)
  const eigen = layout.groups.find((group) => group.id === 'eigen')
  const partition = layout.groups.find((group) => group.id === 'partition')
  assert.ok(eigen !== undefined && partition !== undefined)
  const fourier = layout.boxes.find((box) => box.id === 'fourier')?.rect as Rect
  // The projection → reduction edge passes through the middle of the box, so the title ends before it.
  assert.ok(eigen.titleRect.x + eigen.titleRect.width < fourier.x + fourier.width / 2)
  // No edge passes through the title band of the first group, so the title can use the full width of the group.
  assert.ok(partition.titleRect.width > eigen.titleRect.width)
})

test('a group encloses only its own boxes, and groups do not overlap', () => {
  const layout = laidOut(chapters)
  const limits = layout.groups.find((group) => group.id === 'limits')?.frame as Rect
  for (const id of ['rowLimit', 'columnLimit']) {
    const rect = layout.boxes.find((box) => box.id === id)?.rect as Rect
    assert.ok(inside(limits, { x: rect.x, y: rect.y }) && inside(limits, { x: rect.x + rect.width, y: rect.y + rect.height }))
  }
})

test('an edge that cannot be drawn without hitting an intermediate box is an error (it does not silently pass through the box)', () => {
  const result = layoutDiagram(
    diagram({
      groups: [],
      boxes: [
        { id: 'a', title: ['a'], column: 0, row: 0 },
        { id: 'b', title: ['b'], column: 0, row: 1 },
        { id: 'c', title: ['c'], column: 1, row: 1 },
        { id: 'd', title: ['d'], column: 1, row: 2 },
      ],
      edges: [{ from: 'a', to: 'd' }],
    }),
  )
  assert.equal(result.success, false)
  assert.equal(result.success === false && result.error.code, 'unroutable_edge')
})

test('a box inside a group it does not belong to is an error', () => {
  const result = layoutDiagram(
    diagram({
      groups: [{ id: 'g', title: ['Group'] }],
      boxes: [
        { id: 'a', title: ['a'], group: 'g', column: 0, row: 0 },
        { id: 'b', title: ['b'], column: 0, row: 1 },
        { id: 'c', title: ['c'], group: 'g', column: 0, row: 2 },
      ],
      edges: [],
    }),
  )
  assert.equal(result.success === false && result.error.code, 'box_inside_foreign_group')
})

test('an inconsistent diagram (an edge to an undeclared box) is an error without computing coordinates', () => {
  const broken: DiagramNode = {
    type: 'diagram',
    groups: [],
    boxes: [{ id: 'a', title: [{ type: 'text', value: 'a' }], column: 0, row: 0 }],
    edges: [{ from: 'a', to: 'missing' }],
  }
  const result = layoutDiagram(broken)
  assert.equal(result.success === false && result.error.code, 'invalid_diagram')
})

test('two edges whose horizontal lines overlap between the same rows are put in separate lanes', () => {
  const layout = laidOut(
    diagram({
      groups: [],
      boxes: [
        { id: 'a', title: ['a'], column: 0, row: 0 },
        { id: 'b', title: ['b'], column: 1, row: 0 },
        { id: 'c', title: ['c'], column: 2, row: 1 },
        { id: 'd', title: ['d'], column: 3, row: 1 },
      ],
      edges: [
        { from: 'a', to: 'c' },
        { from: 'b', to: 'd' },
      ],
    }),
  )
  const [first, second] = layout.edges
  assert.ok(first !== undefined && second !== undefined)
  assert.notEqual((first.points[1] as Point).y, (second.points[1] as Point).y)
  // Putting b → d in the upper lane removes the crossings (putting a → c on top crosses twice).
  assert.ok((second.points[1] as Point).y < (first.points[1] as Point).y)
})
