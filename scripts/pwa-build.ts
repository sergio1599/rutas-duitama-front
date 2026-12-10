import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import type { Plugin, ResolvedConfig } from 'vite'

// integrity: hex SHA256 per URL, checked by the worker before caching.
export type Precache = { version: string; urls: string[]; integrity: Record<string, string> }

const placeholder = 'self.__PWA_PRECACHE__'
const excluded = (file: string) => file === 'sw.js' || file.endsWith('.map') || /\.(test|spec)\.[^/]+$/.test(file)

function filesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true, recursive: true })
    .filter(entry => entry.isFile())
    .map(entry => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
}

// Lists the build output relative to the worker scope; the version hashes every listed byte plus the worker template.
export function collectPrecache(outDir: string, template: Uint8Array): Precache {
  const files = filesIn(outDir).filter(file => !excluded(file)).sort()
  const hash = createHash('sha256')
  const digests: Record<string, string> = {}
  for (const file of files) {
    const bytes = readFileSync(join(outDir, file))
    hash.update(file).update('\0').update(bytes).update('\0')
    digests[file === 'index.html' ? './' : file] = createHash('sha256').update(bytes).digest('hex')
  }
  hash.update(template)
  const urls = Object.keys(digests)
    .sort((a, b) => a === './' ? -1 : b === './' ? 1 : a < b ? -1 : a > b ? 1 : 0)
  const integrity = Object.fromEntries(urls.map(url => [url, digests[url]]))
  return { version: hash.digest('hex').slice(0, 16), urls, integrity }
}

export function renderWorker(template: string, precache: Precache): string {
  if (!template.includes(placeholder)) throw new Error(`La plantilla del worker no contiene ${placeholder}`)
  return template.replace(placeholder, JSON.stringify(precache))
}

// Emits sw.js after Vite wrote the build, so the inventory reflects the final, fingerprinted files.
export function pwaBuild(templatePath = resolve('src/pwa/sw.js')): Plugin {
  let config: ResolvedConfig
  return {
    name: 'rutas-duitama:pwa-build',
    apply: 'build',
    configResolved(resolved) { config = resolved },
    closeBundle() {
      const outDir = resolve(config.root, config.build.outDir)
      const template = readFileSync(templatePath)
      const precache = collectPrecache(outDir, template)
      writeFileSync(join(outDir, 'sw.js'), renderWorker(template.toString('utf8'), precache))
      const bytes = precache.urls.reduce((total, url) => total + readFileSync(join(outDir, url === './' ? 'index.html' : url)).length, 0)
      config.logger.info(`PWA: ${precache.urls.length} archivos en precache (${(bytes / 1024).toFixed(1)} KiB), versión ${precache.version}`)
    },
  }
}
