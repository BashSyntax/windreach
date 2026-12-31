import assert from 'node:assert/strict'

// Served only by the Playwright route. Keep online tests independent of external services.
function fixture(manual) {
  const test = (window.challengeTest = { resets: 0, removed: 0 })
  window.turnstile = {
    render(host, options) {
      if (options.sitekey !== 'fixture-site-key' || options.theme !== 'dark' || test.frame)
        throw Error('Unexpected challenge configuration or duplicate widget')
      test.options = options
      const frame = (test.frame = document.createElement('iframe'))
      const compact = options.size === 'compact'
      frame.style.cssText = 'display:block;margin:auto;border:0;min-width:' + (compact ? 150 : 300) + 'px'
      frame.width = compact ? '150' : '100%'
      frame.height = compact ? '140' : '65'
      frame.srcdoc =
        '<body style="background:#232323;color:#ddd;display:grid;place-items:center;font:14px sans-serif">Verification fixture</body>'
      host.append(frame)
      test.solve = () => options.callback('fixture-' + crypto.randomUUID())
      if (!manual) test.solve()
      return 'test-widget'
    },
    reset(id) {
      if (id !== 'test-widget') throw Error('Unknown widget')
      test.resets++
      if (!manual) test.solve()
    },
    remove(id) {
      if (id !== 'test-widget') throw Error('Unknown widget')
      test.frame.remove()
      test.frame = null
      test.removed++
    },
  }
}

export async function simulateTurnstile(page, manual, blocked) {
  await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', (route) =>
    blocked
      ? route.abort('blockedbyclient')
      : route.fulfill({
          contentType: 'application/javascript',
          body: '(' + fixture.toString() + ')(' + manual + ')',
        }),
  )
}

export async function verifyAuth(page, width, tokens, { missing, blocked }) {
  const sign = page.locator('#signIn')
  const guest = page.locator('#guestPlay')
  const locked = async () => {
    assert.ok(await sign.isDisabled())
    assert.ok(await guest.isDisabled())
  }
  const solve = () => page.evaluate(() => window.challengeTest.solve())
  const status = page.locator('.checkStatus')
  await locked()
  await page.locator('.realmLogin').evaluate((form) => form.requestSubmit())
  assert.equal(tokens.size, 0)
  if (missing || blocked) {
    await status.filter({ hasText: missing ? /site key is missing/ : /content blocker/ }).waitFor()
    await locked()
    assert.equal(await page.locator('.challenge iframe').count(), 0)
    if (blocked) assert.ok(await page.locator('.retryCheck').isVisible())
    return
  }
  const frame = page.locator('.challenge iframe')
  await frame.waitFor()
  await page.click('.authTabs button:last-child')
  assert.equal(await frame.count(), 1)
  assert.equal(
    await page.evaluate(() => window.challengeTest.options.size),
    width === 320 || width === 568 ? 'compact' : 'flexible',
  )
  const rect = await frame.boundingBox()
  assert.ok(rect.x >= 0 && rect.x + rect.width <= width)
  assert.ok(
    await page
      .locator('#accountGate article')
      .evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
    'Login panel overflows at ' + width,
  )
  await solve()
  assert.ok(await sign.isEnabled())
  assert.ok(await guest.isEnabled())
  const bottom = await guest.boundingBox()
  assert.ok(bottom.y + bottom.height <= page.viewportSize().height, 'Guest button clipped')
  await page.screenshot({ path: 'playtest/turnstile-' + width + '.png' })
  for (const [event, message] of [
    ['expired', /expired/],
    ['timeout', /timed out/],
    ['error', /failed/],
  ]) {
    await page.evaluate((event) => window.challengeTest.options[event + '-callback'](), event)
    await locked()
    assert.match(await status.innerText(), message)
    await page.click('.retryCheck')
    await locked()
    await solve()
  }
  await sign.click()
  await page.getByText(/valid email/).waitFor()
  await locked()
  assert.equal(tokens.size, 0)
  await page.fill('[name=email]', 'rider@example.test')
  await page.fill('[name=password]', 'fixture-password')
  await solve()
  await sign.click()
  await page.getByText(/Check your email/).waitFor()
  await locked()
  assert.equal(tokens.size, 1)
  await page.click('.authTabs button:first-child')
  await solve()
  await sign.click()
  await page.getByText(/Invalid login credentials/).waitFor()
  await locked()
  assert.equal(tokens.size, 2)
  await solve()
  const instant = width === 390
  await (instant ? guest : sign).click()
  await page.waitForSelector(instant ? '#nickname' : '#newOnline')
  assert.equal(tokens.size, 3)
  assert.deepEqual(
    await page.evaluate(() => {
      const { resets, removed } = window.challengeTest
      return { resets, removed }
    }),
    { resets: 7, removed: 1 },
  )
}
