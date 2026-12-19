// Run the public build on an isolated copy, never on the user's dist/.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const tmp = mkdtempSync(join(tmpdir(), 'atlas-build-'))
const path = name => join(tmp, name)
const cli = 'tools/build-web.mjs'
const marker = 'ATLAS_TEST_DO_NOT_PUBLISH'
function build(reason) {
  const result = spawnSync(process.execPath, [cli], { cwd: tmp, encoding: 'utf8' })
  assert(!result.error)
  const log = result.stdout + result.stderr
  assert(!log.includes(marker), 'Rejected data must not appear in logs')
  assert.equal(result.status, reason ? 1 : 0)
  if (reason) assert(log.includes(reason), 'Expected refusal for ' + reason)
}

function snapshot() {
  const hash = createHash('sha256')
  const files = readdirSync(path('dist/static')).sort().map(name => 'static/' + name)
  assert(files.length > 0)
  for (const file of ['index.html', ...files]) {
    const bytes = readFileSync(path('dist/' + file))
    assert(!bytes.includes(marker))
    hash.update(file).update(bytes)
  }
  return hash.digest('hex')
}

try {
  for (const dir of ['app', 'tools', 'survey']) mkdirSync(path(dir))
  const source = name => new URL('../' + name, import.meta.url)
  const modules = readdirSync(source('app'), { withFileTypes: true })
    .filter(file => file.isFile() && /^[\w-]+\.(js|css)$/.test(file.name))
  for (const file of [cli, 'index.html', 'vercel.json', ...modules.map(file => 'app/' + file.name)]) {
    copyFileSync(source(file), path(file))
  }
  // The build minifies with the checkout's esbuild. Link the packages only.
  symlinkSync(new URL('../node_modules', import.meta.url), path('node_modules'), 'dir')
  writeFileSync(path('.env.local'), 'API_KEY=' + marker)
  writeFileSync(path('survey/notes.png'), marker)
  build()
  const original = snapshot()

  const index = path('index.html')
  const html = readFileSync(index, 'utf8')
  writeFileSync(index, html.replace('</head>', '<link rel="icon" href="survey/notes.png"></head>'))
  build('inline site icon')
  writeFileSync(index, html)

  const script = path('app/approved.js')
  const code = readFileSync(script, 'utf8')
  for (const sample of ['API_KEY=' + marker, 'VERCEL_TOKEN=' + marker, '-----BEGIN PRIVATE KEY-----' + marker, 'sourceMappingURL=' + marker]) {
    writeFileSync(script, code + '\n// ' + sample)
    build('possible private data')
  }
  unlinkSync(script)
  symlinkSync('../.env.local', script)
  build('regular web source')
  unlinkSync(script)
  writeFileSync(script, code)
  renameSync(path('app'), path('other'))
  symlinkSync('other', path('app'), 'dir')
  build('regular app directory')
  assert.equal(snapshot(), original, 'Refused builds must leave the previous output intact')
  console.log('PASS · public-only build, redacted logs, blocked private inputs and symlinks, preserved output')
} finally {
  rmSync(tmp, { recursive: true })
}
