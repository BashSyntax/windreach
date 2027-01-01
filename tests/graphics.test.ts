import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as T from 'three'
import {
  applyGraphics,
  defaultPreset,
  presetOptions,
  quality,
  restore,
} from '../src/graphics/graphicsSettings.ts'

test('Install metadata, opaque PNG icons and orientation', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  assert.deepEqual(
    { ...manifest, icons: undefined },
    {
      name: 'Windreach — Dragon Realms',
      short_name: 'Windreach',
      id: '/',
      start_url: '/',
      scope: '/',
      orientation: 'any',
      display: 'standalone',
      display_override: ['fullscreen', 'standalone'],
      theme_color: '#120e0a',
      background_color: '#120e0a',
      icons: undefined,
    },
  )
  const html = readFileSync('index.html', 'utf8')
  for (const literal of [
    'viewport-fit=cover',
    'rel="manifest" href="/manifest.webmanifest"',
    'rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png"',
    'name="theme-color" content="#120e0a"',
    'name="mobile-web-app-capable" content="yes"',
    'name="apple-mobile-web-app-capable" content="yes"',
    'name="apple-mobile-web-app-status-bar-style" content="black-translucent"',
    'name="apple-mobile-web-app-title" content="Windreach"',
  ])
    assert.ok(html.includes(literal), literal)
  for (const [name, n, purpose] of [
    ['icon-192', 192, 'any'],
    ['icon-512', 512, 'any'],
    ['icon-maskable-512', 512, 'maskable'],
    ['apple-touch-icon', 180, null],
  ] as const) {
    const src = '/icons/' + name + '.png'
    if (purpose)
      assert.deepEqual(
        manifest.icons.find((e: { src: string }) => e.src === src),
        { src, sizes: n + 'x' + n, type: 'image/png', purpose },
      )
    const icon = readFileSync('public' + src)
    assert.equal(icon.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.deepEqual([icon.readUInt32BE(16), icon.readUInt32BE(20)], [n, n])
  }
  assert.match(
    readFileSync('src/pwa.ts', 'utf8'),
    /if \(import.meta.env.PROD && !import.meta.hot && 'serviceWorker' in navigator\)/,
  )
})

// Run the real worker, including its early returns. Checking URL strings alone
// would not catch an accidental respondWith() before a bypass.
function worker(origin = 'https://windreach.test') {
  type FetchEvent = {
    request: object
    respondWith: (response: Promise<Response>) => void
    waitUntil: (op: Promise<unknown>) => void
  }
  const handlers: Record<string, (event: FetchEvent) => void> = {}
  let network = true
  const files = new Map<string, Response>()
  const sent: string[] = []
  const self = {
    location: { origin },
    addEventListener: (name: string, fn: (e: FetchEvent) => void) => (handlers[name] = fn),
    skipWaiting: () => sent.push('waiting'),
    clients: { claim: () => sent.push('claim') },
  }
  const cache = {
    put: (r: Request, response: Response) => files.set(r.url, response),
    keys: () => [...files.keys()],
    delete: (key: string) => files.delete(key),
  }
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self,
    URL,
    Response,
    caches: {
      open: () => cache,
      keys: () => ['other-app', 'windreach-static-old'],
      delete: (key: string) => sent.push('delete ' + key),
      match: (r: Request) => files.get(r.url)?.clone(),
    },
    fetch: async (r: Request) => {
      sent.push(r.url)
      if (!network) throw Error('offline')
      const reply = new Response('fresh', {
        headers: { 'Content-Type': r.url.endsWith('.png') ? 'image/png' : 'text/javascript' },
      })
      return Object.defineProperty(reply, 'type', { value: 'basic' })
    },
  })
  async function event(url: string, options: object = {}, type = 'fetch') {
    const pending: Promise<unknown>[] = []
    let response: Promise<Response> | undefined
    handlers[type]({
      request: {
        url: new URL(url, origin).href,
        method: 'GET',
        mode: 'cors',
        headers: new Headers(),
        ...options,
      },
      respondWith: (r) => (response = r),
      waitUntil: (p) => pending.push(p),
    })
    await Promise.all(pending)
    return response
  }
  return { event, sent, files, offline: () => (network = false) }
}

