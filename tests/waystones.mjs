import { auditShop, auditClose } from './purchases.mjs'
import assert from 'node:assert/strict'
const shot = (p, w, name) => p.screenshot({ path: 'playtest/waystone-' + name + '-' + w + '.png' })
async function audit(p, selector) {
  const issues = await p.evaluate((sel) => {
    const list = [...document.querySelectorAll(sel)].filter((n) => n.checkVisibility() && n.clientWidth)
    const out = []
    for (const [i, n] of list.entries()) {
      const a = n.getBoundingClientRect()
      if (a.left < -0.5 || a.top < -0.5 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5)
        out.push([n.id || n.className, 'clipping'])
      for (const k of list.slice(i + 1)) {
        const b = k.getBoundingClientRect()
        if (
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
        )
          out.push([n.id || n.className, k.id || k.className])
      }
    }
    return out
  }, selector)
  assert.deepEqual(issues, [])
}
export async function creation(p, w) {
  for (const role of ['Warrior', 'Assassin', 'Mage', 'Archer']) {
    await p.click('[data-role="' + role + '"]')
    await p.waitForSelector('canvas[data-action="' + role + '"]')
    if (role === 'Mage' || role === 'Archer') {
      await p.waitForTimeout(role === 'Mage' ? 1060 : 758)
      await shot(p, w, role)
    }
  }
  await audit(p, '.preview canvas,#previewSkill,#archetype,#roles,#identity,#nickname,#begin')
  await p.waitForSelector('canvas[data-action=idle]')
  for (const key of ['#previewSkill', '.preview canvas']) {
    await p.click(key)
    await p.waitForSelector('canvas[data-action=Archer]')
    await p.waitForSelector('canvas[data-action=idle]')
  }
}
export async function journey(p, w, errors, db, name) {
  p.setDefaultTimeout(5500)
  try {
    await p.keyboard.press('b')
    await p.click('[data-piece="3"]')
    await p.waitForSelector('.gearDelta .up')
    assert.equal(await p.locator('[data-piece="3"] .gearUp').count(), 1)
    assert.equal(await p.locator('[data-piece="4"] .gearUp').count(), 0)
    await auditClose(p, '#panel')
    for (const i of [3, 5]) await audit(p, '[data-piece="' + i + '"] :is(.gearUp,svg,u,b)')
    assert.equal(await p.locator('.gridBag .gearUp').count(), 2)
    await shot(p, w, 'bag')
    await p.click('[data-piece="5"]')
    await p.waitForSelector('.gearDelta .down')
    assert.match(await p.innerText('.gearDelta'), /Warning: Breaks/)
    await p.locator('.gearDelta').scrollIntoViewIfNeeded()
    await shot(p, w, 'swap')
    await audit(p, '.gridBag,.viewer,.wallet,.sorting')
    await p.click('#close')
    await p.click('#npc')
    await p.click('[data-category="2"]')
    await p.locator('.stockGrid button').first().click()
    await p.waitForSelector('.buyInspector .gearDelta')
    await auditShop(p)
    await p.locator('.buyInspector .gearDelta').scrollIntoViewIfNeeded()
    await shot(p, w, 'buy')
    await audit(p, '.stockGrid,.buyInspector,#merchant nav')
    await p.click('[data-mode=sell]')
    await p.click('[data-product="3"]')
    await p.waitForSelector('.inspector .gearDelta')
    await auditShop(p, false)
    await p.locator('.inspector .gearDelta').scrollIntoViewIfNeeded()
    await shot(p, w, 'sell')
    await audit(p, '.sellGrid,.inspector,#merchant nav')
    await p.click('#merchant [data-exit]')
    // Walk through the east arch so the local simulation and server journal
    // independently discover Meadow without pre-seeding any destination.
    assert.deepEqual(await p.evaluate(() => fixtureHero().growth.unlockedWaystones), ['haven'])
    await p.evaluate(() => {
      fixtureCamera.yaw = 0
    })
    await p.keyboard.down('s')
    await p.waitForFunction(() => fixtureHero().z >= -0.6)
    await p.keyboard.up('s')
    await p.keyboard.down('d')
    await p.waitForFunction(() => fixtureHero().growth.unlockedWaystones.includes('meadow'))
    await p.keyboard.up('d')
    await p.waitForSelector('.attunement')
    await p.waitForTimeout(300)
    await shot(p, w, 'attune')
    await p.keyboard.press('m')
    const atlas = p.locator('#atlas')
    await p.waitForSelector('#atlas[data-stones]')
    const box = await atlas.boundingBox()
    async function click(id) {
      const [, x, z] = JSON.parse(await atlas.getAttribute('data-stones')).find((a) => a[0] === id)
      await atlas.click({ position: { x: (x * box.width) / 760, y: (z * box.height) / 760 } })
      await p.waitForSelector('[data-waystone="' + id + '"]')
    }
    const marks = JSON.parse(await atlas.getAttribute('data-stones'))
    assert.equal(marks.length, 15)
    for (const [i, [, x, z]] of marks.entries()) {
      assert.ok(x >= 11 && z >= 15 && x <= 749 && z <= 745)
      assert.ok(marks.slice(i + 1).every(([, a, b]) => Math.hypot(x - a, z - b) >= 29))
    }
    await click('frost')
    assert.ok(await p.isDisabled('[data-waystone]'))
    await click('haven')
    await shot(p, w, 'map')
    await audit(p, '#atlas,.atlasKey select,#zoneNotes,[data-waystone]')
    await p.click('[data-waystone=haven]')
    await p.waitForFunction(() => Math.hypot(fixtureHero().x + 6, fixtureHero().z - 8) < 0.25)
    await p.waitForTimeout(450)
    await p.evaluate(
      (w) =>
        Object.assign(fixtureCamera, {
          yaw: w === 390 ? -0.48 : -1.06,
          pitch: 0.27,
          zoom: w === 390 ? 1.12 : 0.95,
        }),
      w,
    )
    await p.waitForTimeout(2450)
    await shot(p, w, 'crystal')
    if (w === 844) {
      await p.mouse.click(536, 179)
      await p.waitForSelector('[data-waystone=haven]')
      assert.match(await p.innerText('[data-waystone]'), /Already here/)
    } else await p.keyboard.press('m')
    await p.waitForSelector('#atlas[data-stones]')
    await click('meadow')
    assert.match(await p.innerText('[data-waystone]'), /Cooldown/)
    if (w === 1280) {
      await p.waitForSelector('[data-waystone=meadow]:enabled', { timeout: 12000 })
      await shot(p, w, 'paid')
      await p.click('[data-waystone=meadow]')
      await p.waitForFunction(() => Math.hypot(fixtureHero().x - 40, fixtureHero().z + 3) < 0.25)
      const [row] = (
        await db.query('select gold,progress,world_pos from characters where nickname=$1', [name])
      ).rows
      assert.equal(Number(row.gold), 9990)
      assert.equal(row.world_pos.x, 40)
      assert.ok(row.progress.growth.unlockedWaystones.includes('meadow'))
    }
    assert.deepEqual(errors, [])
    console.log('Waystones passed', w)
  } catch (e) {
    await shot(p, w, 'error')
    console.log(errors)
    throw e
  }
}
