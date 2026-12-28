// Isolated protocol fixture. Real production client, SDK, SQL migrations and realm transaction.
// Supabase Auth/Realtime gateway responses are simulated on loopback, not a hosted smoke test.
import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { database, alice, bob } from './postgres.ts'
import { advance } from '../server/online.ts'
import { mkdtempSync, rmSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const outDir = mkdtempSync(join(tmpdir(), 'wind-online-'))
mkdirSync('playtest', { recursive: true })
const base = 'http://127.0.0.1:4373'
Object.assign(process.env, {
  VITE_BACKEND_MODE: 'supabase',
  VITE_SUPABASE_URL: base,
  VITE_SUPABASE_ANON_KEY: 'public-test-only',
})
await build({ build: { outDir, emptyOutDir: true } })
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4373, strictPort: true },
})
const browser = await chromium.launch({ channel: 'chrome' })
const db = await database()
let desktop
const active = new Map()
const sockets = new Map()
function push(channel, event, payload) {
  for (const [ws, topics] of sockets) {
    const ref = topics.get('realtime:' + channel)
    if (ref) ws.send(JSON.stringify([ref, null, 'realtime:' + channel, event, payload]))
  }
}
const sync = () => push('windreach:realm:main', 'presence_state', Object.fromEntries(active))

