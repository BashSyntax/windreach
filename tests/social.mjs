import assert from 'node:assert/strict'
const snap = async (page, label) => {
  await page.waitForTimeout(250)
  await page.screenshot({ path: 'playtest/social-' + label + '-' + page.viewportSize().width + '.png' })
}
async function menu(page) {
  await page.waitForFunction(() =>
    JSON.parse(document.querySelector('#world').dataset.peers || '[]').some((p) => p[6]),
  )
  const [x, y] = await page.evaluate(() => JSON.parse(document.querySelector('#world').dataset.peers)[0])
  await page.mouse.click(x, y)
  await page.locator('#social [data-social="6"]').waitFor({ timeout: 3000 })
}
export async function verifySocial(a, b, push) {
  const left = a.page,
    right = b.page
  try {
    for (const page of [left, right]) {
      await page.bringToFront()
      await menu(page)
      await page.click('[data-social="6"]')
      await page.waitForSelector('#peerInspect .tile')
      const text = await page.innerText('#peerInspect')
      for (const key of [
        'INSPECT PLAYER',
        'ATK',
        'DEF',
        'EVASION',
        'LIFESTEAL',
        'Active Set Bonuses',
        '2/3',
      ])
        assert.ok(text.includes(key), text)
      assert.equal(await page.locator('#peerInspect .tile').count(), 2)
      await page.click('#peerInspect .tile')
      await page.waitForSelector('#peerInspect aside .setPieces')
      await page.click('#peerInspect aside button')
      await snap(page, 'inspect')
      if (page === right) {
        for (const [width, height] of [
          [740, 360],
          [915, 412],
          [390, 844],
          [844, 390],
        ]) {
          await page.setViewportSize({ width, height })
          await page.waitForTimeout(180)
          await audit(
            page,
            '#peerInspect header,#peerInspect .peerDoll,#peerInspect .peerGear,#peerInspect .peerStats,#peerInspect .peerSet',
          )
        }
      }
      await page.click('#peerInspect header .wr-close-btn')
    }
    await menu(left)
    await left.click('[data-social="7"]')
    await right.click('[data-duel="decline"]')
    await left.locator('#duelHud').waitFor({ state: 'hidden' })
    await left.waitForTimeout(600)
    await menu(left)
    await left.click('[data-social="7"]')
    await right.click('[data-duel="accept"]')
    await left.waitForFunction(() => socialScene.ring)
    await right.waitForFunction(() => socialScene.ring)
    await left.waitForFunction(() => document.querySelector('#duelHud')?.textContent.includes('FIGHT!'))
    await snap(left, 'duel')
    await snap(right, 'duel')
    await right.bringToFront()
    const urls = []
    for (const page of [left, right]) page.on('request', log)
    function log(r) {
      if (/^http/.test(r.url())) urls.push(r.url())
    }
    const measuring = Promise.all(
      [left, right].map((page) =>
        page.evaluate(
          () =>
            new Promise((resolve) => {
              let n = 0
              const start = performance.now()
              requestAnimationFrame(function frame(t) {
                n++
                if (t - start < 10000) requestAnimationFrame(frame)
                else resolve((n * 1000) / (t - start))
              })
            }),
        ),
      ),
    )
    for (let i = 0; i < 8; i++) {
      await left.keyboard.press(i === 1 ? '1' : 'r')
      await right.keyboard.press(i === 2 ? '1' : 'r')
      await right.waitForTimeout(1100)
    }
    console.log('Duel FPS', await measuring, 'HTTP', urls)
    for (const page of [left, right]) page.off('request', log)
    assert.deepEqual(urls, [])

    await left.waitForTimeout(500)
    assert.equal(await left.innerText('#duelHud'), await right.innerText('#duelHud'))
    await right.click('[data-duel="forfeit"]')
    await left.getByText('DUEL VICTORY').waitFor()
    await left.waitForFunction(() => !socialScene.ring)
    await right.waitForFunction(() => !socialScene.ring)
    await snap(left, 'victory')
    await left.waitForTimeout(4400)
    const id = await left.evaluate(() => fixtureHero().id)
    for (const name of ['Wave', 'Cheer', 'Sit', 'Dance']) {
      await left.click('#emoteKey')
      await left.click('[data-emote="' + name + '"]')
      await right.waitForFunction(([id, name]) => socialScene.poses[id]?.name === name, [id, name])
    }
    await left.keyboard.down('w')
    await right.waitForFunction((id) => !socialScene.poses[id], id)
    await left.keyboard.up('w')
    await left.waitForTimeout(400)
    await left.click('#talk')
    await left.fill('#entry', '/dance')
    await left.keyboard.press('Enter')
    await left.waitForFunction((id) => socialScene.poses[id]?.name === 'Dance', id)
    await right.waitForFunction((id) => socialScene.poses[id]?.name === 'Dance', id)
    await left.keyboard.press('r')
    await right.waitForFunction((id) => !socialScene.poses[id], id)
    for (const page of [left, right]) {
      await page.evaluate(
        (x) => {
          Object.assign(fixtureHero(), { x, z: 13 })
          fixtureCamera.yaw = Math.PI
          fixtureCamera.pitch = 0.09
        },
        page === left ? 2 : -2,
      )
    }
    await left.waitForTimeout(1100)
    for (const page of [left, right]) {
      await page.click('#emoteKey')
      await page.click('[data-emote="Sit"]')
      await page.click('#emoteKey')
      await snap(page, 'sit')
      await page.click('[data-emote="Dance"]')
      await page.click('#emoteKey')
      await snap(page, 'dance')
      await page.click('#emoteKey')
    }
    for (const page of [left, right])
      await page.evaluate((x) => {
        Object.assign(fixtureHero(), { x, y: 23.75, z: 12, quest: 6, level: 12 })
        fixtureCamera.yaw = 0
      }, -98)
    await left.waitForTimeout(2100)
    for (const page of [left, right]) await page.keyboard.press('r')
    await left.waitForTimeout(850)
    const packet = (id, packet) =>
      push('windreach:realm:main', 'broadcast', {
        type: 'broadcast',
        event: 'social_play',
        payload: { id, packet },
      })
    packet(id, { type: 'boss_alert', boss: 'Ignis', live: true })
    await push('windreach:realm:main', 'broadcast', {
      type: 'broadcast',
      event: 'social_play',
      payload: {
        id: await right.evaluate(() => fixtureHero().id),
        packet: { type: 'boss_alert', boss: 'Ignis', live: true },
      },
    })
    await left.waitForTimeout(400)
    for (const page of [left, right]) {
      if (await page.isHidden('#bossMeter section')) await page.click('#bossMeter button')
      await page.waitForFunction(
        () => document.querySelectorAll('#bossMeter section div').length === 2,
        null,
        { timeout: 3000 },
      )
      await snap(page, 'alert')
      console.log('meter', await page.innerText('#bossMeter'))
    }
    assert.equal(await left.innerText('#bossMeter'), await right.innerText('#bossMeter'))
    for (const [width, height] of [
      [1280, 720],
      [844, 390],
      [915, 412],
      [740, 360],
      [390, 844],
    ]) {
      await left.setViewportSize({ width, height })
      await left.waitForTimeout(120)
      if (await left.isHidden('#emotes section')) await left.click('#emoteKey')
      await audit(
        left,
        '#north,#target,#realmCall,#questFrame,#bossMeter,#emotes section,#assist,#talk,#mini,#vitals',
      )
      await left.keyboard.press('Alt+h')
      await left.waitForFunction(() => document.body.classList.contains('movieMode'))
      for (const id of ['#duelHud', '#bossMeter', '#realmCall', '#emotes'])
        assert.equal(await left.isVisible(id), false)
      await left.keyboard.press('Escape')
    }
    await left.setViewportSize({ width: 1280, height: 720 })
    await left.click('#realmCall [data-route-boss]')
    await left.waitForSelector('#routePill')
    await left.evaluate(() => {
      const m = fixtureWorld().foes.find((f) => f.boss)
      m.hp = 0
      m.wait = 55
    })
    await left.waitForSelector('#bossResult')
    await snap(left, 'summary')
    assert.deepEqual([...a.errors, ...b.errors], [])
  } catch (e) {
    console.log('ERRORS', a.errors, b.errors)
    for (const page of [left, right]) await snap(page, 'error')
    throw e
  }
}

async function audit(page, selectors) {
  const problems = await page.evaluate((selectors) => {
    const nodes = [...document.querySelectorAll(selectors)].filter(
      (n) => n.checkVisibility() && n.clientWidth,
    )
    const issues = []
    nodes.forEach((el, i) => {
      const a = el.getBoundingClientRect()
      if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight)
        issues.push([el.className || el.id, 'viewport'])
      for (const n of nodes.slice(0, i)) {
        const b = n.getBoundingClientRect()
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
          issues.push([el.id || el.className, n.id || n.className])
      }
    })
    return issues
  }, selectors)
  console.log('Layout', page.viewportSize(), problems)
  assert.deepEqual(problems, [])
}
