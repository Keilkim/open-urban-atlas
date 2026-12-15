// node tools/test_review.mjs — run a private copy of the CLI against temporary files.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'atlas-review-')))
const registry = join(root, 'app/approved.js')
const empty = 'window.AtlasApproved={};\n'
const cli = 'tools/review-facility.mjs'
const current = () => readFileSync(registry, 'utf8')
const hash = data => createHash('sha256').update(data).digest('hex')
const sample = {
  nameKo: ' 도로변 </script> 매점 ', color: '#2D705A',
  profile: [[0, 0], [1, 0], [1, 1], [0, 1]],
  details: [{ x: 0.25, y: 0.1, w: 0.5, h: 0.8, color: '#EEDDAA' }],
  stretch: { axis: 'x', startMm: 300, endMm: 2100, baseMm: 2400 },
  hideDetails: true, widthMm: 2400, heightMm: 2700, depthMm: 600
}
const model = drawing => JSON.stringify({ format: 'open-urban-atlas.facility', schemaVersion: 1, drawing })
const raw = model(sample)
const file = 'contributions/보도_A-1.facility.json'

function run(ok, ...args) {
  const before = current()
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' })
  assert.equal(result.status, ok ? 0 : 1, args.join(' ') + '\n' + result.stdout + result.stderr)
  if (!ok) assert.equal(current(), before)
  assert(!existsSync(registry + '.tmp'))
  return result.stdout + result.stderr
}

try {
  for (const dir of ['app', 'contributions', 'tools']) mkdirSync(join(root, dir))
  for (const name of [cli, 'app/extrude.js', 'app/facility.js']) {
    copyFileSync(new URL('../' + name, import.meta.url), join(root, name))
  }
  writeFileSync(registry, empty)
  const path = join(root, file)
  writeFileSync(path, raw)
  // Broken or unrelated submissions must not affect a single explicit review.
  writeFileSync(join(root, 'contributions/other.facility.json'), '?')
  const time = statSync(registry).mtimeMs
  const report = run(true, file)
  for (const value of [sample.nameKo.trim(), '2400 × 2700 × 600 mm', Buffer.byteLength(raw) + ' bytes', hash(raw)]) {
    assert(report.includes(value), report)
  }
  assert.equal(current(), empty)
  assert.equal(statSync(registry).mtimeMs, time)
  run(false, file, '--replace')
  run(false, file, '--approve')
  run(false, file, '--approve', hash(raw), 'unknown')
  run(false, file, '--approve', hash(raw).slice(0, 32))
  writeFileSync(path, raw + '\n')
  run(false, file, '--approve', hash(raw))
  writeFileSync(path, raw)
  run(true, path, '--approve', hash(raw))
  const first = current()
  assert(!first.includes('<') && !first.includes(hash(raw)))
  assert.match(first, /^window\.AtlasApproved=\{.*\};\n$/)
  const entries = () => JSON.parse(current().slice('window.AtlasApproved='.length, -2))
  assert.deepEqual(entries(), {
    '보도_A-1': { ...sample, nameKo: sample.nameKo.trim(), color: '#2d705a',
      details: [{ ...sample.details[0], color: '#eeddaa' }] }
  })
  // The same normalized model and new formatting do not rewrite the registry.
  const saved = statSync(registry).mtimeMs
  writeFileSync(path, raw + '\r\n')
  run(true, file, '--approve', hash(raw + '\r\n'))
  assert.equal(statSync(registry).mtimeMs, saved)
  const revised = model({ ...sample, widthMm: 4200 })
  writeFileSync(path, revised)
  assert.match(run(false, file, '--approve', hash(revised)), /--replace/)
  run(false, file, '--approve', hash(raw), '--replace')
  run(true, file, '--approve', hash(revised), '--replace')
  assert.equal(entries()['보도_A-1'].widthMm, 4200)

  const second = 'contributions/bus.facility.json'
  const exact = raw + ' '.repeat(65536 - Buffer.byteLength(raw))
  writeFileSync(join(root, second), exact)
  run(true, second, '--approve', hash(exact))
  assert.deepEqual(Object.keys(entries()), ['bus', '보도_A-1'])
  const both = current()
  run(true, '--remove', '보도_A-1')
  run(false, '--remove', '보도_A-1')
  run(true, file, '--approve', hash(revised))
  assert.equal(current(), both)
  run(true, '--remove', '보도_A-1')
  run(true, '--remove', 'bus')
  assert.equal(current(), empty)
  assert.equal(readFileSync(path, 'utf8'), revised)

  for (const bad of ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'a.b', 'a b', 'a'.repeat(65)]) {
    const name = 'contributions/' + bad + '.facility.json'
    writeFileSync(join(root, name), raw)
    run(false, name, '--approve', hash(raw))
  }
  writeFileSync(join(root, 'outside.facility.json'), raw)
  run(false, 'outside.facility.json')
  run(false, 'contributions/../' + file)
  symlinkSync(path, join(root, 'contributions/alias.facility.json'))
  run(false, 'contributions/alias.facility.json')
  for (const invalid of [exact + ' ', '{', model({ ...sample, ownerApproved: true }),
    model({ ...sample, widthMm: 2101 }), model({ ...sample, profile: [[0, 0]] }),
    model({ ...sample, details: [{ ...sample.details[0], image: 'private' }] })]) {
    writeFileSync(path, invalid)
    run(false, file, '--approve', hash(invalid))
  }

  // Treat existing registry text only as a canonical assignment, never as code.
  writeFileSync(path, raw)
  for (const corrupt of ['window.AtlasApproved={};process.exit(0);\n', 'window.AtlasApproved=[];\n',
    first.replace('보도_A-1', '__proto__'), first.replace('"widthMm":', '"extra":1,"widthMm":'),
    first.replace('"widthMm":', '"widthMm":2400,"widthMm":')]) {
    writeFileSync(registry, corrupt)
    run(false, file, '--approve', hash(raw))
  }
  console.log('PASS · read-only review, SHA-256, promotion, replacement, revocation, bounds, paths and registry integrity')
} finally {
  rmSync(root, { recursive: true, force: true })
}
