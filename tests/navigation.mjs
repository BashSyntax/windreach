import { closeReward } from './questRewards.mjs'
import { returning } from './fixture.mjs'
import { DatabaseSync } from 'node:sqlite'
import { starter } from '../src/game.ts'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
mkdirSync('playtest', { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'windreach-browser-'))
process.env.REALM_DIR = tmp
const server = await preview({ preview: { host: '127.0.0.1', port: 4295 } })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('requestfailed', (q) => errors.push([q.url(), q.failure()]))
  page.on('response', (q) => {
    if (q.status() >= 400) errors.push(q.status() + ' ' + q.url())
  })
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
  async function measure(label) {
    const frames = await page.evaluate(() => window.framesMeasured.splice(0))
    const mean = (i) => frames.reduce((sum, f) => sum + f[i], 0) / frames.length
    console.log(
      label,
      frames.length,
      'frames',
      (1000 / mean(0)).toFixed(2),
      'fps',
      Math.round(mean(1)),
      'mean draws',
      Math.max(...frames.map((f) => f[1])),
      'peak',
    )
  }
  await returning(page)
  await page.goto(server.resolvedUrls.local[0])
  const wait = async (id, text) =>
    page.waitForFunction(
      ([id, text]) => document.getElementById(id)?.innerText.includes(text),
      [id, text],
      {
        timeout: 62000,
      },
    )
  await wait('messages', 'Welcome')
  const capture = async (name) => {
    await page.waitForTimeout(440)
    await page.screenshot({ path: 'playtest/' + name + '.png' })
    console.log(name)
  }
  const key = (k) => page.keyboard.press(k)

  const click = () => page.locator('#quest').click()
  await click()
  await page.waitForSelector('#elder')
  await wait('task', 'Quartermaster')
  await capture('kael')
  await key('j')
  await page.locator('#content [data-route=objective]').click()
  await page.waitForSelector('#shop')
  await closeReward(page, /Adventurer.s Readiness/i)
  await wait('quantity', '10')
  await capture('supply')
  await page.locator('#shop header .wr-close-btn').click()
  for (const cancel of ['w', 'Escape', 'ground', 'toggle']) {
    await click()
    await page.waitForSelector('#quest.routing')
    if (cancel === 'ground') await page.mouse.click(865, 517)
    else if (cancel === 'toggle') await click()
    else await key(cancel)
    await page.waitForSelector('#quest:not(.routing)')
    await key('s')
  }
  await click()
  await capture('route')
  await page.evaluate(() => (window.framesMeasured.length = 0))
  await wait('routePill', 'Fighting')
  await page.waitForSelector('#target')
  await page.screenshot({ path: 'playtest/engage.png' })
  await wait('task', '1/5')
  // The fourth Meadow kill pays the daily hunt first.
  await closeReward(page, /Thin the packs/i)
  await page.waitForSelector('#questReward[open][data-quest="meadow"]', { timeout: 62000 })
  await measure('hunt')
  await capture('meadow-reward')
  while (await page.locator('#questReward[open]').count()) {
    const id = await page.getAttribute('#questReward', 'data-quest')
    await page.click('#questReward button')
    await page.waitForFunction(
      (id) => document.querySelector('#questReward[open]')?.dataset.quest !== id,
      id,
    )
  }
  assert.ok(await page.locator('#autoStatus').isHidden())
  assert.ok(await page.locator('#routePill').isHidden())
  assert.ok(await page.locator('#elder').isHidden())
  assert.equal(await page.textContent('#zone'), 'Verdant Meadow')
  await wait('qname', 'Steel Mastery')
  const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
  const token = 'prepared'
  db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)').run(
    token,
    JSON.stringify({
      ...starter('Tester'),
      mounts: [8],
      equipped: 8,
      quest: 6,
      level: 7,
      potions: 15,
      blade: 4,
      cloak: true,
      charm: true,
    }),
  )
  db.close()
  await page.evaluate((t) => (sessionStorage.rider = t), token)
  let state
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const frame = JSON.parse(String(payload))
      if (frame.data?.heroes) state = frame.data
    }),
  )
  await page.reload()
  await wait('qname', 'Trial of Titan')
  await click()
  await page.evaluate(() => (window.framesMeasured.length = 0))
  // The tracker now engages the Titan. Cancel at the approach, before crossing the arch.
  const approach = Date.now()
  // Leave room for the mount to decelerate after the next server frame.
  while (state.heroes.find((h) => h.name === 'Tester').x > -49) {
    assert.ok(Date.now() - approach < 30000, 'Titan approach stalled')
    await page.waitForTimeout(25)
  }
  await page.click('#routePill')
  await page.waitForSelector('#routePill', { state: 'hidden' })
  await measure('staging')
  await capture('staging')
  await page.waitForTimeout(1800)
  const hero = state.heroes.find((h) => h.name === 'Tester')
  const boss = state.foes.find((f) => f.boss)
  assert.ok(hero.x > -58 && hero.x <= -49 && Math.abs(hero.z) < 1 && !hero.speed)
  assert.ok(!boss.warning && boss.hp === boss.max && boss.x === -98 && !hero.cds[0])
  assert.ok(await page.locator('#autoStatus').isHidden())
  console.log('Safely staged', hero.x, hero.z, hero.yaw)
  assert.deepEqual(errors, [])
  console.log('Quest navigation passed')
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