try {
  const manifest = await (await fetch(base + '/loading-manifest.json')).json()
  const paths = readdirSync(join(outDir, 'assets')).map((name) => '/assets/' + name)
  assert.deepEqual(Object.keys(manifest.files).sort(), paths.sort())
  assert.equal(manifest.count, paths.length)
  for (const group of [
    'game-world',
    'game-ui',
    'three-core',
    'three-renderer',
    'supabase-sdk',
    'postprocessing',
  ])
    assert.ok(paths.some((path) => path.startsWith('/assets/' + group + '-') && path.endsWith('.js')))
  let total = 0,
    compressed = 0
  for (const path of paths) {
    const served = Buffer.from(await (await fetch(base + path)).arrayBuffer())
    assert.deepEqual(served, readFileSync(join(outDir, path)))
    assert.equal(served.length, manifest.files[path])
    compressed += gzipSync(served).length
    total += served.length
  }
  assert.equal(manifest.totalBytes, total)
  console.log('Verified production assets', { count: paths.length, total, compressed })
  for (const width of [1280, 844]) {
    const mobile = width === 844,
      uid = mobile ? bob : alice,
      name = mobile ? 'Lunaris' : 'Kaelen'
    await db.query('update auth.users set is_anonymous=true where id=$1', [uid])
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 390 : 720 },
      isMobile: mobile,
      hasTouch: mobile,
    })
    page.setDefaultTimeout(15000)
    const errors = [],
      updates = [],
      visits = [],
      channels = new Set()
    let guest = true,
      frames = 0,
      packets = 0
    const user = () => ({
      id: uid,
      role: 'authenticated',
      aud: 'authenticated',
      is_anonymous: guest,
      email: guest ? '' : 'rider@example.test',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    })
    const session = () => ({
      user: user(),
      access_token:
        'e30.' +
        Buffer.from(
          JSON.stringify({ ...user(), sub: uid, exp: Math.floor(Date.now() / 1000) + 3600 }),
        ).toString('base64url') +
        '.dGVzdA',
      refresh_token: 'fixture',
      expires_in: 3600,
      token_type: 'bearer',
    })
    await page.routeWebSocket('**/realtime/v1/websocket**', (ws) => {
      const topics = new Map()
      sockets.set(ws, topics)
      let key
      ws.onClose(() => {
        sockets.delete(ws)
        if (key) {
          active.delete(key)
          sync()
        }
      })
      ws.onMessage((data) => {
        if (typeof data !== 'string') {
          packets++
          // Realtime v2 user broadcast push header, followed by UTF-8 JSON.
          let pos = 7
          const fields = Array.from(data.subarray(1, 6), (n) => data.subarray(pos, (pos += n)).toString())
          const [joinRef, ref, topic, event] = fields
          const payload = JSON.parse(data.subarray(pos).toString())
          for (const [other, channels] of sockets) {
            const join = channels.get(topic)
            if (other !== ws && join)
              other.send(
                JSON.stringify([join, null, topic, 'broadcast', { type: 'broadcast', event, payload }]),
              )
          }
          ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]))
          return
        }
        const [joinRef, ref, topic, event, body] = JSON.parse(data)
        if (event === 'phx_join') {
          channels.add(topic)
          topics.set(topic, joinRef)
        }
        if (event === 'presence' && body.event === 'track') {
          key = body.payload.charId
          active.set(key, { metas: [{ ...body.payload, phx_ref: key }] })
          sync()
        }
        ws.send(
          JSON.stringify([
            joinRef,
            ref,
            topic,
            'phx_reply',
            { status: 'ok', response: { postgres_changes: [] } },
          ]),
        )
        if (event === 'phx_join') ws.send(JSON.stringify([joinRef, null, topic, 'presence_state', {}]))
      })
    })
    await page.route(/\/(auth|rest|functions)\/v1\//, async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        path = url.pathname,
        body = request.postDataJSON() || {}
      const send = (json) => route.fulfill({ json })
      try {
        visits.push(path)
        if (path.startsWith('/auth')) {
          if (path.endsWith('/user')) {
            updates.push(Object.keys(body))
            return await send(user())
          }
          if (body.email && path.endsWith('/signup')) return await send(user())
          if (body.email) guest = false
          return await send(session())
        }
        if (path.startsWith('/functions')) {
          const result = await db.transaction((tx) =>
            advance(async (s, p) => (await tx.query(s, p)).rows, uid, body),
          )
          for (const e of (await db.query('delete from events returning *')).rows)
            push(e.topic, 'broadcast', { event: e.event, payload: e.payload, type: 'broadcast' })
          frames++
          return await send(result)
        }
        const rows = await db.transaction(async (tx) => {
          await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [uid])
          await tx.exec('set local role authenticated')
          if (path.endsWith('characters'))
            return (await tx.query('select * from public.characters order by created_at')).rows
          const fn = path.split('/').pop()
          assert.ok(['rpc_check_nickname', 'rpc_resume', 'rpc_create_character'].includes(fn))
          const args = Object.values(body)
          return (
            await tx.query(
              'select public.' + fn + '(' + args.map((_, i) => '$' + (i + 1)).join(',') + ') as value',
              args,
            )
          ).rows[0].value
        })
        await send(rows)
      } catch (e) {
        console.log('fixture', path, e.message)
        errors.push(e.message)
        await route.fulfill({ status: 500, json: {} }).catch(() => {})
      }
    })
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(e.stack))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    await page.addInitScript(() => {
      window.gpu = {}
      const gl = WebGL2RenderingContext.prototype
      for (const name of ['Buffer', 'Program', 'Texture']) {
        window.gpu[name] = 0
        for (const [op, v] of [
          ['create', 1],
          ['delete', -1],
        ]) {
          const f = gl[op + name]
          gl[op + name] = function (...args) {
            window.gpu[name] += v
            return f.apply(this, args)
          }
        }
      }
      window.framesSeen = []
      let last
      requestAnimationFrame(function count(t) {
        if (last) window.framesSeen.push(t - last)
        last = t
        requestAnimationFrame(count)
      })
    })
    const snap = async (topic) => {
      if (topic !== 'load') await page.waitForTimeout(410)
      await page.screenshot({ path: 'playtest/cloud-' + topic + '-' + width + '.png' })
    }
    const click = (s) => page.locator(s).first().click()
    try {
      await page.goto(base)
      await page.waitForSelector('#bootSize')
      assert.ok((await page.locator('#bootSize').innerText()).replaceAll(',', '').includes(String(total)))
      await snap('load')
      await page.waitForSelector('#boot', { state: 'detached' })
      await snap('gate')
      await click('#accountGate .authTabs button:last-child')
      await click('#signIn')
      assert.match(await page.locator('output').first().innerText(), /valid email/)
      await page.fill('#accountGate [name=email]', 'rider@example.test')
      await page.fill('#accountGate [name=password]', 'short')
      await click('#signIn')
      assert.match(await page.locator('output').first().innerText(), /8 characters/)
      await click('[data-eye]')
      assert.equal(await page.locator('[name=password]').getAttribute('type'), 'text')
      await page.fill('#accountGate [name=password]', 'fixture-password')
      await click('#signIn')
      await page.getByText('Check your email', { exact: false }).waitFor()
      await click('#guestPlay')
      await page.fill('#nickname', name)
      await click('[data-role="' + (mobile ? 'Mage' : 'Archer') + '"]')
      await click('#begin')
      await page.waitForFunction((n) => document.getElementById('name')?.textContent.includes(n), name)
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
      await page.keyboard.down('w')
      await page.waitForTimeout(900)
      await page.keyboard.up('w')
      await snap('realm')
      await page.keyboard.press('Escape')
      await page.waitForFunction(() =>
        document.querySelector('#networkPill')?.textContent.includes('Online'),
      )
      await snap('settings')
      await page.fill('.bindCard [name=email]', 'rider@example.test')
      await click('.bindCard button:not([type])')
      await click('[data-confirmed]')
      await page.getByText('Email still pending', { exact: false }).waitFor()
      assert.equal(await page.isVisible('.bindCard [name=password]'), false)
      guest = false
      await db.query('update auth.users set is_anonymous=false where id=$1', [uid])
      await click('[data-confirmed]')
      await page.waitForSelector('.bindCard [name=password]:enabled', { state: 'visible' })
      await page.fill('.bindCard [name=password]', 'fixture-password')
      await click('.bindCard button:not([type])')
      await page.getByText('Email account protected.', { exact: false }).waitFor()
      assert.ok(updates.some((v) => v.includes('email')) && updates.some((v) => v.includes('password')))
      // Simulate another device adding a character to this account before the roster reload.
      const second = name + 'Alt'
      await db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [uid])
        await tx.exec('set local role authenticated')
        await tx.query("select public.rpc_create_character($1,'assassin')", [second])
      })
      await click('#characters')
      await page.waitForSelector('.heroList button')
      assert.equal(await page.locator('.heroList button').count(), 2)
      assert.ok((await page.locator('.heroList').textContent()).includes(second))
      await snap('roster')
      await click('#leaveAccount')
      await page.fill('#accountGate [name=email]', 'rider@example.test')
      await page.fill('#accountGate [name=password]', 'fixture-password')
      await click('#signIn')
      await click('.heroList button')
      await page.waitForFunction((n) => document.getElementById('name')?.textContent.includes(n), name)
      await page.waitForTimeout(1600)
      await page.evaluate(() => (window.framesSeen.length = 0))
      const before = visits.filter((p) => p.endsWith('/realm')).length,
        sent = packets
      await page.keyboard.down('w')
      await page.keyboard.press('r')
      await page.waitForTimeout(4000)
      await page.keyboard.up('w')
      await page.keyboard.press('z')
      await page.waitForSelector('#assist.running')
      await page.waitForTimeout(6000)
      const calls = visits.filter((p) => p.endsWith('/realm')).length - before
      const activeFPS = await page.evaluate(() =>
        Math.round((1000 * window.framesSeen.length) / window.framesSeen.reduce((a, b) => a + b, 0)),
      )
      console.log('10s active movement/combat', { width, calls, broadcasts: packets - sent, activeFPS })
      assert.ok(calls <= 2 && packets - sent >= 36)
      await page.waitForTimeout(900)
      await page.evaluate(() => (window.framesSeen.length = 0))
      const counters = []
      for (let i = 0; i < 3; i++) {
        await page.waitForTimeout(1200)
        counters.push(await page.evaluate(() => ({ ...window.gpu })))
      }
      const perf = await page.evaluate(() => ({
        fps: Math.round((1000 * window.framesSeen.length) / window.framesSeen.reduce((a, b) => a + b, 0)),
        samples: window.framesSeen.length,
      }))
      console.log({ width, perf, total, frames, packets, channels: [...channels], counters, errors })
      assert.ok(channels.has('realtime:windreach:realm:main') && frames >= 2 && packets > 2)
      assert.ok(visits.includes('/auth/v1/token'))
      assert.deepEqual(counters[1], counters[2])
      if (await page.isVisible('#assist.running')) await page.keyboard.press('z')
      await page.waitForTimeout(11000)
      const sustained = visits.filter((p) => p.endsWith('/realm')).length - before
      console.log('25s checkpoint window', { width, sustained })
      assert.ok(sustained >= 1 && sustained <= 2)
      assert.deepEqual(errors, [])
    } catch (e) {
      console.log(
        errors,
        visits.slice(-8),
        await page
          .locator('body')
          .innerText()
          .then((s) => s.slice(0, 330)),
      )
      await snap('error')
      throw e
    }
    if (!mobile) desktop = page
    else {
      const open = async (tab) => {
        await tab.locator('#menuKey').click()
        await tab.locator('#expeditionKey').click()
      }
      await page.keyboard.press('Enter')
      await page.fill('#entry', '/w Kaelen Rift ready')
      await page.keyboard.press('Enter')
      await desktop.bringToFront()
      await desktop.locator('#messages').getByText('Rift ready', { exact: false }).waitFor()
      await desktop.bringToFront()
      await open(desktop)
      await desktop.locator('#finder [data-expedition=summon]').click()
      await page.bringToFront()
      await page.locator('#realmCall [data-expedition=raid]').click()
      for (const tab of [page, desktop]) {
        await tab.bringToFront()
        await tab.waitForFunction(
          () =>
            ['Lunaris', 'Kaelen'].every((n) => document.querySelector('#scores')?.innerText.includes(n)) ||
            document.querySelector('#encounterBar')?.innerText.includes('Ignis'),
        )
      }
      await page.waitForTimeout(1500)
      const rooms = (await db.query('select active_room from characters where active_room is not null'))
        .rows
      assert.equal(rooms.length, 2)
      assert.ok(rooms[0].active_room?.startsWith('rift') && rooms[0].active_room === rooms[1].active_room)
      assert.ok(channels.has('realtime:windreach:raid:ignis'))
      await snap('shared-raid')
      console.log('Two Chrome clients shared whisper and raid', rooms[0].active_room)
      assert.deepEqual(errors, [])
      await page.close()
      await desktop.close()
    }
  }
} finally {
  await browser.close()
  await server.close()
  await db.close()
  rmSync(outDir, { recursive: true, force: true })
}
