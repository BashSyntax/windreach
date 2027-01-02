import assert from 'node:assert/strict'
import { starter } from '../src/game.ts'
import { reconcileJournal, periods, stories, tasks } from '../src/journal.ts'

export async function seedRewards(db, id, trackerOnly = false) {
  const journal = reconcileJournal({ ...starter(), level: 2 })
  journal.Daily.counts.kills = 3
  if (trackerOnly) {
    journal.Weekly.counts.kills = 38
    journal.Daily.counts.gather = 1 // One claimable contract for the Quick Menu badge.
  }
  await db.query(
    `update characters set level=2,xp=125,world_pos='{"x":52,"z":-15}',
      currencies=currencies||'{"potions":10}',progress=progress||$2::jsonb where id=$1`,
    [id, { journal }],
  )
  await db.query(
    `insert into character_skills(character_id,skill_id,skill_type,level)
      values ($1,0,'active',1),($1,5,'passive',1)
      on conflict(character_id,skill_id) do update set level=1`,
    [id],
  )
  await db.query(`update character_quests set quest_id=1,progress='{"count":4}' where character_id=$1`, [
    id,
  ])
}

export async function closeReward(page, name) {
  const modal = page.locator('#questReward[open]')
  await modal.waitFor({ timeout: 105000 })
  assert.match(await modal.locator('h3').innerText(), name)
  await modal.getByRole('button', { name: 'OK', exact: true }).click()
  await page.waitForFunction(
    (s) => !new RegExp(s).test(document.querySelector('#questReward[open] h3')?.textContent ?? ''),
    name.source,
  )
}

