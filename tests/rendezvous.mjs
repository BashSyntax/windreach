import assert from 'node:assert/strict'

const realm = 'realtime:windreach:realm:main'
const waitCount = (page, n, timeout = 5000) =>
  page.waitForFunction((n) => document.getElementById('online')?.textContent === n, String(n), { timeout })
async function observed(page, timeout = 2000) {
  await page.waitForFunction(
    () => {
      const p = JSON.parse(document.querySelector('canvas[data-peers]')?.dataset.peers || '[]')
      return p.length === 1 && p[0][6] && document.querySelector('#online')?.textContent === '2'
    },
    null,
    { timeout },
  )
  return page.evaluate(() => {
    const [point] = JSON.parse(document.querySelector('canvas[data-peers]').dataset.peers)
    const self = window.fixtureHero()
    const other = window.fixtureWorld().heroes.find((p) => p.id !== self.id)
    return {
      point,
      id: self.id,
      name: self.name,
      x: self.x,
      y: self.y,
      z: self.z,
      remote: other?.id,
      nickname: other?.name,
      instance: other?.room,
    }
  })
}
export function gateway(uid, errors) {
  const audit = { tracks: 0, hello: 0, states: 0, heartbeat: 0, tokens: 0, joins: 0, last: 0 }
  let key,
    token,
    ack = false
  const check = (valid, msg) => {
    if (!valid) errors.push(msg)
  }
  return {
    audit,
    join(topic, body) {
      const jwt = body.access_token
      check(body.config?.private === true, 'Public channel')
      const claims = JSON.parse(Buffer.from(jwt?.split('.')[1] || 'e30', 'base64url').toString())
      check(
        claims.sub === uid && claims.role === 'authenticated' && claims.exp * 1000 > Date.now(),
        'Join without session JWT',
      )
      if (topic !== realm) return
      key = body.config.presence.key
      token = jwt
      audit.joins++
      ack = false
      check(
        !!key && body.config.broadcast.self === false && body.config.presence.enabled,
        'Realm presence config',
      )
    },
    ack(topic) {
      if (topic === realm) ack = true
    },
    refresh(body) {
      if (body.access_token && body.access_token !== token) {
        audit.tokens++
        token = body.access_token
      }
    },
    track(topic, m) {
      check(ack && topic === realm, 'Premature track')
      check(key === m.characterId && m.userId === uid, 'Wrong presence key')
      check(
        [
          'characterId',
          'userId',
          'nickname',
          'classId',
          'level',
          'x',
          'y',
          'z',
          'yaw',
          'instanceId',
          'zone',
          'weaponTemplateId',
          'weaponEnhancement',
          'activeMountId',
          'hp',
          'maxHp',
          'updatedAt',
        ].every((k) => k in m),
        'Incomplete presence',
      )
      check(audit.tracks < audit.joins, 'Repeated track')
      audit.tracks++
      audit.last = Date.now()
    },
    broadcast(event) {
      if (event === 'peer_hello') audit.hello++
      if (event === 'peer_state') audit.states++
      if (event === 'heartbeat') audit.heartbeat++
    },
  }
}
export async function rendezvous(a, b) {
  const pair = [a, b]
  if (!a) {
    await waitCount(b.page, 1)
    assert.equal(b.audit.tracks, 1)
    assert.deepEqual(b.errors, [])
    console.log('Authenticated guest, SUBSCRIBED and tracked once, online 1')
    return
  }
  const [left, right] = await Promise.all(pair.map((c) => observed(c.page)))
  const elapsed = Date.now() - b.audit.last
  assert.ok(elapsed <= 2000, 'Rendezvous: ' + elapsed + 'ms')
  console.log('Both clients online 2, peer anchors visible in', elapsed, 'ms')
  for (const [view, remote] of [
    [left, right],
    [right, left],
  ]) {
    const [sx, sy, x, z, , y, visible, id] = view.point
    assert.ok([sx, sy, x, y, z].every(Number.isFinite) && y > 0 && visible)
    assert.equal(id, 'player:' + remote.id)
    assert.equal(view.nickname, remote.name)
    assert.equal(view.instance, '')
    assert.ok(Math.hypot(remote.x - x, remote.z - z, remote.y - y) < 0.05)
    assert.ok(Math.hypot(remote.x - view.x, remote.z - view.z, remote.y - view.y) < 0.05)
  }
  for (const c of pair) {
    const { page, width } = c
    await page.bringToFront()
    const {
      point: [x, y],
    } = await observed(page)
    if (width === 844) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    await page.waitForSelector('#social [data-social="2"]')
    await page.keyboard.press('Escape')
  }
  // Separate after checking exact co-location so both faces can be reviewed.
  for (const c of pair)
    await c.page.evaluate(
      (side) => {
        const hero = window.fixtureHero()
        hero.x = side * 1.65
        hero.yaw = (-side * Math.PI) / 2
        window.fixtureCamera.yaw = 0
        window.fixtureCamera.pitch = 0.12
      },
      c === a ? -1 : 1,
    )
  for (const c of pair) {
    await c.page.waitForFunction(() =>
      window
        .fixtureWorld()
        .heroes.some((h) => h.id !== window.fixtureHero().id && Math.abs(h.x - window.fixtureHero().x) > 3),
    )
    await c.page.waitForTimeout(420)
    await c.page.screenshot({ path: 'playtest/rendezvous-' + c.width + '.png' })
    await c.page.click('#menuKey')
    await c.page.click('#settingsKey')
    await c.page.waitForSelector('#connection')
    const details = await c.page.innerText('#connection')
    for (const token of [
      'Supabase Online',
      'SUBSCRIBED',
      'Yes',
      'overworld',
      'windreach:realm:main',
      c === a ? right.name : left.name,
    ])
      assert.ok(details.includes(token), details)
    assert.equal(await c.page.innerText('#onlineCount'), '2')
    await c.page.screenshot({ path: 'playtest/diagnostics-' + c.width + '.png' })
    await c.page.click('#close')
  }
  await b.page.evaluate(() => window.fixtureRefresh())
  await b.page.waitForTimeout(220)
  assert.ok(b.audit.tokens > 0)
  assert.equal(b.audit.tracks, 1)
  b.disconnect()
  await waitCount(b.page, '…')
  await waitCount(a.page, 1)
  // Delay the roster during rejoin. Neither side may depend on Presence sync
  // to spawn its peer or to restore the count.
  b.delayRoster(true)
  await Promise.all(pair.map((c) => observed(c.page, 10000)))
  assert.equal(b.audit.tracks, 2)
  const recovery = Date.now() - b.audit.last
  assert.ok(recovery <= 2000, 'Broadcast recovery: ' + recovery + 'ms')
  console.log('Broadcast-only recovery before roster sync in', recovery, 'ms')
  b.delayRoster(false)
  await a.page.click('#menuKey')
  await a.page.click('#settingsKey')
  await a.page.click('#reconnectRealm')
  await Promise.all(pair.map((c) => observed(c.page, 10000)))
  await a.page.click('#close')
  await b.page.waitForTimeout(2300)
  for (const c of pair) {
    assert.equal(c.audit.tracks, 2)
    assert.equal(c.audit.hello, 2)
    assert.ok(c.audit.heartbeat > 0)
    assert.ok(c.audit.states > 0)
    assert.deepEqual(c.errors, [])
    console.log('Restored without reload', c.width, c.audit)
  }
}
