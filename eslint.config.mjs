// Correctness checks only. Formatting is left to each file's existing style.
import { readFileSync, readdirSync } from 'node:fs'
import js from '@eslint/js'
import globals from 'globals'

// The editor's classic scripts publish their APIs as window.* or globalThis.*
// assignments and read each other's as bare names. Declare exactly the names
// that some script assigns, so a misspelt module name is still reported.
const shared = {}
for (const name of readdirSync(new URL('app/', import.meta.url))) {
  if (!name.endsWith('.js')) continue
  const code = readFileSync(new URL('app/' + name, import.meta.url), 'utf8')
  for (const [, id] of code.matchAll(/\b(?:window|globalThis)\.([A-Za-z_$][\w$]*)\s*(?:=(?!=)|\?\?=)/g)) shared[id] = 'writable'
  // Some modules receive the global object as a parameter named global or root.
  for (const [, id] of code.matchAll(/\b(?:global|root)\.((?:Atlas|ATLAS)\w*|Recipes)\s*=(?!=)/g)) shared[id] = 'writable'
}

export default [
  { ignores: ['dist/**', 'node_modules/**', 'private/**', 'survey/**', 'archive/**', 'personas/**', 'examples/**', 'analysis-output/**', 'assets/**'] },
  js.configs.recommended,
  {
    // Loaded in order by index.html. Some also export for the Node tests.
    files: ['app/**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'script',
      globals: { ...globals.browser, ...shared, module: 'readonly' }
    }
  },
  {
    // Node tests and generators load the editor scripts, then use their globals.
    files: ['tools/**/*.js', 'art/**/*.js'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'commonjs', globals: { ...globals.node, ...shared, window: 'readonly' } }
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: { ...globals.node } }
  },
  {
    files: ['tools/**/*.mjs'],
    languageOptions: { globals: { ...shared } }
  },
  {
    rules: {
      // Empty catch blocks deliberately ignore optional browser features.
      'no-empty': ['error', { allowEmptyCatch: true }],
      // Input checks strip control characters on purpose.
      'no-control-regex': 'off',
      // Korean UI text uses the ideographic space (U+3000) as a separator.
      'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true }],
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_', ignoreRestSiblings: true }]
    }
  }
]
