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
const server = await preview({ preview: { host: '127.0.0.1', port: 4293 } })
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
  let visibleMount
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const frame = JSON.parse(String(payload))
      if (frame.type === 'state') visibleMount = frame.data.heroes.find((h) => h.name === 'Liora')?.riding
    }),
  )
  await returning(page)
  await page.goto(server.resolvedUrls.local[0])
  const wait = async (id, text) =>
    page.waitForFunction(
      ([id, text]) => document.getElementById(id)?.innerText.includes(text),
      [id, text],
      {
        timeout: 16000,
      },
    )
  await wait('messages', 'Welcome')
  const capture = async (name) => {
    await page.waitForTimeout(440)
    await page.screenshot({ path: 'playtest/' + name + '.png' })
    console.log(name)
  }
  const key = (k) => page.keyboard.press(k)

  const second = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  second.on('pageerror', (e) => errors.push(e.message))
  await returning(second, 'Liora')
  await second.goto(server.resolvedUrls.local[0])
  await second.waitForSelector('#messages p')
  await second.waitForSelector('#boot', { state: 'hidden' })
  await page.bringToFront()
  await page.waitForSelector('#boot', { state: 'hidden' })
  await capture('two-riders')
  await page.mouse.click(1156, 465)
  await wait('social', 'Liora')
  const action = async (i) => page.locator('[data-social="' + i + '"]').click()
  for (const i of [0, 1]) {
    for (const reply of ['decline', 'accept']) {
      await action(i)
      await wait('social', i ? 'Invite Pending' : 'Request Sent')
      if (i) assert.ok(await page.locator('#party').isHidden())
      await second.bringToFront()
      await second.waitForSelector('#incoming .row', { timeout: 6000 })
      await second.screenshot({ path: 'playtest/request' + i + '.png' })
      await second.locator('#incoming [data-op=' + reply + ']').click()
      await second.waitForSelector('#incoming .row', { state: 'hidden' })
      await page.bringToFront()
      await wait(
        'social',
        reply === 'accept' ? (i ? 'In Party' : 'Remove Friend') : i ? 'Invite' : 'Add Friend',
      )
      if (reply === 'decline') await wait('toast', 'declined')
    }
  }
  await wait('party', 'Liora')
  await key('Escape')
  await key('o')
  await capture('party')
  await second.bringToFront()
  await second.keyboard.press('o')
  await second.locator('[data-name=Friends]').click()
  assert.ok((await second.locator('#network article').innerText()).includes('Kael'))
  await second.locator('[data-name=Party]').click()
  await second.locator('#network [data-op=leave]').click()
  await page.bringToFront()
  await page.waitForSelector('#party', { state: 'hidden' })
  await key('Escape')
  await second.bringToFront()
  await second.keyboard.press('Escape')
  await second.keyboard.press('f')
  await second.waitForSelector('#ride')
  await page.bringToFront()
  await capture('remote-skywing')
  assert.equal(visibleMount, 8)
  assert.deepEqual(errors, [])
  console.log('Live confirmations passed')
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
