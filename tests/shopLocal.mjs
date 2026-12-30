import { build, preview } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Realm, starter } from '../src/game.ts'
import { host } from '../server/realm.ts'
import { auditClose, verifyPurchase } from './purchases.mjs'

const tmp = mkdtempSync(join(tmpdir(), 'wind-merchant-')),
  outDir = join(tmp, 'build')
const realm = new Realm()
mkdirSync('playtest', { recursive: true })
process.env.VITE_BACKEND_MODE = 'local'
process.env.VITE_PLAYTEST = 'true'
await build({ build: { outDir } })
const server = await preview({
  configFile: false,
  build: { outDir },
  plugins: [
    {
      name: 'local-test',
      configurePreviewServer(s) {
        s.middlewares.use(host(s.httpServer, tmp, realm))
      },
    },
  ],
  preview: { host: '127.0.0.1', port: 4399, strictPort: true },
})
const browser = await chromium.launch({ channel: 'chrome' })
const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
try {
  for (const [width, height] of [
    [740, 360],
    [844, 390],
    [915, 412],
    [390, 844],
    [1280, 720],
  ]) {
    const token = 'market' + width
    const h = { ...starter('Shopper' + width), level: 12, quest: 3, gold: 150, potions: 10 }
    db.prepare('insert into profiles(token,data) values (?,?)').run(token, JSON.stringify(h))
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: width !== 1280,
      hasTouch: width !== 1280,
    })
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.addInitScript((token) => (sessionStorage.rider = token), token)
    try {
      await page.goto(server.resolvedUrls.local[0])
      await page.waitForFunction(() => window.fixtureHero?.()?.level === 12)
      const player = [...realm.heroes.values()].find((p) => p.name === h.name)
      Object.assign(player, { x: 17, z: -6 })
      await page.waitForFunction(() => window.fixtureHero().x > 15)
      await verifyPurchase(page)
      const saved = JSON.parse(
        db.prepare('select data from profiles where token=?').get(token).data,
      ).profile
      assert.deepEqual(
        [saved.gold, saved.potions, saved.growth.iron, saved.growth.gear.length],
        [24, 20, 2, 2],
      )
      const live = [...realm.heroes.values()].find((p) => p.name === h.name)
      if (width === 740) {
        Object.assign(live, { x: 17, z: -6 })
        await page.waitForFunction(() => window.fixtureHero().x > 15)
        // Reject just this write, without interfering with the server's regular saves.
        db.exec(`create trigger reject_purchase before insert on profiles
          when json_extract(NEW.data,'$.profile.gold')=19
          begin select raise(abort, 'simulated write failure'); end`)
        await page.click('#npc')
        await page.click('[data-quantity]')
        await page.click('[data-stage]')
        await page.click('[data-buy]')
        await page.click('#confirmPurchase [data-confirm]')
        await page.getByText('Purchase could not be saved', { exact: true }).waitFor()
        db.exec('drop trigger reject_purchase')
        assert.deepEqual([live.gold, live.potions], [24, 20])
        const unchanged = JSON.parse(
          db.prepare('select data from profiles where token=?').get(token).data,
        ).profile
        assert.deepEqual([unchanged.gold, unchanged.potions], [24, 20])
        assert.equal(await page.locator('[data-pending]').count(), 1)
        await page.click('#merchant [data-exit]')
        console.log('SQLite write failure rolled back the purchase and retained the cart')
      }
      Object.assign(live, {
        x: 8,
        z: 17,
        gold: 100000,
        shards: 100,
        dragonShards: 100,
        cores: 100,
        orbs: 2,
      })
      Object.assign(live.growth, { iron: 100, stars: 100, stones: 100 })
      live.growth.gear[0].plus = 6
      await page.waitForFunction(() => window.fixtureHero().gold === 100000)
      const cancel = async (selector) => {
        await auditClose(page, selector)
        await page.click(selector + ' .wr-close-btn')
        await page.waitForSelector(selector, { state: 'hidden' })
      }
      await page.keyboard.press('b')
      await page.click('[data-junk]')
      await cancel('.decision:has([data-clear])')
      await page.click('.gridBag [data-piece="1"]')
      await page.click('[data-enhance="1"]')
      await page.click('[data-forge]')
      await cancel('.decision:has([data-risk])')
      await page.click('#close')
      await page.click('#menuKey')
      await page.click('#summoningKey')
      await page.click('[data-recipe="8"]')
      await page.click('[data-attempt]')
      await cancel('.decision:has([data-abort])')
      await page.click('[data-stable=orb]')
      await page.waitForSelector('#ritual.shown')
      await page.waitForTimeout(500)
      await cancel('#ritual')
      await page.click('#close')
      const other = realm.join('visitor', starter('Visitor'))
      Object.assign(other, { x: 8, z: 17 })
      await page.keyboard.press('o')
      await page.click('#network [data-name=Online]')
      await page.click('#network [data-op=info][data-name=Visitor]')
      await cancel('#inspection')
      realm.leave(other.id)
      assert.deepEqual(errors, [])
    } catch (e) {
      console.log(errors)
      await page.screenshot({ path: 'playtest/quartermaster-error.png' })
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  db.close()
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
