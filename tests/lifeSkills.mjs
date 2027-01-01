// Run after VITE_BACKEND_MODE=local npm run build. Only fixture locations are
// set in the realm. All gathering, crafting and item use go through the UI.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { host } from '../server/realm.ts'
import { Realm, starter } from '../src/game.ts'
import { lifeSave, hearth, piers, veins } from '../src/lifeSkills.ts'

const tmp = mkdtempSync(join(tmpdir(), 'wind-life-'))
mkdirSync('playtest', { recursive: true })
const realm = new Realm()
const server = await preview({
  configFile: false,
  plugins: [
    {
      name: 'life-skills',
      configurePreviewServer(s) {
        s.middlewares.use(host(s.httpServer, tmp, realm))
      },
    },
  ],
  preview: { host: '127.0.0.1', port: 4372 },
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
  const insert = db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)')
  console.log('Chrome', browser.version())
  for (const width of [1280, 844]) {
    const mobile = width === 844,
      height = mobile ? 390 : 720,
      token = 'fisher' + width
    const profile = starter(mobile ? 'Elowen' : 'Rowan')
    profile.life = lifeSave()
    profile.life.stacks.splice(0, 4, 2, 1, 3, 1)
    Object.assign(profile, { level: 8, quest: 1, potions: 5 })
    insert.run(token, JSON.stringify(profile))
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    page.setDefaultTimeout(12000)
    const errors = [],
      http = []
    page.on('pageerror', (e) => {
      console.error(e)
      errors.push(e.message)
    })
    page.on('console', (m) => {
      if (m.type() === 'error') {
        console.error(m.text())
        errors.push(m.text())
      }
    })
    page.on('request', (r) => {
      if (['fetch', 'xhr'].includes(r.resourceType())) http.push(new URL(r.url()).pathname)
    })
    await page.addInitScript((t) => {
      sessionStorage.rider = t
      let drawn = false
      const gl = WebGL2RenderingContext.prototype,
        original = gl.drawElements
      gl.drawElements = function (...args) {
        drawn = true
        return original.apply(this, args)
      }
      window.frameTimes = []
      function frame(time) {
        if (drawn) window.frameTimes.push(time)
        drawn = false
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    }, token)
    async function measure(scene, ms) {
      const stats = await page.evaluate(async (ms) => {
        const gl = document.querySelector('#world').getContext('webgl2')
        const info = gl.getExtension('WEBGL_debug_renderer_info')
        window.frameTimes.length = 0
        await new Promise((resolve) => setTimeout(resolve, ms))
        const times = window.frameTimes
        const duration = times.at(-1) - times[0]
        return {
          gpu: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL),
          fps: Math.round((1000 * (times.length - 1)) / duration),
          frames: times.length,
          ms: duration,
        }
      }, ms)
      console.log(width, height, scene, stats)
      assert.ok(stats.frames > 1)
    }
    const click = async (s) => (mobile ? page.locator(s).tap() : page.locator(s).click())
    const key = (k) => page.keyboard.press(k)
    const snap = (name) => page.screenshot({ path: 'playtest/life-' + name + '-' + width + '.png' })
    async function clearOf(selector, others) {
      const a = await page.locator(selector).boundingBox()
      assert.ok(
        a && a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height,
        selector + ' off screen',
      )
      for (const other of others) {
        const b = await page.locator(other).boundingBox()
        if (!b) continue
        assert.ok(
          a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
          selector + ' overlaps ' + other,
        )
      }
    }
    try {
      await page.goto(server.resolvedUrls.local[0])
      await page.waitForSelector('#boot', { state: 'detached', timeout: 35000 })
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
      const hero = [...realm.heroes.values()].find((h) => h.name === profile.name)
      assert.ok(hero)
      const place = async (x, z, yaw = -2.8) => {
        realm.resetHero(hero, { x, z })
        hero.yaw = yaw
        hero.grace = 0
        await page.waitForTimeout(850)
      }
      await place(piers[0].x, piers[0].z)
      await page.waitForSelector('#lifePrompt')
      await snap('prompt')
      await clearOf('#lifePrompt', ['#quick', '#quest', '#controls', '#mini', '#vitals', '#pad'])
      http.length = 0
      const action = () => (mobile ? click('#lifePrompt') : key('e'))
      await action()
      await page.waitForSelector('#lifeBar[data-phase=fish]')
      await page.keyboard.down('w')
      await page.waitForSelector('#lifeBar', { state: 'hidden' })
      await page.keyboard.up('w')
      await place(piers[0].x, piers[0].z)
      await action()
      await page.waitForSelector('#lifeBar[data-phase=bite]')
      await clearOf('#lifeBar', ['#north', '#vitals', '#mini', '#quest', '#quick', '#controls', '#pad'])
      await page.waitForFunction(() => parseFloat(document.querySelector('.lifeTrack b').style.left) > 18)
      await snap('fishing')
      await page.waitForFunction(() => {
        const bar = document.querySelector('.lifeTrack i').style
        const progress = parseFloat(document.querySelector('.lifeTrack b').style.left)
        return progress >= parseFloat(bar.left) + parseFloat(bar.width) * 0.3
      })
      if (mobile) await click('#lifeBar button')
      else await key('Space')
      await page.waitForSelector('#lifeBar', { state: 'hidden' })
      assert.equal(hero.life.catches, 1)
      await page.waitForTimeout(2600)
      await place(veins[0].x + 2.03, veins[0].z)
      await action()
      await page.waitForSelector('#lifeBar[data-phase=mine]')
      assert.equal(await page.innerText('#lifeBar strong'), 'Iron Ore Vein')
      await clearOf('#lifeBar', ['#north', '#vitals', '#mini', '#quest', '#quick', '#controls', '#pad'])
      await page.waitForTimeout(810)
      await snap('mining')
      await page.waitForTimeout(245)
      await snap('strike')
      await page.waitForSelector('#lifeBar', { state: 'hidden' })
      assert.equal(hero.growth.iron, 2)
      assert.ok(hero.depleted[0] > 43)
      await page.waitForTimeout(400)
      await snap('depleted')
      await place(hearth.x + 1.7, hearth.z, 0)
      await action()
      const before = hero.life.stacks[0]
      await click('[data-cook="0"]')
      await page.waitForFunction(
        (n) => parseInt(document.querySelector('#hearth article small').textContent) === n,
        before - 1,
      )
      await click('#hearth header button')
      if (mobile) await click('#avatar')
      else await key('b')
      await click('[data-stack="-19"]')
      await snap('inventory')
      await click('[data-life-use="4"]')
      await page.waitForSelector('#mealBuff')
      await click('#close')
      await clearOf('#mealBuff', ['#avatar', '#stats', '#north', '#quest', '#mini'])
      assert.equal(hero.meal.index, 0)
      await action()
      await page.waitForSelector('#hearth[open]')
      assert.ok(await page.isVisible('#mealBuff'))
      await clearOf('#hearth', ['#mealBuff', '#avatar', '#stats'])
      assert.ok(await page.locator('#hearth').evaluate((el) => el.scrollHeight <= el.clientHeight))
      await measure('cooking', 1500)
      await snap('cooking')
      await click('#hearth header button')
      await click('#mealBuff')
      await page.waitForTimeout(2800)
      await page.waitForSelector('#mealTip')
      await clearOf('#mealTip', ['#vitals', '#quest', '#north', '#pad', '#mini'])
      await snap('buff')
      await click('#movieMode')
      for (const s of ['#mealBuff', '#lifePrompt', '#lifeBar']) assert.ok(await page.isHidden(s))
      await click('#restoreUI')
      await place(piers[0].x, piers[0].z)
      await action()
      await page.waitForSelector('#lifeBar[data-phase=fish]')
      await measure('fishing', 3500)
      await click('#movieMode')
      assert.ok(await page.isHidden('#lifeBar'))
      await click('#restoreUI')
      await key('Escape')
      await key('m')
      await page.waitForSelector('#atlas')
      await snap('map')
      await key('Escape')
      for (const [i, name] of [
        [4, 'quartz'],
        [6, 'obsidian'],
      ]) {
        await place(veins[i].x + 2.15, veins[i].z)
        await action()
        await page.waitForSelector('#lifeBar[data-phase=mine]')
        assert.equal(
          await page.innerText('#lifeBar strong'),
          i === 4 ? 'Glacier Quartz Vein' : 'Obsidian Starlight Vein',
        )
        if (i === 4) await measure('mining', 1400)
        else await page.waitForTimeout(780)
        await snap(name)
        await page.waitForSelector('#lifeBar', { state: 'hidden' })
      }
      for (const [i, name] of [
        [1, 'lake'],
        [2, 'meadow'],
        [3, 'tarn'],
      ]) {
        await place(piers[i].x, piers[i].z)
        await action()
        await page.waitForSelector('#lifeBar[data-phase=bite]')
        await page.waitForTimeout(600)
        await snap(name)
        await key('Escape')
      }
      const foe = realm.foes.find((f) => f.level === 1)
      await place(foe.x, foe.z + 1.9, 0)
      await key('r')
      await page.waitForTimeout(1250)
      assert.ok(foe.hp < foe.max)
      console.log(width, { errors, http })
      assert.deepEqual(errors, [])
      assert.deepEqual(http, [])
    } catch (e) {
      console.log(
        'Life test',
        width,
        [...realm.heroes.values()].map((h) => [h.name, h.x, h.z, h.y, h.activity, h.life]),
      )
      await snap('error')
      throw e
    } finally {
      await page.close()
    }
  }
  db.close()
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
