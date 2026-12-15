// Review one explicit submission. Never import the registry or the submission as JS.
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import '../app/extrude.js'
import '../app/facility.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const registry = join(root, 'app', 'approved.js')
const facility = globalThis.AtlasFacility
const usage = [
  'node tools/review-facility.mjs contributions/<id>.facility.json',
  'node tools/review-facility.mjs contributions/<id>.facility.json --approve <sha256> [--replace]',
  'node tools/review-facility.mjs --remove <id>'
].join('\n')

function check(ok, message) {
  if (!ok) throw Error(message)
}

function identifier(value) {
  const id = value.normalize('NFC')
  check(/^[가-힣A-Za-z0-9][가-힣A-Za-z0-9_-]{0,63}$/u.test(id) &&
    !Object.hasOwn(Object.prototype, id) && id !== 'prototype', '시설물 ID를 확인하세요.')
  return id
}

function readBytes(path, limit = Infinity) {
  check(lstatSync(dirname(path)).isDirectory() && lstatSync(path).isFile(), '일반 파일만 읽을 수 있습니다.')
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    check(stat.isFile() && stat.nlink === 1 && stat.size <= limit, '파일 크기 또는 링크를 확인하세요.')
    const data = Buffer.alloc(stat.size + 1)
    check(readSync(fd, data) === stat.size, '읽는 동안 파일 크기가 변경되었습니다.')
    return data.subarray(0, stat.size)
  } finally {
    closeSync(fd)
  }
}

// Escape literal markup and line separators for the inline, offline edition.
function encode(entries) {
  const ordered = Object.fromEntries([...entries].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
  const json = JSON.stringify(ordered).replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')
  return 'window.AtlasApproved=' + json + ';\n'
}

function approved() {
  const data = readBytes(registry)
  const invalid = 'app/approved.js 형식이 올바르지 않습니다. 기존 목록을 확인하세요.'
  const match = /^window\.AtlasApproved=(\{.*\});\n$/u.exec(data.toString('utf8'))
  check(match, invalid)
  let raw
  try { raw = JSON.parse(match[1]) } catch { throw Error(invalid) }
  const entries = new Map()
  for (const [id, model] of Object.entries(raw)) entries.set(identifier(id), facility.read(model))
  // Reject duplicate keys, unknown fields and anything outside the generated assignment.
  check(data.equals(Buffer.from(encode(entries))), invalid)
  return entries
}

function update(id, model, replace = false) {
  // Claim the temporary name before reading to serialize concurrent reviews.
  check(lstatSync(dirname(registry)).isDirectory(), 'app 폴더를 확인하세요.')
  const temp = registry + '.tmp'
  const fd = openSync(temp, 'wx')
  let committed = false
  try {
    const entries = approved()
    if (!model) {
      check(entries.delete(id), '등록된 시설물이 아닙니다.')
    } else {
      if (JSON.stringify(entries.get(id)) === JSON.stringify(model)) {
        console.log('이미 같은 시설물이 등록되어 있습니다.')
        return
      }
      check(!entries.has(id) || replace, '같은 ID의 다른 시설물이 있습니다. 교체하려면 --replace를 추가하세요.')
      entries.set(id, model)
    }
    writeFileSync(fd, encode(entries))
    renameSync(temp, registry)
    committed = true
    console.log(id + (model ? ' 등록 완료' : ' 등록 해제'))
  } finally {
    closeSync(fd)
    if (!committed) unlinkSync(temp)
  }
}

function main(args) {
  const [file, flag, expected, replace] = args
  if (file === '--remove' && args.length === 2) return update(identifier(flag), null)
  check(args.length === 1 || ((args.length === 3 || args.length === 4 && replace === '--replace') &&
    flag === '--approve' && /^[a-f0-9]{64}$/i.test(expected)), usage)
  const path = resolve(file)
  const suffix = '.facility.json'
  check(dirname(path) === join(root, 'contributions') && !file.split(/[\\/]/).includes('..') &&
    file.endsWith(suffix), usage)
  const id = identifier(basename(path, suffix))
  const data = readBytes(path, facility.maxBytes)
  const model = facility.parse(new TextDecoder('utf-8', { fatal: true }).decode(data))
  const sha256 = createHash('sha256').update(data).digest('hex')
  console.log(id + ' · ' + JSON.stringify(model.nameKo) + ' · ' + data.length + ' bytes')
  console.log('폭 × 높이 × 깊이  ' + [model.widthMm, model.heightMm, model.depthMm].join(' × ') + ' mm')
  console.log('SHA-256  ' + sha256)
  if (flag) {
    check(expected.toLowerCase() === sha256, '검토한 파일과 SHA-256이 다릅니다. 다시 확인하세요.')
    update(id, model, !!replace)
  }
}

try { main(process.argv.slice(2)) } catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
