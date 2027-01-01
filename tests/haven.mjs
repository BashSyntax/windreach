import { DatabaseSync } from 'node:sqlite'
import { starter } from '../src/game.ts'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
mkdirSync('playtest', { recursive: true })

const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-progression-')))
const server = await preview({ preview: { host: '127.0.0.1', port: 4357 } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
  const insert = db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)')

  for (const width of [1280, 844]) {
    const p = starter('Seraphina' + width)
    Object.assign(p, { level: 10, gold: 5000, quest: 3, mounts: [2, 8], equipped: 2 })
    Object.assign(p.growth, {
      stars: 100,
      stones: 100,
      serial: 4,
      gear: [6, 7, 8, 9].map((plus, j) => ({ id: j + 1, slot: j, tier: 4, level: 10, plus, worn: true })),
    })
    Object.assign(p, { gold: 1280, potions: 12, greater: 3, seals: [3, 1, 0], crystals: 8, shards: 5 })
    for (let j = 4; j < 19; j++)
      p.growth.gear.push({
        id: j + 1,
        slot: j % 6,
        level: j,
        tier: j % 5,
        plus: j === 10 ? 0 : j % 4,
        worn: j === 4 || j === 5,
        job: j === 12 ? 'Mage' : undefined,
      })
    p.growth.serial = 19
    p.growth.gear[0].plus = 8
    insert.run('collection' + width, JSON.stringify(p))
    insert.run('fresh' + width, JSON.stringify(starter('New' + width)))
  }
  db.close()
  for (const width of process.argv.includes('--mobile')
    ? [844]
    : process.argv.includes('--desktop')
      ? [1280]
      : [1280, 844]) {
    const mobile = width === 844,
      height = mobile ? 390 : 720,
      role = 'Warrior'
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    page.setDefaultTimeout(8000)
    let hero
    const errors = []
    page.on('pageerror', (e) => {
      console.log(e)
      errors.push(e.message)
    })
    page.on('websocket', (s) =>
      s.on('framereceived', ({ payload }) => {
        const msg = JSON.parse(String(payload))
        if (msg.type === 'state') hero = msg.data.heroes[0]
      }),
    )
    await page.addInitScript((width) => {
      sessionStorage.rider ||= 'collection' + width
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
    }, width)

    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype
      window.resources = { Buffer: 0, Texture: 0, Program: 0 }
      for (const resource of Object.keys(window.resources))
        for (const op of ['create', 'delete']) {
          const key = op + resource,
            original = gl[key]
          gl[key] = function (...args) {
            window.resources[resource] += op === 'create' ? 1 : -1
            return original.apply(this, args)
          }
        }
    })
    async function measure(label) {
      await page.waitForTimeout(700)
      await page.evaluate(() => (window.framesMeasured.length = 0))
      await page.waitForTimeout(2000)
      console.log(
        role,
        label,
        await page.evaluate(() => {
          const f = window.framesMeasured,
            draws = f.map((row) => row[1])
          return {
            fps: Math.round((1000 * f.length) / f.reduce((v, row) => v + row[0], 0)),
            draws: [Math.min(...draws), Math.max(...draws)],
            ...window.resources,
          }
        }),
      )
    }

    const until = async (f) => {
      const deadline = Date.now() + 12000
      while (!f()) {
        if (Date.now() > deadline) throw Error('Timeout ' + f + ' ' + JSON.stringify(hero))
        await page.waitForTimeout(35)
      }
    }
    await page.goto(server.resolvedUrls.local[0])
    await until(() => hero?.name === 'Seraphina' + width)
    const key = (k) => page.keyboard.press(k)
    const click = (s) => page.locator(s).first().click()
    const snap = async (name) => {
      await page.waitForTimeout(300)
      await page.screenshot({ path: 'playtest/haven-' + name + '-' + width + '.png' })
    }
    const ready = async () => {
      await page.waitForSelector('#boot', { state: 'detached' })
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
    }
    try {
      await ready()
      await snap('spawn')
      await measure('plaza ' + width)
      await key('i')
      await click('[data-piece="1"]')
      await snap('bag')
      assert.equal(await page.locator('.gridBag>*').count(), 40)
      // Legendary uses the theme's --amber. Check what the player actually sees.
      assert.equal(
        await page.locator('.itemInfo h3').evaluate((e) => getComputedStyle(e).color),
        'rgb(240, 185, 75)',
      )
      assert.ok(
        await page
          .locator('.gridBag .tile')
          .evaluateAll((es) => es.every((e) => !e.textContent.trim().replace(/[E×+0-9🔒▲]/gu, ''))),
      )
      await click('[data-category="2"]')
      const filter = (k, v) => page.locator('[data-choice=' + k + ']').selectOption('' + v)
      assert.equal(await page.locator('[data-stack]').count(), 0)
      await filter('type', 1)
      assert.equal(await page.locator('[data-piece]').count(), 4)
      await filter('sort', 2)
      assert.deepEqual(
        await page.locator('[data-piece]').evaluateAll((es) => es.map((e) => Number(e.dataset.piece))),
        [1, 19, 7, 13],
      )
      await filter('job', 1)
      assert.equal(await page.locator('[data-piece="13"]').count(), 0)
      await filter('rarity', 5)
      assert.equal(await page.locator('[data-piece]').count(), 1)
      await click('[data-piece="1"]')
      await click('.frameArt button')
      await until(() => hero.growth.gear[0].locked)
      await click('[data-locked]')
      assert.equal(await page.locator('.tile').count(), 1)
      await key('c')
      await page.waitForSelector('#paper canvas')
      await page.waitForSelector('#notifications:empty', { state: 'attached' })
      await snap('hero')
      assert.match(
        await page.locator('.identity').innerText(),
        /Seraphina.*LV\. 10.*WARRIOR.*Vanguard Knight.*CP/is,
      )
      assert.equal(await page.locator('[data-slot]').count(), 6)
      const rect = await page.locator('#paper canvas').boundingBox()
      await page.mouse.move(rect.x + rect.width * 0.5, rect.y + rect.height * 0.5)
      await page.mouse.down()
      await page.mouse.move(rect.x + rect.width * 0.83, rect.y + rect.height * 0.5, { steps: 10 })
      await page.mouse.up()
      await click('[data-slot="1"]')
      await snap('swap')
      await page.locator('.swap').first().scrollIntoViewIfNeeded()
      await snap('quick')
      await click('.swap')
      await until(() => !hero.growth.gear[1].worn)
      await click('[data-strip]')
      await until(() => hero.growth.gear.filter((i) => i.worn).length === 1)
      await click('[data-best]')
      await until(() => hero.growth.gear.filter((i) => i.worn).length === 6)
      assert.ok(hero.growth.gear[0].worn)
      await click('[data-attributes]')
      await click('[data-add="0,5"]')
      await click('[data-commit]')
      await until(() => hero.growth.stats[0] === 5)
      await key('k')
      await page.waitForSelector('.talent')
      await key('b')
      await page.waitForSelector('.gridBag')
      await click('[data-piece="11"]')
      await click('.frameArt button')
      await until(() => hero.growth.gear[10].locked)
      await page.waitForSelector('[data-sell][title="Unlock item first"]')
      assert.ok(await page.locator('[data-sell]').isDisabled())
      await click('.frameArt button')
      await until(() => !hero.growth.gear[10].locked)
      await click('[data-junk]')
      await click('[data-clear]')
      await until(() => hero.gold > 1280)
      if (mobile) {
        await page.setViewportSize({ width: 390, height: 844 })
        await click('[data-piece="1"]')
        await page.waitForSelector('#notifications:empty', { state: 'attached' })
        await snap('portrait')
        await key('c')
        await snap('portrait-sheet')
        await page.setViewportSize({ width, height })
      }
      await key('Escape')
      let baseline
      for (let j = 0; j < 4; j++) {
        await key('c')
        await page.waitForTimeout(180)
        await key('Escape')
        const live = await page.evaluate(() => window.resources)
        baseline ??= live
        assert.deepEqual(live, baseline)
      }
      await measure('after ' + width)
      await page.reload()
      await ready()
      await key('i')
      await click('[data-piece="1"]')
      assert.ok(await page.locator('[data-sell]').isDisabled())
      assert.equal(await page.locator('[data-sell]').getAttribute('title'), 'Unlock item first')
      await key('Escape')
      await page.keyboard.down('ArrowDown')
      await page.waitForTimeout(420)
      await page.keyboard.up('ArrowDown')
      await page.keyboard.down('w')
      await until(() => hero.z < 7.95)
      await page.keyboard.up('w')
      await page.mouse.move(width * 0.5, height * 0.5)
      await page.mouse.wheel(0, -290)
      await snap('fountain')
      await page.waitForTimeout(1650)
      await snap('flock')
      await page.evaluate((w) => (sessionStorage.rider = 'fresh' + w), width)
      await page.reload()
      await ready()
      await until(() => hero?.name === 'New' + width)
      if (!mobile) {
        // Start gameplay with a gesture, then release mouse look for the HUD.
        await key('w')
        await page.waitForSelector('body.mouseLook')
        await key('Alt')
        await page.waitForFunction(() => !document.pointerLockElement)
      }
      await click('#quest')
      await page.waitForSelector('#elder')
      await snap('elder')
      assert.deepEqual(errors, [])
      console.log('passed', width)
    } catch (e) {
      await snap('error')
      throw e
    }
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
