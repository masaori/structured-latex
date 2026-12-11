#!/usr/bin/env node
/**
 * Generates framework-agnostic Entity Definitions and Relations from the SSOT (`domain-model/entities/`)
 * (docs/architecture-overview.md, "Code generation").
 *
 * The order is "load the SSOT, resolve the declarations (reconcile and validate storage against the relation graph), generate".
 * Resolution runs first, so that omissions and ambiguities are rejected at that stage before generation starts.
 *
 *   node codegen/entity-definitions/cli.ts           generate (write)
 *   node codegen/entity-definitions/cli.ts --check   only check that the files on disk match (for CI)
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { generateEntities, generateRelations } from '@masaori/zod-to-entity-definitions'

import { allEntities } from '../../domain-model/entities/index.ts'
import { storageAssignments } from '../config/storage.ts'
import { resolveStorage } from '../_shared/resolve-storage.ts'

const systemDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = join(systemDir, 'domain-model', '_gen')

const definitions = generateEntities(allEntities)
const relations = generateRelations(definitions)

const storage = resolveStorage(definitions, storageAssignments)
if (!storage.success) {
  console.error(
    `storage declarations do not match the SSOT [${storage.error.code}]: ${storage.error.entities.join(', ')}`,
  )
  process.exit(1)
}

const outputs = [
  { path: join(outDir, 'entity-definitions.json'), value: definitions },
  { path: join(outDir, 'entity-relations.json'), value: relations },
  { path: join(outDir, 'entity-storage.json'), value: storage.data },
]

const render = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`

if (process.argv.includes('--check')) {
  for (const output of outputs) {
    let current: string | null = null
    try {
      current = readFileSync(output.path, 'utf8')
    } catch {
      current = null
    }
    if (current !== render(output.value)) {
      console.error(
        `${output.path} does not match the actual entities/.` +
          '\n  fix: node codegen/entity-definitions/cli.ts',
      )
      process.exit(1)
    }
  }
  console.log(`entity definitions are up to date (${definitions.length} entities)`)
} else {
  mkdirSync(outDir, { recursive: true })
  for (const output of outputs) writeFileSync(output.path, render(output.value), 'utf8')
  console.log(
    `generated ${definitions.length} entity definitions, ` +
      `${relations.length} relations, ${Object.keys(storage.data).length} storage assignments`,
  )
}
