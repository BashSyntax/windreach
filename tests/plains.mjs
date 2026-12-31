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
const server = await preview({ preview: { host: '127.0.0.1', port: 4291 } })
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

  await capture('town')
  await page.click('#quest')
  await wait('task', 'Quartermaster')
  await page.click('#quest')
  await closeReward(page, /Adventurer.s Readiness/i)
  await wait('quantity', '10')
  await page.locator('#shop header .wr-close-btn').click()
  await page.locator('#config').click()
  await capture('assist-options')
  await page.locator('#settingsAuto .wr-close-btn').click()
  await key('z')
  await wait('zone', 'Verdant Meadow')
  await capture('meadow')
  await page.waitForFunction(() => document.getElementById('task').innerText.includes('1/5'), null, {
    timeout: 16000,
  })
  await key('Escape')
  await key('o')
  await page.getByRole('button', { name: 'Requests', exact: true }).click()
  const visitor = await browser.newPage()
  await returning(visitor, 'Liora')
  await visitor.goto(server.resolvedUrls.local[0])
  await visitor.waitForSelector('#messages p')
  await visitor.waitForSelector('#boot', { state: 'hidden' })
  await visitor.keyboard.press('o')
  await visitor.click('[data-name=Online]')
  await visitor.click('[data-op=friend][data-name=Kael]')
  await page.bringToFront()
  await page.waitForSelector('#network [data-op=decline]')
  await key('o')
  await page.waitForSelector('#incoming .row')
  await capture('incoming')
  await page.locator('#incoming [data-op=decline]').click()
  await wait('toast', 'declined')
  await visitor.close()
  await key('f')
  await page.waitForSelector('#ride')
  await key('m')
  await page.selectOption('.atlasKey select', { label: 'Ironwood Plains' })
  await page.click('[data-travel]')
  await wait('zone', 'Ironwood Plains')
  await capture('ironwood')
  const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
  const token = 'prepared'
  db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)').run(
    token,
    JSON.stringify({
      ...starter('Tester'),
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
  const warning = new Promise((resolve) => {
    page.on('websocket', (socket) =>
      socket.on('framereceived', ({ payload }) => {
        if (JSON.parse(String(payload)).data?.foes?.some((f) => f.boss && f.warning > 0.95)) resolve()
      }),
    )
  })
  await page.reload()
  await wait('qname', 'Trial of Titan')
  await page.waitForSelector('#boot', { state: 'hidden' })
  await page.click('#quest')
  await wait('zone', 'Sanctum')
  await capture('archway')
  await page.waitForSelector('#assist.running')
  await page.click('#routePill')
  await key('Tab')
  await capture('arena')
  await Promise.race([
    warning,
    page.waitForTimeout(8000).then(() => {
      throw Error('Missing boss warning')
    }),
  ])
  await page.waitForTimeout(350)
  await page.screenshot({ path: 'playtest/telegraph.png' })
  await page.locator('#config').click()
  for (const opt of ['basic', 'skills', 'move']) await page.locator('[data-option=' + opt + ']').uncheck()
  await page.locator('#threshold input[type=range]').press('End')
  await page.locator('#settingsAuto .wr-close-btn').click()
  await key('z')
  await wait('autoStatus', 'Using potion')
  await page.screenshot({ path: 'playtest/auto-potion.png' })
  await capture('duel')
  assert.deepEqual(errors, [])
  console.log('Plains passed')
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
