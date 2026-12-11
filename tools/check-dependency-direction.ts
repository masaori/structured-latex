#!/usr/bin/env node
/**
 * Mechanical check of the dependency direction (docs/domain-model.md §10, docs/architecture-overview.md design principle 3).
 *
 * Instead of leaving the convention as a promise in prose, verify it by reading the actual imports:
 *   - `domain-model/` **depends on nothing**. It imports neither other directories nor Node's built-in
 *     modules (it stays pure; having I/O would leak dependencies on renderers and tools).
 *   - `codegen/` and `examples/` may depend only on `domain-model/`.
 *   - `renderers/` (the renderer modules) may also depend only on `domain-model/` and on themselves.
 *     The HTML and LaTeX renderers sharing the diagram geometry (`renderers/diagram/`) is a dependency within itself.
 *   - Reverse dependencies and cycles are forbidden.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const systemDir = join(dirname(fileURLToPath(import.meta.url)), '..')

/**
 * The sources to check. Tests (`*.test.ts`) are excluded.
 * A test is "something that drives the layer from outside", so it may depend on the test runner (`node:test`).
 * Since that is not a shipped dependency, it is outside the layer convention.
 */
const listFiles = (dir: string): string[] => {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...listFiles(full))
    else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) out.push(full)
  }
  return out
}

const importsOf = (file: string): string[] => {
  const source = readFileSync(file, 'utf8')
  return [...source.matchAll(/(?:^|\n)\s*(?:import|export)[^'"\n]*from\s*['"]([^'"]+)['"]/g)].map(
    (match) => match[1] ?? '',
  )
}

type Violation = { file: string; specifier: string; reason: string }
const violations: Violation[] = []

/** domain-model: external packages are only zod and the SSOT description library; relative imports only within itself. */
const domainModelAllowedPackages = new Set(['zod', '@masaori/zod-to-entity-definitions'])

for (const file of listFiles(join(systemDir, 'domain-model'))) {
  for (const specifier of importsOf(file)) {
    if (specifier.startsWith('.')) {
      const resolved = join(dirname(file), specifier)
      if (!resolved.startsWith(join(systemDir, 'domain-model'))) {
        violations.push({
          file: relative(systemDir, file),
          specifier,
          reason: 'domain-model must not depend on anything outside itself',
        })
      }
      continue
    }
    if (specifier.startsWith('node:')) {
      violations.push({
        file: relative(systemDir, file),
        specifier,
        reason: 'domain-model stays pure (do not use Node built-in modules)',
      })
      continue
    }
    if (!domainModelAllowedPackages.has(specifier)) {
      violations.push({
        file: relative(systemDir, file),
        specifier,
        reason: `the only external packages domain-model may depend on are ${[...domainModelAllowedPackages].join(' / ')}`,
      })
    }
  }
}

/** codegen / examples / renderers: may depend only on domain-model (not on each other). */
for (const layer of ['codegen', 'examples', 'renderers'] as const) {
  const layerDir = join(systemDir, layer)
  for (const file of listFiles(layerDir)) {
    for (const specifier of importsOf(file)) {
      if (!specifier.startsWith('.')) continue
      const resolved = join(dirname(file), specifier)
      const insideOwnLayer = resolved.startsWith(layerDir)
      const insideDomainModel = resolved.startsWith(join(systemDir, 'domain-model'))
      if (!insideOwnLayer && !insideDomainModel) {
        violations.push({
          file: relative(systemDir, file),
          specifier,
          reason: `${layer} may depend only on domain-model`,
        })
      }
    }
  }
}

if (violations.length > 0) {
  for (const violation of violations) {
    console.error(`✗ ${violation.file} → ${violation.specifier}\n  ${violation.reason}`)
  }
  console.error(`\ndependency direction: ${violations.length} violation(s)`)
  process.exit(1)
}
console.log('dependency direction: no violations')
