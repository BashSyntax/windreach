import { createServer } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('playtest', { recursive: true })
const server = await createServer({
  configFile: false,
  envFile: false,
  server: { host: '127.0.0.1', port: 4391, strictPort: true, hmr: false },
  optimizeDeps: { include: ['three', 'postprocessing'], noDiscovery: true },
})
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 1000,
      isMobile: width < 1000,
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.route('**/armory.html', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>body{margin:0;background:radial-gradient(ellipse at 50% 40%,#394055,#131519 70%,#0d0a08);color:#f7ce89;font: bold clamp(13px,2vw,22px) Georgia;text-align:center;overflow:hidden}footer{display:flex;position:absolute;bottom:5%;width:86%;left:7%;letter-spacing:.08em}span{flex:1}</style><footer></footer>`,
      }),
    )
    await page.goto('http://127.0.0.1:4391/armory.html')
    for (const key of [
      'heroes',
      'back',
      'tiers-Archer',
      'tiers-Mage',
      'tiers-Warrior',
      'tiers-Assassin',
      'draw',
      'loose',
      'combat',
    ]) {
      const result = await page.evaluate(
        async (key) => (await import('/tests/gearScene.mjs')).show(...key.split('-')),
        key,
      )
      const path = 'playtest/gear-' + key + '-' + width + '.png'
      await page.screenshot({ path })
      console.log(path, result)
      if (key === 'draw') assert.ok(result.shaft && result.nock > 0 && !result.arrows)
      if (key === 'loose') assert.ok(!result.shaft && result.arrows === 1)
      if (key === 'combat') assert.ok(result.miss && result.heal > 0)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
}
