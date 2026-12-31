import assert from 'node:assert/strict'
import { markerLocations } from '../src/ui/map.ts'
import { gates, levels } from '../src/world/gates.ts'

export async function verifyGates(page, errors) {
  const { width } = page.viewportSize()
  const shot = (name) => page.screenshot({ path: 'playtest/gate-' + name + '-' + width + '.png' })
  async function pose(x, z, yaw, pitch = -0.132, zoom = 1.59) {
    await page.evaluate(
      ({ x, z, yaw, pitch, zoom }) => {
        Object.assign(window.fixtureHero(), { x, z, y: 23.75, yaw, speed: 0 })
        Object.assign(window.fixtureCamera, { yaw, pitch, zoom })
      },
      { x, z, yaw, pitch, zoom },
    )
    await page.waitForTimeout(1200)
  }
  // A hero standing flush against the Ironwood wall must retain a usable combat view.
  await pose(108.03, -15, Math.PI / 2, 0.158, 1)
  assert.ok(await page.evaluate(() => window.gateCameraDistance > 5), 'camera collapsed against wall')
  await shot('wall')
  if (width === 844 || width === 1280) {
    await pose(41, 0, -Math.PI / 2)
    await shot('haven')
    await pose(85, 0, Math.PI / 2, -0.18, 1.53)
    await shot('ironwood')
    await pose(-37, 0, -Math.PI / 2, -0.18, 1.53)
    await shot('sanctum')
    await pose(238, 33, Math.PI, -0.18, 1.53)
    await shot('ember')
    await pose(238, 141, Math.PI, -0.18, 1.53)
    await shot('astral')
  }
  await pose(212, 0, -Math.PI / 2, -0.17, 1.6)
  await shot('frost')
  await pose(186, 0, Math.PI / 2, 0.12, 1.18)
  await page.keyboard.down('w')
  try {
    await page.waitForFunction(() => window.fixtureHero().x > 193, undefined, { timeout: 7000 })
  } finally {
    await page.keyboard.up('w')
  }
  await page.locator('#gateRibbon').waitFor({ timeout: 1800 })
  await page.waitForTimeout(260)
  const banner = page.locator('#gateRibbon')
  await shot('entry')
  assert.match(await banner.textContent(), /Frostveil Highlands · Lv 10–16/)
  await page.keyboard.press('Tab')
  await page.locator('#target').waitFor({ timeout: 800 })
  const overlap = await banner.evaluate((el) => {
    const b = el.getBoundingClientRect()
    const hits = []
    if (
      b.left < 0 ||
      b.right > innerWidth ||
      b.top < 0 ||
      b.bottom > innerHeight ||
      el.scrollWidth > el.clientWidth + 1
    )
      hits.push('viewport')
    for (const other of document.querySelectorAll(
      '#compass,#target,#questFrame,#west,#mini,#assist,#vitals,#pad,#online,#menuKey,#chat,#autoStatus,#routePill',
    )) {
      const c = other.getBoundingClientRect()
      if (
        c.width &&
        c.height &&
        c.right > b.left &&
        c.left < b.right &&
        c.top < b.bottom &&
        c.bottom > b.top
      )
        hits.push(other.id)
    }
    return hits
  })
  assert.deepEqual(overlap, [])
  await shot('target')
  await banner.waitFor({ state: 'hidden', timeout: 2800 })
  await page.keyboard.press('m')
  const atlas = page.locator('#atlas')
  await atlas.waitFor()
  await page.waitForTimeout(380)
  const rect = await atlas.boundingBox()
  // Locate the brightest inset of each actual arch in the backing canvas, including displaced pins.
  const detect = (c) => {
    const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
    const found = []
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === 255 && data[i + 1] === 248 && data[i + 2] === 213) {
        const x = (i / 4) % c.width,
          y = Math.floor(i / 4 / c.width) + 7
        if (!found.some((a) => Math.hypot(a.x - x, a.y - y) < 6)) found.push({ x: x + 1.5, y: y + 1.5 })
      }
    return found
  }
  const pins = await atlas.evaluate(detect)
  const radar = await page.locator('#radar').evaluate(detect)
  assert.ok(radar.length >= 3, JSON.stringify(radar))
  for (const [i, a] of radar.entries()) {
    assert.ok(Math.hypot(a.x - 171, a.y - 171) > 29)
    for (const b of radar.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 22)
  }
  await shot('atlas')
  assert.equal(pins.length, gates.length, JSON.stringify(pins))
  for (const [i, pin] of pins.entries())
    for (const other of pins.slice(i + 1)) assert.ok(Math.hypot(pin.x - other.x, pin.y - other.y) >= 23)
  const remaining = [...pins]
  const ordered = [...gates].sort(
    (a, b) =>
      Number(['north', 'frost', 'sunspire'].includes(a.id)) -
      Number(['north', 'frost', 'sunspire'].includes(b.id)),
  )
  for (const gate of ordered) {
    const dist = (a) => Math.hypot(a.x - 380 - (gate.x * 760) / 650, a.y - 380 - (gate.z * 760) / 650)
    const pin = remaining.sort((a, b) => dist(a) - dist(b)).shift()
    assert.ok(dist(pin) <= 47, gate.id)
    const x = rect.x + (pin.x * rect.width) / 760,
      y = rect.y + (pin.y * rect.height) / 760
    if (width === 1280) await page.mouse.move(x, y)
    else await page.touchscreen.tap(x, y)
    assert.equal(
      await page.locator('#zoneNotes h3').textContent(),
      gate.to + ' Gate · Lv ' + levels[gate.to],
      gate.id,
    )
    if (gate.id === 'ironwood') await shot('label')
  }
  for (const [name, point] of markerLocations) {
    await atlas.click({
      position: { x: rect.width * (0.5 + point.x / 650), y: rect.height * (0.5 + point.z / 650) },
    })
    assert.equal(await page.locator('#zoneNotes h3').textContent(), name)
  }
  assert.deepEqual(errors, [])
  console.log('gates', width, pins.length, 'ribbon clear, console clean')
}
