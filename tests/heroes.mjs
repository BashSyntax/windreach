import { DatabaseSync } from 'node:sqlite'
import { starter } from '../src/game.ts'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
mkdirSync('playtest', { recursive: true })
const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-heroes-')))
const server = await preview({ preview: { host: '127.0.0.1', port: 4305 } })
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [role, width, height] of [
    ['Archer', 1280, 720],
    ['Mage', 844, 390],
    ['Warrior', 390, 844],
    ['Mage', 1280, 720],
    ['Archer', 844, 390],
  ]) {
    const mobile = width < 1000
    const mirror = (role === 'Mage' && !mobile) || (role === 'Archer' && mobile)
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    page.setDefaultTimeout(14000)
    const errors = []
    page.on('pageerror', (e) => {
      console.log(e.message)
      errors.push(e.message)
    })
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 150))
    })
    let hero, foes
    page.on('websocket', (s) =>
      s.on('framereceived', ({ payload }) => {
        const msg = JSON.parse(String(payload))
        if (msg.type === 'state') {
          hero = msg.data.heroes[0]
          foes = msg.data.foes
        }
      }),
    )
    const click = async (sel) => (mobile ? page.locator(sel).tap() : page.locator(sel).click())
    const snap = async (name) => {
      await page.waitForTimeout(330)
      await page.screenshot({ path: 'playtest/' + name + (mirror ? '-alt' : '') + '.png' })
      console.log(name)
    }
    const until = async (f) => {
      const deadline = Date.now() + 18000
      while (!f()) {
        if (Date.now() > deadline) throw Error('Timeout ' + f + ' ' + JSON.stringify(hero))
        await page.waitForTimeout(30)
      }
    }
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
    await page.goto(url)
    for (const r of ['Archer', 'Mage', 'Warrior', role]) await click('[data-role=' + r + ']')
    await page.fill('#nickname', '!_ ab')
    assert.ok(await page.isDisabled('#begin'))
    if (mirror) {
      await page.fill('#nickname', role.toLowerCase() + '123')
      await page.getByText('Already taken').waitFor()
      assert.ok(await page.isDisabled('#begin'))
    }
    await page.fill('#nickname', role + (mirror ? '456' : '123'))
    await page.waitForSelector('#begin:enabled')
    await snap('create-' + role)
    await click('#begin')
    await page.waitForSelector('#messages p', { state: 'attached' })
    await until(() => hero?.role === role)
    if (mobile && (await page.isVisible('#enterFull'))) await click('#enterFull button:last-child')
    if (role !== 'Warrior') {
      assert.equal(hero.riding, -1)
      await page.keyboard.down('a')
      await until(() => hero.x < -1.56)
      await page.keyboard.up('a')
      await page.keyboard.down('w')
      await until(() => hero.z < -5.5)
      await page.keyboard.up('w')
      console.log(role, 'passed Elder', hero.x, hero.z)
      await page.keyboard.down('s')
      await until(() => hero.z > -0.5)
      await page.keyboard.up('s')
      await click('#quest')
      await page.waitForSelector('#elder')
      await click('#elder [data-route]')
      await click('[data-train="0"]')
      await until(() => hero.growth.ranks[0])
      await click('[data-tree="1"]')
      await click('[data-train="5"]')
      await until(() => hero.quest === 1)
      await click('#close')
      await click('#quest')
      await until(() => foes.some((m) => m.hp < m.max))
      await snap('combat-' + role)
      await until(() => hero.progress === 1)
      console.log('kill', role, hero.x, hero.z)
      if (mirror) {
        assert.deepEqual(errors, [])
        await page.close()
        continue
      }
      const db = new DatabaseSync(join(tmp, 'characters.sqlite')),
        token = 'mount' + role
      db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)').run(
        token,
        JSON.stringify({
          ...starter('Rider' + role),
          role,
          level: 3,
          boxes: 1,
          bridle: 2,
          seals: [1, 0, 0],
          mounts: [8, 9],
          equipped: 8,
        }),
      )
      db.close()
      await page.evaluate((t) => (sessionStorage.rider = t), token)
      await page.reload()
      await until(() => hero?.name === 'Rider' + role)
      if (mobile && (await page.isVisible('#enterFull'))) await click('#enterFull button:last-child')
      await page.keyboard.press('b')
      await click('[data-stack="-7"]')
      await click('[data-stable=openBox]')
      await until(() => hero.equipped === 0)
      await click('[data-stack="-8"]')
      await click('[data-stable=seal]')
      await until(() => hero.seals[0] === 0)
      await snap('reward-' + role)
      await page.keyboard.press('Escape')
      if (mobile) {
        await click('#menuKey')
        await click('#stableKey')
      } else await page.keyboard.press('v')
      await page.waitForTimeout(1200)
      await snap('stable-' + role)
      const summon = async (i) => {
        await click('[data-stable=summon][data-index="' + i + '"]')
        await until(() => hero.riding === i)
      }
      await summon(0)
      await page.keyboard.down('w')
      await until(() => hero.z < -4)
      await page.keyboard.up('w')
      await snap('pony-' + role)
      await measure('pony')
      const swap = async (i) => {
        await until(() => !hero.cds[6])
        await page.keyboard.press('f')
        await until(() => hero.riding === -1 && !hero.cds[6])
        await page.keyboard.press('v')
        await click('[data-filter=S]')
        await summon(i)
      }
      await swap(8)
      const y = hero.y
      await page.keyboard.down('Space')
      await page.keyboard.down('w')
      await until(() => hero.y > y + 8)
      await page.keyboard.up('Space')
      await snap('sky-' + role)
      await page.keyboard.up('w')
      await measure('dragon')
      await swap(9)
      await swap(8)
      await measure('dragon repeated')
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { force: true, recursive: true })
}