test('Worker bypasses all private endpoints, external traffic, sockets and mutations', async () => {
  const { event, sent, files } = worker()
  const path = '/assets/game-1234abcd.js'
  for (const method of ['POST', 'PATCH', 'DELETE', 'HEAD', 'PUT', 'OPTIONS'])
    assert.equal(await event(path, { method }), undefined)
  for (const url of [
    '/auth/v1/user',
    '/rest/v1/items',
    '/functions/v1/realm',
    '/realtime/v1/websocket',
    'https://other.test' + path,
    'https://db.supabase.co' + path,
    'wss://windreach.test' + path,
  ]) {
    assert.equal(await event(url, { mode: 'navigate' }), undefined)
  }
  for (const url of ['/loading-manifest.json', '/assets/game.js', '/icons/unknown.png', path + '?token=x'])
    assert.equal(await event(url), undefined)
  assert.equal(await event(path, { mode: 'websocket' }), undefined)
  assert.equal(await event(path, { headers: new Headers({ Authorization: 'Bearer test' }) }), undefined)
  assert.equal(await worker('https://db.supabase.co').event(path), undefined)
  assert.deepEqual(sent, [])
  assert.equal(files.size, 0)
})

test('Worker refreshes navigations, caps static fallback and leaves other caches alone', async () => {
  const { event, sent, files, offline } = worker()
  await event('/', {}, 'install')
  await event('/', {}, 'activate')
  assert.deepEqual(sent, ['waiting', 'delete windreach-static-old', 'claim'])
  for (const url of ['/', '/index.html', '/invite'])
    assert.equal(await (await event(url, { mode: 'navigate' }))?.text(), 'fresh')
  assert.equal(files.size, 0)
  for (let i = 0; i < 41; i++) await event('/assets/scene-' + i + 'abcdef01.js')
  await event('/icons/icon-512.png')
  const path = '/assets/game-1234abcd.js'
  await event(path)
  assert.equal(files.size, 40)
  offline()
  assert.equal(await (await event(path))?.text(), 'fresh')
  assert.equal(await (await event('/icons/icon-512.png'))?.text(), 'fresh')
  assert.equal((await event('/', { mode: 'navigate' }))?.status, 503)
})

test('First visit, malformed storage, custom preferences and independent FPS display', () => {
  assert.equal(defaultPreset(false, 2, 2), 'High')
  assert.equal(defaultPreset(true, 4, 8), 'Low')
  assert.equal(defaultPreset(true, 8, 4), 'Low')
  assert.equal(defaultPreset(true, 8, 8), 'Medium')
  assert.equal(defaultPreset(true), 'Medium')
  for (const bad of [null, 'invalid', '{}', '{"preset":"High","dpr":3}'])
    assert.deepEqual(restore(bad, 'Medium'), presetOptions('Medium'))
  const p = { ...presetOptions('Low', true), dpr: 1.5 as const, distance: 'Far' as const, shadows: true }
  assert.deepEqual(restore(JSON.stringify(p), 'High'), p)
  assert.ok(quality(p).custom)
  assert.ok(!quality(presetOptions('High', true)).custom)
  assert.ok(!presetOptions('Low').fps)
})

test('Live rendering changes projection, exponential fog, shadows, shader versions, DPR and particle budget', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(),
    sun = new T.DirectionalLight(),
    mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshLambertMaterial())
  scene.fog = new T.FogExp2(0)
  scene.add(sun, mesh)
  let dpr = 1,
    released = 0
  const renderer = {
    shadowMap: { enabled: false },
    getPixelRatio: () => dpr,
    setPixelRatio: (v: number) => (dpr = v),
  }
  for (const [level, cap, size, range, particles] of [
    ['High', 2, 2048, 1, 1],
    ['Medium', 1.5, 1024, 0.82, 0.7],
    ['Low', 1, 0, 0.625, 0.35],
  ] as const) {
    const q = applyGraphics(presetOptions(level), renderer, camera, scene, sun, 3)
    assert.equal(renderer.getPixelRatio(), cap)
    assert.equal(renderer.shadowMap.enabled, !!size)
    assert.equal(sun.castShadow, !!size)
    assert.equal(camera.far, 620 * range)
    assert.equal(scene.fog.density, 0.0057 / range)
    assert.equal(q.particles, particles)
    assert.equal(sun.shadow.map, null)
    if (size) {
      assert.equal(sun.shadow.camera.right, size === 2048 ? 28 : 18)
      assert.deepEqual(sun.shadow.mapSize.toArray(), [size, size])
      sun.shadow.map = new T.WebGLRenderTarget(size, size)
      sun.shadow.map.addEventListener('dispose', () => released++)
    }
  }
  assert.equal(released, 2)
  assert.equal(mesh.material.version, 2)
  applyGraphics(presetOptions('High'), renderer, camera, scene, sun, 1.25)
  assert.equal(renderer.getPixelRatio(), 1.25)
  assert.equal(mesh.material.version, 3)
})
