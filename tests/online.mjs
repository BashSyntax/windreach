// Isolated protocol fixture. Real production client, SDK, SQL migrations and realm transaction.
// Supabase Auth/Realtime gateway responses are simulated on loopback, not a hosted smoke test.
import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { database, alice, bob } from './postgres.ts'
import { mail } from '../server/whispers.ts'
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
  VITE_PLAYTEST: 'true',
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
      name = mobile ? 'guest7' : 'Kaelen'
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
    let liveSocket
    await page.routeWebSocket('**/realtime/v1/websocket**', (ws) => {
      liveSocket = ws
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
            (body.mail ? mail : advance)(async (s, p) => (await tx.query(s, p)).rows, uid, body),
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
      await click('#quest')
      await page.waitForSelector('#elder:not([hidden])')
      await click('#elder [data-route]')
      await page.waitForSelector('.stepOne')
      await snap('active')
      await click('[data-train="0"]:enabled')
      await page.waitForSelector('.stepTwo')
      await click('#close')
      await click('#quest')
      await page.waitForSelector('[data-train="5"]:enabled')
      await snap('passive')
      await click('[data-train="5"]')
      await page.waitForFunction(() => document.querySelector('#qname')?.textContent.includes('Verdant'))
      await click('#close')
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
      await db.query('update characters set gold=230,save_version=save_version+1 where nickname=$1', [name])
      await db.query(
        "insert into character_items(character_id,serial_no,template_id,slot,item_level,rarity) select id,20,'helm',2,2,'Common' from characters where nickname=$1",
        [name],
      )
      await db.query(
        "insert into character_items(character_id,serial_no,template_id,slot,item_level,rarity,enhancement,is_locked) select id,n,'blade',0,1,'Rare',6,n=22 from characters cross join generate_series(21,22)n where nickname=$1",
        [name],
      )
      await page.fill('#accountGate [name=email]', 'rider@example.test')
      await page.fill('#accountGate [name=password]', 'fixture-password')
      await click('#signIn')
      await click('.heroList button')
      await page.waitForFunction((n) => document.getElementById('name')?.textContent.includes(n), name)
      if (!process.argv.includes('--quick')) {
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
        assert.equal(calls, 0)
        assert.ok(packets - sent >= 36)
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
      }
      if (mobile) {
        await page.keyboard.press('Enter')
        await page.fill('#entry', '/unstuck')
        await page.keyboard.press('Enter')
        await page.waitForTimeout(750)
        await click('#quest')
        // The fixture already owns +6 gear, so Forge receives retroactive credit.
        await page.waitForFunction(
          () => /First Bridle|Saddle Up/.test(document.querySelector('#qname')?.textContent),
          null,
          { timeout: 105000 },
        )
        await page.waitForFunction(() => document.querySelector('#stopRoute').hidden)
        await db.query(
          'delete from character_mounts where character_id=(select id from characters where nickname=$1)',
          [name],
        )
        console.log('Single click Meadow Hunt complete')
        // Resume at the return-to-stables checkpoint, just before getting the first pony.
        await db.query(
          `update characters set save_version=save_version+1,level=5,currencies=currencies||'{"potions":4}',progress=progress||'{"bridle":1,"straps":3}' where nickname=$1`,
          [name],
        )
        await db.query(
          "update character_quests set quest_id=4 where character_id=(select id from characters where nickname=$1) and status='active'",
          [name],
        )
        await page.keyboard.press('Enter')
        await page.fill('#entry', '/unstuck')
        await page.keyboard.press('Enter')
        const quest = async (text) =>
          page.waitForFunction((t) => document.querySelector('#qname')?.textContent.includes(t), text)
        await quest('First Bridle')
        await page.waitForFunction(() =>
          document.querySelector('#task')?.textContent.includes('Return to the Stable Master'),
        )
        await click('#quest')
        await quest('Saddle Up')
        await click('#close')
        await click('#quest')
        await snap('pony')
        await quest('Wings Over')
        await page.waitForTimeout(300)
        await click('#quest')
        await page.waitForSelector('#loanBadge:not([hidden])')
        await click('#close')
        await click('#quest')
        await page.waitForTimeout(3600)
        await snap('fly')
        await quest('War Preparations')
        assert.ok(await page.isHidden('#loanBadge'))
        await page.keyboard.press('Enter')
        await page.fill('#entry', '/unstuck')
        await page.keyboard.press('Enter')
        console.log('Pony, trail and flight verified')
      }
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
      for (const tab of [desktop, page]) {
        await tab.bringToFront()
        await tab.keyboard.press('Enter')
        await tab.fill('#entry', '/unstuck')
        await tab.keyboard.press('Enter')
      }
      await page.waitForTimeout(1900)
      for (const tab of [desktop, page]) {
        await tab.bringToFront()
        await tab.waitForFunction(
          () =>
            JSON.parse(document.querySelector('canvas[data-peers]')?.dataset.peers || '[]').length === 1,
        )
        await tab.waitForTimeout(550)
        const [[x, y]] = await tab.evaluate(() =>
          JSON.parse(document.querySelector('canvas[data-peers]').dataset.peers),
        )
        console.log('Remote avatar', x, y)
        await tab.screenshot({ path: 'playtest/peer-' + tab.viewportSize().width + '.png' })
        if (tab === page) await tab.touchscreen.tap(x, y)
        else await tab.mouse.click(x, y)
        await tab.waitForSelector('[data-social="0"]')
        if (tab === page) await click('[data-social="0"]')
        else await tab.keyboard.press('Escape')
      }
      await desktop.bringToFront()
      await desktop.locator('#incoming [data-op=accept]').click()
      await page.bringToFront()
      for (const method of ['tap', 'form', 'android', 'keycode', 'composition']) {
        await click('#talk')
        await page.fill('#entry', 'Hello ' + method)
        if (method === 'tap') await page.locator('#chatSend').tap()
        else
          await page.locator('#entry').evaluate((el, m) => {
            if (m === 'composition') {
              el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
              el.form.requestSubmit()
              if (!el.value) throw Error('IME draft lost')
              el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
            } else if (m === 'form') el.form.requestSubmit()
            else if (m === 'android')
              el.dispatchEvent(
                new InputEvent('beforeinput', {
                  bubbles: true,
                  cancelable: true,
                  inputType: 'insertLineBreak',
                }),
              )
            else
              el.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Unidentified', keyCode: 13, bubbles: true }),
              )
          }, method)
        await desktop
          .locator('#messages')
          .getByText('Hello ' + method, { exact: false })
          .waitFor()
        await page.waitForTimeout(650)
      }
      assert.equal((await db.query("select * from social_relations where status='friends'")).rows.length, 1)
      const track = () =>
        desktop.evaluate(() =>
          JSON.parse(document.querySelector('canvas[data-peers]').dataset.peers)[0]?.slice(2),
        )
      const origin = await track()
      await page.keyboard.down('w')
      await page.waitForTimeout(750)
      await page.keyboard.up('w')
      await page.waitForTimeout(450)
      const moved = await track()
      assert.ok(
        Math.hypot(moved[0] - origin[0], moved[1] - origin[1]) > 1,
        'mobile movement visible on desktop',
      )
      await page.keyboard.press('o')
      await click('#network [data-name=Online]')
      await snap('directory')
      await click('#network [data-name=Friends]')
      await page.locator('#network article .liveDot').waitFor()
      await snap('friends')
      await click('#network [data-op=chat]')
      assert.equal(await page.innerText('#recipient'), 'To: Kaelen ×')
      await page.fill('#entry', 'Private hello')
      await page.locator('#chatSend').tap()
      await desktop.bringToFront()
      await desktop.locator('#talk sup').waitFor()
      await desktop.locator('#messages [data-channel=Whisper] b').last().click()
      await desktop.fill('#entry', '/r Ready to barter')
      await desktop.keyboard.press('Enter')
      await page.bringToFront()
      await page.locator('#talk sup').waitFor()
      await click('#talk')
      await page.locator('#messages').getByText('Ready to barter', { exact: false }).waitFor()
      await snap('whispers')
      await desktop
        .locator('#messages')
        .getByText('[To guest7]: Ready to barter', { exact: false })
        .waitFor()
      await desktop.bringToFront()
      await desktop.keyboard.press('Enter')
      const priorSocket = liveSocket
      await priorSocket.close({ code: 1012, reason: 'Fixture reconnect' })
      await desktop.fill('#entry', '/w GUEST7 Case check')
      await desktop.keyboard.press('Enter')
      await page.locator('#messages').getByText('Case check', { exact: false }).waitFor()
      assert.notEqual(priorSocket, liveSocket)
      assert.equal(await page.locator('#messages p').filter({ hasText: 'Case check' }).count(), 1)
      await desktop.locator('#messages').getByText('[To guest7]: Case check', { exact: false }).waitFor()
      await desktop.keyboard.press('Enter')
      await desktop.fill('#entry', '/w KaelenAlt offline check')
      await desktop.keyboard.press('Enter')
      await desktop.locator('#messages').getByText('currently offline', { exact: false }).waitFor()
      assert.doesNotMatch(
        await desktop.innerText('#messages'),
        /Could not send|Rider unavailable|\[To KaelenAlt\]/,
      )
      await page.bringToFront()
      await click('#chat [data-lane=All]')
      await page.locator('#messages').getByText('Case check', { exact: false }).waitFor()
      await page.keyboard.press('Escape')
      await page.keyboard.press('b')
      await click('[data-piece="21"]')
      await click('[data-wear]')
      const remoteWeapon = async (plus) =>
        desktop.waitForFunction(
          (n) => JSON.parse(document.querySelector('canvas[data-peers]').dataset.peers)[0]?.[4] === n,
          plus,
        )
      await remoteWeapon(6)
      await desktop.screenshot({ path: 'playtest/cloud-equipped.png' })
      await click('[data-remove]')
      await remoteWeapon(-1)
      await click('#close')
      await page.keyboard.press('o')
      await click('#network [data-name=Online]')
      await click('#network [data-op=invite]')
      await desktop.bringToFront()
      await desktop.locator('#incoming [data-op=accept]').click()
      await page.bringToFront()
      await page.locator('#party').getByText('Kaelen', { exact: false }).waitFor()
      await desktop.locator('#party').getByText('guest7', { exact: false }).waitFor()
      await click('#network [data-op=close]')
      await click('#talk')
      await click('#chat [data-lane=Party]')
      await page.fill('#entry', 'Only our party')
      await page.locator('#chatSend').tap()
      await desktop.bringToFront()
      await desktop.locator('#chat [data-lane=Party]').click()
      await desktop
        .locator('#messages [data-channel=Party]')
        .filter({ hasText: 'Only our party' })
        .waitFor()
      await desktop.locator('#chat [data-lane=All]').click()
      await desktop.keyboard.press('Escape')
      await page.bringToFront()
      await page.keyboard.press('o')
      const wallets = async () =>
        (
          await db.query(
            "select gold::int from characters where nickname in ('guest7','Kaelen') order by lower(nickname) desc",
          )
        ).rows.map((r) => r.gold)
      const [kaelen, lunaris] = await wallets()
      await click('#network [data-op=trade]')
      const step = async (tab, name) => {
        await tab.bringToFront()
        await tab.locator('#trade [data-step]').filter({ hasText: name }).click()
      }
      await step(desktop, 'Accept')
      await page.bringToFront()
      await page.fill('#trade input[type=number]', '7')
      assert.ok(await page.isDisabled('#trade input[value="22"]'))
      await page.check('#trade input[value="20"]')
      await click('#trade form button')
      await desktop.locator('#trade article').getByText('7 gold', { exact: false }).waitFor()
      await step(page, 'Lock Offer')
      await step(desktop, 'Lock Offer')
      await step(desktop, 'Confirm Trade')
      await page.bringToFront()
      await page.fill('#trade input[type=number]', '9')
      for (const tab of [page, desktop])
        await tab.waitForFunction(
          () =>
            document.querySelectorAll('#trade em').length === 2 &&
            [...document.querySelectorAll('#trade em')].every((e) => e.textContent === 'Editing'),
        )
      await click('#trade form button')
      await desktop.locator('#trade article').getByText('9 gold', { exact: false }).waitFor()
      await page.locator('#trade article .tile').first().tap()
      await page.locator('#trade .details').getByText('Haven Helm').waitFor()
      await snap('trade')
      for (const tab of [page, desktop])
        assert.ok(await tab.locator('#trade').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
      await desktop.screenshot({ path: 'playtest/cloud-trade-1280.png' })
      await step(page, 'Lock Offer')
      await step(desktop, 'Lock Offer')
      await step(page, 'Confirm Trade')
      await step(desktop, 'Confirm Trade')
      for (const tab of [desktop, page]) await tab.locator('#trade').waitFor({ state: 'hidden' })
      assert.equal(
        (await db.query("select * from economy_audit_log where event='player_trade'")).rows.length,
        2,
      )
      assert.equal(
        (
          await db.query(
            "select count(*)::int n from character_items i join characters c on c.id=i.character_id where c.nickname='Kaelen' and i.slot=2",
          )
        ).rows[0].n,
        2,
      )
      assert.deepEqual(await wallets(), [kaelen + 9, lunaris - 9])
      console.log('Friend and party accepted, chat delivered, trade verified')
      await page.bringToFront()
      await page.keyboard.press('Enter')
      await page.fill('#entry', '/w Kaelen Rift ready')
      await page.keyboard.press('Enter')
      await desktop.bringToFront()
      await desktop.locator('#messages').getByText('Rift ready', { exact: false }).waitFor()
      await page.bringToFront()
      await page.keyboard.press('j')
      await click('[data-route=shop]')
      await click('#openMerchant')
      assert.ok(await page.isDisabled('#merchant [data-product="22"]'))
      await click('#merchant [data-product="-1"]')
      await page.locator('#merchant input').press('ArrowRight')
      await click('#merchant [data-product="21"]')
      await click('#merchant [data-submit]')
      await page.locator('#merchant').getByText('Sell valuable items').waitFor()
      await snap('merchant')
      assert.ok(await page.locator('#merchant').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.screenshot({ path: 'playtest/cloud-merchant-1280.png' })
      await page.setViewportSize({ width: 844, height: 390 })
      await click('#merchant [data-submit]')
      await page.waitForTimeout(700)
      assert.equal((await wallets())[1], lunaris - 9 + 38)
      await desktop.bringToFront()
      await open(desktop)
      await desktop.locator('#finder [data-expedition=summon]').click()
      await page.bringToFront()
      await page.locator('#realmCall [data-expedition=raid]').click()
      for (const tab of [page, desktop]) {
        await tab.bringToFront()
        await tab.waitForFunction(
          () =>
            ['guest7', 'Kaelen'].every((n) => document.querySelector('#scores')?.innerText.includes(n)) ||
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
