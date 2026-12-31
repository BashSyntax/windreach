import { closeReward } from './questRewards.mjs'
import { returning } from './fixture.mjs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
mkdirSync('playtest', { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'windreach-browser-'))
process.env.REALM_DIR = tmp
const server = await preview({ preview: { host: '127.0.0.1', port: 4217 } })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('requestfailed', (q) => errors.push([q.url(), q.failure()]))
  page.on('response', (q) => {
    if (q.status() >= 400) errors.push(q.status() + ' ' + q.url())
  })
  await returning(page, 'Kael', { crystals: 1 })
  await page.goto(server.resolvedUrls.local[0])
  const wait = async (id, text) =>
    page.waitForFunction(
      ([id, text]) => document.getElementById(id)?.innerText.includes(text),
      [id, text],
      {
        timeout: 16000,
      },
    )
  await wait('messages', 'Welcome')
  const capture = async (name) => {
    await page.waitForTimeout(440)
    await page.screenshot({ path: 'playtest/' + name + '.png' })
    console.log(name)
  }
  const key = (k) => page.keyboard.press(k)
  await page.waitForSelector('#boot', { state: 'hidden' })
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'))
    window.dispatchEvent(new Event('focus'))
  })
  assert.ok(await page.isHidden('#connectionLost'))
  await capture('laptop')
  console.log(
    await page.evaluate(async () => {
      const gl = document.querySelector('#world').getContext('webgl2')
      const g = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
      const timestamps = []
      const now = performance.now()
      await new Promise((res) => {
        function tick(t) {
          timestamps.push(t)
          if (t - now > 2400) res()
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      return [g, (1000 * (timestamps.length - 1)) / (timestamps.at(-1) - timestamps[0])]
    }),
  )
  await page.locator('#quest').click()
  await wait('task', 'Quartermaster')
  await key('j')
  await page.locator('#content [data-route=objective]').click()
  await page.waitForSelector('#shop')
  await closeReward(page, /Adventurer.s Readiness/i)
  await wait('quantity', '10')
  await capture('merchant')
  await page.locator('[data-stock="-1"]').click()
  await page.locator('[data-quantity]').click()
  await page.locator('[data-stage]').click()
  await page.locator('[data-buy]').click()
  await page.locator('#confirmPurchase [data-confirm]').click()
  await wait('quantity', '11')
  await page.locator('#shop header .wr-close-btn').click()
  await key('b')
  await page.locator('[data-stack="-6"]').click()
  await page.locator('[data-act=forge]').click()
  await wait('notifications', 'Gather more')
  await key('Escape')
  await page.waitForTimeout(2400)
  await key('m')
  await wait('title', 'World map')
  await capture('map')
  await key('Escape')
  await key('Enter')
  await page.keyboard.type('Hello, riders!')
  await key('Enter')
  await wait('messages', 'Hello, riders!')
  await key('f')
  await page.waitForSelector('#ride')
  await page.keyboard.down('Space')
  await page.waitForTimeout(980)
  await page.keyboard.up('Space')
  await page.waitForTimeout(2000)
  await capture('flying')
  await page.mouse.move(722, 360)
  await page.mouse.down()
  // The approach to the east merchant leaves the camera facing slightly south of east.
  await page.mouse.move(1020, 360, { steps: 10 })
  await page.mouse.up()
  await page.keyboard.down('w')
  await wait('zone', 'Sunspire Keep')
  await page.keyboard.up('w')
  await capture('castle')
  await key('3')
  await page.waitForTimeout(500)
  await key('f')
  await capture('arrive')
  await page.waitForTimeout(700)
  await page.reload()
  await wait('qname', 'Clearing Verdant Meadow')
  await wait('quantity', '11')
  await wait('xp', '60 / 100')
  await page.setViewportSize({ width: 1024, height: 600 })
  await capture('small')
  await page.setViewportSize({ width: 390, height: 844 })
  await capture('portrait')
  await page.setViewportSize({ width: 844, height: 390 })
  await capture('landscape')
  assert.deepEqual(errors, [])
  console.log('passed')
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
