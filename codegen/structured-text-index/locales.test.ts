import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('./cli.ts', import.meta.url))

const blockSource = (text: string, math = 'x'): string => `export default [{
  id: 'claim',
  kind: 'claim',
  labels: ['claim:one'],
  title: { text: ${JSON.stringify(text)} },
  statement: [
    { type: 'text', value: ${JSON.stringify(text)} },
    { type: 'math', tex: ${JSON.stringify(math)} },
  ],
}]
`

const run = (project: string, check = false): string => {
  const result = spawnSync(process.execPath, [cli, '--project', project, ...(check ? ['--check'] : [])], {
    encoding: 'utf8',
  })
  if (result.error !== undefined) throw result.error
  if (result.status !== 0) {
    throw Object.assign(new Error(`codegen failed with status ${result.status}`), {
      stdout: result.stdout,
      stderr: result.stderr,
    })
  }
  return result.stdout
}

test('the generator checks configured translations against the source structure, and treats a project without a config as implicit ja', () => {
  const project = mkdtempSync(join(tmpdir(), 'structured-latex-locales-'))
  try {
    mkdirSync(join(project, 'content'), { recursive: true })
    mkdirSync(join(project, 'locales', 'en', 'content'), { recursive: true })
    writeFileSync(join(project, 'content', '001.ts'), blockSource('Source text'), 'utf8')
    writeFileSync(join(project, 'locales', 'en', 'content', '001.ts'), blockSource('Translation'), 'utf8')
    writeFileSync(
      join(project, 'locales.config.ts'),
      `export default {
  sourceLocale: 'ja',
  translations: [{ locale: 'en', translatedFrom: 'ja', contentDir: 'locales/en/content' }],
}
`,
      'utf8',
    )

    assert.match(run(project), /generated labels\.generated\.ts/)
    assert.match(run(project, true), /generated files are up to date/)

    // A translation shape written around TypeScript is also rejected by the generator's runtime check.
    writeFileSync(
      join(project, 'locales', 'en', 'content', '001.ts'),
      blockSource('Translation').replace(`title: { text: "Translation" }`, 'title: {}'),
      'utf8',
    )
    assert.throws(
      () => run(project, true),
      (error: unknown) => {
        if (!(error instanceof Error)) return false
        const processError = error as Error & { stdout?: string; stderr?: string }
        return `${processError.stdout ?? ''}${processError.stderr ?? ''}`.includes('localization_validation_error')
      },
    )

    // The translation's text may change, but changing the math makes it no longer the same translated revision.
    writeFileSync(join(project, 'locales', 'en', 'content', '001.ts'), blockSource('Translation', 'y'), 'utf8')
    assert.throws(
      () => run(project, true),
      (error: unknown) => {
        if (!(error instanceof Error)) return false
        const processError = error as Error & { stdout?: string; stderr?: string }
        return `${processError.stdout ?? ''}${processError.stderr ?? ''}`.includes('structural_drift')
      },
    )
  } finally {
    rmSync(project, { recursive: true, force: true })
  }
})
