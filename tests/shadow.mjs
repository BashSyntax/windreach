import { roles } from '../src/classes.ts'
import { roleIcon } from '../src/ui/icons.ts'
import { kit } from '../src/game.ts'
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
  for (const width of [1280, 844]) {
    const height = width === 844 ? 390 : 720,
      mobile = width === 844,
      role = 'Assassin',
      mirror = false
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

    await page.addInitScript(() => {
      window.historyBoot = []
      new MutationObserver(() => {
        const n = document.getElementById('bootStep')
        if (!n) return
        const data = [
          n.textContent,
          parseInt(document.getElementById('bootPercent')?.textContent) || 0,
          document.getElementById('bootBytes')?.textContent,
        ]
        if (JSON.stringify(data) !== JSON.stringify(window.historyBoot.at(-1)))
          window.historyBoot.push(data)
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
    let release
    const held = new Promise((resolve) => (release = resolve))
    await page.route(
      '**/assets/three-renderer*.js',
      async (route) => {
        await held
        await route.continue()
      },
      { times: 1 },
    )
    await page.goto(url, { waitUntil: 'commit' })
    await page.waitForFunction(() => document.querySelector('#bootSize')?.textContent.includes('bytes'))
    await snap('loading-' + width)
    release()
    await page.waitForSelector('#boot', { state: 'detached' })
    const history = await page.evaluate(() => window.historyBoot)
    console.log(history)
    assert.equal(new Set(history.map((row) => row[0])).size, 5)
    assert.equal(history.at(-1)[1], 100)
    assert.ok(history.every((row, i) => !i || row[1] >= history[i - 1][1]))
    await click('[data-role=Assassin]')
    await page.fill('#nickname', 'Rogue' + width)
    await page.waitForSelector('#begin:enabled')
    await snap('assassin-' + width)
    await click('#begin')
    await until(() => hero?.role === role)
    if (mobile && (await page.isVisible('#enterFull'))) await click('#enterFull button:last-child')
    await click('#quest')
    await page.waitForSelector('#elder')
    await click('#elder [data-route]')
    await click('[data-train="0"]')
    await until(() => hero.growth.ranks[0])
    await click('[data-tree="1"]')
    await click('[data-train="5"]')
    await until(() => hero.quest === 1)
    await click('#close')
    await click('#auto')
    await until(() => foes.some((f) => f.hp < f.max && Math.hypot(hero.x - f.x, hero.z - f.z) < 4))
    await snap('assassin-auto-' + width)
    const start = { ...hero }
    if (mobile) await click('#jump')
    else await page.keyboard.press('Space')
    await until(() => hero.vy > 1)
    const touch = mobile ? await page.context().newCDPSession(page) : null
    if (touch) {
      const pad = await page.locator('#pad').boundingBox()
      const finger = { x: Math.round(pad.x + pad.width * 0.5), y: Math.round(pad.y + pad.height * 0.5) }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] })
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ ...finger, y: finger.y + 50 }],
      })
    } else await page.keyboard.down('s')
    await until(() => Math.hypot(hero.x - start.x, hero.z - start.z) > 1)
    if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    else await page.keyboard.up('s')
    const skill = 1
    await until(() => !hero.cds[1])
    await click('[data-skill="' + skill + '"]')
    await until(() => hero.cds[skill] > 0)
    console.log('Override', width, skill, hero.x, hero.z)
    await measure('combat-' + width)
    await snap('assassin-combat-' + width)
    if (await page.isVisible('#autoStatus')) await click('#auto')
    await page.keyboard.press('Enter')
    await page.fill('#entry', '/unstuck')
    await page.keyboard.press('Enter')
    await until(() => Math.abs(hero.x) <= 7)
    await page.waitForTimeout(2300)
    const samples = []
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        await until(() => !hero.cds[0])
        await page.keyboard.press('r')
        await until(() => hero.cds[0] > 0)
      }
      await page.waitForTimeout(1300)
      samples.push(await page.evaluate(() => window.resources))
    }
    console.log('Replay', width, samples)
    assert.deepEqual(samples[1], samples[2])
    await measure('settled-' + width)
    assert.deepEqual(errors, [])
    await page.close()
    for (const name of ['Archer', 'Mage']) {
      const q = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
      await q.goto(url)
      await q.waitForSelector('#boot', { state: 'detached' })
      await q.click('[data-role=' + name + ']')
      await q.fill('#nickname', name + width)
      await q.click('#begin')
      await q.waitForSelector('#messages p', { state: 'attached' })
      if (await q.isVisible('#enterFull')) await q.click('#enterFull button:last-child')
      await q.waitForTimeout(450)
      await q.screenshot({ path: 'playtest/icons-' + name + '-' + width + '.png' })
      await q.close()
    }
  }
  const gallery = await browser.newPage({ viewport: { width: 1100, height: 800 } })
  await gallery.setContent(
    '<style>body{background:#081326;color:#fff2ca;font:16px Georgia;text-align:center}section{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}svg{display:block;margin:0 auto 8px;width:105px}h2{margin:14px}</style>' +
      roles
        .map(
          (r) =>
            '<h2>' +
            r +
            '</h2><section>' +
            [0, 1, 2, 3, 4, 7]
              .map((i) => '<article>' + roleIcon(i, r) + kit(r)[i].name + '</article>')
              .join('') +
            '</section>',
        )
        .join(''),
  )
  await gallery.screenshot({ path: 'playtest/artwork.png', fullPage: true })
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
