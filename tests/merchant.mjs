// Stress both grids with a nearly full expanded bag.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { auditClose, auditShop } from './purchases.mjs'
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
    route.fulfill({ contentType: 'text/html', body: '<body></body>' }),
  )
  await page.goto(server.resolvedUrls.local[0] + 'stock.html')
  await page.evaluate(async () => {
    await import('/src/ui/windreach.css')
    const { merchant } = await import('/src/ui/merchant.ts')
    const { Realm, starter } = await import('/src/game.ts')
    const { town } = await import('/src/world/land.ts')
    const r = new Realm(),
      hero = r.join('buyer', { ...starter(), level: 12, bagCapacity: 100, gold: 10000 })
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
    ).open()
  })
  // Four gear slots left, even though the rider can afford hundreds.
  await page.click('[data-stock="1"]')
  await page.click('[data-quantity]')
  await page.fill('#buyQuantity input', '500')
  assert.equal(await page.inputValue('#buyQuantity input'), '4')
  assert.match(await page.innerText('#buyHint'), /Available bag slots: 4/)
  await page.click('[data-stage]')
  assert.equal(await page.locator('.previewGrid [data-new]').count(), 4)
  await page.click('[data-stock="2"]')
  assert.ok(await page.isDisabled('[data-quantity]'))
  assert.equal(await page.innerText('#buyHint'), 'Bag Full')
  await page.click('[data-clear-cart]')
  assert.equal(await page.locator('.previewGrid [data-new]').count(), 0)
  // The entire catalogue must fit in a single order, even on the shortest screen.
  await page.setViewportSize({ width: 740, height: 360 })
  for (const id of [-1, -2, -14, 1, 2, -3, -4, -5]) {
    await page.click('[data-stock="' + id + '"]')
    await page.click('[data-quantity]')
    await auditShop(page)
    await page.click('[data-stage]')
  }
  await page.click('[data-stock="-1"]')
  await page.click('[data-quantity]')
  await page.fill('#buyQuantity input', '23')
  await page.click('[data-buy]')
  assert.equal(await page.locator('#confirmPurchase li').count(), 8)
  for (const [width, height] of [
    [740, 360],
    [844, 390],
    [915, 412],
    [1280, 720],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await auditClose(page, '#confirmPurchase')
    assert.ok(
      await page
        .locator('#confirmPurchase')
        .evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth),
      'Clipped purchase confirmation at ' + width,
    )
  }
  await page.keyboard.press('Escape')
  await page.waitForSelector('#confirmPurchase', { state: 'hidden' })
  assert.equal(await page.inputValue('#buyQuantity input'), '23')
  assert.equal(await page.locator('.previewGrid [data-pending]').count(), 8)
  await page.click('[data-clear-cart]')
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
  assert.ok(gold > 10000 && left === 96 - count)
  assert.deepEqual(errors, [])
  console.log('Both expanded grids passed at all three viewport sizes')
} finally {
  await browser.close()
  await server.close()
}
