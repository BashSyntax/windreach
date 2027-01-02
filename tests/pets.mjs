import assert from 'node:assert/strict'
import { auditClose } from './purchases.mjs'
const shot = (page, tag) =>
  page.screenshot({ path: 'playtest/pets-' + tag + '-' + page.viewportSize().width + '.png' })
async function open(page) {
  await page.click('#menuKey')
  await page.click('#stableKey')
  await page.click('#petTab')
  await page.waitForSelector('#petStage canvas')
}
async function layout(page) {
  await auditClose(page, '#panel')
  const errors = await page.evaluate(() => {
    const seen = [],
      issues = []
    for (const n of document.querySelectorAll('#panel button,#petStage,#panel h2,.petBuff,.petInfo')) {
      const r = n.getBoundingClientRect(),
        id = n.id || n.dataset.pet || n.className || n.textContent
      if (
        !r.width ||
        !r.height ||
        r.left < 0 ||
        r.top < 0 ||
        r.right > innerWidth ||
        r.bottom > innerHeight ||
        n.scrollWidth > n.clientWidth + 1 ||
        n.scrollHeight > n.clientHeight + 1
      )
        issues.push([id, r.toJSON(), n.scrollHeight])
      for (const [name, b] of seen)
        if (
          Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
          Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5
        )
          issues.push([name, id])
      seen.push([id, r])
      if (n.dataset.pet && Math.abs(r.width - r.height) > 1) issues.push(['square', id])
    }
    return issues
  })
  assert.deepEqual(errors, [])
}
export async function verifyPets(page, db, name) {
  const width = page.viewportSize().width
  await open(page)
  await page.waitForTimeout(350)
  await shot(page, 'panel')
  await layout(page)
  assert.equal(await page.locator('.petRoster button').count(), 12)
  for (const id of ['kitsune', 'owl', 'golem']) {
    await page.click('[data-pet=' + id + ']')
    assert.ok(await page.isDisabled('#petAction'))
    await layout(page)
    if (width === 1280) {
      await page.waitForTimeout(130)
      await shot(page, id)
    }
  }
  await page.click('[data-pet=ember]')
  await page.click('#petLoot')
  await page.waitForSelector('#petLoot[aria-checked=false]')
  await page.click('#petAction')
  await page.waitForFunction(
    () =>
      companionScene.local === 'ember' &&
      document.querySelector('#petAction').textContent === 'Dismiss Pet [U]',
  )
  const stored = async () =>
    (await db.query('select progress from characters where nickname=$1', [name])).rows[0].progress
  assert.equal((await stored()).activePetId, 'ember')
  assert.equal((await stored()).petAutoLootEnabled, false)
  await page.click('#petAction')
  await page.waitForFunction(
    () =>
      companionScene.local === null &&
      document.querySelector('#petAction').textContent === 'Summon Pet [U]',
  )
  await page.click('#petLoot')
  await page.waitForSelector('#petLoot[aria-checked=true]')
  await page.click('#petAction')
  await page.waitForFunction(
    () =>
      companionScene.local === 'ember' &&
      document.querySelector('#petAction').textContent === 'Dismiss Pet [U]',
  )
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage['windreach.pets:' + fixtureHero().id])),
    { ownedPets: ['ember'], activePetId: 'ember', petAutoLootEnabled: true },
  )
  await page.click('#petTab')
  await page.waitForSelector('#mountStage canvas')
  await page.click('#close')
  if (width === 844 || width === 1280) {
    const start = await page.evaluate(() => {
      const h = fixtureHero(),
        { x, y, z, yaw, riding, flying, activePetId, gold } = h
      Object.assign(h, { x: 70, z: -1, yaw: -0.74 })
      Object.assign(fixtureCamera, { yaw: 3.26, zoom: 0.84, pitch: 0.19 })
      return { x, y, z, yaw, riding, flying, activePetId, gold }
    })
    await page.waitForTimeout(660)
    await shot(page, 'follow')
    await page.click('#movieMode')
    await page.waitForSelector('#restoreUI')
    assert.ok(await page.isHidden('#petTab'))
    await page.waitForTimeout(350)
    await shot(page, 'movie')
    const before = await page.evaluate(() => {
      const h = fixtureHero()
      h.lootGold = 20
      h.groundLoot = [
        {
          serial: 12345,
          x: h.x + 3.8,
          z: h.z + 0.7,
          gold: 20,
          potions: 0,
          crystals: 0,
          armor: false,
          supplies: [0, 0, 0],
        },
      ]
      return h.gold
    })
    await page.waitForFunction(() => fixtureHero().petRun?.elapsed >= 0.16)
    await shot(page, 'swoop')
    await page.waitForFunction(() => fixtureHero().petRun?.returning)
    await page.waitForTimeout(76)
    await shot(page, 'sparkle')
    await page.waitForFunction(() => !fixtureHero().petRun)
    assert.equal(await page.evaluate(() => fixtureHero().gold), before + 21)
    if (!process.argv.includes('--hud')) {
      // Exercise flight clearance and landing in a disposable visual fixture.
      await page.evaluate(() => {
        Object.assign(fixtureHero(), { y: 43, riding: 8, flying: true })
        Object.assign(fixtureCamera, { yaw: 2.66, zoom: 0.96, pitch: 0.09 })
      })
      await page.waitForTimeout(900)
      assert.equal(await page.evaluate(() => companionScene.local), 'ember')
      await shot(page, 'flight')
      await page.evaluate(() => {
        fixtureHero().activePetId = 'kitsune'
      })
      await page.waitForFunction(() => !companionScene.local)
      await page.evaluate((y) => {
        Object.assign(fixtureHero(), { y, riding: -1, flying: false })
        Object.assign(fixtureCamera, { yaw: 3.26, zoom: 0.84, pitch: 0.19 })
      }, start.y)
      await page.waitForFunction(() => companionScene.local === 'kitsune')
      await page.waitForTimeout(800)
      await shot(page, 'land')
    }
    await page.click('#restoreUI')
    await page.evaluate((start) => {
      Object.assign(fixtureHero(), start)
      fixtureCamera.yaw = Math.PI / 2
      fixtureCamera.zoom = 1
      fixtureCamera.pitch = 0.158
    }, start)
  }
  // Keep the HUD fixture's manual Collect Loot prompt available for its collision audit.
  if (process.argv.includes('--hud'))
    await page.evaluate(() => {
      const h = fixtureHero()
      h.groundLoot = [
        {
          serial: 12346,
          x: h.x - 40,
          z: h.z,
          gold: 30,
          potions: 0,
          crystals: 0,
          armor: false,
          supplies: [0, 0, 0],
        },
      ]
    })
  console.log('Pets verified', width)
}
export async function peers(a, b) {
  await a.page.bringToFront()
  await open(a.page)
  await a.page.click('#petAction')
  await a.page.waitForFunction(() => companionScene.local === 'ember')
  await b.page.bringToFront()
  await b.page.waitForFunction(() => companionScene.peers.includes('ember'))
  await shot(b.page, 'peer')
  await a.page.bringToFront()
  await a.page.click('#petAction')
  await a.page.waitForFunction(() => !companionScene.local)
  await b.page.bringToFront()
  await b.page.waitForFunction(() => companionScene.peers.length === 1 && companionScene.peers[0] === null)
  assert.deepEqual([...a.errors, ...b.errors], [])
  console.log('Companion seen and dismissed by second client')
}
