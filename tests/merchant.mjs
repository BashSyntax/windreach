// Stress both grids with a nearly full expanded bag.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('playtest', { recursive: true })
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 4392 } })
await server.listen()
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ hasTouch: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/stock.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<button id="openMerchant">Sell</button>' }),
  )
  await page.goto(server.resolvedUrls.local[0] + 'stock.html')
  await page.evaluate(async () => {
    await import('/src/style.css')
    await import('/src/ui/menu.css')
    await import('/src/ui/community.css')
    const { merchant } = await import('/src/ui/merchant.ts')
    const { Realm, starter } = await import('/src/game.ts')
    const { town } = await import('/src/world/land.ts')
    const r = new Realm(),
      hero = r.join('buyer', { ...starter(), bagCapacity: 100 })
    Object.assign(hero, { x: town[1].x, z: town[1].z })
    hero.growth.gear = Array.from({ length: 96 }, (_, i) => ({
      id: i + 1,
      slot: i % 6,
      tier: i % 5,
      level: 10 + (i % 10),
      plus: i % 7,
      worn: i < 6,
      locked: i % 8 === 0,
    }))
    window.sales = []
    merchant(
      {
        hero,
        act: (action, order) => {
          r.act(hero.id, action, order)
          window.sales.push([hero.gold, hero.growth.gear.length])
        },
      },
      new AbortController().signal,
    )
  })
  await page.click('#openMerchant')
  await page.selectOption('[data-key=category]', '2')
  for (const filter of ['4', '5']) {
    await page.selectOption('[data-key=rarity]', filter)
    await page.click('[data-select]')
    await page.click('[data-add]')
  }
  await page.selectOption('[data-key=rarity]', '0')
  await page.click('[data-staged="95"]')
  await page.click('[data-return]')
  assert.equal(await page.locator('[data-product="95"]').count(), 1)
  await page.locator('[data-staged]').first().click()
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: 'playtest/merchant-full-' + width + '.png' })
    for (const grid of await page.locator('.sellGrid').all()) {
      assert.ok(
        await grid.evaluate((el) => {
          const cells = [...el.children].map((b) => b.getBoundingClientRect())
          return (
            cells.length > 24 &&
            el.scrollHeight > el.clientHeight &&
            el.scrollWidth <= el.clientWidth &&
            cells.every(
              (r, i) =>
                r.height >= 46 &&
                Math.abs(r.width - r.height) < 1 &&
                cells.slice(i + 1).every((t) => t.top > r.bottom || t.left > r.right),
            )
          )
        }),
        String(width),
      )
    }
  }
  await page.click('[data-submit]')
  await page.waitForSelector('#confirmSale p')
  assert.deepEqual(await page.evaluate(() => window.sales), [])
  const count = await page.locator('[data-staged]').count()
  await page.click('[data-confirm]')
  const [[gold, left]] = await page.evaluate(() => window.sales)
  assert.ok(gold > 0 && left === 96 - count)
  assert.deepEqual(errors, [])
  console.log('Both expanded grids passed at all three viewport sizes')
} finally {
  await browser.close()
  await server.close()
}
