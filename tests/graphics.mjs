import assert from 'node:assert/strict'
import { auditClose } from './purchases.mjs'

export async function verifyGraphics(page, target) {
  const { width, height } = page.viewportSize()
  const click = (field, value) => page.click('[data-control=' + field + '] [data-value="' + value + '"]')
  const shot = (name) => page.screenshot({ path: 'playtest/graphics-' + name + '-' + width + '.png' })
  const state = () => page.evaluate(() => window.fixtureGraphics())
  const open = async () => {
    await page.keyboard.press('Escape')
    await page.waitForSelector('#graphics')
  }
  await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith('/sw.js'))
  const client = await page.context().newCDPSession(page)
  const safe =
    width === 390
      ? { top: 54, bottom: 34, left: 0, right: 0 }
      : width === 1280
        ? { left: 0, right: 0, top: 0, bottom: 0 }
        : { left: 44, right: 44, top: 0, bottom: 21 }
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: safe })
  await open()
  assert.ok(await page.isHidden('#fpsCounter'))
  await auditClose(page, '#panel')
  const dpr = await page.evaluate(() => devicePixelRatio)
  for (const [level, cap, map, factor, budget] of [
    ['High', 2, 2048, 1, 1],
    ['Medium', 1.5, 1024, 0.82, 0.7],
    ['Low', 1, 0, 0.625, 0.35],
  ]) {
    await click('preset', level)
    await page.waitForFunction((size) => fixtureGraphics().map === size, map)
    const live = await state()
    assert.equal(live.dpr, Math.min(dpr, cap))
    assert.equal(live.cast, !!map)
    assert.equal(live.shadows, !!map)
    assert.equal(live.far, 620 * factor)
    assert.equal(live.fog, 0.0057 / factor)
    assert.equal(live.particles, budget)
    assert.ok(await page.isHidden('#custom'))
  }
  await click('shadows', true)
  await page.waitForFunction(() => fixtureGraphics().map === 1024)
  await click('distance', 'Far')
  await click('dpr', 1.5)
  await click('fps', true)
  assert.equal((await state()).far, 620)
  assert.equal((await state()).dpr, Math.min(dpr, 1.5))
  assert.ok(await page.isVisible('#custom'))
  const saved = (await state()).current
  assert.ok(saved.fps)
  await page.evaluate(() => {
    window.promptCount = 0
    const e = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(e, {
      prompt: async () => window.promptCount++,
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    })
    window.dispatchEvent(e)
    if (!e.defaultPrevented) throw Error('Prompt was not deferred')
  })
  assert.equal(await page.evaluate(() => promptCount), 0)
  assert.equal(await page.innerText('#installApp'), 'Install Windreach App')
  await page.waitForTimeout(600)
  const audit = async (selector) => {
    const issues = await page.evaluate(
      ({ selector, safe }) => {
        const seen = [],
          issues = []
        for (const n of document.querySelectorAll(selector)) {
          if (!n.checkVisibility() || !n.clientWidth) continue
          const r = n.getBoundingClientRect(),
            id = n.id || n.textContent
          if (
            r.left < safe.left - 0.5 ||
            r.top < safe.top - 0.5 ||
            r.right > innerWidth - safe.right + 0.5 ||
            r.bottom > innerHeight - safe.bottom + 0.5
          )
            issues.push([id, 'unsafe', r.toJSON()])
          if (
            n.closest('#graphics') &&
            r.bottom > document.querySelector('#content').getBoundingClientRect().bottom + 0.5
          )
            issues.push([id, 'scroll clipping'])
          for (const [key, b] of seen)
            if (
              Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
              Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5
            )
              issues.push([id, key])
          seen.push([id, r])
        }
        return issues
      },
      { selector, safe },
    )
    assert.deepEqual(issues, [])
  }
  const settings = '#panel>header,#graphics button,#graphics h3,#qualityControls>div>span,#custom'
  await shot('custom')
  await audit(settings)
  await page.click('#installApp')
  assert.equal(await page.evaluate(() => promptCount), 1)
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }),
  )
  await page.click('#close')
  await open()
  assert.equal(await page.innerText('#appInstall'), 'Installed App Mode ✓')
  if (width === 844) await shot('installed')
  await page.evaluate(() => {
    delete navigator.standalone
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone) AppleWebKit Version/17.0 Mobile Safari',
      configurable: true,
    })
  })
  await page.click('#close')
  await open()
  assert.equal(await page.innerText('#installApp'), 'Add to Home Screen')
  await page.click('#installApp')
  assert.match(await page.innerText('#installGuide'), /Share .*Safari/)
  assert.match(await page.innerText('#installGuide'), /Add to Home Screen/)
  if (width === 390) await shot('ios')
  await page.click('#installGuide button.primary')
  await page.click('#close')
  await page.waitForFunction(() => /^[0-9]+ FPS$/.test(document.querySelector('#fpsCounter').textContent))
  const hud =
    '#vitals,#questFrame,#mini,#menuKey,#movieMode,#fpsCounter,#online,#pad,#talk,#config,#auto,.ability,#jump,#north'
  await audit(hud)
  await page.click('#movieMode')
  await page.waitForSelector('#restoreUI')
  assert.ok(await page.isHidden('#fpsCounter'))
  await audit('#restoreUI')
  await page.click('#restoreUI')
  assert.ok(await page.isVisible('#fpsCounter'))
  if (width === 844) {
    await page.setViewportSize({ width: height, height: width })
    await page.waitForTimeout(250)
    assert.deepEqual((await state()).current, saved)
    await page.setViewportSize({ width, height })
  }
  await page.reload()
  await page.waitForFunction(() => !!window.fixtureGraphics)
  await page.waitForSelector('#boot', { state: 'detached' })
  await page.waitForSelector('#fpsCounter')
  await page.waitForFunction(
    () =>
      navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL.endsWith('/sw.js'),
  )
  const cached = await page.evaluate(async () =>
    (await (await caches.open('windreach-static-v1')).keys()).map((r) => new URL(r.url).pathname),
  )
  assert.ok(cached.some((p) => p.endsWith('.js')))
  assert.ok(cached.every((p) => p.startsWith('/assets/') || p.startsWith('/icons/')))
  assert.deepEqual((await state()).current, saved)
  await open()
  await click('preset', target)
  await page.waitForFunction((high) => fixtureGraphics().map === (high ? 2048 : 0), target === 'High')
  assert.ok(await page.isHidden('#custom'))
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    window.dispatchEvent(e)
  })
  await page.waitForSelector('#installApp')
  await page.waitForTimeout(450)
  await shot('settings')
  await audit(settings)
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
  assert.equal(await page.innerText('#appInstall'), 'Installed App Mode ✓')
  await page.click('#close')
  await audit(hud)
  console.log('Graphics, safe area, install and reload', width, await state())
}
