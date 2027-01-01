import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { Realm } from '../src/game.ts'
import { branches } from '../src/talents.ts'
import { trained } from './trained.ts'
import { host } from '../server/realm.ts'
import { returning } from './fixture.mjs'

const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-talents-')))
process.env.VITE_BACKEND_MODE = 'local'
const outDir = join(tmp, 'dist')
mkdirSync('playtest', { recursive: true })
await build({ build: { outDir }, logLevel: 'error' })
const realm = new Realm()
const server = await preview({
  configFile: false,
  build: { outDir },
  plugins: [
    {
      name: 'talent-fixture',
      configurePreviewServer(server) {
        server.middlewares.use(host(server.httpServer, tmp, realm))
      },
    },
  ],
  preview: { host: '127.0.0.1', port: 4384 },
})
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
  ]) {
    const mobile = width === 844
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    const name = 'Vale' + width
    const errors = [],
      traffic = []
    let combat = false,
      hits = 0,
      blocks = 0
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('request', (r) => {
      if (combat && /^https?:/.test(r.url())) traffic.push(r.url())
    })
    page.on('websocket', (ws) =>
      ws.on('framereceived', ({ payload }) => {
        const m = JSON.parse(String(payload))
        if (combat && m.type === 'state')
          for (const e of m.data.events) {
            if (e.actor === foe.id && e.amount === 0) blocks++
            if (e.target === foe.id && e.amount > 0) hits++
          }
      }),
    )
    const foe = realm.foes[0]
    for (const role of ['Archer', 'Mage', 'Assassin', 'Warrior']) {
      const player = role === 'Warrior' ? name : role + width
      await returning(page, player, {
        ...trained(player),
        role,
        level: role === 'Mage' ? 20 : 30,
        quest: 7,
        gold: 560,
      })
    }
    const tap = (selector) => (mobile ? page.locator(selector).tap() : page.locator(selector).click())
    const open = async () => {
      if (mobile) {
        await tap('#menuKey')
        await tap('#skillsKey')
      } else await page.keyboard.press('k')
      await tap('[data-tree="2"]')
      await page.waitForSelector('.talentTree')
    }
    const ready = async () => {
      await page.waitForSelector('#vitals')
      await page.waitForSelector('#boot', { state: 'detached' })
      if (await page.isVisible('#enterFull')) await tap('#enterFull button:last-child')
      await page.evaluate(() => document.fonts.ready)
    }
    const capture = async (label) => {
      await page.waitForTimeout(240)
      await page.screenshot({ path: 'playtest/talents-' + label + '-' + width + '.png' })
    }
    async function checkLayout() {
      const issues = await page.evaluate(() => {
        const errors = []
        const panel = document.querySelector('#panel').getBoundingClientRect()
        const targets = [
          ...document.querySelectorAll(
            '#close,.menuTabs button,[data-tree],.pathName,[data-talent],.tierLevel b,[data-reset-talents]',
          ),
        ]
        const boxes = targets.map((el) => el.getBoundingClientRect())
        targets.forEach((el, i) => {
          const b = boxes[i],
            id = el.dataset.talent || el.id || el.innerText
          if (
            b.top < panel.top ||
            b.bottom > panel.bottom ||
            b.left < panel.left ||
            b.right > panel.right ||
            b.top < 0 ||
            b.left < 0 ||
            b.bottom > innerHeight ||
            b.right > innerWidth ||
            el.scrollWidth > el.clientWidth + 1 ||
            el.scrollHeight > el.clientHeight + 1
          )
            errors.push([id, 'clipped', b.toJSON()])
          for (let j = 0; j < i; j++) {
            const a = boxes[j]
            if (
              Math.min(b.right, a.right) - Math.max(b.left, a.left) > 0.5 &&
              Math.min(b.bottom, a.bottom) - Math.max(b.top, a.top) > 0.5
            )
              errors.push([id, 'overlap', targets[j].innerText])
          }
          const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
          if (!el.contains(hit)) errors.push([id, 'covered', hit?.id])
        })
        if (getComputedStyle(document.querySelector('#hudBase')).visibility !== 'hidden') errors.push('HUD')
        const close = document.querySelector('#close svg').getBoundingClientRect()
        if (close.width !== 14 || close.height !== 14) errors.push('close icon')
        return errors
      })
      assert.deepEqual(issues, [])
    }
    try {
      for (const role of ['Archer', 'Mage', 'Assassin']) {
        if (role === 'Archer') {
          await page.goto(server.resolvedUrls.local[0])
          if ((await page.evaluate(() => sessionStorage.rider)) !== 'fixture' + role + width) {
            await page.evaluate((n) => (sessionStorage.rider = 'fixture' + n), role + width)
            await page.reload()
          }
        } else await page.reload()
        await ready()
        await open()
        const id = branches[role][1].nodes[0][0]
        await tap('[data-talent="' + id + '"]')
        await page.waitForSelector('[data-state="Active"]')
        assert.equal(await page.locator('[data-state="Locked"]').count(), role === 'Mage' ? 2 : 0)
        await capture(role.toLowerCase())
        await checkLayout()
        const next = role === 'Archer' ? 'Mage' + width : role === 'Mage' ? 'Assassin' + width : name
        await page.evaluate((n) => (sessionStorage.rider = 'fixture' + n), next)
      }
      await page.reload()
      await ready()
      await open()
      assert.equal(await page.locator('.talentDot').count(), 1)
      await tap('[data-talent="fortitude"]')
      await page.waitForSelector('[data-state="Active"]')
      await capture('tree')
      await checkLayout()
      await tap('.menuTabs [data-tab="status"]')
      assert.match(await page.locator('.readout').innerText(), /HP 805/)
      await tap('.menuTabs [data-tab="skills"]')
      await tap('[data-tree="2"]')
      await tap('[data-reset-talents]')
      await page.keyboard.press('Escape')
      assert.equal(await page.locator('.talentReset[open]').count(), 0)
      assert.ok(await page.locator('.talentTree').isVisible())
      await tap('[data-reset-talents]')
      await capture('confirm')
      await tap('.talentReset .choices [data-keep-talents]')
      assert.equal(await page.locator('[data-state="Active"]').count(), 1)
      await tap('[data-reset-talents]')
      await tap('[data-confirm-talents]')
      await page.waitForSelector('[data-reset-talents]:disabled')
      assert.match(await page.locator('.talentFoot').innerText(), /510 Gold/)
      await tap('.menuTabs [data-tab="status"]')
      assert.match(await page.locator('.readout').innerText(), /HP 700/)
      await tap('.menuTabs [data-tab="skills"]')
      await tap('[data-tree="2"]')
      for (const id of ['fortitude', 'aegis', 'quake']) {
        await tap('[data-talent="' + id + '"]')
        await page.waitForSelector('[data-talent="' + id + '"][data-state="Active"]')
      }
      assert.equal(await page.locator('.talentDot').count(), 0)
      assert.deepEqual(
        await page.evaluate(
          (n) => JSON.parse(localStorage['windreach.talents:' + n]).selectedTalents,
          name,
        ),
        ['fortitude', 'aegis', 'quake'],
      )
      await tap('#close')
      await page.reload()
      await ready()
      await open()
      assert.equal(await page.locator('[data-state="Active"]').count(), 3)
      await tap('#close')
      await page.waitForTimeout(700)
      const h = [...realm.heroes.values()].find((h) => h.name === name)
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
      Object.assign(h, { x: foe.x - 3, z: foe.z + 1.7, y: foe.y, yaw: 0 })
      await page.waitForTimeout(2200)
      combat = true
      await page.evaluate(() => {
        const gl = document.querySelector('#world').getContext('webgl2')
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        window.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
        window.gameFrames = []
        let drew = false
        const draw = gl.drawElements
        gl.drawElements = function (...args) {
          drew = true
          return draw.apply(this, args)
        }
        function frame(t) {
          if (drew) window.gameFrames.push(t)
          drew = false
          requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      })
      if (mobile) await tap('[data-skill="4"]')
      else await page.keyboard.press('4')
      await page.waitForTimeout(650)
      assert.ok(h.ward > 0)
      await capture('shield')
      if (mobile) await tap('[data-skill="1"]')
      else await page.keyboard.press('1')
      await capture('combat')
      await page.waitForTimeout(3000)
      combat = false
      const metrics = await page.evaluate(() => ({
        gpu: window.gpu,
        frames: window.gameFrames.length,
        fps: (1000 * (window.gameFrames.length - 1)) / (window.gameFrames.at(-1) - window.gameFrames[0]),
      }))
      console.log({ width, height, chrome: browser.version(), ...metrics, hits, blocks, traffic, errors })
      assert.ok(hits > 0 && blocks > 0)
      assert.deepEqual(errors, [])
      assert.deepEqual(traffic, [])
      assert.ok(metrics.frames > 0)
    } catch (e) {
      console.error(errors)
      await capture('failure')
      throw e
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
