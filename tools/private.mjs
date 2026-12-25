// Fetches or updates the owner's private repository in private/, which this public repository ignores.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), folder = join(root, 'private')
const git = (at, ...args) => {
  const r = spawnSync('git', ['-C', at, ...args], { encoding: 'utf8' })
  return { ok: r.status === 0, out: (r.stdout || '').trim(), error: (r.stderr || r.error?.message || '').trim() }
}
// Names are compared without the ending, so that https and ssh addresses with or without .git all work.
const bare = url => url.replace(/\/+$/, '').replace(/\.git$/, '')
const stop = text => { console.error(text); process.exit(1) }

const origin = git(root, 'remote', 'get-url', 'origin')
if (!origin.ok) stop('이 폴더는 GitHub에서 클론한 저장소가 아니에요. 공개 저장소를 먼저 클론해 주세요.')
const address = bare(origin.out) + '-private.git'

if (!existsSync(folder)) {
  const cloned = spawnSync('git', ['clone', '--quiet', address, folder], { stdio: ['inherit', 'inherit', 'pipe'], encoding: 'utf8' })
  if (cloned.status !== 0) stop('비공개 저장소를 받지 못했어요. 소유자 계정으로 GitHub에 로그인했는지 확인해 주세요.\n비공개 자료가 없어도 편집기 개발과 시험은 모두 할 수 있어요.\n' + (cloned.stderr || '').trim())
  console.log('비공개 자료를 private/에 받았어요.')
} else {
  const own = git(folder, 'rev-parse', '--show-prefix'), remote = git(folder, 'remote', 'get-url', 'origin')
  if (!own.ok || own.out || !remote.ok || !bare(remote.out).endsWith('-private')) stop('private/ 폴더가 이미 있지만 비공개 저장소가 아니에요. 이름을 바꾼 뒤 다시 실행해 주세요.')
  const pulled = git(folder, 'pull', '--ff-only', '--quiet')
  if (!pulled.ok) stop('비공개 자료를 갱신하지 못했어요. private/에서 git status로 확인해 주세요.\n' + pulled.error)
  console.log('비공개 자료를 최신 상태로 맞췄어요.')
}

// Two repositories are easy to forget: say what is still only on this computer in either of them.
for (const [name, at] of [['공개  ', root], ['비공개', folder]]) {
  const changed = git(at, 'status', '--porcelain').out.split('\n').filter(Boolean).length
  const ahead = git(at, 'rev-list', '--count', '@{upstream}..HEAD')
  const parts = []
  if (changed) parts.push('커밋하지 않은 파일 ' + changed + '개')
  if (!ahead.ok) parts.push('아직 푸시하지 않은 브랜치')
  else if (ahead.out !== '0') parts.push('푸시하지 않은 커밋 ' + ahead.out + '개')
  console.log(name + ' · ' + (parts.join(', ') || '모두 올라가 있어요'))
}
