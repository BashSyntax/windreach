import { DatabaseSync } from 'node:sqlite'
import { host } from '../server/realm.ts'
import { starter, Realm } from '../src/game.ts'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
mkdirSync('playtest', { recursive: true })

const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-progression-')))
const realm = new Realm()
const server = await preview({
  configFile: false,
  plugins: [
    {
      name: 'fixture',
      configurePreviewServer(server) {
        server.middlewares.use(host(server.httpServer, tmp, realm))
      },
    },
  ],
  preview: { host: '127.0.0.1', port: 4357 },
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
  const insert = db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)')

  for (const width of [390, 844, 1280]) {
    const p = starter('Seraphina' + width)
    Object.assign(p, { role: 'Mage', quest: 1, level: 8, gold: 1500 })

    insert.run('collection' + width, JSON.stringify(p))
  }
  db.close()
  for (const width of [390, 844, 1280]) {
    realm.foes = new Realm().foes
    const mobile = width !== 1280,
      height = width === 390 ? 844 : mobile ? 390 : 720,
      role = 'Mage'
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    page.setDefaultTimeout(20000)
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
      await page.screenshot({ path: 'playtest/field-' + name + '-' + width + '.png' })
    }
    const ready = async () => {
      await page.waitForSelector('#boot', { state: 'detached' })
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
    }
    try {
      await ready()
      await snap('spawn')
      assert.ok(await page.isVisible('#menuKey.notice'))
      const rect = async (id) => page.locator(id).boundingBox()
      const boxes = await Promise.all(['#north', '#menuKey', '#mini', '#quest', '#vitals'].map(rect))
      console.log(width, boxes)
      for (const [i, a] of boxes.entries())
        for (const b of boxes.slice(i + 1))
          assert.ok(
            a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y,
          )
      assert.ok(Math.abs(boxes[1].y - boxes[2].y) < 6)
      await click('#menuKey')
      await snap('drawer')
      assert.equal(await page.textContent('#bagCount'), '1/40')
      assert.equal(await page.textContent('#skillsCount'), '!')
      assert.ok((await page.textContent('#statusCount')).includes('Pts'))
      const grid = await rect('#drawer')
      assert.ok(
        grid.x >= 0 &&
          grid.x + grid.width <= width &&
          grid.y + grid.height <= height &&
          grid.y >= boxes[0].y + boxes[0].height,
      )
      assert.deepEqual(await page.locator('#drawer button span').allTextContents(), [
        'Status / Equip',
        'Inventory',
        'Skills',
        'Mounts',
        'Quests',
        'Social',
        'World Map',
        'Fullscreen',
        'Settings',
      ])
      await key('Escape')
      assert.ok(await page.isHidden('#veil'))
      await click('#menuKey')
      await page.mouse.click(3, 3)
      assert.ok(await page.isHidden('#veil'))
      await click('#menuKey')
      await click('#skillsKey')
      await page.waitForSelector('#content.skills')
      for (let i = 0; i < 5; i++) {
        await click('[data-train="' + i + '"]')
        await until(() => hero.growth.ranks[i] === 1)
      }
      await key('Escape')
      assert.deepEqual(
        await page
          .locator('#quick [data-skill]')
          .evaluateAll((bs) => bs.slice(0, 6).map((b) => b.getAttribute('aria-label'))),
        [
          'Arcane Bolt',
          'Ember Meteorite',
          'Frost Nova',
          'Stormcall Chain',
          'Arcane Ward',
          'Celestial Cataclysm',
        ],
      )
      if (width !== 390) {
        await measure('plaza ' + width)
        const casts = []
        const act = Realm.prototype.act.bind(realm)
        realm.act = (id, k, lock) => {
          const m = realm.foes.find((m) => m.id === lock),
            hero = realm.heroes.get(id)
          if (m && hero) casts.push([k, Math.hypot(m.x - hero.x, m.z - hero.z), m])
          return act(id, k, lock)
        }
        await click('#quest')
        await until(() => hero.x > 32 && hero.cds[4] > 0)
        const h = realm.heroes.get(hero.id)
        const [, range, foe] = casts[0]
        console.log('engaged', range)
        assert.ok(range >= 13 && range <= 16)
        await key('z')
        await page.waitForTimeout(600)
        // Isolate a target at 18 blocks, slightly off axis for projectile visibility.
        const home = { x: h.x + 18 * Math.sin(h.yaw + 0.24), z: h.z - 18 * Math.cos(h.yaw + 0.24) }
        Object.assign(foe, home, { home, hp: 5000, max: 5000 })
        realm.foes = [foe, ...realm.foes.filter((m) => m !== foe && Math.hypot(h.x - m.x, h.z - m.z) > 21)]
        await page.waitForTimeout(450)
        await key('Tab')
        const capture = async (k, label, wait) => {
          await key(k)
          await page.waitForTimeout(wait)
          await page.screenshot({ path: 'playtest/field-' + label + '-' + width + '.png' })
        }
        await capture('r', 'bolt', 146)
        await until(() => foe.hp < foe.max)
        assert.ok(casts.some(([k, d]) => k === 0 && d >= 15))
        await capture('1', 'ember', 160)
        await capture('3', 'storm', 248)
        assert.ok(foe.hp < foe.max)
        await measure('field ' + width)
        h.mp = 100
        await capture('5', 'comet', 610)
        await page.waitForTimeout(1800)
        const resources = () => page.evaluate(() => ({ ...window.resources }))
        // Exercise every pooled damage-number texture before comparing steady-state resources.
        for (let i = 0; i < 16; i++) realm.hit(h, foe, 0, 1, 0.01)
        await page.waitForTimeout(1650)
        const before = await resources()
        for (let i = 0; i < 5; i++) {
          await key('r')
          await page.waitForTimeout(670)
        }
        const after = await resources()
        console.log('repeat', before, after)
        assert.deepEqual(before, after)
        Object.assign(h, { x: 75, z: 0, mp: 95 })
        realm.foes.slice(0, 3).forEach((m, i) => {
          const home = { x: h.x + [0, -2, 2][i], z: h.z + [-2, 0, 0][i] }
          Object.assign(m, home, { home, hp: 390, max: 400, wait: 0, passive: false })
        })
        await page.waitForTimeout(400)
        await page.keyboard.down('w')
        await key('Space')
        await capture('2', 'escape', 220)
        await page.keyboard.up('w')
        assert.ok(h.y > 24 && Math.hypot(h.x - 75, h.z) > 0.3 && h.cds[2] > 0)
      }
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
