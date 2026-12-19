// node tools/build-web.mjs
// The web build needs only the editor and the existing baked artwork.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { transformSync } from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = join(root, 'dist')
// A public build must never follow a link into a checkout's local files.
// Check before parsing so syntax errors can't echo sensitive source lines.
assert(lstatSync(join(root, 'app')).isDirectory(), 'Expected a regular app directory')
const privateData = [
  /-----BEGIN [\w ]*PRIVATE KEY-----|\bsourceMappingURL\s*=/i,
  /\b(?:gh[pousr]_[A-Za-z0-9_]{32,}|github_pat_[A-Za-z0-9_]{32,}|AKIA[A-Z0-9]{16}|sk-[A-Za-z0-9_-]{32,})/,
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s/]+@/i,
  /\b(?:[\w-]+[_-])?(?:api[_-]?key|access[_-]?token|github_token|vercel_token|secret|password|private[_-]?key|database[_-]?url)["']?\s*[:=]\s*["']?[\w+./-]{8,}/i
]
function read(name) {
  assert(name === 'index.html' || name === 'vercel.json' || /^app\/[\w-]+\.(?:css|js)$/.test(name), 'Unexpected web source')
  const path = join(root, name)
  assert(lstatSync(path).isFile(), 'Expected a regular web source at ' + name)
  const text = readFileSync(path, 'utf8')
  assert(!privateData.some(pattern => pattern.test(text)), 'Review possible private data in ' + name)
  return text
}
const digest = data => createHash('sha256').update(data).digest('hex').slice(0, 24)
const integrity = data => 'sha384-' + createHash('sha384').update(data).digest('base64')
const files = new Map()
const artIntegrity = Object.create(null)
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
    const payload = JSON.stringify(group)
    const url = emit('json', payload)
    artIntegrity[url] = integrity(payload)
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

const source = read('index.html').replace('<script src="app/localdiagnostics.js"></script>', '')
const scriptTag = /<script\s+src="(app\/[\w-]+\.js)"\s*><\/script>/g
const styleTag = /<link\s+rel="stylesheet"\s+href="(app\/[\w-]+\.css)"\s*\/?>/g
const scripts = [...source.matchAll(scriptTag)].map(match => match[1])
const styles = [...source.matchAll(styleTag)].map(match => match[1])
assert(styles.length && scripts[0] === 'app/catalog.js', 'Check editor stylesheet and script order')
assert(scripts.includes('app/views.js') && scripts.includes('app/outlines.js'))
assert.equal(new Set(scripts).size, scripts.length, 'Duplicate script in index.html')

const catalog = read(scripts[0])
const manifest = bundleArt(dataFor(catalog, 'ATLAS'))
// Only the hosted build fetches the survey when the map dialog opens.
// Preserve the extract's credit when removing its JavaScript wrapper.
const sampleSource = 'app/haebangchon.js'
assert(scripts.includes(sampleSource))
const sample = JSON.stringify({
  ...dataFor(read(sampleSource), 'ATLAS_HAEBANGCHON'),
  attribution: '© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright'
})
const sampleFile = { url: emit('json', sample), integrity: integrity(sample) }

// Minify after joining so classic scripts keep their shared top-level
// names: without a module format esbuild renames only local bindings.
// Check syntax again afterwards, before any hash is taken.
function minify(code, loader, filename) {
  const { code: out, warnings } = transformSync(code, { loader, minify: true, legalComments: 'inline', charset: 'utf8' })
  assert(!warnings.length, 'Minifier warning in ' + filename + ': ' + warnings.map(w => w.text).join('; '))
  if (loader === 'js') new Script(out, { filename })
  return out
}

