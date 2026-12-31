import assert from 'node:assert/strict'
import { closeReward } from './questRewards.mjs'
import { stories } from '../src/journal.ts'

export async function seedCinema(db, id) {
  await db.query(
    `update characters set level=30, active_mount_id='0', world_pos='{"x":219,"z":-19}',
    stats=$2,currencies=currencies||'{"potions":30}',
    progress=progress||'{"bridle":2,"patrols":1,"journal":{"stage":1,"accepted":true,"count":5}}' where id=$1`,
    [id, { STR: 0, INT: 60, AGI: 60, VIT: 25 }],
  )
  await db.query(
    "insert into character_mounts(character_id,mount_id,rarity) values ($1,'0','C'),($1,'11','C'),($1,'8','C')",
    [id],
  )
  await db.query('update character_quests set quest_id=7 where character_id=$1', [id])
}

function audit(state) {
  const issues = []
  const visible = (el) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
    el.offsetWidth &&
    el.offsetHeight
  const buttons = [...document.querySelectorAll('button')].filter(visible)
  const check = (s, yes = true) => {
    const list = [...document.querySelectorAll(s)]
    if ((!list.length && yes) || list.some((el) => !!visible(el) !== yes)) issues.push([s, yes])
  }
  const mounted = state === 'air' || state === 'ground'
  if (state === 'movie') {
    if (buttons.length !== 1 || buttons[0].id !== 'restoreUI')
      issues.push(['movie controls', buttons.map((b) => b.id)])
    const leaks = [...document.querySelectorAll('body > :not(#restoreUI,#world), #hud *')].filter(visible)
    if (leaks.length) issues.push(leaks.map((n) => n.id || n.tagName))
    check('#restoreUI')
  } else {
    check('#movieMode,#quest,#vitals,#menuKey,#online,#mini,#talk,.a5')
    check('#mountBar button,#boost,#ride', mounted)
    check('#lower', state === 'air')
    check('#auto,#config,.a0,.a1,.a2,.a3,.a4,.a7,.a6', !mounted)
    if (mounted) check('#jump')
    if (state === 'air') check('#take,#interact', false)
    if (mounted && innerWidth === 1280) {
      const centers = [...document.querySelectorAll('#dock button')].filter(visible).map((b) => {
        const r = b.getBoundingClientRect()
        return r.top + r.height / 2
      })
      if (Math.max(...centers) - Math.min(...centers) > 1) issues.push(['desktop row', centers])
    }
  }
  const nodes = [
    ...document.querySelectorAll(
      '#vitals,#questFrame,#north,#mini,#online,#party,#xp,#pad,#target,#assist,#chat,#grit,#notifications>div,#routePill,#arrival,#loanBadge,#toast,#autoStatus,button',
    ),
  ].filter(visible)
  const id = (n) => n.id || n.ariaLabel
  const rects = nodes.map((n) => n.getBoundingClientRect())
  nodes.forEach((n, i) => {
    const a = rects[i]
    if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight)
      issues.push([id(n), 'bounds', a])
    if (n.matches('button') && (a.width < 37.9 || a.height < 37.9)) issues.push([id(n), 'target', a])
    for (let k = 0; k < i; k++) {
      if (n.contains(nodes[k]) || nodes[k].contains(n)) continue
      const b = rects[k]
      if (
        Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
        Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
      )
        issues.push([id(n), id(nodes[k]), a, b])
    }
  })
  for (const el of document.querySelectorAll(
    '#qname,#task,#routeStatus,#menuKey,#movieMode,#restoreUI,#mountBar button,#ride,#touch button,#online,#zone',
  )) {
    if (visible(el) && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
      issues.push([id(el), 'clip', el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight])
  }
  return issues
}

