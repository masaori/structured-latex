import assert from 'node:assert/strict'
import { test } from 'node:test'

import { generateEntities } from '@masaori/zod-to-entity-definitions'

import { allEntities } from '../../domain-model/entities/index.ts'
import { storageAssignments } from '../config/storage.ts'
import { resolveStorage } from './resolve-storage.ts'

const definitions = generateEntities(allEntities)

test('the current storage declarations cover every SSOT entity exactly', () => {
  const result = resolveStorage(definitions, storageAssignments)
  assert.equal(result.success, true)
})

test('a missing declaration is an error (an omission is not silently accepted)', () => {
  const result = resolveStorage(
    definitions,
    storageAssignments.filter((assignment) => assignment.entity !== 'Segment'),
  )
  assert.deepEqual(result, {
    success: false,
    error: { code: 'undeclared_entity', entities: ['Segment'] },
  })
})

test('declaring an entity that is not in the SSOT is an error', () => {
  const result = resolveStorage(definitions, [
    ...storageAssignments,
    { entity: 'Ghost', backend: 'cloud-sql' },
  ])
  assert.deepEqual(result, { success: false, error: { code: 'unknown_entity', entities: ['Ghost'] } })
})

test('a duplicate declaration is an error', () => {
  const result = resolveStorage(definitions, [
    ...storageAssignments,
    { entity: 'Document', backend: 'in-memory' },
  ])
  assert.deepEqual(result, {
    success: false,
    error: { code: 'duplicate_declaration', entities: ['Document'] },
  })
})

test('the authorization principal is declared as a non-persisted projection', () => {
  const result = resolveStorage(definitions, storageAssignments)
  assert.equal(result.success && result.data['Requester'], 'projected')
})
