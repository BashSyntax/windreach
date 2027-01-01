import { auditClose } from './purchases.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

const widgets =
  '#vitals,#questFrame,#north,#target,#autoStatus,#routePill,#online,#mini,#party,#assist,#pad,#chat,#mountBar,#ride,#xp,#notifications>div,#arrival,#loanBadge,#grit,#enterFull,#fullTip,#incoming .row,#toast,#realmCall:not(:empty),#hud button'
const required =
  '#avatar,#quest,#foldQuest,#target,#party,#autoStatus,#take,#interact,#talk,#auto,#config,#online,#movieMode,#menuKey,#mini'
function measure({ widgets, required, mobile }) {
  const visible = (el) =>
    el.checkVisibility() && !!el.getBoundingClientRect().width && !!el.getBoundingClientRect().height
  const nodes = [...document.querySelectorAll(widgets)].filter(visible)
  const rects = nodes.map((el) => el.getBoundingClientRect())
  const problems = []
  const id = (el) => el.id || el.ariaLabel || el.textContent.slice(0, 18)
  for (const selector of required.split(',')) {
    const el = document.querySelector(selector)
    if (!el || !visible(el)) problems.push('Missing ' + selector)
  }
  if (nodes.filter((n) => n.matches('.ability')).length !== 8) problems.push('Missing ability')
  for (const [i, el] of nodes.entries()) {
    const a = rects[i]
    if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight)
      problems.push([id(el), 'viewport', a.toJSON()])
    for (let j = 0; j < i; j++) {
      const other = nodes[j],
        b = rects[j]
      // Composite panels contain their own controls. Both their footprint
      // and each child hitbox are tested against all independent elements.
      if (el.contains(other) || other.contains(el)) continue
      const overlapArea =
        Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
        Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
      if (overlapArea !== 0) problems.push([id(el), id(other), overlapArea, a.toJSON(), b.toJSON()])
    }
  }
  const rect = (id) => document.getElementById(id).getBoundingClientRect()
  if (mobile && (!rect('pad').width || !rect('jump').width)) problems.push('Missing touch controls')
  if (
    rect('auto').top !== rect('config').top ||
    rect('assist').top !== rect('talk').top ||
    rect('assist').left - rect('talk').right !== 10
  )
    problems.push('Control row')
  if (rect('controls').top - rect('mountDock').bottom < 10) problems.push('Action clearance')
  const gap = Math.max(
    rect('interact').left - rect('take').right,
    rect('interact').top - rect('take').bottom,
  )
  if (gap < 8) problems.push(['Prompt gap', gap])
  const auto = getComputedStyle(document.querySelector('#auto'))
  const capsule = getComputedStyle(document.querySelector('#assist'))
  const gear = getComputedStyle(document.querySelector('#config'))
  if (
    auto.outlineStyle !== 'none' ||
    auto.outlineWidth !== '0px' ||
    capsule.overflow !== 'hidden' ||
    parseFloat(capsule.borderRadius) < 999 ||
    auto.borderTopLeftRadius !== capsule.borderTopLeftRadius ||
    auto.borderBottomLeftRadius !== capsule.borderBottomLeftRadius ||
    auto.borderTopRightRadius !== '0px' ||
    gear.borderTopRightRadius !== capsule.borderTopRightRadius ||
    !auto.backgroundImage.includes('rgb(240, 185, 75)') ||
    gear.backgroundImage !== 'none'
  )
    problems.push([
      'AUTO',
      auto.outlineStyle,
      auto.outlineWidth,
      capsule.overflow,
      capsule.borderRadius,
      auto.borderTopLeftRadius,
      auto.borderTopRightRadius,
      gear.borderTopRightRadius,
      gear.backgroundImage,
    ])
  return { count: nodes.length, problems }
}

