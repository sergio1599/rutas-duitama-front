import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { collectPrecache, renderWorker } from '../../scripts/pwa-build'

const folders: string[] = []
function build(files: Record<string, string>) {
  const folder = mkdtempSync(join(tmpdir(), 'pwa-build-'))
  folders.push(folder)
  for (const [file, body] of Object.entries(files)) {
    mkdirSync(join(folder, file, '..'), { recursive: true })
    writeFileSync(join(folder, file), body)
  }
  return folder
}
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

const template = new TextEncoder().encode('/* worker */')
const files = {
  'index.html': '<html>',
  'assets/index-abc.js': 'js',
  'assets/index-abc.js.map': 'map',
  'icons/icon-192.png': 'png',
  'manifest.webmanifest': '{}',
  'data/catalog/catalog.json': '{}',
  'data/catalog/A1-1-candidate.geojson': '{}',
  'sw.js': 'old worker',
  'assets/thing.test.js': 'test',
}

describe('collectPrecache', () => {
  it('lists every build file relative to the scope, sorted, without maps, tests or the worker', () => {
    expect(collectPrecache(build(files), template).urls).toEqual([
      './',
      'assets/index-abc.js',
      'data/catalog/A1-1-candidate.geojson',
      'data/catalog/catalog.json',
      'icons/icon-192.png',
      'manifest.webmanifest',
    ])
  })

  it('records the SHA256 of every listed file so the worker can reject a wrong copy', () => {
    const { urls, integrity } = collectPrecache(build(files), template)
    expect(Object.keys(integrity)).toEqual(urls)
    expect(integrity['./']).toBe(createHash('sha256').update('<html>').digest('hex'))
    expect(integrity['data/catalog/catalog.json']).toBe(createHash('sha256').update('{}').digest('hex'))
  })

  it('derives the version from content bytes and the worker template', () => {
    const first = collectPrecache(build(files), template).version
    expect(first).toMatch(/^[0-9a-f]{16}$/)
    expect(collectPrecache(build(files), template).version).toBe(first)
    expect(collectPrecache(build({ ...files, 'data/catalog/catalog.json': '{"a":1}' }), template).version).not.toBe(first)
    expect(collectPrecache(build({ ...files, 'assets/index-abc.js.map': 'changed' }), template).version).toBe(first)
    expect(collectPrecache(build(files), new TextEncoder().encode('/* other */')).version).not.toBe(first)
  })
})

describe('renderWorker', () => {
  it('injects the precache inventory into the template placeholder', () => {
    const worker = renderWorker('const PRECACHE = self.__PWA_PRECACHE__\n', { version: 'abc', urls: ['./'], integrity: { './': 'ff' } })
    expect(worker).toBe('const PRECACHE = {"version":"abc","urls":["./"],"integrity":{"./":"ff"}}\n')
  })

  it('refuses a template without the placeholder', () => {
    expect(() => renderWorker('nothing here', { version: 'abc', urls: [], integrity: {} })).toThrow(/__PWA_PRECACHE__/)
  })
})
