/**
 * L1 (input language): checks the **internal consistency** of a diagram node.
 *
 * The shape (fields and types) is checked by the runtime schema (`validate.ts`). What this checks is
 * the references and uniqueness closed within one diagram. The types also bind references to groups and boxes
 * (`diagram` in `node.ts`), but this checks them as well for values that do not go through the types (external JSON, etc.).
 *
 * A pure function. Does not throw.
 */

import type { DiagramNode } from './node.ts'

export type DiagramIssue = {
  /** The position within the diagram (`boxes.3.group`, etc.). */
  path: readonly (string | number)[]
  message: string
}

const duplicatesOf = (values: readonly string[]): Set<string> => {
  const seen = new Set<string>()
  const duplicated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) duplicated.add(value)
    seen.add(value)
  }
  return duplicated
}

/**
 * Collects and returns all consistency violations of a diagram (does not stop at the first one).
 *
 * What it checks:
 *   - group ids and box ids are each unique
 *   - the group a box belongs to is declared, and every group has at least one box
 *   - no two boxes are placed at the same grid position (column, row)
 *   - both ends of an edge are declared boxes, an edge does not point to itself, and the same edge is not written twice
 *   - an edge goes from an upper row to a lower row (rows are ranks along the direction of the edges)
 */
export const diagramIssuesOf = (diagram: DiagramNode): DiagramIssue[] => {
  const issues: DiagramIssue[] = []

  const duplicatedGroupIds = duplicatesOf(diagram.groups.map((group) => group.id))
  diagram.groups.forEach((group, index) => {
    if (duplicatedGroupIds.has(group.id)) {
      issues.push({ path: ['groups', index, 'id'], message: `duplicate group id: ${group.id}` })
    }
  })

  const duplicatedBoxIds = duplicatesOf(diagram.boxes.map((box) => box.id))
  const groupIds = new Set(diagram.groups.map((group) => group.id))
  const occupied = new Map<string, string>()
  diagram.boxes.forEach((box, index) => {
    if (duplicatedBoxIds.has(box.id)) {
      issues.push({ path: ['boxes', index, 'id'], message: `duplicate box id: ${box.id}` })
    }
    if (box.group !== undefined && !groupIds.has(box.group)) {
      issues.push({
        path: ['boxes', index, 'group'],
        message: `the group of box ${box.id} is not declared: ${box.group}`,
      })
    }
    const position = `${box.column},${box.row}`
    const owner = occupied.get(position)
    if (owner !== undefined) {
      issues.push({
        path: ['boxes', index],
        message: `box ${owner} and box ${box.id} are at the same position (column ${box.column}, row ${box.row})`,
      })
    } else {
      occupied.set(position, box.id)
    }
  })

  diagram.groups.forEach((group, index) => {
    if (!diagram.boxes.some((box) => box.group === group.id)) {
      issues.push({ path: ['groups', index], message: `group ${group.id} has no boxes` })
    }
  })

  const boxById = new Map(diagram.boxes.map((box) => [box.id, box]))
  const seenEdges = new Set<string>()
  diagram.edges.forEach((edge, index) => {
    const from = boxById.get(edge.from)
    const to = boxById.get(edge.to)
    if (from === undefined) {
      issues.push({ path: ['edges', index, 'from'], message: `the source box of the edge is not declared: ${edge.from}` })
    }
    if (to === undefined) {
      issues.push({ path: ['edges', index, 'to'], message: `the target box of the edge is not declared: ${edge.to}` })
    }
    if (edge.from === edge.to) {
      issues.push({ path: ['edges', index], message: `the edge points to itself: ${edge.from}` })
    }
    const key = `${edge.from}\u0000${edge.to}`
    if (seenEdges.has(key)) {
      issues.push({ path: ['edges', index], message: `the same edge appears twice: ${edge.from} → ${edge.to}` })
    }
    seenEdges.add(key)
    if (from !== undefined && to !== undefined && from.row >= to.row) {
      issues.push({
        path: ['edges', index],
        message:
          `an edge must go from an upper row to a lower row: ${edge.from} (row ${from.row}) → ` +
          `${edge.to} (row ${to.row})`,
      })
    }
  })

  return issues
}
