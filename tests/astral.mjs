import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { returning } from './fixture.mjs'
import { starter } from '../src/game.ts'
import { reconcileJournal } from '../src/journal.ts'
import { roster } from '../src/mounts.ts'
import { markerLocations, zoneDetails } from '../src/ui/map.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

process.env.VITE_BACKEND_MODE = 'local'
const dir = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-astral-')))
const outDir = join(dir, 'dist')
await build({ build: { outDir } })
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4385 } })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
    [390, 844],
  ]) {
    const p = {
      ...starter('Rider' + width),
      level: 30,
      quest: 7,
      orbs: 4,
      seals: [2, 1, 1],
      mounts: roster.map((_, i) => i),
      equipped: 0,
    }
    const j = reconcileJournal(p)
    j.accepted = true
    j.stage = width === 1280 ? 3 : width === 844 ? 7 : 11
    j.Daily.counts.gold = 500
    j.Daily.claimed = [1]
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: width < 1000,
      isMobile: width < 1000,
    })
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error' || /WebGL.*(error|INVALID)/i.test(e.text())) errors.push(e.text())
    })
    await returning(page, p.name, p)
    const click = (s) => page.locator(s).first().click()
    const visible = (s) => page.locator(s).first().waitFor()
    try {
      await page.goto(server.resolvedUrls.local[0])
      await visible('#quest')
      await page.locator('#boot').waitFor({ state: 'detached' })
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
      await click('#quest')
      await visible('#routePill')
      assert.ok(!(await page.isVisible('#overlay')))
      console.log(width, await page.innerText('#routePill'))
      await page.keyboard.press('w')
      await page.locator('#routePill').waitFor({ state: 'hidden' })
      await click('#questLog')
      await click('[data-go=story]')
      await visible('#routePill')
      assert.ok(!(await page.isVisible('#overlay')))
      await click('#routePill')
      await click('#questLog')
      await click('[data-cycle=Daily]')
      await visible('[data-priority="0"]')
      const priorities = () =>
        page
          .locator('.contracts:not(.history) article')
          .evaluateAll((els) => els.map((el) => Number(el.dataset.priority)))
      assert.deepEqual(await priorities(), [0, 1, 1, 2])
      await click('[data-claim]')
      await page.locator('[data-priority="0"]').waitFor({ state: 'detached' })
      assert.deepEqual(await priorities(), [1, 1, 2, 2])
      await click('[data-go="Daily:2"]')
      await visible('#routePill')
      assert.ok(!(await page.isVisible('#overlay')))
      await click('#routePill')
      await click('#mini')
      const atlas = page.locator('#atlas'),
        rect = await atlas.boundingBox()
      console.log('atlas', rect)
      for (let i = 0; i < markerLocations.length; i++) {
        const [, at] = markerLocations[i]
        await atlas.click({
          position: { x: rect.width * (0.5 + at.x / 650), y: rect.height * (0.5 + at.z / 650) },
        })
        assert.equal(await page.innerText('#zoneNotes h3'), zoneDetails(i).name)
      }
      await atlas.click({
        position: { x: rect.width * (0.5 + 238 / 650), y: rect.height * (0.5 + 216 / 650) },
      })
      assert.match(await page.innerText('#zoneNotes'), /Starforged Archon · Lv 30/)
      await click('[data-travel]')
      await visible('#routePill')
      await click('#routePill')
      await page.keyboard.press('v')
      await visible('.roost')
      assert.equal(await page.locator('.recipe,[data-stable=seal]').count(), 0)
      for (let i = 0; i < roster.length; i++) {
        await click('[data-mount="' + i + '"]')
        await visible('#mountStage canvas')
        assert.ok((await page.innerText('.exhibit')).includes(roster[i].name))
      }

      await click('.roost [data-tab=summoning]')
      await visible('[data-stable=seal]')

      await click('#rates')
      await click('#closeRates')
      await click('[data-stable=orb]')
      await click('#skip')
      await visible('#prize canvas')
      assert.match(await page.innerText('#ritual'), /Duplicate Converted/)
      await click('#again')
      await visible('#ritual:not(.shown)')
      await visible('#ritual.shown')

      await click('#equipPrize')
      await visible('#collection')
      await click('[data-stable=seal]')
      await click('#skip')
      await visible('#prize canvas')
      await click('#dismiss')
      await click('#close')
      const fps = await page.evaluate(
        () =>
          new Promise((resolve) => {
            let n = 0,
              start = performance.now()
            function f(t) {
              n++
              if (t - start > 1500) resolve(Math.round((n * 1000) / (t - start)))
              else requestAnimationFrame(f)
            }
            requestAnimationFrame(f)
          }),
      )
      console.log('fps', fps, 'errors', errors)
      assert.deepEqual(errors, [])
    } catch (e) {
      await page.screenshot({ path: '/tmp/wr' + width + '.png' })
      console.log(errors)
      throw e
    }
    await page.close()
  }
} finally {
  await browser.close()
  await server.close()
  rmSync(dir, { recursive: true, force: true })
}