async function frameCheck(page, selector) {
  await page.locator(selector).first().waitFor()
  if (!selector.includes(',')) await auditClose(page, selector)
  const result = await page.locator(selector).evaluateAll((els) =>
    els
      .map((el) => {
        const s = getComputedStyle(el),
          r = el.getBoundingClientRect()
        if (
          !s.getPropertyValue('--surface') ||
          s.borderTopColor !==
            (el.matches('#assist.running') ? 'rgb(230, 194, 115)' : 'rgb(185, 145, 73)') ||
          s.borderTopWidth !== '1px' ||
          !s.backgroundImage.includes('rgba(20, 15, 11, 0.9)') ||
          !s.boxShadow.includes('inset') ||
          r.left < 0 ||
          r.top < 0 ||
          r.right > innerWidth ||
          r.bottom > innerHeight ||
          el.scrollWidth > el.clientWidth + 1
        )
          return [
            el.id,
            s.borderTopColor,
            s.borderTopWidth,
            s.backgroundImage,
            r.toJSON(),
            el.scrollWidth,
            el.clientWidth,
          ]
      })
      .filter(Boolean),
  )
  assert.deepEqual(result, [], selector + ' ' + JSON.stringify(result))
}

export async function verifyHud(page, visits, errors, quality) {
  const { width, height } = page.viewportSize(),
    mobile = width !== 1280
  const snap = async (tag) => {
    await page.waitForTimeout(240)
    await page.screenshot({ path: 'playtest/hud-' + width + '-' + tag + '.png' })
  }
  const click = (s) => page.locator(s).first().click()
  // Include clipping by inner scroll containers, even when the outer frame fits.
  const checkAction = async (selector) => {
    const ratio = await page.locator(selector).evaluate(
      (el) =>
        new Promise((resolve) => {
          const observer = new IntersectionObserver(([entry]) => {
            observer.disconnect()
            resolve(entry.intersectionRatio)
          })
          observer.observe(el)
        }),
    )
    assert.equal(ratio, 1, width + ' clipped ' + selector + ' (' + ratio + ')')
  }
  const check = async (extra = '') => {
    const result = await page.evaluate(measure, {
      widgets: widgets + ',#fpsCounter',
      required: required + extra,
      mobile,
    })
    console.log(width, 'visible widgets', result.count, 'problems', JSON.stringify(result.problems))
    assert.deepEqual(result.problems, [])
  }
  for (const path of [
    'src/style.css',
    ...readdirSync('src/ui')
      .filter((s) => /\.(ts|css)$/.test(s))
      .map((s) => 'src/ui/' + s),
  ])
    assert.doesNotMatch(
      readFileSync(path, 'utf8'),
      /#(?:0f172a|1e293b|38bdf8|0ea5e9)|(?:bg|ring|outline|border)-(?:slate|cyan)-\d/i,
      path,
    )
  await page.waitForFunction(() => window.fixtureHero().quest === 3)
  await click('#config')
  await page.locator('[data-option=loot]').uncheck()
  await page.locator('[data-option=move]').uncheck()
  await click('#settingsAuto header button')
  // Seed the player-facing world snapshot, so the production HUD renders all
  // prompts itself. No replacement DOM, simulated styles or fake rectangles.
  await page.evaluate(() => {
    const h = window.fixtureHero()
    h.lootGold = 30
    h.trail = 3
    h.growth.ranks.fill(1, 0, 5)
    const node = window.fixtureWorld().nodes[0]
    Object.assign(node, { x: h.x + 1, z: h.z, wait: 0 })
    window.fixtureRoster().party = [
      { name: h.name, role: h.role, level: h.level },
      { name: 'Valen', role: 'Warrior', level: 10 },
    ]
    window.fixtureCamera.yaw = Math.PI / 2
  })
  await click('#auto')
  await page.waitForSelector('#assist.running #auto[aria-pressed=true]')
  await page.waitForSelector('#target')
  await page.waitForSelector('#party')
  await page.waitForFunction(() =>
    document.querySelector('#autoStatus').innerText.includes('Hunting Timber Stalker'),
  )
  await page.waitForSelector('#take')
  await page.waitForSelector('#interact')
  if (quality) {
    await page.waitForTimeout(2600)
    await page.screenshot({ path: 'playtest/graphics-' + quality + '-' + width + '.png' })
  } else await snap('combat')
  await check()
  await frameCheck(
    page,
    '#questFrame,#target,#party,#menuKey,#online,#autoStatus,#talk,#assist,#take,#interact',
  )
  // Mounted controls have their own real ground/flight audit in cinema.mjs.
  assert.ok((await page.isHidden('#boost')) && (await page.isHidden('#lower')))
  // Tab cycles combat targets. Switch Chrome to keyboard input without
  // selecting another monster or sending a new movement command.
  await page.locator('#auto').focus()
  await page.keyboard.press('Shift')
  assert.ok(
    await page
      .locator('#auto')
      .evaluate(
        (button) =>
          button.matches(':focus-visible') && getComputedStyle(button).boxShadow.includes('inset'),
      ),
  )
  await check()
  await click('#config')
  await page.locator('[data-option=move]').check()
  await click('#settingsAuto header button')
  let perf
  if (!process.argv.includes('--layout-only')) {
    // Let the first spell effects compile before measuring sustained combat.
    await page.waitForTimeout(2400)
    const before = visits.length
    const requests = []
    const recordRequest = (request) => {
      if (/^https?:/.test(request.url())) requests.push(new URL(request.url()).pathname)
    }
    page.on('request', recordRequest)
    perf = await page.evaluate(async () => {
      const h = window.fixtureHero(),
        start = performance.now()
      window.framesSeen.length = 0
      let attacks = 0,
        prev = 0
      while (performance.now() - start < 10000) {
        await new Promise(requestAnimationFrame)
        const cd = window.fixtureHero().cds[0]
        if (cd > prev) attacks++
        prev = cd
      }
      const bins = Array.from({ length: 10 }, () => 0)
      let t = 0
      for (const dt of window.framesSeen.slice(1)) {
        if (t < 10000) bins[Math.floor(t / 1000)]++
        t += dt
      }
      const samples = window.framesSeen.slice(1).sort((a, b) => a - b)
      return {
        fps: Math.round((10000 * samples.length) / samples.reduce((a, b) => a + b, 0)) / 10,
        p95: samples[Math.floor(samples.length * 0.95)],
        attacks,
        level: h.level,
        bins,
      }
    })
    page.off('request', recordRequest)
    console.log(width, height, perf, 'HTTP', requests, 'errors', errors)
    assert.ok(perf.attacks >= 2)
    assert.deepEqual(requests, [])
    assert.deepEqual(visits.slice(before), [])
    assert.deepEqual(errors, [])
  }
  if (quality) return perf?.fps
  await click('#autoStatus')
  await page.waitForSelector('#assist:not(.running)')
  await click('#party header button')
  const start = await page.locator('#party.compact').boundingBox()
  await page.mouse.move(start.x + 15, start.y + 14)
  await page.mouse.down()
  await page.mouse.move(width - 1, height - 1, { steps: 5 })
  await page.mouse.up()
  const end = await page.locator('#party').boundingBox()
  assert.ok(end.x > start.x && end.x + end.width <= width && end.y + end.height <= height)
  await click('#foldQuest')
  assert.ok(await page.locator('#task').isHidden())
  await click('#foldQuest')
  if (width === 844) {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForFunction(() => {
      const p = document.querySelector('#party').getBoundingClientRect()
      return p.x >= 0 && p.y >= 0 && p.right <= innerWidth && p.bottom <= innerHeight
    })
    await page.setViewportSize({ width, height })
  }
  await click('#menuKey')
  await snap('menu')
  await frameCheck(page, '#drawer')
  assert.ok(await page.locator('#drawer').evaluate((el) => el.scrollHeight <= el.clientHeight))
  await click('#summoningKey')
  await auditClose(page, '#panel:has(.summoning)')
  await click('#rates')
  await auditClose(page, '#rateInfo')
  await click('#closeRates')
  await click('#close')
  await click('#menuKey')
  await click('#bagKey')
  await click('.gridBag [data-piece]')
  await snap('inventory')
  await frameCheck(page, '#panel')
  await click('[data-expand]')
  await auditClose(page, '.decision')
  await click('.decision .wr-close-btn')
  await click('[data-enhance]')
  await frameCheck(page, '#panel:has(.forge)')
  await snap('forge')
  await checkAction('[data-forge]')
  await click('#close')
  for (const [key, tag] of [
    ['c', 'status'],
    ['k', 'skills'],
    ['v', 'stable'],
    ['Escape', 'settings'],
    ['m', 'map'],
    ['j', 'book'],
  ]) {
    await page.keyboard.press(key)
    await frameCheck(page, '#panel:has(#content.' + tag + ')')
    await snap(tag)
    if (tag === 'status') await checkAction('[data-best]')
    await click('#close')
  }
  await click('#menuKey')
  await click('#expeditionKey')
  await frameCheck(page, '#finder article')
  await snap('expeditions')
  await click('#finder [data-expedition=close]')
  await page.keyboard.press('o')
  await frameCheck(page, '#network')
  await snap('social')
  await click('#network [data-op=close]')
  await click('#config')
  await frameCheck(page, '#settingsAuto')
  await snap('settings-auto')
  await click('#settingsAuto header button')
  await click('#talk')
  if (mobile) assert.ok(await page.evaluate(() => document.activeElement.id !== 'entry'))
  await snap('chat')
  await frameCheck(page, '#chat')
  if (mobile) {
    for (const lane of ['Global', 'Party', 'Whisper', 'All']) {
      await click('#chat [data-lane=' + lane + ']')
      assert.ok(await page.evaluate(() => document.activeElement.id !== 'entry'))
    }
    await page.tap('#entry')
    const clipped = await page.evaluate(() => {
      const height = innerHeight > 500 ? 424 : 175
      Object.defineProperty(visualViewport, 'height', { configurable: true, value: height })
      Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 8 })
      visualViewport.dispatchEvent(new Event('resize'))
      const clipped = ['#entry', '#chatClose', '#chatSend', '#messages', '#chat nav'].filter((s) => {
        const r = document.querySelector(s).getBoundingClientRect()
        return r.top < 8 || r.bottom > height + 8 || r.height < 24
      })
      delete visualViewport.height
      delete visualViewport.offsetTop
      visualViewport.dispatchEvent(new Event('resize'))
      return clipped
    })
    assert.deepEqual(clipped, [])
  }
  await click('#chatClose')
  await page.evaluate(() => Object.assign(window.fixtureHero(), { x: 0, z: -17 }))
  await click('#npc')
  await auditClose(page, '#elder')
  await click('#elder .wr-close-btn')
  await page.evaluate(() => Object.assign(window.fixtureHero(), { x: 17, z: -6 }))
  await click('#npc')
  await click('#openMerchant')
  await click('#merchant [data-product="-1"]')
  await click('#merchant [data-add]')
  await snap('merchant')
  await frameCheck(page, '#merchant')
  await checkAction('#merchant [data-submit]')
  await click('#merchant [data-submit]')
  await frameCheck(page, '#confirmSale')
  await click('#confirmSale form button:first-child')
  await click('#merchant [data-exit]')
  await page.evaluate(() => {
    const h = window.fixtureHero()
    const offer = () => ({ gold: 0, items: [], labels: [], locked: false, confirmed: false })
    window.fixtureTrade({
      type: 'tradeState',
      deal: {
        key: 'review',
        rev: 1,
        accepted: true,
        ids: [h.id, 'example'],
        names: [h.name, 'Valen'],
        offers: [offer(), offer()],
        expires: Date.now() + 30000,
      },
    })
  })
  await frameCheck(page, '#trade')
  await snap('trade')
  await checkAction('#trade [data-cancel]')
  await page.evaluate(() => window.fixtureTrade(undefined))
  await page.waitForSelector('#trade', { state: 'hidden' })
  assert.deepEqual(errors, [])
  return perf?.fps
}
