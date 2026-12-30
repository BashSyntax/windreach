import assert from 'node:assert/strict'

export async function auditClose(page, selector) {
  const root = page.locator(selector).first()
  const button = root.locator('button.wr-close-btn:visible')
  await button.first().waitFor({ timeout: 4000 })
  assert.equal(await button.count(), 1, selector)
  const result = await root.evaluate((el) => {
    const b = el.querySelector('button.wr-close-btn')
    const svg = b.querySelector('svg')
    const a = b.getBoundingClientRect(),
      s = svg.getBoundingClientRect(),
      c = getComputedStyle(b)
    return {
      dx: Math.abs(a.left + a.width / 2 - s.left - s.width / 2),
      dy: Math.abs(a.top + a.height / 2 - s.top - s.height / 2),
      size: [a.width, a.height, s.width, s.height],
      radius: c.borderRadius,
      viewBox: svg.getAttribute('viewBox'),
      text: [...el.querySelectorAll('button')].filter((b) => /^(×|x|✕|✖)$/i.test(b.textContent.trim()))
        .length,
      content: b.textContent.trim(),
      visible: a.x >= 0 && a.y >= 0 && a.right <= innerWidth && a.bottom <= innerHeight,
      path: svg.querySelector('path').getAttribute('d'),
    }
  })
  const {
    size: [w, h, sw, sh],
  } = result
  assert.ok(
    result.dx <= 1 &&
      result.dy <= 1 &&
      w === h &&
      w >= 36 &&
      w <= 40 &&
      sw === 14 &&
      sh === 14 &&
      result.visible &&
      result.radius === '50%' &&
      result.viewBox === '0 0 16 16' &&
      !result.text &&
      !result.content &&
      result.path === 'M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5',
    selector + ' ' + JSON.stringify(result),
  )
  console.log('SVG', page.viewportSize().width, selector, result.dx, result.dy)
}

