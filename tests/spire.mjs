import assert from 'node:assert/strict'
import { auditClose } from './purchases.mjs'

async function boxes(page, selector) {
  const issues = await page.evaluate((selector) => {
    const seen = [],
      issues = []
    for (const el of document.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect(),
        name = el.id || el.textContent.trim().slice(0, 25)
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue
      if (
        r.left < 0 ||
        r.top < 0 ||
        r.right > innerWidth + 1 ||
        r.bottom > innerHeight + 1 ||
        (el.scrollWidth > el.clientWidth + 1 && el.closest('#spirePill,#spireResult,#finder'))
      )
        issues.push([name, r.toJSON(), el.scrollWidth])
      for (const [id, b] of seen)
        if (
          Math.min(b.right, r.right) - Math.max(b.left, r.left) > 0.5 &&
          Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 0.5
        )
          issues.push([name, id, r.toJSON(), b.toJSON()])
      seen.push([name, r])
    }
    return issues
  }, selector)
  assert.deepEqual(issues, [])
}

export async function verifySpire(page, db, name, visits) {
  const width = page.viewportSize().width
  const shot = (tag) => page.screenshot({ path: 'playtest/spire-' + tag + '-' + width + '.png' })
  const room = () => page.evaluate(() => fixtureWorld().encounters?.room?.spire)
  await page.waitForFunction(() => fixtureHero().highestTowerFloor === 5)
  await page.click('#menuKey')
  await page.click('#expeditionKey')
  await page.click('[data-expedition=spire]')
  await page.waitForSelector('#spireEnter:enabled')
  await shot('entry')
  await auditClose(page, '#finder article')
  await boxes(
    page,
    '#finder header button,#spireStart,#spireEnter,.spireArt,.spireMilestone,.spireBrief strong',
  )
  assert.match(await page.innerText('#spireEntry'), /Personal Best: Floor 5/)
  assert.match(await page.innerText('#spireEntry'), /Next Milestone Boss: Floor 10/)
  await page.click('[data-expedition=routes]')
  assert.ok(await page.isVisible('.routes'))
  await page.click('[data-expedition=spire]')
  await page.selectOption('#spireStart', '5')
  await page.click('#spireEnter')
  await page.waitForSelector('#spirePill')
  await page.evaluate(() => Object.assign(fixtureCamera, { yaw: -0.94, pitch: 0.43, zoom: 1.15 }))
  await page.waitForFunction(() =>
    fixtureWorld().encounters?.room?.hazards.some((z) => z.left < 1.16 && z.angle > 0),
  )
  await shot('boss')
  await page.evaluate(() => Object.assign(fixtureCamera, { yaw: 0, pitch: 0.24, zoom: 1 }))
  assert.equal((await room()).floor, 5)
  if (width === 740) {
    await page.waitForSelector('#spireResult article', { timeout: 25000 })
    await shot('defeat')
    assert.match(await page.innerText('#spireTitle'), /TOWER RUN COMPLETE/)
    await boxes(page, '#spireTitle,.spireLoot,#spireResult button')
    await page.click('[data-expedition=spire-retry]')
    await page.waitForFunction(
      () => fixtureHero().hp > 0 && fixtureWorld().encounters.room.spire.status === 'combat',
    )
    assert.equal((await room()).floor, 5)
  }
  await page.click('#auto')
  await page.waitForSelector('#target')
  const hud = '#compass,#spirePill,#target,#questFrame,#vitals,#menuKey,#movieMode,#online,#assist,#dock'
  await boxes(page, hud)
  await page.click('#movieMode')
  await page.waitForSelector('#restoreUI')
  assert.ok(await page.isHidden('#spirePill'))
  await page.click('#restoreUI')
  await page.waitForSelector('#spirePill')
  if (![844, 1280].includes(width) || process.argv.includes('--layout-only')) {
    await page.click('#spirePill button')
    await page.waitForFunction(() => !fixtureHero().room)
    console.log('Spire layout passed', width)
    return
  }
  await page.waitForTimeout(1300)
  const requests = []
  const record = (r) => {
    if (/^https?:/.test(r.url())) requests.push(new URL(r.url()).pathname)
  }
  const before = visits.length
  page.on('request', record)
  const perf = await page.evaluate(async () => {
    const start = performance.now(),
      frames = []
    let attacks = 0,
      last = 0
    while (performance.now() - start < 10000) {
      frames.push(await new Promise(requestAnimationFrame))
      const cd = fixtureHero().cds[0]
      if (cd > last) attacks++
      last = cd
    }
    const elapsed = frames.at(-1) - frames[0]
    return {
      fps: Math.round(((frames.length - 1) * 10000) / elapsed) / 10,
      attacks,
      hp: fixtureWorld().foes[0]?.hp,
      phase: fixtureWorld().encounters?.room?.spire?.status,
    }
  })
  page.off('request', record)
  console.log('Spire combat', width, perf, 'HTTP', requests)
  assert.ok(perf.attacks >= 2)
  assert.equal(perf.phase, 'combat')
  assert.deepEqual(requests, [])
  assert.deepEqual(visits.slice(before), [])
  await page.waitForSelector('#spireResult article', { timeout: 90000 })
  await page.waitForTimeout(700)
  await shot('cleared')
  console.log('Spire result', width, await room())
  assert.match(await page.innerText('#spireTitle'), /FLOOR 5 CLEARED/)
  await boxes(page, '#spireTitle,.spireLoot,#spireResult button')
  await page.click('[data-expedition=spire-next]')
  await page.waitForFunction(() => fixtureWorld().encounters?.room?.spire?.status === 'rest')
  await page.waitForFunction(
    () => fixtureWorld().encounters?.room?.spire?.floor === 6 && fixtureWorld().foes.length === 3,
  )
  await page.waitForFunction(() => document.getElementById('spirePill').textContent.includes('Wave 1/2'))
  await boxes(page, hud)
  await page.click('#auto')
  await page.waitForFunction(() => fixtureWorld().encounters?.room?.spire?.wave === 2, undefined, {
    timeout: 60000,
  })
  await page.waitForSelector('#spireResult article', { timeout: 60000 })
  assert.match(await page.innerText('#spireTitle'), /FLOOR 6 CLEARED/)
  await page.click('#spireResult [data-expedition=leave]')
  await page.waitForFunction(() => !fixtureHero().room)
  const saved = (await db.query('select progress from characters where nickname=$1', [name])).rows[0]
    .progress
  assert.equal(saved.highestTowerFloor, 6)
  assert.deepEqual(saved.claimedMilestoneFloors, [5])
  const cache = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('windreach.spire:' + fixtureHero().id)),
  )
  assert.deepEqual(cache, { highestTowerFloor: 6, claimedMilestoneFloors: [5] })
  console.log('Spire clear, next, return, save and layout passed', width)
}
