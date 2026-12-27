import { DatabaseSync } from 'node:sqlite'
import { starter } from '../src/game.ts'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
mkdirSync('playtest', { recursive: true })
const arrival = process.argv.includes('--arrival')
const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-progression-')))
const server = await preview({ preview: { host: '127.0.0.1', port: 4349 } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
  const insert = db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)')

  for (const width of [1280, 844]) {
    const p = starter('Smith' + width)
    Object.assign(p, { level: 10, gold: 5000, quest: 3, mounts: [2, 8], equipped: 2 })
    Object.assign(p.growth, {
      stars: 100,
      stones: 100,
      serial: 4,
      gear: [6, 7, 8, 9].map((plus, j) => ({ id: j + 1, slot: j, tier: 4, level: 10, plus, worn: true })),
    })
    insert.run(
      'collection' + width,
      JSON.stringify(arrival ? { ...starter(p.name), level: 2, xp: 145, quest: 2 } : p),
    )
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
      const deadline = Date.now() + 80000
      while (!f()) {
        if (Date.now() > deadline) throw Error('Timeout ' + f + ' ' + JSON.stringify(hero))
        await page.waitForTimeout(35)
      }
    }
    await page.goto(server.resolvedUrls.local[0])
    await until(() => hero?.name === 'Smith' + width)
    const key = (k) => page.keyboard.press(k)
    const click = (s) => page.locator(s).first().click()
    const snap = async (name) => {
      await page.waitForTimeout(300)
      await page.screenshot({ path: 'playtest/rpg-' + name + '-' + width + '.png' })
    }
    const ready = async () => {
      await page.waitForSelector('#boot', { state: 'detached' })
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
    }
    try {
      await ready()
      if (arrival) {
        await click('#quest')
        await until(() => hero.progress === 1)
        await click('[data-forge]')
        await until(() => hero.quest === 3)
        await click('#close')
        await page.waitForTimeout(3400)
        await snap('arrival')
        assert.deepEqual(errors, [])
        await page.close()
        continue
      }
      await snap('hud')
      await click('#menuKey')
      await click('#statusKey')
      await click('[data-add="0,5"]')
      await snap('status')
      await click('[data-commit]')
      await until(() => hero.growth.stats[0] === 5)
      await click('#close')
      await click('#menuKey')
      await click('#skillsKey')
      await snap('skills')
      await click('[data-tree="1"]')
      await snap('passives')
      await click('#close')
      await click('[data-tab=bag]')
      await snap('bag')
      await click('[data-piece="1"]')
      await click('[data-enhance]')
      await snap('forge')
      for (let i = 1; i <= 4; i++) {
        await click('[data-piece="' + i + '"]')
        await click('[data-forge]')
        await page.waitForSelector('[data-risk]')
        if (i === 1) await snap('risk')
        await click('[data-cancel]')
      }
      assert.equal(hero.gold, 5000)
      await click('#close')
      await key('f')
      await until(() => hero.riding === 2)
      await page.keyboard.down('d')
      await until(() => hero.x > 6)
      await page.keyboard.up('d')
      await page.keyboard.down('w')
      await until(() => hero.z < -16)
      await page.keyboard.up('w')
      await page.waitForTimeout(480)
      await page.mouse.move(width * 0.4, height * 0.5)
      await page.mouse.wheel(0, -230)
      await page.mouse.down()
      await page.mouse.move(width * 0.4 + 275, height * 0.5 - 18, { steps: 16 })
      await page.mouse.up()
      await snap('stag')
      await measure('stag')
      await key('f')
      await until(() => hero.riding < 0 && !hero.cds[6])
      await key('v')
      await click('[data-stable=summon][data-index="8"]')
      await until(() => hero.riding === 8)
      await page.mouse.move(width * 0.4, height * 0.5)
      await page.mouse.down()
      await page.mouse.move(width * 0.4 - 100, height * 0.5 - 64, { steps: 12 })
      await page.mouse.up()
      await page.waitForTimeout(1200)
      await snap('dragon')
      await measure('dragon')
      if (mobile) {
        await key('f')
        await until(() => hero.riding < 0)
        await page.setViewportSize({ width: 390, height: 844 })
        await snap('portrait')
        await key('c')
        await snap('portrait-gear')
        await click('[data-slot="0"]')
        await click('[data-enhance]')
        await snap('portrait-forge')
        await click('[data-forge]')
        await click('[data-risk]')
        await until(() => hero.gold === 4755)
        await page.waitForTimeout(900)
        await snap('outcome')
        await click('#close')
        await page.setViewportSize({ width, height })
      }
      if (process.argv.includes('--gallery')) {
        assert.deepEqual(errors, [])
        await page.close()
        continue
      }
      await page.evaluate((w) => (sessionStorage.rider = 'fresh' + w), width)
      await page.reload()
      await until(() => hero?.name === 'New' + width)
      await ready()
      await click('#quest')
      await until(() => hero.progress === 1)
      await click('#elder [data-route]')
      await snap('awakening')
      await click('[data-train="0"]')
      await until(() => hero.growth.ranks[0])
      await click('[data-tree="1"]')
      await click('[data-train="5"]')
      await until(() => hero.quest === 1)
      await click('#close')
      await click('#config')
      await click('[data-chip="1"]')
      await until(() => !hero.growth.allowed.includes(1))
      await click('[data-chip="1"]')
      await until(() => hero.growth.allowed.includes(1))
      await snap('auto')
      await click('#settingsAuto header button')
      await click('#quest')
      await until(() => hero.quest === 2)
      await snap('hunt')
      await key('b')
      await click('[data-piece="2"]')
      await snap('compare')
      await click('[data-wear]')
      await until(() => hero.growth.gear.find((i) => i.id === 2).worn)
      await click('#close')
      await click('#quest')
      await until(() => hero.progress === 1)
      await snap('smith')
      await click('[data-forge]')
      await until(() => hero.quest === 3)
      await page.waitForTimeout(750)
      await snap('success')
      await click('#close')
      await snap('complete')
      hero = undefined
      await page.reload()
      await until(() => hero?.name === 'New' + width)
      await ready()
      await page.waitForSelector('#quest')
      assert.equal(hero.quest, 3)
      assert.ok(hero.growth.gear.some((i) => i.plus === 1))

      assert.deepEqual(errors, [])
      console.log('Tutorial passed', width, hero.level)
    } catch (e) {
      await snap('error')
      throw e
    }
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { force: true, recursive: true })
}
