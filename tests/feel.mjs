// VITE_BACKEND_MODE=local VITE_PLAYTEST=true npm run build
// VITE_BACKEND_MODE=local node tests/feel.mjs
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { returning } from './fixture.mjs'
import { starter } from '../src/game.ts'

const dir = mkdtempSync(join(tmpdir(), 'wind-feel-'))
process.env.REALM_DIR = dir
mkdirSync('playtest', { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 4358 } })
const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
try {
  for (const mobile of [false, true]) {
    const viewport = mobile ? { width: 844, height: 390 } : { width: 1280, height: 720 }
    const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile })
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('requestfailed', (r) => errors.push(r.url()))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    const key = (k) => page.keyboard.press(k)
    const shot = (name) =>
      page.screenshot({ path: 'playtest/feel-' + viewport.width + '-' + name + '.png' })
    const lock = (state) =>
      page.waitForFunction(
        (state) =>
          !!document.pointerLockElement === state &&
          document.body.classList.contains('mouseLook') === state,
        state,
      )
    const yaw = () => page.evaluate(() => window.fixtureCamera.yaw)
    const name = mobile ? 'Lark' : 'Merlin'
    const hero = starter(name)
    hero.growth.ranks[0] = 1
    hero.growth.ranks[5] = 1
    await returning(page, name, { ...hero, quest: 1, level: 4, blade: 3, potions: 20 })
    await page.addInitScript(() => {
      // Observe the actual projection sent to WebGL, including during a drag.
      const gl = WebGL2RenderingContext.prototype
      const location = gl.getUniformLocation,
        matrix = gl.uniformMatrix4fv
      const projections = new WeakSet()
      window.stageViews = new Set()
      gl.getUniformLocation = function (program, name) {
        const result = location.apply(this, arguments)
        if (result && name === 'projectionMatrix' && this.canvas.closest('#mountStage'))
          projections.add(result)
        return result
      }
      gl.uniformMatrix4fv = function (id, transpose, data) {
        if (projections.has(id)) window.stageViews.add(data.join(','))
        return matrix.apply(this, arguments)
      }
      window.panelTransitions = []
      document.addEventListener('transitionrun', (e) => {
        if (e.target.id === 'overlay' && e.propertyName === 'opacity')
          window.panelTransitions.push(e.target.hidden)
      })
    })
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForSelector('#boot', { state: 'detached' })
    await page.waitForSelector('#quest')
    if (await page.isVisible('#enterFull')) await page.click('#enterFull button:last-child')
    await shot('haven')
    try {
      if (!mobile) {
        await key('Space')
        await lock(true)
        await page.waitForFunction(() => window.fixtureHero().vy > 0 && window.fixtureHero().vy < 5)
        await shot('jump')
        const start = await yaw()
        await page.mouse.move(510, 355)
        await page.mouse.move(550, 355, { steps: 5 })
        assert.notEqual(await yaw(), start)
        await key('Alt')
        await lock(false)
        await page.waitForSelector('#cursorHint.visible')
        assert.match(await page.innerText('#cursorHint'), /Free .* to lock/)
        assert.equal(
          await page.locator('#cursorHint').evaluate((el) => getComputedStyle(el).pointerEvents),
          'none',
        )
        const before = await yaw()
        await page.mouse.move(310, 320)
        assert.equal(await yaw(), before)
        await page.click('#menuKey')
        await page.waitForSelector('#veil:not([hidden])')
        await key('Alt')
        await page.waitForSelector('#veil[hidden]', { state: 'attached' })
        await lock(false)
        await key('Backquote')
        await lock(true)
        assert.match(await page.innerText('#cursorHint'), /Locked .* to free/)
        await shot('locked')
        await key('Alt+h')
        await page.waitForSelector('#restoreUI')
        await lock(false)
        await key('Escape')
        await page.waitForSelector('#restoreUI', { state: 'hidden' })
        await key('w')
        await lock(true)
        await key('Enter')
        await lock(false)
        await page.fill('#entry', 'unsent draft')
        await key('`')
        assert.equal(await page.inputValue('#entry'), 'unsent draft`')
        await key('Alt')
        assert.ok(await page.isHidden('#entry'))
        await lock(false)
        await key('Alt')
        await lock(true)
        console.log('Lock, look, jump, Alt, Backquote, cursor hints, menu, Movie Mode and chat passed')
      }
      await key('v')
      await lock(false)
      const preview = page.locator('#mountStage canvas')
      await preview.waitFor()
      await page.waitForTimeout(280)
      await shot('mount')
      const box = await preview.boundingBox()
      await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.75, { steps: 12 })
      await page.mouse.up()
      await shot('turned')
      assert.equal(await page.evaluate(() => window.stageViews.size), 1)
      if (!mobile) {
        await page.click('#close')
        await lock(true)
        await key('v')
        await lock(false)
        await preview.waitFor()
      }
      await key('Alt')
      assert.ok(await page.locator('#overlay').evaluate((el) => el.inert && el.hidden))
      await key('i')
      await page.waitForSelector('#content.bag')
      await page.waitForTimeout(250)
      assert.ok(await page.locator('#content').evaluate((el) => el.childElementCount > 0))
      await key('Escape')
      await page.waitForSelector('#overlay', { state: 'hidden' })
      await lock(false)
      assert.deepEqual(await page.evaluate(() => [...new Set(window.panelTransitions)]), [false, true])
      console.log('Mount rotation and rapid panel changes passed', viewport.width)
      if (mobile) {
        assert.ok(await page.isHidden('#cursorHint'))
        await page.setViewportSize({ width: 390, height: 844 })
        await page.tap('#menuKey')
        await page.waitForSelector('#drawer')
        await page.tap('#closeMenu')
        await page.waitForSelector('#veil', { state: 'hidden' })
        await lock(false)
        await shot('portrait')
      } else {
        await page.click('#quest')
        await page.waitForFunction(() => window.fixtureCamera.hunting)
        await page.waitForSelector('#target', { timeout: 30000 })
        await shot('hunt')
        await page.waitForFunction(() => window.fixtureHero().progress > 0, undefined, { timeout: 30000 })
        await page.waitForFunction(
          () => window.fixtureHero().quest > 1 || document.querySelector('#questReward[open]'),
          undefined,
          { timeout: 105000 },
        )
        if (await page.evaluate(() => window.fixtureHero().quest === 1)) {
          await page.click('#questReward[open] button')
          await page.waitForFunction(() => window.fixtureHero().quest > 1, undefined, { timeout: 45000 })
        }
        await page.waitForSelector('#questReward[open][data-quest="meadow"]')
        await shot('reward')
        await key('Alt')
        await page.waitForSelector('#questReward[open]', { state: 'detached' })
        await lock(false)
        assert.ok(await page.isHidden('#routePill'))
        console.log('Meadow navigation, engagement and quest reward passed')
      }
      assert.deepEqual(errors, [])
    } catch (error) {
      console.error(
        errors,
        await page.evaluate(() => ({
          focused: document.hasFocus(),
          fine: matchMedia('(any-pointer:fine)').matches,
          lock: document.pointerLockElement?.id,
          classes: document.body.className,
          modal: document.querySelector('dialog[open]')?.id,
          active: document.activeElement?.id,
          q: document.querySelector('#qname')?.textContent,
        })),
      )
      await shot('error')
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(dir, { recursive: true, force: true })
}
