import { DatabaseSync } from 'node:sqlite'
import { host } from '../server/realm.ts'
import { starter, Realm } from '../src/game.ts'
import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
mkdirSync('playtest', { recursive: true })

const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-combat-')))
const realm = new Realm()
process.env.VITE_BACKEND_MODE = 'local'
const outDir = join(tmp, 'dist')
await build({ build: { outDir }, logLevel: 'error' })
const server = await preview({
  configFile: false,
  build: { outDir },
  plugins: [
    {
      name: 'fixture',
      configurePreviewServer(server) {
        server.middlewares.use(host(server.httpServer, tmp, realm))
      },
    },
  ],
  preview: { host: '127.0.0.1', port: 4365 },
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const errors = []
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
    [390, 844],
    [915, 412],
    [740, 360],
  ]) {
    const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
    db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)').run(
      'collection' + width,
      JSON.stringify({ ...starter('Test' + width), level: 12, quest: 6, story: 2 }),
    )
    db.close()
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: width !== 1280,
      hasTouch: width !== 1280,
    })
    page.on('pageerror', (e) => {
      console.log(e)
      errors.push(e.message)
    })
    page.on('console', (m) => {
      if (m.type() === 'error' || (m.type() === 'warning' && /AudioContext/.test(m.text()))) {
        console.log(m.text())
        errors.push(m.text())
      }
    })
    await page.addInitScript((w) => {
      sessionStorage.rider = 'collection' + w
      window.contexts = []
      window.drew = false
      const gl = WebGL2RenderingContext.prototype
      const draw = gl.drawArrays
      gl.drawArrays = function (...args) {
        window.drew = true
        return draw.apply(this, args)
      }
      window.AudioContext = class extends AudioContext {
        constructor() {
          super()
          contexts.push(this)
        }
      }
    }, width)
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForSelector('#vitals')
    await page.waitForSelector('#boot', { state: 'detached' })
    assert.equal(await page.evaluate(() => contexts.length), 0)
    if (await page.isVisible('#enterFull')) await page.locator('#enterFull button:last-child').click()
    await page.keyboard.press('Escape')
    const snap = (name) => page.screenshot({ path: 'playtest/combat-' + name + '-' + width + '.png' })
    await page.waitForTimeout(500)
    await snap('settings')
    console.log(
      width,
      await page.evaluate(() => [
        document.querySelector('#mix')?.getBoundingClientRect(),
        contexts.map((c) => c.state),
      ]),
    )
    const rows = await page.locator('#mix label').evaluateAll((rows) =>
      rows.map((r) => {
        const b = r.getBoundingClientRect()
        return [b.top, b.bottom, r.scrollWidth - r.clientWidth]
      }),
    )
    assert.equal(rows.length, 5)
    assert.ok(rows[0][0] > 0 && rows.at(-1)[1] < height)
    for (const [id, value] of [
      ['master', 75],
      ['music', 55],
      ['sfx', 80],
    ]) {
      const input = page.locator('#' + id)
      assert.equal(await input.inputValue(), String(value))
      await input.fill('23')
      assert.equal(await page.evaluate((k) => JSON.parse(localStorage.windAudio)[k], id), 23)
      await input.fill(String(value))
    }
    for (const [i, row] of rows.entries()) assert.ok(row[2] <= 1 && (!i || row[0] >= rows[i - 1][1]))
    await page.locator('#feel').click()
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.windAudio).feel), false)
    await page.locator('#mute').click()
    await page.waitForFunction(() => contexts[0]?.state === 'suspended')
    await page.locator('#mute').click()
    await page.waitForFunction(() => contexts[0]?.state === 'running')
    await page.locator('#feel').click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(260)
    const boxes = (
      await Promise.all(
        ['#north', '#menuKey', '#mini', '#quest', '#vitals'].map((id) => page.locator(id).boundingBox()),
      )
    ).filter(Boolean)
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        assert.ok(
          a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
          JSON.stringify(boxes),
        )
    if ([1280, 844, 390].includes(width)) {
      const h = [...realm.heroes.values()].find((h) => h.name === 'Test' + width)
      const boss = realm.foes.find((m) => m.boss)
      Object.assign(h, { x: -98, y: 23.75, z: 4, resetSeq: h.resetSeq + 1, level: 12, quest: 6, grace: 0 })
      Object.assign(boss, { pattern: 1, cd: 0, warning: 0 })
      const requests = []
      page.on('request', (r) => {
        if (/^https?:/.test(r.url())) requests.push(r.url())
      })
      await page.waitForTimeout(800)
      await snap('boss')
      assert.equal(boss.danger?.kind, 'Cleave Sweep')
      assert.ok(boss.warning > 0 && boss.warning < boss.windup)
      await page.keyboard.down('r')
      const fps = await page.evaluate(
        () =>
          new Promise((resolve) => {
            let n = 0
            const start = performance.now()
            requestAnimationFrame(function frame(t) {
              if (window.drew) n++
              window.drew = false
              if (t - start < 10000) requestAnimationFrame(frame)
              else resolve((n * 1000) / (t - start))
            })
          }),
      )
      await page.keyboard.up('r')
      console.log(width, fps, requests)
      assert.deepEqual(requests, [])
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
