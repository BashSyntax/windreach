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
const server = await preview({ preview: { host: '127.0.0.1', port: 4232 } })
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
  const motions = []
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => {
      const event = JSON.parse(payload)
      if (event.type === 'move') motions.push(event.motion)
    }),
  )
  await returning(page)
  await page.goto(server.resolvedUrls.local[0])
  const wait = async (id, text) =>
    page.waitForFunction(([id, text]) => document.getElementById(id).innerText.includes(text), [id, text], {
      timeout: 16000,
    })
  await wait('messages', 'Welcome')
  const capture = async (name) => {
    await page.waitForTimeout(440)
    await page.screenshot({ path: 'playtest/' + name + '.png' })
    console.log(name)
  }
  const key = (k) => page.keyboard.press(k)

  page.setDefaultTimeout(3000)
  const click = (x, y) => page.mouse.click(x, y)
  const mira = async () => {
    await click(325, 421)
    await wait('social', 'Mira')
  }
  const action = (i) => page.locator('[data-social="' + i + '"]').click()
  await capture('ready')
  await mira()
  await capture('friend')
  await action(0)
  await wait('social', 'Request Sent')
  await capture('pending')
  await wait('social', 'Remove Friend')
  await action(4)
  await wait('social', 'Unblock')
  await page.locator('#toast').click()
  assert.equal(await page.evaluate(() => localStorage.blocked), '[]')
  await mira()
  await action(1)
  await wait('social', 'Invite Pending')
  assert.ok(await page.locator('#party').isHidden())
  await wait('party', 'Mira')
  await mira()
  await action(2)
  await wait('inspection', 'Sunsteel')
  await key('Escape')
  await mira()
  await action(3)
  assert.equal(await page.locator('#entry').inputValue(), '/w Mira ')
  await page.keyboard.type('hello')
  await key('Enter')
  await wait('messages', 'Safe travels')
  await key('Escape')
  await key('Tab')
  await wait('target', 'Moss Slime')
  await capture('selected')
  await key('Escape')
  for (const [i, ms] of [175, 150, 270].entries()) {
    if (i === 0) await page.locator('.ability.a0').click()
    else await key('r')
    await page.waitForTimeout(ms)
    await page.screenshot({ path: 'playtest/slash' + i + '.png' })
    assert.equal(await page.locator('#pips .lit').count(), i + 1)
    await page.waitForTimeout(175)
  }
  await wait('xp', '0 / 100')
  await page.reload()
  await wait('messages', 'Welcome')
  await page.waitForTimeout(600)
  await mira()
  await wait('social', 'Remove Friend')
  await key('Escape')
  motions.length = 0
  await click(515, 494)
  await capture('walk')
  assert.ok(motions.some((m) => m.x < -0.1 && m.z > 0))
  await page.keyboard.down('w')
  await page.waitForTimeout(130)
  assert.equal(motions.at(-1).x, 0)
  assert.equal(motions.at(-1).z, 1)
  await page.keyboard.up('w')
  for (const code of ['q', 'e']) {
    await page.keyboard.down(code)
    await page.waitForTimeout(380)
    await page.keyboard.up(code)
    await capture('camera-' + code)
    const heading = await page
      .locator('#compass .major')
      .evaluateAll(
        (els) =>
          els.sort(
            (a, b) =>
              Math.abs(a.getBoundingClientRect().x - 640) - Math.abs(b.getBoundingClientRect().x - 640),
          )[0].textContent,
      )
    assert.equal(heading, code === 'q' ? 'NW' : 'N')
  }
  await key('f')
  await page.waitForSelector('#ride')
  const start = motions.at(-1).yaw
  await page.keyboard.down('q')
  await page.waitForTimeout(300)
  await page.keyboard.up('q')
  assert.ok(motions.at(-1).yaw < start - 0.2)
  await page.keyboard.down('e')
  await page.waitForTimeout(500)
  await page.keyboard.up('e')
  assert.ok(motions.at(-1).yaw > start)
  assert.deepEqual(errors, [])
  console.log('Warrior interactions passed')
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
