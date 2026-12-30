import { WebSocket } from 'ws'
import { DatabaseSync } from 'node:sqlite'
import { starter } from '../src/game.ts'
import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
mkdirSync('playtest', { recursive: true })

const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-progression-')))
process.env.VITE_BACKEND_MODE = 'local'
const outDir = join(tmp, 'dist')
await build({ build: { outDir } })
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4363 } })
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
    p.growth.gear[0].plus = 10
    Object.assign(p, { gold: 20000, mounts: [2, 9], dragonShards: 60, cores: 6, bridle: 2 })
    p.growth.iron = 50
    Object.assign(p.growth.gear[6], { tier: 2, plus: 3 })
    insert.run('collection' + width, JSON.stringify(p))
    for (const role of ['Archer', 'Assassin', 'Mage'])
      insert.run(role + width, JSON.stringify({ ...p, name: role + width, role }))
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
    let hero,
      otherHeroes = []
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 240))
    })
    page.on('pageerror', (e) => {
      console.log(e)
      errors.push(e.message)
    })
    page.on('websocket', (s) =>
      s.on('framereceived', ({ payload }) => {
        const msg = JSON.parse(String(payload))
        if (msg.type === 'state') {
          hero = msg.data.heroes.find((p) => p.name === 'Seraphina' + width)
          otherHeroes = msg.data.heroes.filter((p) => p !== hero)
        }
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
      await page.screenshot({ path: 'playtest/ascension-' + name + '-' + width + '.png' })
    }
    const ready = async () => {
      await page.waitForSelector('#boot', { state: 'detached' })
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
    }
    try {
      await ready()
      await key('v')
      await snap('stage')
      assert.equal(await page.locator('[data-mount]').count(), 13)
      await click('[data-demo=flight]')
      await snap('flight')
      await click('[data-demo="5"]')
      await page.waitForTimeout(450)
      await snap('breath')
      await click('[data-demo="5"]')
      await measure('preview ' + width)
      await click('.roost [data-tab=summoning]')
      await page.locator('.recipe').scrollIntoViewIfNeeded()
      assert.match(await page.locator('.recipe').innerText(), /15% Success Chance/)
      assert.match(await page.locator('.recipe').innerText(), /Ancient Dragon Cores/)
      await snap('craft')
      await key('v')
      for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
        await click('[data-mount="' + i + '"]')
        assert.equal(await page.locator('[data-demo=flight]').isDisabled(), i < 6)
        assert.equal(await page.locator('.exhibit button[data-demo]').count(), i === 8 || i === 9 ? 5 : 4)
        if (i >= 3) await click('.exhibit button.primary')
        if (i === 9) assert.ok(await page.locator('[data-demo="8"]').isVisible())
        if (i === 0) assert.match(await page.locator('.exhibit').innerText(), /Feather Sprint/)
      }
      let previous
      for (let j = 0; j < 4; j++) {
        for (const i of [8, 9]) {
          await click('[data-mount="' + i + '"]')
          await click('[data-demo="' + (i === 8 ? 5 : 8) + '"]')
          await page.waitForTimeout(200)
        }
        const live = await page.evaluate(() => window.resources)
        console.log('preview', live)
        if (j >= 2) assert.deepEqual(live, previous)
        previous = live
      }
      await click('[data-mount="8"]')
      if (mobile) {
        await page.setViewportSize({ width: 390, height: 844 })
        await snap('portrait')
        await page.setViewportSize({ width, height })
      }
      await key('b')
      for (const cap of [40, 45]) {
        assert.equal(await page.locator('.gridBag>*').count(), cap)
        await click('[data-expand]')
        await snap('expand' + cap)
        await click('[data-purchase]')
        await until(() => hero.bagCapacity === cap + 5)
        await page.waitForFunction((n) => document.querySelectorAll('.gridBag>*').length === n, cap + 5)
      }
      await snap('bag50')
      await page.reload()
      await ready()
      await key('i')
      await page.waitForSelector('.gridBag')
      assert.equal(await page.locator('.gridBag>*').count(), 50)
      await key('Escape')
      await measure('plaza ' + width)
      const base = server.resolvedUrls.local[0]
      let observed
      const clients = ['Archer', 'Mage', 'Assassin'].map((role, j) => {
        const s = new WebSocket(new URL('/realm', base.replace('http:', 'ws:')), {
          origin: new URL(base).origin,
        })
        s.on('open', () => s.send(JSON.stringify({ type: 'join', token: role + width })))
        s.on('message', (raw) => {
          const m = JSON.parse(raw.toString())
          if (m.type === 'state' && j === 0)
            observed = m.data.heroes.find((h) => h.name === 'Seraphina' + width)
        })
        return s
      })
      await until(() => otherHeroes.length === 3 && observed)
      assert.ok(otherHeroes.every((h) => h.growth.gear.find((g) => !g.slot)?.plus === 10))
      // Walk peers to the sides of the fountain, clear of the local weapon.
      clients.forEach((s, j) =>
        s.send(
          JSON.stringify({
            type: 'move',
            seq: 1,
            motion: { x: j === 1 ? 1 : -1, z: j === 0 ? 1 : 0.24, lift: 0, fast: true, yaw: 0 },
          }),
        ),
      )
      await page.waitForTimeout(450)
      clients.forEach((s) =>
        s.send(
          JSON.stringify({ type: 'move', seq: 2, motion: { x: 0, z: 0, lift: 0, fast: false, yaw: 0 } }),
        ),
      )
      await measure('four mythic riders ' + width)
      await snap('peers')
      let swapResources
      for (const j of [0, 1, 2, 3]) {
        const id = j % 2 ? 1 : 7
        await key('b')
        await click('[data-piece="' + id + '"]')
        await click('[data-wear]')
        await until(() => hero.growth.gear[id - 1].worn)
        await key('c')
        await click('[data-slot="0"]')
        await page.waitForSelector('#notifications:empty', { state: 'attached' })
        if (j === 1) assert.match(await page.locator('.bonuses').innerText(), /Base 55 \+100%/)
        if (j < 2) await snap('sheet' + (j ? 10 : 3))
        if (j === 0) {
          await click('[data-enhance]')
          await page.waitForSelector('[data-forge]')
          assert.match(await page.locator('#content').innerText(), /29\.25.*31\.25/s)
          await snap('forge')
        }
        await key('Escape')
        await page.waitForTimeout(220)
        if (j < 2) await snap('world' + (j ? 10 : 3))
        await until(() => observed.growth.gear.find((g) => !g.slot)?.id === id)
        assert.equal(observed.growth.gear.find((g) => !g.slot).plus, j % 2 ? 10 : 3)
        assert.ok(observed.growth.gear.every((g) => g.worn))
        const resources = await page.evaluate(() => window.resources)
        if (j >= 2) assert.deepEqual(resources, swapResources)
        swapResources = resources
        console.log('swap', resources)
      }
      for (const s of clients) s.close()
      await until(() => !otherHeroes.length)
      await measure('after ' + width)
      await key('v')
      await click('[data-mount="8"]')
      await click('.roost [data-tab=summoning]')
      await click('[data-route=stable]')
      await page.waitForSelector('[data-attempt]:enabled')
      await snap('stable')
      await click('[data-attempt]')
      await click('.decision [data-attempt]')
      await snap('confirm')
      assert.equal(hero.gold, 18500)
      await click('[data-abort]')
      assert.equal(hero.cores, 6)
      await click('[data-attempt]')
      await click('.decision [data-attempt]')
      await click('.decision [data-attempt]')
      await until(() => hero.cores === 3)
      assert.equal(hero.gold, 13500)
      await page.waitForTimeout(900)
      await snap('reveal')
      await key('Escape')
      await key('v')
      await click('[data-stable=summon][data-index="9"]')
      await until(() => hero.riding === 9)
      await page.waitForSelector('#reveal', { state: 'hidden' })
      if (mobile) await key('t')
      else await click('[data-cast="1"]')
      await until(() => hero.radiance > 0)
      await snap('roar')
      await until(() => !hero.castTime)
      if (mobile) await click('[data-cast="0"]')
      else await key('g')
      await until(() => hero.castMount === 7)
      await snap('solar')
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
