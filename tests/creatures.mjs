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
const server = await preview({ preview: { port: 4297 } })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const errors = []
  const mobile = process.argv.includes('--touch')
  const page = await browser.newPage(
    mobile
      ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
      : { viewport: { width: 1280, height: 720 } },
  )
  page.setDefaultTimeout(12500)
  let hero, foes
  page.on('websocket', (ws) =>
    ws.on('framereceived', ({ payload }) => {
      const state = JSON.parse(String(payload)).data
      if (state?.heroes) {
        hero = state.heroes[0]
        foes = state.foes
      }
    }),
  )
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('requestfailed', (q) => errors.push([q.url(), q.failure()]))
  page.on('response', (q) => {
    if (q.status() >= 400) errors.push(q.status() + ' ' + q.url())
  })
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    let draws = 0,
      last = 0
    for (const key of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const draw = gl[key]
      gl[key] = function (...args) {
        draws++
        return draw.apply(this, args)
      }
    }
    window.framesMeasured = []
    function sample(t) {
      if (last && draws) window.framesMeasured.push([t - last, draws])
      last = t
      draws = 0
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  async function measure(label) {
    const frames = await page.evaluate(() => window.framesMeasured.splice(0))
    const mean = (i) => frames.reduce((sum, f) => sum + f[i], 0) / frames.length
    console.log(
      label,
      frames.length,
      'frames',
      (1000 / mean(0)).toFixed(2),
      'fps',
      Math.round(mean(1)),
      'mean draws',
      Math.max(...frames.map((f) => f[1])),
      'peak',
    )
  }
  assert.equal(server.httpServer.address().address, '0.0.0.0')
  await returning(page)
  await page.goto(server.resolvedUrls.network[0] ?? server.resolvedUrls.local[0])
  const wait = async (id, text) =>
    page.waitForFunction(([id, text]) => document.getElementById(id).innerText.includes(text), [id, text], {
      timeout: 62000,
    })
  await wait('messages', 'Welcome')
  const capture = async (name) => {
    await page.waitForTimeout(440)
    await page.screenshot({ path: 'playtest/' + name + '.png' })
    console.log(name)
  }
  async function until(fn, timeout = 10000) {
    const end = Date.now() + timeout
    while (!fn()) {
      if (Date.now() > end) throw Error('Timeout ' + fn + ' ' + JSON.stringify(hero))
      await page.waitForTimeout(18)
    }
  }
  const tap = async (s) => page.locator(s).tap()
  const layout = async () => {
    const bad = await page.evaluate(() => {
      const items = [
        ...document.querySelectorAll(
          '#quest,#foldQuest,#mini,#menuKey,#auto,#config,.ability,#stick,#jump,#lower,#boost,#talk,#avatar,#enterFull button,#npc',
        ),
      ]
        .filter((el) => el.offsetWidth)
        .map((el) => [el.id || el.ariaLabel || el.dataset.tab, el.getBoundingClientRect()])
      const bad = []
      for (const [id, a] of items) {
        if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight)
          bad.push([id, 'outside'])
        for (const [other, b] of items)
          if (
            id < other &&
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          )
            bad.push([id, other])
      }
      return bad
    })
    console.log('overlaps', bad)
    assert.deepEqual(bad, [])
  }
  if (mobile) {
    await capture('touch')
    await layout()
    await tap('#enterFull button:first-child')
    await page.waitForFunction(() => !!document.fullscreenElement)
    await tap('#menuKey')
    await tap('#fullscreen')
    await page.waitForFunction(() => !document.fullscreenElement)
    await page.evaluate(() =>
      Object.defineProperty(document.documentElement, 'requestFullscreen', { value: undefined }),
    )
    await page.evaluate(() =>
      Object.defineProperty(document.documentElement, 'webkitRequestFullscreen', { value: undefined }),
    )
    await tap('#menuKey')
    await tap('#fullscreen')
    await page.waitForSelector('#fullTip')
    await tap('#quest')
    await page.waitForSelector('#elder')
    await tap('#elder [data-route]')
    await page.waitForSelector('#shop')
    await tap('#shop header .wr-close-btn')
    await tap('#foldQuest')
    await tap('#foldQuest')
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, ...coords) =>
      cdp.send('Input.dispatchTouchEvent', {
        type: 'touch' + type,
        touchPoints: coords.map(([x, y], id) => ({ x, y, id })),
      })
    await touch('Start', [80, 310])
    await touch('Move', [119, 310])
    await until(() => hero.speed > 7)
    await capture('joystick')
    await touch('End')
    const bearing = await page.locator('#compass').innerText()
    const yaw = hero.yaw
    await touch('Start', [351, 173])
    await touch('Move', [502, 173])
    await touch('End')
    await page.waitForTimeout(240)
    assert.ok(Math.abs(hero.yaw - yaw) < 0.1)
    assert.notEqual(await page.locator('#compass').innerText(), bearing)
    await touch('Start', [354, 171], [432, 171])
    await touch('Move', [302, 171], [470, 171])
    await touch('End')
    await tap('.a6')
    await until(() => hero.flying)
    await capture('touch-flight')
    await layout()
    await page.evaluate(() => (window.framesMeasured.length = 0))
    await touch('Start', [816, 296], [627, 239], [80, 310])
    await touch('Move', [816, 296], [627, 239], [80, 268])
    await until(() => hero.boosting && hero.y > 31)
    await page.waitForTimeout(2800)
    await measure('mobile boost')
    await touch('End')
    await touch('Start', [816, 353])
    await until(() => hero.vy < 0)
    await touch('End')
    await page.setViewportSize({ width: 390, height: 844 })
    await capture('touch-portrait')
    await layout()
    for (const [width, height] of [
      [375, 812],
      [320, 568],
      [568, 320],
      [667, 375],
      [740, 360],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(200)
      await layout()
    }
  } else {
    await page.keyboard.press('e')
    await wait('task', 'Quartermaster')
    await page.keyboard.press('e')
    await wait('quantity', '10')
    await page.locator('#shop header .wr-close-btn').click()
    // Approach a wolf from the road to see unprovoked chase before the guided hunt.
    const snap = async (name) => page.screenshot({ path: 'playtest/creature-' + name + '.png' })
    await page.mouse.move(720, 230)
    await page.mouse.down()
    await page.mouse.move(374, 245, { steps: 6 })
    await page.mouse.up()
    await page.keyboard.down('Shift')
    await page.keyboard.down('w')
    await until(() => hero.x > 18)
    await snap('idle')
    await until(() => hero.x > 22)
    await page.keyboard.up('w')
    await page.keyboard.up('Shift')
    await until(() => foes.some((f) => f.level === 3 && Math.abs(f.x - f.home.x) > 0.65))
    await snap('chase')
    await page.reload()
    await wait('qname', 'Clearing Verdant Meadow')
    await page.locator('#quest').click()
    await page.waitForSelector('#target')
    const chosen = foes
      .filter((m) => m.level <= 2)
      .sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z))[0]
    const mob = () => foes.find((f) => f.id === chosen.id)
    await until(() => mob().hp < mob().max)
    await snap('hurt')
    await until(() => mob().warning)
    await page.waitForTimeout(150)
    await snap('windup')
    await until(() => mob().strike)
    await page.waitForTimeout(60)
    await snap('strike')
    await until(() => hero.hp < 120)
    await page.evaluate(() => (window.framesMeasured.length = 0))
    await until(() => !mob().hp, 15000)
    await measure('desktop combat')
    await page.waitForTimeout(345)
    await snap('death')
    console.log('Retaliation', chosen.kind, hero.hp)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
