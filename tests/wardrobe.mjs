import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { Realm } from '../src/game.ts'
import { addGear } from '../src/progression.ts'
import { floorAt } from '../src/world/land.ts'
import { host } from '../server/realm.ts'
import { trained } from './trained.ts'
import { returning } from './fixture.mjs'

const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-fashion-')))
process.env.VITE_BACKEND_MODE = 'local'
process.env.VITE_PLAYTEST = 'true'
const outDir = join(tmp, 'dist')
mkdirSync('playtest', { recursive: true })
await build({ build: { outDir }, logLevel: 'error' })
const realm = new Realm()
const server = await preview({
  configFile: false,
  build: { outDir },
  plugins: [
    {
      name: 'wardrobe-fixture',
      configurePreviewServer(s) {
        s.middlewares.use(host(s.httpServer, tmp, realm))
      },
    },
  ],
  preview: { host: '127.0.0.1', port: 4392 },
})
const browser = await chromium.launch({ channel: 'chrome' })
function issues(selector) {
  const seen = [],
    errors = []
  for (const el of document.querySelectorAll(selector)) {
    if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) || !el.clientWidth) continue
    const r = el.getBoundingClientRect(),
      label = el.id || el.ariaLabel || el.textContent
    if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
      errors.push([label, 'outside'])
    if (
      el.matches('#panel button') &&
      (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    )
      errors.push([label, 'clipped'])
    for (const [item, rect] of seen) {
      if (el.contains(item) || item.contains(el)) continue
      if (
        Math.min(rect.right, r.right) - Math.max(rect.left, r.left) > 0.5 &&
        Math.min(rect.bottom, r.bottom) - Math.max(rect.top, r.top) > 0.5
      )
        errors.push([label, 'overlap', item.id || item.ariaLabel || item.textContent])
    }
    seen.push([el, r])
  }
  return errors
}
async function sample(page) {
  return page.evaluate(async () => {
    const gl = document.querySelector('#world').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const gpu = gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
    const draw = gl.drawElements
    let drew = false
    gl.drawElements = function (...args) {
      drew = true
      return draw.apply(this, args)
    }
    const frames = []
    await new Promise((resolve) => {
      function frame(t) {
        if (drew) frames.push(t)
        drew = false
        if (t - frames[0] >= 3200) resolve()
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    gl.drawElements = draw
    return {
      fps: +((1000 * (frames.length - 1)) / (frames.at(-1) - frames[0])).toFixed(2),
      gpu,
      graphics: fixtureGraphics(),
    }
  })
}
try {
  for (const [width, height] of [
    [844, 390],
    [1280, 720],
  ]) {
    const mobile = width === 844
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
      timezoneId: 'UTC',
    })
    const errors = [],
      traffic = [],
      layout = []
    let combat = false,
      hits = 0
    page.setDefaultTimeout(12000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('request', (r) => {
      if (combat && /^https?:/.test(r.url())) traffic.push(r.url())
    })
    page.on('websocket', (ws) =>
      ws.on('framereceived', ({ payload }) => {
        if (!combat) return
        const m = JSON.parse(String(payload))
        if (m.type === 'state')
          for (const e of m.data.events) if (e.target === foe.id && e.amount > 0) hits++
      }),
    )
    const name = 'Sola' + width,
      profile = trained(name)
    Object.assign(profile, {
      role: 'Mage',
      level: 23,
      quest: 7,
      monsterKills: 50,
      highestTowerFloor: 10,
      mounts: [7],
      equipped: 7,
    })
    profile.growth.gear = []
    for (const slot of [0, 1, 2]) addGear(profile, slot, 20, 2, true).plus = 5
    for (const slot of [0, 1])
      for (const tier of [0, 1, 3, 4]) if (slot !== 1 || tier !== 1) addGear(profile, slot, 15, tier)
    await returning(page, name, profile)
    // Set the local sky clock without changing animation or performance timestamps.
    await page.addInitScript(() => {
      const Real = Date
      window.offset = Date.UTC(2026, 0, 1, 21, 6, 10) - Date.now()
      window.Date = class extends Real {
        constructor(...args) {
          if (args.length) super(...args)
          else super(Real.now() + window.offset)
        }
        static now() {
          return Real.now() + window.offset
        }
      }
    })
    const tap = (q) => (mobile ? page.locator(q).tap() : page.locator(q).click())
    const shot = async (id) => {
      await page.waitForTimeout(320)
      await page.screenshot({ path: 'playtest/wardrobe-' + id + '-' + width + '.png' })
    }
    const ready = async () => {
      await page.waitForSelector('#vitals')
      await page.waitForSelector('#boot', { state: 'detached' })
      if (await page.isVisible('#enterFull')) await tap('#enterFull button:last-child')
      await page.evaluate(() => document.fonts.ready)
    }
    const audit = async (selector) => layout.push(...(await page.evaluate(issues, selector)))
    const foe = realm.foes[0]
    try {
      await page.goto(server.resolvedUrls.local[0])
      await ready()
      if (mobile) {
        await tap('#menuKey')
        await tap('#statusKey')
      } else await page.keyboard.press('c')
      await tap('[data-character="wardrobe"]')
      await tap('[data-look="weapon:4"]')
      await tap('[data-apply="weapon"]')
      await page.waitForFunction(() => fixtureHero().transmog.weapon === 4)
      await tap('[data-look="armor:3"]')
      const canvas = await page.locator('#paper canvas').boundingBox()
      await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2)
      await page.mouse.down()
      await page.mouse.move(canvas.x + canvas.width / 2 + 22, canvas.y + canvas.height / 2, { steps: 6 })
      await page.mouse.up()
      await shot('collection')
      await audit('#close,.menuTabs button,.wardrobe button,.wardrobe .lookLabel,.collectionHead,#paper')
      await tap('[data-apply="armor"]')
      await tap('[data-helmet]')
      await page.waitForFunction(() => fixtureHero().hideHelmet && fixtureHero().transmog.armor === 3)
      await tap('[data-actual="armor"]')
      await page.waitForFunction(() => fixtureHero().transmog.armor === null)
      await tap('[data-look="armor:4"]')
      await tap('[data-apply="armor"]')
      await tap('[data-character="titles"]')
      await tap('[data-honor="dragon"]')
      await shot('titles')
      await audit('#close,.menuTabs button,.honorList button,.lookActions button,.collectionHead,#paper')
      await tap('[data-equip-title]')
      await page.waitForFunction(() => fixtureHero().activeTitleId === 'dragon')
      await tap('[data-clear-title]')
      await page.waitForFunction(() => !fixtureHero().activeTitleId)
      await tap('[data-honor="dragon"]')
      await tap('[data-equip-title]')
      await page.waitForFunction(() => fixtureHero().activeTitleId === 'dragon')
      await tap('#close')
      await page.reload()
      await ready()
      await page.waitForFunction(
        () =>
          fixtureHero().activeTitleId === 'dragon' &&
          fixtureHero().hideHelmet &&
          fixtureHero().transmog.armor === 4 &&
          fixtureHero().transmog.weapon === 4,
      )
      await page.keyboard.press('Escape')
      await tap('[data-control=weatherEnabled] [data-value=false]')
      await page.waitForFunction(() => fixtureGraphics().points === 0)
      await tap('[data-control=preset] [data-value=Low]')
      await page.waitForFunction(
        () => fixtureGraphics().points === 0 && !fixtureGraphics().current.weatherEnabled,
      )
      await tap('[data-control=weatherEnabled] [data-value=true]')
      await page.waitForFunction(() => fixtureGraphics().points === 360)
      await tap('[data-control=preset] [data-value=Medium]')
      await page.waitForFunction(() => fixtureGraphics().points === 1080)
      await tap('[data-control=preset] [data-value=High]')
      await tap('[data-control=weatherEnabled] [data-value=true]')
      await page.waitForFunction(() => fixtureGraphics().points > 1800)
      await shot('settings')
      await audit('#panel>header,#graphics button,#graphics h3,#qualityControls>div>span,#custom')
      await tap('#close')
      const h = [...realm.heroes.values()].find((h) => h.name === name)
      const place = async (x, z) => {
        Object.assign(h, { x, z, y: floorAt(x, z) })
        await page.waitForTimeout(1500)
      }
      h.yaw = 2.72
      await page.evaluate(() => {
        fixtureCamera.zoom = 1.18
      })
      await place(3, 12)
      await shot('title')
      await audit(
        '#vitals,#questFrame,#north,#mini,#online,#party,#xp,#pad,#target,#assist,#chat,#grit,#notifications>div,#routePill,#arrival,#loanBadge,#toast,#autoStatus,#hudBase button',
      )
      await page.evaluate(() => {
        fixtureCamera.zoom = 1
      })
      await place(5, 11)
      await tap('#movieMode')
      await page.waitForFunction(
        () =>
          document.body.classList.contains('movieMode') &&
          !fixtureGraphics().hud &&
          fixtureGraphics().points > 1800,
      )
      await shot('lanterns')
      assert.equal(await page.locator('#hud button:visible').count(), 0)
      const night = await sample(page)
      console.log({ width, night, layout, errors })
      for (const [label, z, offset] of [
        ['snow', 0, 3],
        ['embers', 108, 4],
        ['stars', 216, 5],
      ]) {
        await page.evaluate((n) => {
          window.offset = Date.UTC(2026, 0, 1, 21, 6, 10) - n * 180000 - (Date.now() - window.offset)
        }, offset)
        await place(214, z)
        await page.waitForTimeout(2000)
        await shot(label)
      }
      await page.evaluate(() => {
        window.offset = Date.UTC(2026, 0, 1, 21, 6, 10) - (Date.now() - window.offset)
      })
      await tap('#restoreUI')
      await place(1, 7)
      const observer = await browser.newPage({
        viewport: { width, height },
        isMobile: mobile,
        hasTouch: mobile,
      })
      try {
        observer.on('pageerror', (e) => errors.push(e.message))
        observer.on('console', (m) => {
          if (m.type() === 'error') errors.push(m.text())
        })
        await returning(observer, 'Vale' + width, trained('Vale' + width))
        await observer.goto(server.resolvedUrls.local[0])
        await observer.waitForSelector('#boot', { state: 'detached' })
        if (await observer.isVisible('#enterFull')) await observer.click('#enterFull button:last-child')
        await observer.waitForFunction(() =>
          fixtureWorld().heroes.some(
            (p) =>
              p.id !== fixtureHero().id &&
              p.activeTitleId === 'dragon' &&
              p.transmog.weapon === 4 &&
              p.hideHelmet,
          ),
        )
        // Apply and remove a live title from the original client while a second
        // client watches, without a respawn or a new connection.
        await page.bringToFront()
        await page.keyboard.press('c')
        await tap('[data-character="titles"]')
        await tap('[data-clear-title]')
        await observer.waitForFunction(() =>
          fixtureWorld().heroes.some((p) => p.id !== fixtureHero().id && !p.activeTitleId),
        )
        await tap('[data-honor="dragon"]')
        await tap('[data-equip-title]')
        await tap('#close')
        await observer.bringToFront()
        await observer.waitForFunction(() =>
          fixtureWorld().heroes.some((p) => p.id !== fixtureHero().id && p.activeTitleId === 'dragon'),
        )
        await observer.waitForTimeout(500)
        const [x, y] = await observer.evaluate(
          () => JSON.parse(document.querySelector('#world').dataset.peers)[0],
        )
        await observer.mouse.click(x, y)
        await observer.click('#social [data-social="6"]', { timeout: 3500 })
        await observer.waitForSelector('#peerInspect .peerTitle')
        assert.equal(await observer.innerText('#peerInspect .peerTitle'), '<Dragon Slayer>')
        assert.match(await observer.innerText('#peerInspect .peerSet'), /3\/3/)
        await observer.waitForTimeout(350)
        await observer.screenshot({ path: 'playtest/wardrobe-inspect-' + width + '.png' })
        layout.push(
          ...(await observer.evaluate(
            issues,
            '#peerInspect header,#peerInspect .peerDoll,#peerInspect .peerGear,#peerInspect .peerStats,#peerInspect .peerSet',
          )),
        )
      } catch (e) {
        await observer.screenshot({ path: 'playtest/wardrobe-peer-failure-' + width + '.png' })
        throw e
      } finally {
        await observer.close()
        await page.bringToFront()
      }
      Object.assign(foe, foe.home, {
        max: 9000,
        hp: 9000,
        level: 3,
        cd: 0,
        wait: 0,
        ready: true,
        evading: false,
        aggroTargetId: h.id,
      })
      await place(foe.x - 2, foe.z + 1.7)
      combat = true
      if (mobile) await tap('[data-skill="1"]')
      else await page.keyboard.press('1')
      const battle = await sample(page)
      combat = false
      console.log({ width, height, chrome: browser.version(), battle, hits, traffic, errors, layout })
      assert.ok(night.fps >= 59 && battle.fps >= 59, '60 Hz frame budget')
      assert.ok(hits > 0)
      assert.deepEqual(traffic, [])
      assert.deepEqual(errors, [])
      assert.deepEqual(layout, [])
    } catch (err) {
      console.error(errors)
      await shot('failure')
      throw err
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