export async function verifyRewards(page, db, errors) {
  const { width } = page.viewportSize()
  const modal = page.locator('#questReward[open]')
  const shot = (label) => page.screenshot({ path: 'playtest/quest-' + label + '-' + width + '.png' })
  const tiles = async () => (await modal.locator('li').allTextContents()).map((s) => s.trim())
  const position = () =>
    page.evaluate(() => {
      const { x, z } = window.fixtureHero()
      return { x, z }
    })
  await page.waitForFunction(() => window.fixtureHero().quest === 1 && window.fixtureHero().progress === 4)
  await page.click('#quest')
  await modal.waitFor({ timeout: 35000 })
  await page.waitForTimeout(300)
  assert.equal(await modal.count(), 1)
  await shot('completed')
  assert.equal(await page.textContent('#zone'), 'Verdant Meadow')
  assert.equal(await page.textContent('#qname'), 'Art of the Forge')
  assert.equal(await modal.locator('h3').innerText(), 'Verdant Meadow Hunt')
  assert.ok(await modal.locator('strong').isVisible())
  assert.deepEqual(await tiles(), [
    '+65 XP',
    '+15 Gold',
    '×5Health potion',
    '×3Enhancement Stone',
    width === 1280 ? '×1Meadow Longbow' : '×1Meadow Crystal Staff',
  ])
  const rects = await modal.evaluate((el) => {
    const rect = (e) => e.getBoundingClientRect()
    const b = rect(el)
    const tiles = [...el.querySelectorAll('li,button')].map(rect)
    return (
      b.left > 0 &&
      b.top > 0 &&
      b.right < innerWidth &&
      b.bottom < innerHeight &&
      el.scrollWidth <= el.clientWidth &&
      el.scrollHeight <= el.clientHeight &&
      tiles.at(-1).height >= 44 &&
      tiles.every(
        (a, i) =>
          a.left >= b.left &&
          a.right <= b.right &&
          a.top >= b.top &&
          a.bottom <= b.bottom &&
          tiles
            .slice(i + 1)
            .every((c) => a.right <= c.left || a.left >= c.right || a.bottom <= c.top || a.top >= c.bottom),
      )
    )
  })
  assert.ok(rects, 'Reward grid should fit safely')
  assert.ok(await page.isHidden('#hud'))
  assert.equal(
    await page.locator('#routePill:not([hidden]),#stopRoute:not([hidden]),#assist.running').count(),
    0,
  )
  const before = await position()
  assert.ok(before.x > 30)
  const id = await page.evaluate(() => window.fixtureHero().id)
  const saved = async () => (await db.query('select wind_private.hydrate($1) s', [id])).rows[0].s.profile
  const p = await saved()
  assert.ok(p.claimedQuestIds.includes('meadow') && p.journal.Daily.claimed.includes(0))
  assert.equal(p.quest, 2)
  assert.equal(p.orbs, 1)
  assert.ok(p.growth.gear.some((g) => g.slot === 0 && g.tier === 1))
  // Allow time to read the payout. The character must stay put for the whole queue.
  await page.waitForTimeout(2400)
  await closeReward(page, /Verdant Meadow Hunt/)
  assert.equal(await modal.count(), 1)
  assert.equal(await modal.locator('h3').innerText(), 'Thin the packs')
  assert.deepEqual(await tiles(), ['+40 XP', '+14 Gold', '×1Astral Mount Orb'])
  await page.keyboard.press(width === 1280 ? 'Enter' : width === 844 ? 'Space' : 'Escape')
  await modal.waitFor({ state: 'hidden' })
  await page.waitForTimeout(340)
  const after = await position()
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) < 0.1, JSON.stringify({ before, after }))
  assert.ok(await page.isHidden('#routePill'))
  assert.ok(await page.isVisible('#quest'))
  assert.equal(await page.innerText('#zone'), 'Verdant Meadow')
  assert.equal(await page.innerText('#qname'), 'Art of the Forge')
  assert.equal(await page.locator('#trackedQuest option[value="Daily:0"]').count(), 0)
  assert.ok(
    await page.evaluate(() =>
      document
        .querySelector('#questFrame')
        .getAnimations()
        .some((a) => a.effect.getTiming().duration === 1200),
    ),
  )
  await shot('tracker')
  assert.deepEqual(await saved(), p)
  // The level 3 side quest is eligible alongside Forge. Changing pins never starts a trip.
  await page.selectOption('#trackedQuest', 'bridle')
  await page.waitForFunction(() => document.querySelector('#qname').textContent === 'First Bridle')
  assert.ok(await page.isHidden('#routePill'))
  await page.selectOption('#trackedQuest', 'campaign')
  await page.waitForFunction(() => document.querySelector('#qname').textContent === 'Art of the Forge')
  await page.keyboard.down('w')
  await page.waitForTimeout(450)
  await page.keyboard.up('w')
  const moved = await position()
  assert.ok(Math.hypot(moved.x - before.x, moved.z - before.z) > 0.5)
  // Change only the level on the displayed hero to exercise the gate independently.
  await page.evaluate(() => (window.fixtureHero().level = 10))
  await page.waitForFunction(() => document.querySelector('#qname').textContent === 'Beyond the last pine')
  assert.ok(await page.isHidden('#routePill'))
  assert.deepEqual(errors, [])
  console.log(
    'Quest rewards, queue, stationary dismissal, unlock, movement',
    width,
    before,
    after,
    'errors',
    errors,
  )
}