// Research dialogs open from the ⋯ menu only, so the hosted build fetches
// them on first use. Each defines one window function and nothing else.
const lazy = { 'app/label.js': 'openLabels', 'app/manager.js': 'openManager' }
const lazyFiles = Object.create(null)
for (const [name, global] of Object.entries(lazy)) {
  assert(scripts.includes(name), 'Expected ' + name)
  const code = read(name)
  assert(code.includes('window.' + global + ' =') || code.includes('window.' + global + '='), name + ' must define window.' + global)
  new Script(code, { filename: name })
  const out = minify(code, 'js', name)
  lazyFiles[global] = { url: emit('js', out), integrity: integrity(out) }
}
const loader = `window.AtlasLazyFiles=${JSON.stringify(lazyFiles)};
(()=>{const files=window.AtlasLazyFiles,pending=Object.create(null)
function load(name){return pending[name]??=new Promise((resolve,reject)=>{const script=document.createElement('script')
script.src=files[name].url;script.integrity=files[name].integrity;script.crossOrigin='anonymous'
script.onload=()=>window[name]===stub[name]?reject(new Error('missing')):resolve()
script.onerror=()=>{delete pending[name];script.remove();reject(new Error('network'))}
document.head.append(script)})}
const stub=Object.create(null)
for(const name of Object.keys(files))window[name]=stub[name]=(...args)=>load(name).then(()=>window[name](...args),()=>{
window.alert('도구를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 누르세요.')})})();`
const boot = [
  'window.VIEWS={};',
  'window.OUTLINES={};',
  'window.INNER_EDGES={};',
  'window.AtlasMapSample=' + JSON.stringify(sampleFile) + ';',
  'window.AtlasArtFiles=' + JSON.stringify(manifest) + ';',
  'window.AtlasArtIntegrity=' + JSON.stringify(artIntegrity) + ';',
  loader
].join('\n')
const joined = scripts.slice(1).filter(name => name !== 'app/outlines.js' && name !== sampleSource && !lazy[name])
  .map(name => name === 'app/views.js' ? boot : read(name))
  .join('\n;\n')
new Script(joined, { filename: 'editor.js' }) // Check syntax after joining classic scripts.
const js = minify(joined, 'js', 'editor.js')
const css = minify(styles.map(read).join('\n'), 'css', 'editor.css')
const styleLink = '<link rel="stylesheet" href="' + emit('css', css) + '" integrity="' + integrity(css) + '">'
const tags = [minify(catalog, 'js', 'catalog.js'), js].map(code =>
  '<script src="' + emit('js', code) + '" integrity="' + integrity(code) + '"></script>'
).join('\n')

// Preserve the policy when serving dist/ without Vercel. Frame embedding
// restrictions have to be sent as response headers by the hosting service.
const headers = JSON.parse(read('vercel.json')).headers.find(rule => rule.source === '/(.*)').headers
const policy = headers.find(h => h.key === 'Content-Security-Policy').value.split(';')
  .filter(rule => !rule.trim().startsWith('frame-ancestors ')).join(';')
assert(!/[<>"&]/.test(policy) && policy.includes("default-src 'none'"), 'Invalid editor policy')
const charset = '<meta charset="utf-8">'
assert(source.includes(charset), 'Expected charset declaration before scripts and styles')

// The site icon is already inline. Never read arbitrary images from disk.
for (const [, href] of source.matchAll(/<link\b(?=[^>]*\brel="(?:shortcut )?icon")[^>]*\bhref="([^"]+)"/gi)) {
  assert(/^data:image\/(?:svg\+xml|png|x-icon)[;,]/i.test(href), 'Expected an inline site icon')
}
const html = source.replace(scriptTag, '')
  .replace(charset, charset + '\n  <meta http-equiv="Content-Security-Policy" content="' + policy + '">')
  .replace(styleTag, (_, path) => path === styles[0] ? styleLink : '')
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
const lazyNames = new Set(Object.values(lazyFiles).map(file => file.url.slice('./static/'.length)))
report('Initial HTML, CSS and JS', [output, ...[...files].filter(([k]) => !k.endsWith('.json') && !lazyNames.has(k)).map(([, v]) => v)])
report('Research dialogs on first use', [...lazyNames].map(name => files.get(name)))
report(Object.keys(manifest).length + ' assets × 4 views', Object.keys(artIntegrity).map(url => files.get(url.slice('./static/'.length))))
report('Haebangchon sample', [sample])
