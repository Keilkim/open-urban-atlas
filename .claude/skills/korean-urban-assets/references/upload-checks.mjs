// Trial code for the plan in upload-plan.md: photo check, safe text for a GitHub issue, receipts, news dot.
// Copy what you need into api/ and app/. Not part of the app yet.
// Self-test: node upload-checks.mjs [shrunk.jpg ...]   No network, nothing is written.
import assert from 'node:assert/strict'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// True only for a plain JPEG redrawn by our own page: small enough, and without camera data (EXIF, GPS, comments).
export function cleanPhoto(bytes, longest = 1600, limit = 900000) {
  if (bytes.length < 16 || bytes.length > limit) return false
  if (bytes.readUInt16BE(0) !== 0xffd8 || bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return false
  const allowed = [0xffe0, 0xffe2, 0xffdb, 0xffc4, 0xffdd]
  let framed = false
  for (let at = 2; at + 4 < bytes.length;) {
    const marker = bytes.readUInt16BE(at), size = bytes.readUInt16BE(at + 2)
    if (size < 2 || at + size + 2 >= bytes.length) return false
    if (marker === 0xffda) return framed
    if (marker === 0xffc0 || marker === 0xffc2) {
      if (framed || size < 8) return false
      const height = bytes.readUInt16BE(at + 5), width = bytes.readUInt16BE(at + 7)
      if (!width || width > longest || !height || height > longest) return false
      framed = true
    } else if (!allowed.includes(marker)) return false
    at += size + 2
  }
  return false
}

// The fence is longer than any run of backticks in the text, so the text cannot close it.
export function fence(text) {
  const mark = '`'.repeat(Math.max(3, ...(text.match(/`+/g) || []).map(run => run.length + 1)))
  return `${mark}text\n${text}\n${mark}`
}

// A receipt lets a browser read or take back only what it sent. No account and no database.
const signature = (secret, id, issue) => createHmac('sha256', secret).update(`wish:${id}:${issue}`).digest('hex')
export function receipt(secret, issue) {
  const id = randomBytes(16).toString('hex')
  return { id, n: issue, key: signature(secret, id, issue) }
}
export function validReceipt(secret, r) {
  return /^[0-9a-f]{32}$/.test(r?.id) && Number.isInteger(r.n) && /^[0-9a-f]{64}$/.test(r.key)
    && timingSafeEqual(Buffer.from(r.key), Buffer.from(signature(secret, r.id, r.n)))
}

// Newest post first. The first visit marks everything as seen, so nobody starts with a red dot.
export function newsDot(posts, seen) {
  const newest = posts[0]?.id ?? 0
  return seen == null ? { dot: false, seen: newest } : { dot: newest > seen, seen }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const jpeg = (width, height, extra = []) => Buffer.from([0xff, 0xd8, ...extra, 0xff, 0xc0, 0, 8, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9])
  assert(cleanPhoto(jpeg(1600, 1200)))
  assert(!cleanPhoto(jpeg(1601, 1200)), 'too large')
  assert(!cleanPhoto(jpeg(800, 600, [0xff, 0xe1, 0, 4, 1, 2])), 'camera data left')
  assert(!cleanPhoto(Buffer.from('<svg onload=alert(1)></svg>')), 'not a photo')
  const evil = '```\n@everyone ![x](https://e.example/p.png) <img src=x>\n````'
  const mark = fence(evil).split('\n')[0].replace('text', '')
  assert(!evil.split('\n').some(line => line.startsWith(mark)))
  const secret = randomBytes(32), mine = receipt(secret, 41)
  assert(validReceipt(secret, mine) && !validReceipt(secret, { ...mine, n: 42 }) && !validReceipt(secret, { ...mine, key: '0'.repeat(64) }) && !validReceipt(secret, null))
  assert.deepEqual(newsDot([{ id: 7 }], null), { dot: false, seen: 7 })
  assert(newsDot([{ id: 8 }, { id: 7 }], 7).dot && !newsDot([{ id: 8 }], 8).dot)
  for (const file of process.argv.slice(2)) console.log(file.split('/').pop(), cleanPhoto(readFileSync(file)) ? 'accepted' : 'refused')
  console.log('ok')
}
