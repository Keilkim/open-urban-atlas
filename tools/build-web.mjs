// node tools/build-web.mjs
// The web build needs only the editor and the existing baked artwork.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { gzipSync } from 'node:zlib'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
const read = name => readFileSync(join(root, name), 'utf8')
const digest = data => createHash('sha256').update(data).digest('hex').slice(0, 24)
const files = new Map()
function emit(ext, data) {
  const name = digest(data) + '.' + ext
  files.set(name, data)
  return './static/' + name
}

// Read the JSON assignments from the pack generators without executing them.
function dataFor(source, name) {
  const prefix = 'window.' + name + '='
  const line = source.split('\n').find(row => row.startsWith(prefix))
  assert(line?.trimEnd().endsWith(';'), 'Expected ' + prefix + '…;')
  return JSON.parse(line.trimEnd().slice(prefix.length, -1))
}

function bundleArt(catalog) {
  const views = dataFor(read('app/views.js'), 'VIEWS')
  const paths = read('app/outlines.js')
  const outlines = dataFor(paths, 'OUTLINES')
  const edges = dataFor(paths, 'INNER_EDGES')
  const codes = Object.keys(catalog.items).filter(code => catalog.items[code].views).sort()
  for (const table of [views, outlines, edges]) assert.deepEqual(Object.keys(table).sort(), codes)

  // Keep nearby codes together. A large asset gets its own request since
  // rotating the scene must never require a second fetch for the same asset.
  const maxBytes = 144 * 1024
  const manifest = {}
  let group = {}, family, bytes = 2
  function flush() {
    if (!Object.keys(group).length) return
    const url = emit('json', JSON.stringify(group))
    for (const code of Object.keys(group)) manifest[code] = url
    group = {}
    bytes = 2
  }
  for (const code of codes) {
    const item = { views: views[code], outlines: outlines[code], edges: edges[code] }
    for (const map of [catalog.items[code].views, ...Object.values(item)]) {
      assert.deepEqual(Object.keys(map), ['45', '135', '225', '315'], 'Missing angle for ' + code)
    }
    const category = code.split('.')[0]
    const size = Buffer.byteLength(JSON.stringify({ [code]: item }))
    if (category !== family || bytes + size - 1 > maxBytes) flush()
    family = category
    group[code] = item
    bytes += size - 1
  }
  flush()
  return manifest
}

const source = read('index.html')
const scriptTag = /<script\s+src="(app\/[\w-]+\.js)"\s*><\/script>/g
const styleTag = /<link\s+rel="stylesheet"\s+href="(app\/[\w-]+\.css)"\s*\/?>/g
const scripts = [...source.matchAll(scriptTag)].map(match => match[1])
const styles = [...source.matchAll(styleTag)].map(match => match[1])
assert(styles.length && scripts[0] === 'app/catalog.js', 'Check editor stylesheet and script order')
assert(scripts.includes('app/views.js') && scripts.includes('app/outlines.js'))
assert.equal(new Set(scripts).size, scripts.length, 'Duplicate script in index.html')

const catalog = read(scripts[0])
const manifest = bundleArt(dataFor(catalog, 'ATLAS'))
const boot = [
  'window.VIEWS={};',
  'window.OUTLINES={};',
  'window.INNER_EDGES={};',
  'window.AtlasArtFiles=' + JSON.stringify(manifest) + ';'
].join('\n')
const js = scripts.slice(1).filter(name => name !== 'app/outlines.js')
  .map(name => name === 'app/views.js' ? boot : read(name))
  .join('\n;\n')
new Script(js, { filename: 'editor.js' }) // Check syntax after joining classic scripts.
const css = emit('css', styles.map(read).join('\n'))
const tags = [catalog, js].map(code => '<script src="' + emit('js', code) + '"></script>').join('\n')

function icon(tag, path) {
  if (path.startsWith('data:')) return tag
  const match = path.match(/^(?:\.\/|\/)?((?:[\w-]+\/)*[\w.-]+\.(svg|png|ico))$/i)
  assert(match, 'Expected a local site icon')
  const mime = { svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon' }[match[2].toLowerCase()]
  const data = readFileSync(join(root, match[1])).toString('base64')
  return tag.replace(path, 'data:' + mime + ';base64,' + data)
}
const html = source.replace(scriptTag, '')
  .replace(styleTag, (_, path) => path === styles[0] ? '<link rel="stylesheet" href="' + css + '">' : '')
  .replace(/<link\b(?=[^>]*\brel="(?:shortcut )?icon")[^>]*\bhref="([^"]+)"[^>]*>/gi, icon)
assert(!/<script\b|(?:src|href)="app\//i.test(html), 'Unbundled reference in index.html')
assert(html.includes('</body>'))
const page = html.replace(/\s*<\/body>/, '\n' + tags + '\n</body>')
const output = page + '<!-- tools/build-web.mjs ' + digest(page) + ' -->\n'

// Refuse to publish unrelated files or erase edits. Only retire old generated
// assets after the new page and all of its dependencies have been written.
function directory(path) {
  const entry = lstatSync(path, { throwIfNoEntry: false })
  if (entry) assert(entry.isDirectory(), 'Expected a directory at ' + path)
  else mkdirSync(path)
}
directory(dist)
const assets = join(dist, 'static')
const index = join(dist, 'index.html')
for (const file of readdirSync(dist, { withFileTypes: true })) {
  if (file.name === 'static' && file.isDirectory()) continue
  assert(file.name === 'index.html' && file.isFile(), 'Unexpected dist entry ' + file.name)
  const previous = readFileSync(index, 'utf8')
  const stamp = previous.match(/<!-- tools\/build-web\.mjs ([a-f0-9]{24}) -->\n$/)
  assert(stamp && digest(previous.slice(0, stamp.index)) === stamp[1], 'Unrecognized or edited dist/index.html')
}
directory(assets)
const stale = []
for (const file of readdirSync(assets, { withFileTypes: true })) {
  const path = join(assets, file.name)
  assert(file.isFile() && /^[a-f0-9]{24}\.(css|js|json)$/.test(file.name) &&
    file.name.startsWith(digest(readFileSync(path))), 'Unrecognized or edited file ' + path)
  if (!files.has(file.name)) stale.push(path)
}
for (const [name, data] of files) writeFileSync(join(assets, name), data)
writeFileSync(index, output)
for (const path of stale) unlinkSync(path)

function report(label, bodies) {
  const kib = bytes => (bytes / 1024).toFixed(1) + ' KiB'
  const raw = bodies.reduce((sum, text) => sum + Buffer.byteLength(text), 0)
  const gzip = bodies.reduce((sum, text) => sum + gzipSync(text).length, 0)
  console.log(label + ' (' + bodies.length + ' files)  ' + kib(raw) + ' raw  ' + kib(gzip) + ' gzip')
}
report('Initial HTML, CSS and JS', [output, ...[...files].filter(([k]) => !k.endsWith('.json')).map(([, v]) => v)])
report(Object.keys(manifest).length + ' assets × 4 views', [...files].filter(([k]) => k.endsWith('.json')).map(([, v]) => v))
