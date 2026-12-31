import assert from 'node:assert/strict'
import { bannerPools, roster, rarities, rates, signatures, mountSkills } from '../src/mounts.ts'

export async function verifyMounts(page, visits, errors) {
  const { width, height } = page.viewportSize()
  const snap = (topic) => page.screenshot({ path: 'playtest/mount-' + width + '-' + topic + '.png' })
  const click = (s) => page.locator(s).first().click()
  const ready = () => page.waitForFunction(() => window.fixtureHero().cds[6] <= 0)
  await page.waitForFunction(() => window.fixtureHero().mounts.length === 13)
  await page.keyboard.press('v')
  await click('.roost [data-tab=summoning]')
  await click('#rates')
  const info = await page.innerText('#rateInfo')
  for (const [i, ids] of bannerPools.entries()) {
    assert.ok(info.includes(rarities[i] + ' · ' + rates[i].toFixed(1) + '%'))
    for (const id of ids) assert.ok(info.includes(roster[id].name))
  }
  assert.equal(await page.locator('#rateInfo p').count(), 12)
  await snap('rates')
  await click('#closeRates')
  await click('[data-stable=orb]')
  await click('#skip')
  await page.waitForSelector('#prize canvas')
  await page.waitForTimeout(520)
  await snap('reveal')
  await click('#dismiss')
  await click('#collection [data-tab=stable]')
  for (const id of bannerPools.flat()) {
    const key = roster[id].archetypeId
    await click('[data-mount="' + id + '"]')
    await page.waitForSelector('#mountStage canvas')
    assert.ok((await page.innerText('.exhibit')).includes(roster[id].name))
    if (id === 2 || id === 6 || id === 11) await click('[data-demo=run]')
    await page.waitForTimeout(380)
    await snap('preview-' + key)
    await ready()
    await click('[data-stable=summon][data-index="' + id + '"]')
    await page.waitForFunction((i) => window.fixtureHero().riding === i, id)
    await page.waitForSelector('#mountBar button')
    assert.ok((await page.innerText('#mountBar')).includes(signatures[mountSkills[id][0]].name))
    await page.evaluate((i) => {
      const hero = window.fixtureHero()
      const zoom = [1.06, 0.95, 0.98, 1.01, 1.02, 1.09, 0.59, 0.69, 1, 1, 0.42, 0.67, 0.68][i]
      Object.assign(window.fixtureCamera, {
        yaw: hero.yaw + (innerWidth === 390 && i < 2 ? -2.21 : i === 10 ? 2.76 : 2.21),
        pitch: i === 10 ? 0.22 : i === 2 ? 0.34 : 0.12,
        zoom: innerWidth === 390 ? zoom * 1.58 : zoom,
      })
    }, id)
    await page.waitForTimeout(760)
    await page.locator('#notifications > div').first().waitFor({ state: 'hidden' })
    if (id === 2) {
      await page.keyboard.down('Shift')
      await page.keyboard.down('a')
      await page.waitForTimeout(390)
      await page.evaluate(() => {
        window.fixtureCamera.yaw = window.fixtureHero().yaw + 2.25
      })
    }
    await snap('ride-' + key)
    if (id === 2) {
      await page.keyboard.up('a')
      await page.keyboard.up('Shift')
    }
    const rects = await page.evaluate(() =>
      ['npc', 'take', 'interact', 'mountBar', 'ride']
        .map((id) => document.getElementById(id).getBoundingClientRect().toJSON())
        .filter((b) => b.height),
    )
    assert.ok(rects.length > 0)
    rects.forEach((b, i) => {
      assert.ok(b.left >= 0 && b.right <= width && b.top >= 0 && b.bottom <= height, JSON.stringify(rects))
      if (i)
        assert.ok(
          rects[i - 1].bottom + 7 <= b.top || rects[i - 1].right + 7 <= b.left,
          JSON.stringify(rects),
        )
    })
    const conflicts = await page.evaluate(() => {
      const skill = document.querySelector('#mountBar button').getBoundingClientRect()
      return ['#assist', '#auto', '#pad', '#menuKey', '#touch .plate', '#chat'].filter((selector) =>
        [...document.querySelectorAll(selector)].some((el) => {
          const b = el.getBoundingClientRect()
          return (
            b.width &&
            b.height &&
            Math.min(b.right, skill.right) > Math.max(b.left, skill.left) &&
            Math.min(b.bottom, skill.bottom) > Math.max(b.top, skill.top)
          )
        }),
      )
    })
    assert.deepEqual(conflicts, [], key + ' skill overlaps ' + conflicts)
    console.log('Riding', width, key)
    if (id === 12 || id === 7) {
      await page.waitForFunction(() => !window.fixtureHero().mountCD[0])
      const start = visits.length
      await click('#mountBar button')
      await page.waitForFunction(() => window.fixtureHero().castTime > 0)
      await page.waitForTimeout(250)
      await page.evaluate(() => (window.framesSeen.length = 0))
      await page.waitForTimeout(1450)
      const stats = await page.evaluate(() => ({
        fps: Math.round(
          (1000 * window.framesSeen.length) / window.framesSeen.reduce((sum, f) => sum + f, 0),
        ),
        samples: window.framesSeen.length,
        active: window.fixtureHero().castTime > 0,
        calls: window.renderStats.calls,
      }))
      const http = visits.slice(start)
      console.log('Mythic cast', width, key, stats, { http, errors })
      assert.deepEqual(http, [])
      assert.ok(stats.active && stats.fps >= 55)
      await snap('cast-' + key)
    }
    if (id !== 12) {
      await ready()
      await page.keyboard.press('f')
      await page.waitForFunction(() => window.fixtureHero().riding < 0)
      await page.keyboard.press('v')
    }
  }
  assert.deepEqual(errors, [])
}
