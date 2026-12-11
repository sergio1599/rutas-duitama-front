import { expect, test as base } from '@playwright/test'
import type { Route } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { DirectQuery, PlanResult } from '../src/planner/types'
import { directOptions } from '../src/test/journeyFixtures'

export const examples: { direct_request: DirectQuery; direct_responses: PlanResult[] } = JSON.parse(readFileSync('docs/contracts/direct-planner-v1/examples.json', 'utf8'))

export const origin = examples.direct_request.origin
export const destination = examples.direct_request.destination

/** Every request that reached the API origin, so a spec can assert what left the device. */
export const apiRequests: { url: string; body: string | null }[] = []

/** Specs that override an API route call this first so the privacy checks still see the request. */
export function recordApiRequest(route: Route) {
  apiRequests.push({ url: route.request().url(), body: route.request().postData() })
}

export const test = base.extend<{ isolatedNetwork: void }>({
  isolatedNetwork: [async ({ page, baseURL }, use) => {
    const unexpected: string[] = []
    apiRequests.length = 0
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin === new URL(baseURL!).origin) return route.continue()
      if (url.origin === 'https://tiles.a3.test') return route.fulfill({ path: resolve('e2e/fixtures/tile.png'), contentType: 'image/png' })
      if (url.origin === 'https://api.planner.test') {
        recordApiRequest(route)
        if (url.pathname.endsWith('/places/search')) {
          const query = route.request().postDataJSON().query
          return route.fulfill({ json: { schema_version: 1, places: [{ id: query, label: query, point: query === 'Origen ejemplo' ? origin : destination }] } })
        }
        if (url.pathname.endsWith('/places/reverse')) return route.fulfill({ json: {schema_version:1,label:null,approximate:true} })
        if (url.pathname.endsWith('/journeys/options')) return route.fulfill({ json: directOptions(journey(route.request().postDataJSON())) })
      }
      unexpected.push(url.href)
      return route.abort('blockedbyclient')
    })
    await use(undefined)
    expect(unexpected).toEqual([])
  }, { auto: true }],
})

export function journey(query = examples.direct_request, gaps = false) {
  const result = structuredClone(examples.direct_responses[0])
  const a = result.alternatives[0]
  // Visible walks with intentional, unverified inner gaps and query snapping.
  const boarding = { lat: 5.8263, lon: -73.034 }
  const alighting = { lat: 5.8267, lon: -73.034 }
  a.boarding.position.point = boarding
  a.alighting.position.point = alighting
  a.boarding.walking_endpoint = { ...boarding, lon: boarding.lon + (gaps ? 0.00008 : 0) }
  a.alighting.walking_endpoint = { ...alighting, lon: alighting.lon + (gaps ? 0.00008 : 0) }
  a.boarding.gap_m = a.alighting.gap_m = gaps ? 8.8 : 0
  a.legs[0].distance_m = 40
  a.legs[2].distance_m = 40
  a.legs[0].geometry.coordinates = [[query.origin.lon, query.origin.lat + (gaps ? 0.00004 : 0)], [a.boarding.walking_endpoint.lon, a.boarding.walking_endpoint.lat]]
  a.legs[1].geometry.coordinates = [[boarding.lon, boarding.lat], [alighting.lon, alighting.lat]]
  a.legs[2].geometry.coordinates = [[a.alighting.walking_endpoint.lon, a.alighting.walking_endpoint.lat], [query.destination.lon, query.destination.lat + (gaps ? 0.00004 : 0)]]
  return result
}

