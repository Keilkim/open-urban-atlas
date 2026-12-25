// The command that fetches the private repository: first time, again, without access, and with a foreign folder in the way.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const temp = mkdtempSync(join(tmpdir(), 'atlas-private-')), script = fileURLToPath(new URL('private.mjs', import.meta.url))
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' }
const git = (at, ...args) => {
  const r = spawnSync('git', ['-C', at, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'init.defaultBranch=main', ...args], { env, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const repository = (name, file, text) => {
  const work = join(temp, name + '-work'), url = join(temp, name + '.git')
  mkdirSync(join(work, 'tools'), { recursive: true })
  git(temp, 'init', '--quiet', '--bare', url); git(work, 'init', '--quiet')
  writeFileSync(join(work, file), text)
  git(work, 'add', '-A'); git(work, 'commit', '--quiet', '-m', 'start'); git(work, 'remote', 'add', 'origin', url); git(work, 'push', '--quiet', '-u', 'origin', 'main')
  return { work, url }
}
const run = at => {
  const r = spawnSync(process.execPath, [join(at, 'tools/private.mjs')], { env, encoding: 'utf8' })
  return { status: r.status, text: r.stdout + r.stderr }
}
const clone = (url, name) => {
  const at = join(temp, name)
  git(temp, 'clone', '--quiet', url, at); mkdirSync(join(at, 'tools'), { recursive: true }); copyFileSync(script, join(at, 'tools/private.mjs'))
  return at
}

try {
  const open = repository('atlas', '.gitignore', '/private/\n/tools/\n'), secret = repository('atlas-private', 'note.md', 'one\n')
  const at = clone(open.url, 'copy')
  let r = run(at)
  assert.equal(r.status, 0, r.text)
  assert.equal(readFileSync(join(at, 'private/note.md'), 'utf8'), 'one\n')
  assert.equal(git(at, 'status', '--porcelain'), '', 'the public repository does not see private/')
  assert.equal(r.text.match(/모두 올라가 있어요/g)?.length, 2, r.text)

  // A later change elsewhere arrives, and work that is only here is named.
  writeFileSync(join(secret.work, 'note.md'), 'two\n'); git(secret.work, 'commit', '--quiet', '-am', 'next'); git(secret.work, 'push', '--quiet')
  writeFileSync(join(at, 'private/draft.md'), 'mine\n')
  r = run(at)
  assert.equal(r.status, 0, r.text)
  assert.equal(readFileSync(join(at, 'private/note.md'), 'utf8'), 'two\n')
  assert.match(r.text, /비공개 · 커밋하지 않은 파일 1개/)
  git(join(at, 'private'), 'add', '-A'); git(join(at, 'private'), 'commit', '--quiet', '-m', 'draft')
  assert.match(run(at).text, /비공개 · 푸시하지 않은 커밋 1개/)

  // A folder of the same name with something else in it is left alone.
  const other = clone(open.url, 'other')
  mkdirSync(join(other, 'private')); writeFileSync(join(other, 'private/mine.txt'), 'keep')
  r = run(other)
  assert.equal(r.status, 1); assert.match(r.text, /비공개 저장소가 아니에요/)
  assert.equal(readFileSync(join(other, 'private/mine.txt'), 'utf8'), 'keep')

  // Someone without access gets a sentence, and nothing is left behind.
  const guest = clone(repository('guest', '.gitignore', '/private/\n').url, 'guest-copy')
  r = run(guest)
  assert.equal(r.status, 1); assert.match(r.text, /소유자 계정/); assert.match(r.text, /없어도 편집기 개발과 시험은 모두/)
  assert.ok(!existsSync(join(guest, 'private')))
} finally { rmSync(temp, { recursive: true, force: true }) }
console.log('PASS: private repository fetched, updated, reported, refused')