export async function verifyTracker(page, db, errors) {
  const { width } = page.viewportSize()
  const shot = (label) => page.screenshot({ path: 'playtest/tracker-' + label + '-' + width + '.png' })
  const pins = () => page.locator('#trackedQuest option').evaluateAll((rows) => rows.map((o) => o.value))
  const frame = page.locator('#questFrame')
  await page.waitForSelector('#quest')
  assert.equal(await page.innerText('#qname'), 'Verdant Meadow Hunt')
  assert.deepEqual(await pins(), ['campaign'])
  await shot('main')

  // Check the entire card, including the route label and collapsed switcher, during every hunt.
  await frame.evaluate(
    (el, excluded) => {
      window.trackerLeaks = []
      const check = () => {
        if (excluded.some((s) => el.textContent.includes(s))) window.trackerLeaks.push(el.textContent)
      }
      check()
      new MutationObserver(check).observe(el, { subtree: true, characterData: true, childList: true })
    },
    ['Frontier Patrol', ...periods, ...periods.flatMap((k) => tasks(k, 2).map(([name]) => name))],
  )

  await page.click('#menuKey')
  await page.waitForFunction(() => document.querySelector('#bookCount').textContent === '1 ready')
  await page.click('#bookKey')
  for (const period of periods) {
    if (period !== 'Daily') await page.keyboard.press('j')
    await page.click('[data-cycle="' + period + '"]')
    const go = page.locator('[data-go="' + period + ':0"]')
    await go.waitFor()
    const row = go.locator('..')
    assert.equal(await row.locator('strong').innerText(), tasks(period, 2)[0][0])
    if (period === 'Weekly') assert.match(await row.innerText(), /39\/40/)
    await go.scrollIntoViewIfNeeded()
    await shot(period)
    await go.click()
    await page.waitForSelector('#routePill')
    await page.waitForSelector('#overlay', { state: 'hidden' })
    assert.ok(await page.isHidden('#overlay'))
    assert.ok(await page.isHidden('#stopRoute'))
    if (period === 'Daily') {
      await closeReward(page, /Verdant Meadow Hunt/)
      await closeReward(page, /Thin the packs/)
    } else if (period === 'Weekly') {
      await closeReward(page, /Frontier sweep/)
    } else {
      await shot('contract')
      await page.click('#routePill')
      await page.waitForSelector('#routePill', { state: 'hidden' })
    }
    await page.waitForSelector('#quest')
    assert.equal(await page.innerText('#qname'), 'Art of the Forge')
    assert.equal(await page.inputValue('#trackedQuest'), 'campaign')
  }
  const id = await page.evaluate(() => window.fixtureHero().id)
  const saved = (await db.query('select wind_private.hydrate($1) s', [id])).rows[0].s.profile
  assert.equal(saved.quest, 2)
  assert.deepEqual(saved.journal.Daily.claimed, [0])
  assert.deepEqual(saved.journal.Weekly.claimed, [0])
  assert.equal(saved.orbs, 3)
  await shot('forge')

  // A returning Lv 30 hero still has the two independent Main quests.
  await page.evaluate((end) => {
    const h = window.fixtureHero()
    Object.assign(h, { quest: 7, patrols: 1, patrolActive: true, level: 30 })
    h.journal.stage = end
  }, stories.length)
  await page.waitForSelector('#trackedQuest option[value="ascension"]', { state: 'attached' })
  assert.deepEqual(await pins(), ['companion', 'ascension'])
  // Retire those too. Only contracts and the manual patrol remain.
  await page.evaluate(() => {
    const h = window.fixtureHero()
    h.claimedQuestIds = [...(h.claimedQuestIds ?? []), 'companion', 'ascension']
  })
  await frame.waitFor({ state: 'hidden' })
  assert.deepEqual(await pins(), [])
  assert.equal(await page.textContent('#qname'), '')
  assert.equal(await page.textContent('#routeStatus'), '')
  await shot('empty')
  await page.keyboard.press('j')
  await page.click('[data-cycle="Daily"]')
  await page.waitForSelector('[data-claim^="Daily:"]')
  // Simulate the next reset without touching the server clock. Re-open a fresh hunt from J.
  const fresh = reconcileJournal({ ...starter(), level: 30 }, Date.now() + 40 * 86400000)
  await page.evaluate(
    ({ cycles, periods }) => {
      const j = window.fixtureHero().journal
      for (const k of periods) j[k] = cycles[k]
    },
    { cycles: fresh, periods },
  )
  await page.click('[data-go="Daily:0"]')
  await page.waitForSelector('#routePill')
  assert.ok(await frame.isHidden())
  assert.deepEqual(await pins(), [])
  await page.click('#routePill')
  await page.waitForSelector('#routePill', { state: 'hidden' })
  await page.evaluate(() => (window.fixtureHero().journal.stage = 0))
  await frame.waitFor({ state: 'visible' })
  assert.deepEqual(await pins(), ['story'])
  assert.equal(await page.innerText('#qname'), stories[0].name)
  assert.deepEqual(await page.evaluate(() => window.trackerLeaks), [])
  assert.deepEqual(errors, [])
  console.log('Main-only HUD, journal navigation, rewards, empty state and story unlock', width, errors)
}
