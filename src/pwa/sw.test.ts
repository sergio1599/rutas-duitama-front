import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const template = readFileSync('src/pwa/sw.js', 'utf8')
const SCOPE = 'https://rutas.example/'

type Reply = string | 'silent'
type Handler = (event: { data: unknown, ports: MessagePort[], waitUntil: (work: Promise<unknown>) => void }) => void

// Loads the worker template with a minimal ServiceWorkerGlobalScope. Each window answers the
// scope question with its own registration scope, or never ('silent'), like a frozen tab.
function loadWorker(windows: { url: string, reply: Reply }[]) {
  const handlers = new Map<string, Handler>()
  const skipWaiting = vi.fn(async () => {})
  const matchAll = vi.fn(async () => windows.map(({ url, reply }) => ({
    url,
    postMessage(message: { type: string }, [port]: MessagePort[]) {
      if (message.type === 'WHICH_SCOPE' && reply !== 'silent') port.postMessage({ type: 'SCOPE', scope: reply })
    },
  })))
  const self = {
    __PWA_PRECACHE__: { version: 'test', urls: ['./'], integrity: { './': '' } },
    registration: { scope: SCOPE },
    clients: { matchAll },
    skipWaiting,
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
  }
  runInNewContext(template, { self, URL, Map, Set, setTimeout, clearTimeout, MessageChannel, Promise })
  return { skipWaiting, matchAll, message: handlers.get('message')! }
}

async function requestUpdate(worker: ReturnType<typeof loadWorker>) {
  const channel = new MessageChannel()
  const replies: unknown[] = []
  channel.port1.onmessage = event => replies.push(event.data)
  let work: Promise<unknown> = Promise.resolve()
  worker.message({ data: { type: 'REQUEST_UPDATE' }, ports: [channel.port2], waitUntil: promise => { work = promise } })
  await work
  await new Promise(resolve => setTimeout(resolve, 0))
  channel.port1.close()
  return replies
}

describe('service worker update request', () => {
  it('updates at once when the only other window belongs to a nested deployment', async () => {
    const worker = loadWorker([
      { url: SCOPE, reply: SCOPE },
      { url: `${SCOPE}piloto/`, reply: `${SCOPE}piloto/` },
    ])
    expect(await requestUpdate(worker)).toEqual([])
    expect(worker.skipWaiting).toHaveBeenCalledTimes(1)
  })

  it('asks to close the other windows of the same deployment', async () => {
    const worker = loadWorker([
      { url: SCOPE, reply: SCOPE },
      { url: `${SCOPE}?ruta=A10-2`, reply: SCOPE },
    ])
    expect(await requestUpdate(worker)).toEqual([{ type: 'CLOSE_OTHER_TABS' }])
    expect(worker.skipWaiting).not.toHaveBeenCalled()
  })

  it('counts a window that does not answer, so an old or frozen tab is never swapped underneath', async () => {
    const worker = loadWorker([
      { url: SCOPE, reply: SCOPE },
      { url: SCOPE, reply: 'silent' },
    ])
    expect(await requestUpdate(worker)).toEqual([{ type: 'CLOSE_OTHER_TABS' }])
    expect(worker.skipWaiting).not.toHaveBeenCalled()
  })

  it('ignores windows outside its scope without asking them', async () => {
    const worker = loadWorker([
      { url: SCOPE, reply: SCOPE },
      { url: 'https://rutas.example.other/', reply: 'silent' },
    ])
    expect(await requestUpdate(worker)).toEqual([])
    expect(worker.skipWaiting).toHaveBeenCalledTimes(1)
  })
})
