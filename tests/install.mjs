import assert from 'node:assert/strict'
import { auditClose } from './purchases.mjs'

// The iOS (390) and Android (915) runs start with no install event at all.
const earlyTarget = { 740: '#gateInstall', 844: '#menuInstall', 1280: '#installApp' }
const safeArea = (width) =>
  width === 390 ? { top: 54, bottom: 34 } : width === 1280 ? {} : { left: 44, right: 44, bottom: 21 }
const shot = (page, width, tag) =>
  page.screenshot({ path: 'playtest/install-' + tag + '-' + width + '.png' })

export async function beforeBoot(page, width) {
  const client = await page.context().newCDPSession(page)
  await client.send('Emulation.setSafeAreaInsetsOverride', { insets: safeArea(width) })
  await page.addInitScript(
    ({ w, early }) => {
      if (window !== top) return
      if (w === 390)
        Object.defineProperty(navigator, 'userAgent', {
          value: 'Mozilla/5.0 (iPhone) AppleWebKit Version/17.0 Mobile Safari',
        })
      else if (w !== 1280)
        Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Android 14) Chrome Mobile' })
      const native = window.matchMedia.bind(window)
      const modes = {}
      window.matchMedia = (q) => {
        if (!q.startsWith('(display-mode:')) return native(q)
        if (!modes[q]) {
          modes[q] = native(q)
          Object.defineProperty(modes[q], 'matches', { value: false, writable: true })
        }
        return modes[q]
      }
      window.modeChange = (mode, on) => {
        const list = matchMedia('(display-mode: ' + mode + ')')
        list.matches = on
        list.dispatchEvent(new Event('change'))
      }
      // Prevent Chrome's own prompt from racing the simulated choices.
      window.addEventListener(
        'beforeinstallprompt',
        (e) => {
          if (e.isTrusted) {
            e.preventDefault()
            e.stopImmediatePropagation()
          }
        },
        true,
      )
      window.promptCalls = 0
      window.offer = (outcome) => {
        const event = new Event('beforeinstallprompt', { cancelable: true })
        Object.assign(event, {
          prompt: async () => window.promptCalls++,
          userChoice: Promise.resolve({ outcome }),
        })
        window.dispatchEvent(event)
        return event.defaultPrevented
      }
      if (early)
        document.addEventListener('readystatechange', () => {
          if (document.readyState === 'interactive')
            window.capturedEarly =
              !document.querySelector('#accountGate,#drawer,#appInstall') && window.offer('dismissed')
        })
    },
    { w: width, early: !!earlyTarget[width] },
  )
}

async function layout(page, selector) {
  const issues = await page.evaluate(
    ({ selector, safe }) => {
      const seen = [],
        issues = []
      for (const n of document.querySelectorAll(selector)) {
        if (!n.checkVisibility() || !n.clientWidth) continue
        const r = n.getBoundingClientRect(),
          id = n.id || n.textContent.slice(0, 15)
        if (
          r.left < (safe.left ?? 0) ||
          r.top < (safe.top ?? 0) ||
          r.right > innerWidth - (safe.right ?? 0) ||
          r.bottom > innerHeight - (safe.bottom ?? 0)
        )
          issues.push([id, 'outside safe area', r.toJSON()])
        if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1)
          issues.push([id, 'content clipped'])
        for (const [key, b] of seen)
          if (
            Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
            Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5
          )
            issues.push([id, key])
        seen.push([id, r])
      }
      return issues
    },
    { selector, safe: safeArea(page.viewportSize().width) },
  )
  assert.deepEqual(issues, [])
}
async function consume(page, id) {
  assert.equal(await page.evaluate(() => window.promptCalls), 0)
  await page.click(id)
  await page.waitForFunction(() => window.promptCalls === 1)
  assert.ok(await page.isVisible(id))
  assert.ok(await page.isHidden('#installGuide'))
}

