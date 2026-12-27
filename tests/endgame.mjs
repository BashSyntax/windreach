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
  preview: { host: '127.0.0.1', port: 4362 },
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
  const insert = db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)')

  for (const width of [844, 1280]) {
    const p = starter('Seraphina' + width)
    Object.assign(p, {
      role: width === 844 ? 'Archer' : 'Mage',
      quest: 1,
      level: 8,
      gold: 1500,
      potions: 50,
    })

    p.growth.ranks.fill(2)
    insert.run('collection' + width, JSON.stringify(p))
  }
  db.close()
  for (const width of [844, 1280]) {
    realm.foes = new Realm().foes
    const mobile = width !== 1280,
      height = width === 390 ? 844 : mobile ? 390 : 720,
      role = mobile ? 'Archer' : 'Mage'
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    page.setDefaultTimeout(20000)
    let hero
    const errors = []
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 220))
    })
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
      await page.screenshot({ path: 'playtest/endgame-' + name + '-' + width + '.png' })
    }
    const ready = async () => {
      await page.waitForSelector('#boot', { state: 'detached' })
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
    }
    try {
      await ready()

      const h = realm.heroes.get(hero.id)
      const peer = realm.join('watcher', starter('Watcher'))
      Object.assign(peer, { x: 0, z: 11 })
      const m = realm.foes[0],
        heroMax = h.hp
      realm.foes = [m]
      Object.assign(h, { x: m.x, z: m.z + (mobile ? 16 : 18), yaw: 0 })
      await page.waitForTimeout(350)
      await key('Tab')
      await key('r')
      await until(() => m.aggroTargetId === h.id)
      await snap('pull')
      await until(() => h.hp < heroMax)
      assert.ok(Math.abs(m.z - h.z) < 3)
      for (let i = 0; i < 10 && !h.grace; i++) realm.hurt(h, m, 10000)
      await until(() => hero.grace > 0)
      assert.ok(Math.hypot(h.x, h.z - 11) >= 2.5)
      Object.assign(peer, { x: h.x, z: h.z })
      await page.keyboard.down('w')
      await key('Space')
      await key('1')
      await snap('revive')
      assert.ok(h.y > 24 && h.z < peer.z && h.cds[1])
      await page.keyboard.up('w')
      realm.leave('watcher')
      const action = (id) => click('[data-expedition="' + id + '"]')
      const open = async () => {
        await click('#menuKey')
        await click('#expeditionKey')
        await page.waitForSelector('#finder article')
      }
      await open()
      await snap('finder')
      await action('solo')
      await until(() => h.room)
      const r = realm.encounters.room(h)
      const clear = async () => {
        const stage = r.stage
        for (const f of r.foes) realm.hit(h, f, 1, 1, 900)
        await until(() => r.stage !== stage || r.won)
      }
      await snap('sentinels')
      await clear()
      await clear()
      Object.assign(h, { z: -14, x: 1024 })
      await until(() => r.hazards.length)
      await key('r')
      await page.waitForTimeout(300)
      await snap('malakor')
      await measure('vault ' + width)
      await clear()
      await page.waitForSelector('[data-expedition=Need]')
      await page.waitForTimeout(700)
      await snap('loot')
      await action('Need')
      await click('#prize [data-expedition=leave]')
      await until(() => !h.room)
      realm.encounters.cooldown = 0
      await open()
      await action('summon')
      await until(() => h.room)
      const raid = realm.encounters.room(h)
      Object.assign(h, { z: 18, x: 1024 })
      await page.waitForTimeout(350)
      await key('Tab')
      await key('r')
      await until(() => raid.hazards.length)
      await snap('ignis')
      await measure('rift ' + width)
      raid.foes[0].hp = 15000
      await until(() => raid.phase === 2 && raid.hazards.some((z) => z.kind.includes('Breath')))
      await page.waitForTimeout(530)
      await snap('breath')
      raid.foes[0].hp = 6800
      await until(() => raid.phase === 3)
      await snap('stones')
      realm.hit(h, raid.foes[0], 1, 1, 1000)
      await page.waitForSelector('#prize h2')
      await snap('victory')
      await click('#prize [data-expedition=leave]')
      await until(() => !h.room)
      const counts = []
      for (let i = 0; i < 3; i++) {
        await open()
        await action('solo')
        await until(() => h.room)
        await page.waitForTimeout(450)
        await click('#scores [data-expedition=leave]')
        await until(() => !h.room)
        realm.encounters.cooldown = 0
        await open()
        await action('summon')
        await until(() => h.room)
        await page.waitForTimeout(500)
        const round = realm.encounters.room(h)
        realm.hit(h, round.foes[0], 1, 1, 1000)
        await click('#prize [data-expedition=leave]')
        await until(() => !h.room)
        await page.waitForTimeout(650)
        counts.push(await page.evaluate(() => ({ ...window.resources })))
      }
      console.log('cycles', counts)
      assert.deepEqual(counts[1], counts[2])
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
