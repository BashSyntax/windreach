import { returning } from './fixture.mjs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
mkdirSync('playtest', { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'windreach-browser-'))
process.env.REALM_DIR = tmp
const server = await preview({ preview: { host: '127.0.0.1', port: 4283 } })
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

  let actor, id
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const m = JSON.parse(payload)
      if (m.type === 'hello') id = m.id
      if (m.type === 'state') actor = m.data.heroes.find((h) => h.id === id)
    }),
  )
  const wait = (ms) => page.waitForTimeout(ms),
    k = page.keyboard
  const shot = async (name) => {
    await page.screenshot({ path: 'playtest/' + name + '.png' })
    console.log(
      name,
      [actor.x, actor.z, actor.yaw, actor.vy].map((v) => v.toFixed(2)),
    )
  }
  async function hold(key, ms) {
    await k.down(key)
    await wait(ms)
    await k.up(key)
  }
  async function orbit() {
    const facing = actor.yaw
    await hold('q', 420)
    await wait(250)
    await shot(actor.flying ? 'orbit-dragon' : 'orbit-hero')
    await hold('e', 420)
    await wait(300)
    await page.mouse.move(540, 340)
    await page.mouse.down({ button: 'right' })
    await page.mouse.move(700, 340, { steps: 6 })
    await wait(160)
    assert.equal(actor.yaw, facing)
    await page.mouse.move(540, 340, { steps: 6 })
    await page.mouse.up({ button: 'right' })
    await wait(180)
    assert.equal(actor.yaw, facing)
  }
  await returning(page)
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('#messages p')
  await page.waitForSelector('#boot', { state: 'hidden' })
  const startZ = actor.z
  await page.click('#movieMode')
  await page.waitForTimeout(500)
  await page.mouse.click(640, 696)
  await page.click('#restoreUI')
  await wait(1250)
  await shot('click-behind')
  assert.ok(actor.z > startZ + 0.25 && Math.cos(actor.yaw) < -0.98)
  await orbit()
  await hold('w', 550)
  await hold('s', 700)
  await wait(350)
  await shot('face-hero')
  assert.ok(Math.cos(actor.yaw) < -0.97)
  await k.press('f')
  await wait(1250)
  await shot('hover')
  await orbit()
  await hold('w', 800)
  await hold('s', 1050)
  await wait(650)
  await shot('face-dragon')
  assert.ok(Math.cos(actor.yaw) < -0.97)
  await k.down('Space')
  await wait(1450)
  await shot('climb')
  await k.down('w')
  await wait(850)
  await k.down('Shift')
  await wait(195)
  await shot('burst')
  await wait(500)
  await shot('rocket')
  await k.up('Space')
  await wait(900)
  await shot('surge')
  await k.up('w')
  await k.down('s')
  await wait(315)
  await shot('bank')
  await wait(600)
  await k.down('c')
  await wait(680)
  await shot('stoop')
  await k.up('Shift')
  await wait(670)
  await shot('descend')
  await k.up('s')
  await k.up('c')
  await wait(850)
  await shot('recover')
  assert.deepEqual(errors, [])
  console.log('Flight passed')
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