export async function verifyCinema(page, db, errors, delay, disconnect) {
  const { width } = page.viewportSize()
  const snap = async (state) => {
    await page.waitForTimeout(260)
    await page.screenshot({ path: 'playtest/cinema-' + width + '-' + state + '.png' })
  }
  const inspect = async (state) => {
    await snap(state)
    const issues = await page.evaluate(audit, state)
    assert.deepEqual(issues, [], width + ' ' + state + ' ' + JSON.stringify(issues))
  }
  const click = (s) => (width === 1280 ? page.locator(s).first().click() : page.locator(s).first().tap())
  const visibility = (hidden) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
      Object.defineProperty(document, 'visibilityState', {
        value: hidden ? 'hidden' : 'visible',
        configurable: true,
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await page.waitForFunction(() => document.querySelector('#online').textContent === '1')
  assert.match(await page.innerText('#task'), /Frost Stalker.*5\/6/)
  await snap('before')
  // Hold the real 5/6 checkpoint in flight through the sixth kill.
  await page.evaluate(() => {
    const post = window.fetch
    window.keeps = 0
    window.fetch = (url, opts) => {
      if (String(url).endsWith('/realm') && opts?.keepalive) window.keeps++
      return post(url, opts)
    }
  })
  delay()
  await visibility(true)
  await visibility(false)
  assert.equal(await page.evaluate(() => window.keeps), 1)
  assert.ok(await page.isHidden('#connectionLost'))
  await click('#quest')
  await page.waitForSelector('#questReward[open][data-quest="zone:1"]', { timeout: 20000 })
  assert.equal(await page.innerText('#rewardTitle'), 'QUEST COMPLETED')
  assert.match(await page.innerText('#questReward ul'), /\+2300 XP/i)
  assert.match(await page.innerText('#questReward ul'), /\+132 Gold/i)
  await snap('reward')
  const hero = await page.evaluate(() => window.fixtureHero())
  const saved = (await db.query("select progress->'journal' j from characters where id=$1", [hero.id]))
    .rows[0].j
  assert.deepEqual([saved.stage, saved.count, saved.accepted], [2, 0, true])
  await closeReward(page, /Tracks in the snow/i)
  assert.equal(await page.innerText('#zone'), 'Frostveil Highlands')
  assert.equal(await page.textContent('#qname'), stories[2].name)
  assert.ok((await page.isHidden('#routePill')) && !(await page.locator('#assist.running').count()))
  await page.waitForTimeout(420)
  const h = await page.evaluate(() => window.fixtureHero())
  assert.ok(Math.hypot(h.x - hero.x, h.z - hero.z) < 0.15)
  await inspect('foot')
  await click('#movieMode')
  assert.deepEqual(await page.evaluate(audit, 'movie'), [])
  await click('#restoreUI')
  await click('.a6')
  await page.waitForSelector('#hud.mounted #ride')
  await inspect('ground')
  await page.waitForFunction(() => !window.fixtureHero().cds[6])
  await click('#ride')
  await page.waitForSelector('#hud:not(.mounted) .a0')
  await page.keyboard.press('v')
  await click('[data-mount="11"]')
  await page.waitForFunction(() => !window.fixtureHero().cds[6])
  await click('[data-stable=summon][data-index="11"]')
  await page.waitForSelector('#hud.airborne #lower')
  const jump = await page.locator('#jump').boundingBox()
  await page.mouse.move(jump.x + jump.width / 2, jump.y + jump.height / 2)
  await page.mouse.down()
  await page.waitForFunction((y) => window.fixtureHero().y > y + 14, h.y)
  await page.mouse.up()
  await page.evaluate(() => {
    const h = window.fixtureHero()
    h.lootGold = 10
    Object.assign(window.fixtureCamera, {
      pitch: 0.21,
      zoom: innerWidth === 390 ? 1.16 : 0.78,
      yaw: h.yaw + 2.42,
    })
  })
  await page.waitForSelector('#notifications>div', { state: 'hidden' })
  assert.equal(await page.getAttribute('#mountBar button', 'aria-label'), 'Cinder Swoop')
  await inspect('air')
  await click('#movieMode')
  await inspect('movie')
  const before = await page.evaluate(() => [
    window.fixtureHero().x,
    window.fixtureHero().z,
    window.fixtureCamera.yaw,
  ])
  if (width !== 1280) {
    const c = await page.context().newCDPSession(page)
    for (const [type, offset] of [
      ['touchStart', 0],
      ['touchMove', 60],
      ['touchEnd', 0],
    ]) {
      await c.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: 84, y: page.viewportSize().height - 60 - offset }],
      })
      if (offset) await page.waitForTimeout(380)
    }
  } else {
    await page.keyboard.down('w')
    await page.waitForTimeout(380)
    await page.keyboard.up('w')
  }
  await page.mouse.move(210, 165)
  await page.mouse.down()
  await page.mouse.move(300, 175, { steps: 5 })
  await page.mouse.up()
  await page.mouse.wheel(0, 100)
  await page.waitForTimeout(120)
  const after = await page.evaluate(() => [
    window.fixtureHero().x,
    window.fixtureHero().z,
    window.fixtureCamera.yaw,
  ])
  assert.ok(
    Math.hypot(after[0] - before[0], after[1] - before[1]) > 0.3 && after[2] !== before[2],
    JSON.stringify({ before, after }),
  )
  await click('#restoreUI')
  await page.waitForSelector('#hud.airborne #ride')
  await page.keyboard.press('Alt+h')
  await page.waitForSelector('#restoreUI')
  await page.keyboard.press('Escape')
  await click('#mountBar button')
  await page.waitForFunction(() => window.fixtureHero().castTime > 0)
  await click('#ride')
  await page.waitForSelector('#hud:not(.mounted) .a0')
  await inspect('restored')
  await page.evaluate(() => {
    const j = window.fixtureHero().journal
    j.stage = 5
    j.count = 5
  })
  await page.waitForFunction((s) => document.querySelector('#qname').textContent === s, stories[5].name)
  await inspect('basalt')
  await page.evaluate(() => {
    window.fixtureHero().journal.stage = 2
    window.fixtureHero().journal.count = 0
  })
  await visibility(true)
  await disconnect()
  await page.waitForTimeout(180)
  assert.ok(await page.isHidden('#connectionLost'))
  await visibility(false)
  const modal = page.locator('#connectionLost[open]')
  await modal.waitFor()
  assert.equal(await modal.locator('h2').textContent(), 'DISCONNECTED FROM SERVER')
  assert.equal(
    await modal.locator('p').textContent(),
    'You were disconnected from the server after switching tabs or windows. Please reload the game to reconnect and continue playing.',
  )
  assert.equal(await modal.locator('button').textContent(), 'Reload Game')
  assert.ok((await modal.locator('button').boundingBox()).height >= 44)
  assert.ok(
    await modal.evaluate(
      (el) =>
        el.clientWidth >= el.scrollWidth &&
        el.clientHeight >= el.scrollHeight &&
        el.contains(document.activeElement),
    ),
  )
  await page.keyboard.press('Escape')
  assert.ok(await modal.isVisible())
  await snap('disconnected')
  await Promise.all([
    page.waitForEvent('framenavigated'),
    width === 1280 ? page.keyboard.press('Enter') : click('#connectionLost button'),
  ])
  assert.deepEqual(errors, [])
  console.log(
    'Cinema',
    width,
    'late 5/6, saved 6/6, field reward, foot, ground, flight, movie, reload verified',
  )
}
