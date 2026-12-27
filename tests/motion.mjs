import { returning } from './fixture.mjs'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const tmp = mkdtempSync('/tmp/wind-motion-')
process.env.REALM_DIR = tmp
mkdirSync('playtest', { recursive: true })
const server = await preview({ preview: { port: 4268, host: '127.0.0.1' } })
const browser = await chromium.launch({
  channel: 'chrome',
  args: process.argv.includes('--uncapped') ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [],
})
try {
  const blank = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const baseline = await blank.evaluate(async () => {
    const samples = []
    for (let i = 0; i < 61; i++) samples.push(await new Promise(requestAnimationFrame))
    return 60000 / (samples.at(-1) - samples[0])
  })
  console.log('Blank tab rAF Hz', baseline)
  await blank.close()
  for (let trial = 0; trial < 3; trial++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.addInitScript(() => {
      let calls = 0,
        prev = 0
      for (const key of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const proto = WebGL2RenderingContext.prototype,
          fn = proto[key]
        proto[key] = function (...args) {
          calls++
          return fn.apply(this, args)
        }
      }
      window.samples = []
      function tick(t) {
        if (prev && calls) window.samples.push([t - prev, calls])
        prev = t
        calls = 0
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await returning(page)
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForSelector('#messages p')
    const wait = (t) => page.waitForTimeout(t),
      k = page.keyboard
    async function measure(name) {
      const data = await page.evaluate(() => window.samples.splice(0))
      const frames = data.map((x) => x[0]).sort((a, b) => a - b)
      console.log(
        trial,
        name,
        'fps',
        ((1000 * frames.length) / frames.reduce((a, b) => a + b, 0)).toFixed(2),
        'p95',
        frames[Math.floor(0.95 * frames.length)],
        'calls mean/peak',
        Math.round(data.reduce((a, b) => a + b[1], 0) / data.length),
        Math.max(...data.map((x) => x[1])),
      )
    }
    const shot = async (name) => {
      if (!trial && process.argv[2] === 'shots')
        await page.screenshot({ path: 'playtest/' + name + '.png' })
    }
    await wait(1250)
    await page.evaluate(() => (window.samples.length = 0))
    await wait(1600)
    await measure('idle')
    await k.down('w')
    await wait(360)
    await k.down('Space')
    await wait(210)
    await k.up('Space')
    await k.press('f')
    await wait(720)
    await k.down('Shift')
    await wait(1100)
    await shot('boost')
    await k.press('r')
    await wait(330)
    await shot('breath')
    await wait(600)
    await k.up('Shift')
    await k.up('w')
    await k.press('f')
    await wait(950)
    await measure('flight')
    await k.press('Escape')
    await page.locator('[data-act=return]').click()
    await page.mouse.move(24, 310)
    await wait(650)
    await k.down('d')
    await k.down('Shift')
    await wait(3020)
    await k.up('d')
    await k.up('Shift')
    await k.down('w')
    await wait(740)
    await k.up('w')
    await wait(1450)
    await page.evaluate(() => (window.samples.length = 0))
    for (const code of ['1', '2', '3', '4', '5']) {
      await k.press(code)
      await wait(code === '5' ? 155 : 245)
      await shot('cast' + code)
      await wait(390)
      if (process.argv[2] === 'shots' && ['3', '5'].includes(code)) await shot('impact' + code)
    }
    await wait(850)
    await measure('combat')
    console.log(
      'health',
      await page.locator('#health').textContent(),
      'mana',
      await page.locator('#mana').textContent(),
      errors.slice(0, 1),
    )
    assert.equal(errors.length, 0)
    await page.close()
    if (process.argv[2] === 'shots' || process.argv.includes('--uncapped')) break
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
