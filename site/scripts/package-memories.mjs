// Offline packaging only. No AWS credentials or deployment required.
import { build } from 'esbuild'
import { zipSync } from 'fflate'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const output = process.argv[2]
if (!output?.endsWith('.zip')) throw Error('Specify a new .zip output path.')
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../aws/develop.ts', import.meta.url))],
  bundle: true,
  platform: 'node',
  target: 'node22',
  minify: true,
  write: false,
})
const bundle = zipSync({ 'index.js': outputFiles[0].contents }, { mtime: new Date(2026, 0, 1) })
await writeFile(output, bundle, { flag: 'wx', mode: 0o600 })
console.log('Packaged photo processor (' + bundle.byteLength + ' bytes).')
