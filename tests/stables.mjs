import { DatabaseSync } from 'node:sqlite'
import { starter } from '../src/game.ts'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-stables-')))
const server = await preview({ preview: { host: '127.0.0.1', port: 4307 } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const db = new DatabaseSync(join(tmp, 'characters.sqlite'))
  const insert = db.prepare('INSERT INTO profiles(token,data) VALUES(?,?)')
  insert.run(
    'collection',
    JSON.stringify({
      ...starter('Collector'),
      mounts: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      level: 5,
      equipped: 0,
    }),
  )
  insert.run('quest', JSON.stringify({ ...starter('Bridle'), quest: 2, level: 3 }))
  db.close()
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  let hero
  const errors = []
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
  await page.addInitScript(() => {
    sessionStorage.rider ||= 'collection'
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
  const until = async (f) => {
    const deadline = Date.now() + 18000
    while (!f()) {
      if (Date.now() > deadline) throw Error('Timeout ' + f + ' ' + JSON.stringify(hero))
      await page.waitForTimeout(35)
    }
  }
  await page.goto(server.resolvedUrls.local[0])
  await until(() => hero?.name === 'Collector')
  const key = (k) => page.keyboard.press(k)
  const series = []
  for (let cycle = 0; cycle < 6; cycle++) {
    for (const i of cycle ? [9, 8] : [0, 1, 2, 3, 4, 5, 6, 7, 9, 8]) {
      await until(() => !hero.cds[6])
      await key('v')
      await page.locator('[data-stable=summon][data-index="' + i + '"]').click()
      await until(() => hero.riding === i && !hero.cds[6])
      await key('Enter')
      await page.fill('#entry', '/unstuck')
      await key('Enter')
      await until(() => hero.riding === -1)
    }
    await page.waitForTimeout(1100)
    const sample = await page.evaluate(() => window.resources)
    console.log('stationary', cycle, sample)
    series.push(sample)
  }
  assert.deepEqual(series[4], series[5])
  await page.evaluate(() => (sessionStorage.rider = 'quest'))
  await page.reload()
  await until(() => hero?.name === 'Bridle')
  await key('v')
  await page.locator('[data-route=stable]').first().click()
  await until(() => hero.bridle === 1)
  await page.locator('[data-route=bridle]').click()
  await until(() => hero.boxes === 1)
  await key('b')
  await page.locator('[data-stack="-7"]').click()
  await page.locator('[data-stable=openBox]').click()
  await until(() => hero.equipped === 0)
  assert.deepEqual(errors, [])
  console.log('First Bridle complete')
} finally {
  await browser.close()
  await server.close()
  rmSync(tmp, { force: true, recursive: true })
}
