import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default [
  { ignores: ['dist/**', 'dist-e2e/**', 'dist-pwa-e2e/**', 'node_modules/**', '.superpowers/**', '.worktrees/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['**/*.{js,mjs,ts,tsx}'], languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  { files: ['src/pwa/sw.js'], languageOptions: { globals: { ...globals.serviceworker } } },
]
