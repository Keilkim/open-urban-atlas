// node tools/run-tests.mjs [filter…] [--jobs=N]
// Runs every tools/test_*.js and tools/test_*.mjs in its own Node process,
// then lists the failures. Browser tests (test_*.py) need Playwright and run
// separately; see docs/development.md.
import { spawn } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const jobsArg = args.find(arg => arg.startsWith('--jobs='))
const jobs = Math.max(1, Number(jobsArg?.slice(7)) || Math.min(6, availableParallelism()))
const filters = args.filter(arg => !arg.startsWith('--'))
const tests = readdirSync(join(root, 'tools'))
  .filter(name => /^test_[\w-]+\.m?js$/.test(name))
  .filter(name => !filters.length || filters.some(filter => name.includes(filter)))
  .sort()
if (!tests.length) {
  console.error('No tests match ' + filters.join(' '))
  process.exit(1)
}

// Each test gets a time limit so one hung test cannot stall CI.
const limitMs = 5 * 60 * 1000
function run(name) {
  return new Promise(resolve => {
    const started = Date.now()
    const child = spawn(process.execPath, [join('tools', name)], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', chunk => { output += chunk })
    child.stderr.on('data', chunk => { output += chunk })
    const timer = setTimeout(() => { output += '\nTimed out after ' + limitMs / 1000 + ' s'; child.kill('SIGKILL') }, limitMs)
    child.on('close', code => {
      clearTimeout(timer)
      resolve({ name, ok: code === 0, output: output.trim(), ms: Date.now() - started })
    })
  })
}

const queue = [...tests]
const results = []
async function worker() {
  while (queue.length) {
    const result = await run(queue.shift())
    results.push(result)
    const last = result.output.split('\n').at(-1) || ''
    console.log((result.ok ? 'ok   ' : 'FAIL ') + result.name.padEnd(34) + (result.ms / 1000).toFixed(1).padStart(6) + ' s  ' + (result.ok ? last.slice(0, 90) : ''))
  }
}
const started = Date.now()
await Promise.all(Array.from({ length: Math.min(jobs, tests.length) }, worker))
const failed = results.filter(result => !result.ok).sort((a, b) => a.name.localeCompare(b.name))
for (const result of failed) console.log('\n── ' + result.name + ' ──\n' + result.output.split('\n').slice(-30).join('\n'))
console.log('\n' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed · ' + ((Date.now() - started) / 1000).toFixed(1) + ' s')
process.exitCode = failed.length ? 1 : 0