export async function auditShop(page, buy = true) {
  const problems = await page.locator('#merchant').evaluate((root, buy) => {
    const problems = []
    const grids = [...root.querySelectorAll('.sellGrid')]
    const intersects = (a, b) =>
      Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
      Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
    if (grids.length !== 2) problems.push('Missing grid')
    for (const grid of grids) {
      const slots = [...grid.children].map((el) => el.getBoundingClientRect())
      if (grid.clientHeight < 48 || grid.scrollWidth > grid.clientWidth || (buy && !slots.length))
        problems.push(['grid', grid.className, grid.clientHeight])
      slots.forEach((a, i) => {
        if (
          Math.abs(a.width - a.height) > 1 ||
          a.width < 44 ||
          slots.slice(i + 1).some((b) => intersects(a, b))
        )
          problems.push(['slot', a.toJSON()])
      })
    }
    const elements = [
      ...root.querySelectorAll(
        'header h2, header button, .walletPill, .wareFilters button, .filters select,.counter>section, .inspector, .checkout button,.checkout .balance, .checkout strong',
      ),
    ].filter((el) => !el.matches('.balance strong'))
    for (const group of [
      elements,
      [
        ...root.querySelectorAll(
          '.inspector button,.inspector input,.waresInfo,.counter button:not(.tile)',
        ),
      ],
    ]) {
      group.forEach((el, i) => {
        const a = el.getBoundingClientRect(),
          p = el.parentElement.getBoundingClientRect()
        if (
          a.x < 0 ||
          a.y < 0 ||
          a.right > innerWidth ||
          a.bottom > innerHeight ||
          a.x < p.left - 1 ||
          a.right > p.right + 1 ||
          a.y < p.top - 1 ||
          a.bottom > p.bottom + 1 ||
          !a.width
        )
          problems.push([el.outerHTML.slice(0, 60), 'clipped', a.toJSON(), p.toJSON()])
        for (const other of group.slice(i + 1))
          if (intersects(a, other.getBoundingClientRect()))
            problems.push([el.className, other.className, 'overlap'])
      })
    }
    if (root.scrollHeight > root.clientHeight + 1 || root.scrollWidth > root.clientWidth + 1)
      problems.push('dialog overflow')
    return problems
  }, buy)
  assert.deepEqual(problems, [])
}
export async function verifyPurchase(page, cloud = false) {
  const width = page.viewportSize().width
  const snap = async (tag) => {
    await page.waitForTimeout(100)
    await page.screenshot({ path: 'playtest/quartermaster-' + width + '-' + tag + '.png' })
  }
  const click = async (s) => page.locator(s).first().click()
  const stock = async (id) => click('[data-stock="' + id + '"]')
  const who = () =>
    page.evaluate(() => {
      const h = window.fixtureHero()
      return [h.gold, h.potions, h.growth.iron, h.growth.gear.length]
    })
  const ready = async () => {
    await page.waitForFunction(() => window.fixtureHero?.()?.level === 12)
    await page.waitForSelector('#boot', { state: 'detached' })
    if (await page.isVisible('#enterFull')) {
      await auditClose(page, '#enterFull')
      await click('#enterFull button:last-child')
    }
  }
  await ready()
  assert.deepEqual(await who(), [150, 10, 0, 1])
  await click('#menuKey')
  await auditClose(page, '#drawer')
  await snap('menu')
  await click('#closeMenu')
  await click('#npc')
  await auditClose(page, '#merchant')
  await auditShop(page)
  assert.equal(await page.locator('.stockGrid button svg').count(), 8)
  assert.equal(await page.locator('.previewGrid .emptySlot').count(), 39)
  await click('[data-owned="-1"]')
  assert.match(await page.innerText('.buyInspector'), /Restores 60 HP/)
  for (const id of [1, 2, 3, 4, 0]) {
    await click('[data-category="' + id + '"]')
    assert.equal(await page.locator('.stockGrid button').count(), [8, 2, 2, 3, 1][id])
  }
  await stock(-1)
  await click('[data-quantity]')
  const input = page.locator('#buyQuantity input')
  await input.fill('99999')
  assert.equal(await input.inputValue(), '30')
  assert.match(await page.innerText('#buyHint'), /remaining Gold: 30/)
  await input.fill('0')
  assert.equal(await input.inputValue(), '')
  assert.ok(await page.isDisabled('[data-stage]'))
  for (const bad of ['-4', '1.5', 'NaN', '2e3']) {
    await input.fill(bad)
    assert.match(await input.inputValue(), /^([1-9]\d*)?$/)
  }
  await input.fill('10')
  await click('[data-stage]')
  assert.match(await page.innerText('[data-pending="-1"]'), /\+10/)
  assert.match(await page.innerText('.balance'), /Remaining Gold: 100/)
  await stock(-4)
  await click('[data-quantity]')
  await click('[data-max]')
  assert.equal(await input.inputValue(), '5')
  await input.fill('998')
  assert.equal(await input.inputValue(), '5')
  await snap('buy')
  await auditShop(page)
  await input.fill('2')
  await click('[data-stage]')
  await click('[data-pending="-4"]')
  assert.match(await page.innerText('.buyInspector'), /Staged: 2 · 36 Gold/)
  await click('[data-remove]')
  assert.equal(await page.locator('[data-pending="-4"]').count(), 0)
  await stock(-4)
  await click('[data-quantity]')
  await click('[data-change="1"]')
  await click('[data-stage]')
  await stock(2)
  await click('[data-quantity]')
  await click('[data-stage]')
  assert.equal(await page.locator('.previewGrid .emptySlot').count(), 38)
  assert.match(await page.innerText('.balance'), /Pending Total: 126/)
  await stock(-14)
  assert.ok(await page.isDisabled('[data-quantity]'))
  assert.equal(await page.innerText('#buyHint'), 'Insufficient Gold')
  await click('#openMerchant')
  await auditClose(page, '#merchant')
  await click('[data-product="-1"]')
  await click('#merchant [data-add]')
  await auditShop(page, false)
  await snap('sell')
  await click('#merchant [data-submit]')
  await auditClose(page, '#confirmSale')
  await click('#confirmSale .wr-close-btn')
  await click('[data-mode="buy"]')
  await click('[data-pending="-4"]')
  const state = () =>
    page
      .locator('#merchant')
      .evaluate((el) => [el.innerHTML, ...[...el.querySelectorAll('.sellGrid')].map((g) => g.scrollTop)])
  await auditShop(page)
  await snap('cart')
  const before = await state()
  await click('[data-buy]')
  await auditClose(page, '#confirmPurchase')
  await snap('confirm')
  assert.match(await page.innerText('#confirmPurchase'), /126 Gold/)
  await click('#confirmPurchase .wr-close-btn')
  assert.deepEqual(await state(), before)
  await click('[data-buy]')
  await click('#confirmPurchase form button:first-child')
  assert.ok((await page.isHidden('#confirmPurchase')) && (await page.isVisible('#merchant')))
  assert.deepEqual(await state(), before)
  assert.deepEqual(await who(), [150, 10, 0, 1])
  await click('[data-buy]')
  await click('#confirmPurchase [data-confirm]')
  await page.getByText('Purchased items for 126 Gold!', { exact: true }).first().waitFor({ timeout: 6000 })
  assert.deepEqual(await who(), [24, 20, 2, 2])
  assert.equal(await page.locator('[data-pending]').count(), 0)
  assert.ok(await page.isDisabled('[data-buy]'))
  await snap('receipt')
  await click('#merchant [data-exit]')
  await page.reload()
  await ready()
  assert.deepEqual(await who(), [24, 20, 2, 2])
  console.log('Purchase persisted after reload', cloud ? 'PostgreSQL' : 'SQLite', width)
}