async function fallback(page, width, id, close) {
  await page.click(id)
  await page.waitForSelector('#installGuide[open]')
  await auditClose(page, '#installGuide')
  assert.equal(await page.locator('#installGuide li').count(), 3)
  const steps = await page.locator('#installGuide li').allTextContents()
  const expected =
    width === 390
      ? [/Share.*Safari/, /Scroll down.*Add to Home Screen/, /Add.*fullscreen/]
      : width === 1280
        ? [/Install.*address bar/, /Click.*Install/, /native desktop app/]
        : [/browser menu.*⋮/, /Add to Home screen.*Install app/, /Install.*address bar/]
  steps.forEach((step, i) => assert.match(step, expected[i]))
  await layout(page, '#installGuide h2,#installGuide li,#installGuide p,#installGuide button')
  assert.ok(await page.locator('#installGuide').evaluate((e) => e.scrollHeight <= e.clientHeight))
  if (id === '#installApp') await shot(page, width, 'guide')
  if (close === 'escape') await page.keyboard.press('Escape')
  else await page.click('#installGuide ' + close)
  await page.waitForSelector('#installGuide', { state: 'detached' })
  assert.ok(await page.isVisible(id))
}
export async function testGate(page, width) {
  await page.waitForSelector('#gateInstall')
  const early = earlyTarget[width]
  if (early) assert.equal(await page.evaluate(() => window.capturedEarly), true)
  assert.equal(await page.innerText('#gateInstall'), 'Add to Home Screen')
  await shot(page, width, 'gate')
  await layout(page, '#gateInstall,.authTabs button,#guestPlay,#signIn,.challenge iframe,#accountGate h2')
  assert.ok(await page.locator('#accountGate article').evaluate((e) => e.scrollHeight <= e.clientHeight))
  await page.evaluate(() => modeChange('standalone', true))
  assert.ok(await page.isHidden('#gateInstall'))
  await page.evaluate(() => modeChange('standalone', false))
  if (early === '#gateInstall') await consume(page, '#gateInstall')
  if (!early || early === '#gateInstall') {
    await fallback(page, width, '#gateInstall', '.wr-close-btn')
  }
}

export async function testMenu(page, width) {
  const early = earlyTarget[width]
  await page.evaluate(() => {
    fixtureCamera.yaw = Math.PI / 2
  })
  await page.waitForTimeout(700)
  await page.click('#menuKey')
  await page.waitForTimeout(210)
  await shot(page, width, 'menu')
  await auditClose(page, '#drawer')
  assert.equal(await page.innerText('#menuInstall'), 'Install App')
  await layout(page, '#drawer button')
  assert.ok(await page.locator('#drawer').evaluate((e) => e.scrollHeight <= e.clientHeight))
  if (early === '#menuInstall') await consume(page, '#menuInstall')
  if (early !== '#installApp') await fallback(page, width, '#menuInstall', 'escape')
  await page.evaluate(() => modeChange('standalone', true))
  assert.ok(await page.isHidden('#menuInstall'))
  await page.evaluate(() => modeChange('standalone', false))
  await page.click('#settingsKey')
  if (early === '#installApp') {
    assert.equal(await page.innerText('#installApp'), 'Install Windreach App')
    await consume(page, '#installApp')
  }
  assert.equal(await page.innerText('#installApp'), 'Add to Home Screen')
  await page.waitForTimeout(200)
  await shot(page, width, 'settings')
  await layout(page, '#graphics button,#graphics h3,#panel>header')
  await fallback(page, width, '#installApp', '.primary')
  for (const mode of ['standalone', 'fullscreen']) {
    await page.evaluate((mode) => modeChange(mode, true), mode)
    assert.equal(await page.innerText('#appInstall'), 'Installed App Mode ✓')
    await page.evaluate((mode) => modeChange(mode, false), mode)
  }
  await page.evaluate(() => window.offer('accepted'))
  assert.equal(await page.innerText('#installApp'), 'Install Windreach App')
  await page.click('#installApp')
  await page.waitForSelector('#appInstall .installed')
  assert.equal(await page.evaluate(() => window.promptCalls), early ? 2 : 1)
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
  assert.equal(
    await page.innerText('#installToast'),
    'Windreach installed! Launch from your Home Screen for fullscreen.',
  )
  await page.click('#close')
  await page.click('#menuKey')
  assert.ok(await page.isHidden('#menuInstall'))
  await page.click('#closeMenu')
  console.log('Install UX passed', width, early || 'manual only at boot')
}
