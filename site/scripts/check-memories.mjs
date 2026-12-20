// Offline. With no registry path, run just the project's privacy checks.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const registry = process.argv[2]
const template = fileURLToPath(new URL('../aws/memories.yaml', import.meta.url))
const guard = process.env.CFN_GUARD || 'cfn-guard'
function run(args) {
  const result = spawnSync(guard, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  if (result.error) throw result.error
  if (![0, 19].includes(result.status) || result.stderr.trim())
    throw Error(result.stderr || 'Guard failed to run.')
  return result.stdout
}

function report(rules) {
  const raw = run([
    'validate', '--data', template, '--rules', ...rules, '--output-format', 'json',
    '--show-summary', 'none', '--structured', '--alphabetical',
  ])
  const [data] = JSON.parse(raw)
  if (!data?.compliant?.length && !data?.not_compliant?.length)
    throw Error('No applicable checks. Inspect the rules and template.')
  if (data.status !== 'PASS') process.exitCode = 19
  return {
    status: data.status,
    passed: data.compliant.length,
    skipped: data.not_applicable.length,
    findings: data.not_compliant.map(item => item.Rule.name).sort(),
  }
}

const results = {
  tool: run(['--version']).trim(),
  templateSha256: createHash('sha256').update(readFileSync(template)).digest('hex'),
  album: report([fileURLToPath(new URL('../aws/memories.guard', import.meta.url))]),
}
if (registry) {
  const mapping = join(registry, 'mappings', 'rule_set_wa-Security-Pillar.json')
  const { mappings } = JSON.parse(readFileSync(mapping, 'utf8'))
  const files = [...new Set(mappings.map(m => join(registry, m.guardFilePath)))].sort()
  results.securityPillar = report(files)
  results.allRegistryRules = report([join(registry, 'rules', 'aws')])
}
console.log(JSON.stringify(results, null, 2))
