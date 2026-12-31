import assert from 'node:assert/strict'
import { auditClose, auditShop } from './purchases.mjs'

export async function seedEquipment(db, id) {
  await db.query(
    `update characters set level=12,gold=10000,world_pos='{"x":17,"z":-6}',progress=jsonb_set(progress,'{growth,serial}','4') where id=$1`,
    [id],
  )
  await db.query(
    "update character_items set rarity='Rare',enhancement=5,item_level=8 where character_id=$1 and slot=0",
    [id],
  )
  await db.query(
    `insert into character_items(character_id,serial_no,template_id,slot,item_level,rarity,is_equipped,stats) values
 ($1,2,'brigandine',1,8,'Rare',true,'{}'),($1,3,'helm',2,8,'Rare',false,'{}'),
 ($1,4,'plate',1,8,'Legendary',false,'{"job":"Warrior"}')`,
    [id],
  )
}
export async function verifyEquipment(page, width) {
  const panel = page.locator('#panel')
  const snap = async (name) => {
    await page.waitForTimeout(300)
    await page.screenshot({ path: 'playtest/gear-' + name + '-' + width + '.png' })
    await auditClose(page, '#panel')
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await page.keyboard.press('b')
  await page.click('[data-piece="4"]')
  assert.ok(await page.isDisabled('[data-wear="4"]'))
  assert.match(await panel.innerText(), /Warrior Only/)
  await page.click('[data-piece="3"]')
  await page.waitForSelector('.setPieces')
  assert.equal(await page.locator('.setPieces .lit').count(), 2)
  await snap('inspect')
  await page.click('[data-wear="3"]')
  await page.waitForSelector('.setToast', { timeout: 4000 })
  assert.match(await page.locator('.setToast').innerText(), /Set Bonus Activated: Galehawk Ranger \(3\/3\)/)
  await snap('activation')
  await page.waitForSelector('.setToast', { state: 'detached', timeout: 4000 })
  await page.waitForFunction(() => document.querySelectorAll('.setPieces .lit').length === 3)
  await page.click('#close')
  await page.keyboard.press('c')
  await page.waitForSelector('.activeSets .lit')
  assert.match(await panel.innerText(), /Galehawk Ranger \(3\/3\)/i)
  assert.match(await page.locator('.setStats').innerText(), /10.0%[\s\S]+8%/)
  await snap('status')
  await page.click('[data-slot="1"]')
  await page.waitForSelector('.viewer .setPieces')
  assert.equal(await page.locator('.viewer .setPieces .lit').count(), 3)
  await snap('equipped')
  await page.click('#close')
  await page.click('#npc', { timeout: 4000 })
  await page.selectOption('.stockTier', '2')
  await page.click('[data-category="2"]')
  assert.equal(await page.locator('.stockGrid button').count(), 3)
  await page.click('[data-stock="21"]')
  assert.match(await page.innerText('.buyInspector'), /GALEHAWK RANGER \(3\/3\)/)
  await page.screenshot({ path: 'playtest/gear-shop-' + width + '.png' })
  await auditShop(page)
  await page.click('[data-quantity]')
  await auditShop(page)
  await auditClose(page, '#merchant')
  if (width === 1280 || width === 844) await fieldFeedback(page, width)
}

// Stage a nearby wolf's warning, then use the real basic attack button.
// Observe canvas text without replacing any drawing or hit calculations.
async function fieldFeedback(page, width) {
  await page.click('#merchant [data-exit]')
  await page.evaluate(() => {
    const h = window.fixtureHero(),
      wolf = window.fixtureWorld().foes.find((m) => m.level === 3)
    Object.assign(h, { x: wolf.x - 3.1, y: wolf.y, z: wolf.z, yaw: Math.PI / 2 })
    wolf.cd = 3
    window.fixtureCamera.yaw = 0.72
    window.combatWords = []
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.width === 256 && this.canvas.height === 96) window.combatWords.push(text)
      return draw.call(this, text, ...args)
    }
  })
  await page.waitForTimeout(680)
  await page.evaluate(() => {
    const h = window.fixtureHero(),
      wolf = window.fixtureWorld().foes.find((m) => m.level === 3)
    Object.assign(h, { hp: 325, combatSeed: 1, grace: 0, recovery: 4 })
    Object.assign(wolf, { hp: 1200, max: 1200, warning: 0.19, blast: { x: h.x, z: h.z }, victim: h.id })
  })
  await page.click('#quick [data-skill="0"]')
  if (width === 1280) await page.mouse.move(970, 310)
  await page.waitForFunction(
    () => window.combatWords.includes('MISS') && window.combatWords.some((word) => /^\+\d+ HP$/.test(word)),
    undefined,
    { timeout: 2300 },
  )
  await page.waitForTimeout(165)
  await page.screenshot({ path: 'playtest/gear-field-' + width + '.png' })
  console.log('Field combat', width, await page.evaluate(() => window.combatWords))
}
