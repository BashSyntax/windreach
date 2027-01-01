// Isolated protocol fixture. Real production client, SDK, SQL migrations and realm transaction.
// Supabase Auth/Realtime gateway responses are simulated on loopback, not a hosted smoke test.
import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { database, alice, bob } from './postgres.ts'
import { gateway, rendezvous } from './rendezvous.mjs'
import { verifyPurchase } from './purchases.mjs'
import { huntReceipts } from './huntCases.ts'
import { verifyCinema, seedCinema } from './cinema.mjs'
import { verifyGates } from './gates.mjs'
import { seedEquipment, verifyEquipment } from './gearUI.mjs'
import { verifyHud } from './hud.mjs'
import * as install from './install.mjs'
import { simulateTurnstile, verifyAuth } from './turnstile.mjs'
import { seedRewards, verifyRewards, verifyTracker, closeReward } from './questRewards.mjs'
import { verifyMounts } from './mountShowcase.mjs'
import { regions } from '../src/world/frontier.ts'
import { mail } from '../server/whispers.ts'
import { advance } from '../server/online.ts'
import { mkdtempSync, rmSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const outDir = mkdtempSync(join(tmpdir(), 'wind-online-'))
mkdirSync('playtest', { recursive: true })
const spireOnly = process.argv.includes('--spire')
const petsOnly = process.argv.includes('--pets')
const installOnly = process.argv.includes('--install')
const graphicsOnly = process.argv.includes('--graphics')
const waystonesOnly = process.argv.includes('--waystones')
const port = spireOnly
  ? 4387
  : petsOnly
    ? 4386
    : installOnly
      ? 4383
      : graphicsOnly
        ? 4382
        : waystonesOnly
          ? 4381
          : 4373
const base = 'http://127.0.0.1:' + port
const authOnly = process.argv.includes('--auth')
const missing = authOnly && process.argv.includes('--no-site-key')
const blocked = authOnly && process.argv.includes('--blocked')
Object.assign(process.env, {
  VITE_TURNSTILE_SITE_KEY: missing ? '' : 'fixture-site-key',
  VITE_PLAYTEST: 'true',
  VITE_BACKEND_MODE: 'supabase',
  VITE_SUPABASE_URL: base,
  VITE_SUPABASE_ANON_KEY: 'public-test-only',
})
await build({ build: { outDir, emptyOutDir: true } })
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port, strictPort: true },
})
// Low battery can cap even a blank tab at 30 Hz. For a full-rate HUD benchmark,
// opt out in a disposable Chrome profile only. Keep normal launches unchanged.
const benchmark =
  (spireOnly ||
    petsOnly ||
    graphicsOnly ||
    process.argv.includes('--hud') ||
    process.argv.includes('--social')) &&
  process.argv.includes('--no-energy-saver')
const chromeDir = benchmark && mkdtempSync(join(tmpdir(), 'wind-hud-profile-'))
if (chromeDir) {
  const prefs = JSON.stringify({ performance_tuning: { battery_saver_mode: { state: 0 } } })
  mkdirSync(join(chromeDir, 'Default'))
  writeFileSync(join(chromeDir, 'Local State'), prefs)
  writeFileSync(join(chromeDir, 'Default', 'Preferences'), prefs)
}
const browser = chromeDir
  ? (await chromium.launchPersistentContext(chromeDir, { channel: 'chrome' })).browser()
  : await chromium.launch({ channel: 'chrome' })
const db = await database()
let desktop, firstClient
const active = new Map()
const sockets = new Map()
let delayRoster = false
function push(channel, event, payload) {
  for (const [ws, topics] of sockets) {
    const ref = topics.get('realtime:' + channel)
    if (ref) ws.send(JSON.stringify([ref, null, 'realtime:' + channel, event, payload]))
  }
}
const sync = () => {
  if (!delayRoster) push('windreach:realm:main', 'presence_state', Object.fromEntries(active))
}

try {
  const robots = await fetch(base + '/robots.txt')
  assert.match(robots.headers.get('content-type'), /^text\/plain/)
  assert.equal(await robots.text(), readFileSync('public/robots.txt', 'utf8'))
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
  const socialOnly = process.argv.includes('--social')
  const presenceOnly = process.argv.includes('--presence')
  const hudPerformance = []
  const shopOnly = process.argv.includes('--shop')
  const receiptsOnly = process.argv.includes('--receipts')
  const cinemaOnly = process.argv.includes('--cinema')
  const equipmentOnly = process.argv.includes('--equipment')
  const hudOnly =
    spireOnly ||
    (petsOnly && !presenceOnly) ||
    installOnly ||
    graphicsOnly ||
    process.argv.includes('--hud')
  const geared = hudOnly && process.argv.includes('--geared')
  const gatesOnly = process.argv.includes('--gates')
  const rewardsOnly = process.argv.includes('--rewards')
  const trackerOnly = process.argv.includes('--tracker')
  const mountsOnly = process.argv.includes('--mounts')
  const hunt = process.argv.includes('--hunt')
  const mastery = process.argv.includes('--mastery')
  const continuity = process.argv.includes('--continuity')
  const dock = process.argv.includes('--dock'),
    ridge = continuity || dock || process.argv.includes('--ridge')
  const widths = geared
    ? [1280, 844]
    : cinemaOnly
      ? [1280, 740, 844, 915, 390]
      : waystonesOnly || equipmentOnly || hudOnly || gatesOnly
        ? [740, 844, 915, 390, 1280]
        : mountsOnly
          ? [390, 844, 1280]
          : receiptsOnly || shopOnly || continuity || mastery
            ? [1280]
            : ridge || rewardsOnly
              ? [1280, 844, 390]
              : [1280, 844]
  const authWidths = missing || blocked ? [390] : [1280, 844, 568, 390, 360, 320]
  for (const width of authOnly ? authWidths : widths) {
    if (
      (spireOnly || petsOnly || installOnly || graphicsOnly) &&
      process.env.WIDTHS &&
      !process.env.WIDTHS.split(',').includes(String(width))
    )
      continue
    const mobile = width !== 1280,
      area = ridge ? regions[widths.indexOf(width)] : undefined,
      uid = mobile && width !== 844 ? crypto.randomUUID() : mobile ? bob : alice,
      name =
        waystonesOnly || equipmentOnly || hudOnly || gatesOnly || cinemaOnly
          ? 'Rider' + width
          : width === 390
            ? 'Selene'
            : mobile
              ? 'guest7'
              : 'Kaelen'
    if (mobile && width !== 844) await db.query('insert into auth.users values($1,true)', [uid])
    await db.query('update auth.users set is_anonymous=true where id=$1', [uid])
    const viewport = {
      width,
      height: { 320: 568, 360: 640, 390: 844, 568: 320, 740: 360, 844: 390, 915: 412, 1280: 720 }[width],
    }
    const page = await browser.newPage({
      viewport,
      deviceScaleFactor: graphicsOnly && mobile ? 2 : 1,
      isMobile: mobile,
      hasTouch: mobile,
    })
    page.setDefaultTimeout(15000)
    await simulateTurnstile(page, authOnly, blocked)
    const tokens = new Set()
    const errors = [],
      updates = [],
      realmPosts = [],
      visits = [],
      channels = new Set()
    let seeded = false,
      guest = true,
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
    const guard = gateway(uid, errors)
    let receipts = []
    let liveSocket,
      delayCheckpoint = false,
      deliveredLate = false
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
          guard.broadcast(event)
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
        if (event === 'access_token') guard.refresh(body)
        if (event === 'phx_leave') {
          topics.delete(topic)
          if (key && topic === 'realtime:windreach:realm:main') {
            active.delete(key)
            key = undefined
            sync()
          }
        }
        if (event === 'phx_join') {
          guard.join(topic, body)
          channels.add(topic)
          topics.set(topic, joinRef)
        }
        if (event === 'presence' && body.event === 'track') {
          guard.track(topic, body.payload)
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
        if (event === 'phx_join') {
          guard.ack(topic)
          ws.send(
            JSON.stringify([
              joinRef,
              null,
              topic,
              'presence_state',
              topic === 'realtime:windreach:realm:main' && !delayRoster ? Object.fromEntries(active) : {},
            ]),
          )
        }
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
          const password = url.searchParams.get('grant_type') === 'password'
          if (password || path.endsWith('/signup')) {
            const token = body.gotrue_meta_security?.captcha_token
            assert.match(token, /^fixture-/)
            assert.ok(!tokens.has(token), 'Reused captcha token')
            tokens.add(token)
            if (authOnly && password && tokens.size === 2)
              return await route.fulfill({ status: 400, json: { message: 'Invalid login credentials' } })
          }
          if (body.email && path.endsWith('/signup')) return await send(user())
          if (body.email) guest = false
          return await send(session())
        }
        if (path.startsWith('/functions')) {
          const checkpoint =
            hunt && !body.mail
              ? {
                  ticks: body.runs.reduce((n, [len]) => n + len, 0),
                  commands: body.commands.length,
                  ms: Date.now(),
                  rewards: [],
                }
              : null
          if (checkpoint) realmPosts.push(checkpoint)
          if (continuity && seeded && body.seq === 1) {
            await page.waitForTimeout(1400)
            assert.equal(await page.evaluate(() => window.spawnFrames.length), 0)
            assert.ok(await page.isVisible('#accountGate'))
          }
          if ((cinemaOnly || receiptsOnly) && body.seq === 1 && !seeded) {
            seeded = true
            await seedCinema(db, body.id)
            if (receiptsOnly)
              await db.query(
                "update characters set progress=jsonb_set(progress,'{journal,count}','6') where id=$1",
                [body.id],
              )
          }
          if ((rewardsOnly || trackerOnly) && body.seq === 1 && !seeded) {
            seeded = true
            await seedRewards(db, body.id, trackerOnly)
          }
          if (shopOnly && body.seq === 1 && !seeded) {
            seeded = true
            await db.query(
              `update characters set level=12,gold=150,world_pos='{"x":17,"z":-6}',currencies=currencies||'{"potions":10}' where id=$1`,
              [body.id],
            )
            await db.query('update character_quests set quest_id=3 where character_id=$1', [body.id])
          }
          if ((waystonesOnly || equipmentOnly || socialOnly) && body.seq === 1 && !seeded) {
            seeded = true
            await seedEquipment(db, body.id)
            if (waystonesOnly) {
              await db.query(
                `update characters set progress=jsonb_set(progress,'{growth,serial}','5') where id=$1`,
                [body.id],
              )
              await db.query(
                `insert into character_items(character_id,serial_no,template_id,slot,item_level,rarity,enhancement,is_equipped,stats) values($1,5,'brigandine',1,14,'Epic',3,false,'{"job":"Archer"}')`,
                [body.id],
              )
            }
            if (socialOnly)
              await db.query(`update characters set world_pos='{"x":0,"z":7}' where id=$1`, [body.id])
          }
          if (hudOnly && body.seq === 1 && !seeded) {
            seeded = true
            if (geared) {
              await seedEquipment(db, body.id)
              await db.query(
                'update character_items set is_equipped=true where character_id=$1 and serial_no=3',
                [body.id],
              )
            }
            await db.query(
              `update characters set level=12,active_mount_id='0',world_pos='{"x":108,"z":-15}',currencies=currencies||'{"potions":72}',progress=progress||'{"bridle":2}' where id=$1`,
              [body.id],
            )
            await db.query(
              "insert into character_mounts(character_id,mount_id,rarity) values ($1,'0','C')",
              [body.id],
            )
            await db.query('update character_quests set quest_id=3 where character_id=$1', [body.id])
            if (spireOnly)
              await db.query(
                `update characters set level=$3,stats=$2,world_pos='{"x":0,"z":7}',progress=progress||'{"highestTowerFloor":5,"claimedMilestoneFloors":[5]}' where id=$1`,
                [
                  body.id,
                  width === 740
                    ? { STR: 0, AGI: 0, INT: 0, VIT: 0 }
                    : { STR: 0, AGI: mobile ? 0 : 35, INT: mobile ? 35 : 0, VIT: 25 },
                  width === 740 ? 1 : 22,
                ],
              )
          }
          if (mountsOnly && body.seq === 1 && !seeded) {
            seeded = true
            await db.query(
              `update characters set level=30,active_mount_id='0',world_pos='{"x":30,"z":0}',progress=progress||'{"bridle":2,"patrols":1,"orbs":4}' where id=$1`,
              [body.id],
            )
            await db.query(
              "insert into character_mounts(character_id,mount_id,rarity) select $1,i::text,'C' from generate_series(0,12) i",
              [body.id],
            )
            await db.query('update character_quests set quest_id=7 where character_id=$1', [body.id])
          }
          if (hunt && body.seq === 1 && !seeded) {
            seeded = true
            await db.query(
              `update characters set level=20, active_mount_id='0',stats=$2,currencies=currencies||'{"potions":30}',progress=progress||'{"bridle":2,"patrols":1,"journal":{"stage":1,"accepted":true,"count":0}}' where id=$1`,
              [body.id, { STR: 0, INT: mobile ? 75 : 0, AGI: mobile ? 0 : 75, VIT: 20 }],
            )
            await db.query(
              "insert into character_mounts(character_id,mount_id,rarity) values ($1,'0','C')",
              [body.id],
            )
            await db.query('update character_quests set quest_id=7 where character_id=$1', [body.id])
          }
          if (mastery && body.seq === 1 && !seeded) {
            seeded = true
            await db.query(
              `update characters set level=5, active_mount_id='0',progress=progress||'{"bridle":2}' where id=$1`,
              [body.id],
            )
            await db.query(
              "insert into character_mounts(character_id,mount_id,rarity) values ($1,'0','C')",
              [body.id],
            )
            await db.query('update character_quests set quest_id=3 where character_id=$1', [body.id])
          }
          if (area && body.seq === 1 && !seeded) {
            seeded = true
            await db.query(
              "update characters set level=30,world_pos=$2,progress=progress||jsonb_build_object('patrols',1) where id=$1",
              [body.id, { x: area.x + 16, z: area.z + 28 }],
            )
            await db.query('update character_quests set quest_id=7 where character_id=$1', [body.id])
          }
          const result = await db.transaction((tx) =>
            (body.mail ? mail : advance)(async (s, p) => (await tx.query(s, p)).rows, uid, body),
          )
          if (checkpoint)
            checkpoint.rewards = result.frame.events
              .filter((e) => e.questReward)
              .map((e) => e.questReward.id)
          for (const e of (await db.query('delete from events returning *')).rows)
            push(e.topic, 'broadcast', { event: e.event, payload: e.payload, type: 'broadcast' })
          frames++
          if (receiptsOnly && body.seq === 1) {
            const first = result.frame.events.find((e) => e.questReward?.id === 'zone:1')
            assert.ok(first, 'loaded 6/6 did not commit')
            const remaining = huntReceipts(body.id).filter((e) => e.questReward.id !== 'zone:1')
            receipts = [first, ...remaining]
            result.frame.events.push(...remaining)
          }
          if (delayCheckpoint && !body.mail) {
            delayCheckpoint = false
            const j = result.frame.heroes.find((h) => h.id === body.id).journal
            assert.deepEqual([j.stage, j.count], [1, 5])
            await page.waitForFunction(() => window.fixtureHero().journal.stage === 2)
            deliveredLate = true
          }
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
      if (blocked && m.text().includes('ERR_BLOCKED_BY_CLIENT')) return
      if (authOnly && m.location().url.includes('/auth/v1/token') && m.text().includes('400')) return
      if (
        m.type() === 'error' ||
        (graphicsOnly && m.type() === 'warning' && /webgl|shader/i.test(m.text()))
      )
        errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(e.stack))
    page.on('response', (r) => {
      if (authOnly && r.status() === 400 && r.url().includes('/auth/v1/token')) return
      if (r.status() >= 400) errors.push(r.url())
    })
    await page.addInitScript(() => {
      window.spawnFrames = []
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
      if (installOnly) await install.beforeBoot(page, width)
      await page.goto(base)
      await page.waitForSelector('#bootSize')
      assert.ok((await page.locator('#bootSize').innerText()).replaceAll(',', '').includes(String(total)))
      await snap('load')
      await page.waitForSelector('#boot', { state: 'detached' })
      if (authOnly) {
        await verifyAuth(page, width, tokens, { missing, blocked })
        assert.deepEqual(errors, [])
        console.log('Auth verified', { width, missing, blocked, requests: tokens.size })
        await page.close()
        continue
      }
      if (installOnly) await install.testGate(page, width)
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
      if (waystonesOnly) await (await import('./waystones.mjs')).creation(page, width)
      await click('[data-role="' + (mobile && !waystonesOnly && !equipmentOnly ? 'Mage' : 'Archer') + '"]')
      await click('#begin')
      await page.waitForFunction((n) => document.getElementById('name')?.textContent.includes(n), name)
      if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
      if (receiptsOnly) {
        assert.equal(receipts.length, 20)
        for (const { questReward: r } of receipts) {
          const box = page.locator('#questReward[open]')
          await box.waitFor()
          assert.equal(await box.getAttribute('data-quest'), r.id)
          assert.equal(await box.locator('h3').textContent(), r.name)
          const tiles = await box.locator('li').allTextContents()
          assert.ok(tiles.includes('+' + r.xp + ' XP') && tiles.includes('+' + r.gold + ' Gold'))
          await box.getByRole('button', { name: 'OK', exact: true }).click()
          await page.waitForFunction(
            (id) => document.querySelector('#questReward[open]')?.dataset.quest !== id,
            r.id,
          )
        }
        assert.ok(await page.isHidden('#questReward'))
        assert.equal(await page.textContent('#qname'), 'Icebound sentries')
        assert.deepEqual(errors, [])
        console.log('Loaded 6/6 and verified', receipts.length, 'quest modals and OK actions')
        await page.close()
        continue
      }
      if (cinemaOnly) {
        await verifyCinema(
          page,
          db,
          errors,
          () => {
            delayCheckpoint = true
          },
          () => liveSocket.close({ code: 1011, reason: 'tab switch' }),
        )
        assert.ok(deliveredLate)
        await page.close()
        continue
      }
      if (gatesOnly) {
        await verifyGates(page, errors)
        await page.close()
        continue
      }
      if (trackerOnly || rewardsOnly) {
        if (trackerOnly) await verifyTracker(page, db, errors)
        else await verifyRewards(page, db, errors)
        await page.close()
        continue
      }
      if (socialOnly) {
        const client = { page, errors, width }
        if (!firstClient) firstClient = client
        else await (await import('./social.mjs')).verifySocial(firstClient, client, push)
        continue
      }
      if (presenceOnly) {
        const client = {
          page,
          width,
          errors,
          audit: guard.audit,
          disconnect: () => liveSocket.close({ code: 1011, reason: 'fixture outage' }),
          delayRoster(value) {
            delayRoster = value
            if (!value) sync()
          },
        }
        await rendezvous(firstClient, client)
        if (petsOnly && firstClient) await (await import('./pets.mjs')).peers(firstClient, client)
        if (!firstClient) firstClient = client
        else {
          await page.close()
          await firstClient.page.close()
        }
        continue
      }
      if (shopOnly) {
        await verifyPurchase(page, true)
        const [saved] = (
          await db.query(
            `select gold,currencies,(select count(*)::int from character_items where character_id=c.id) gear from characters c where nickname=$1`,
            [name],
          )
        ).rows
        assert.deepEqual(
          [Number(saved.gold), saved.currencies.potions, saved.currencies.refined_iron, saved.gear],
          [24, 20, 2, 2],
        )
        assert.deepEqual(errors, [])
        await page.close()
        continue
      }
      if (waystonesOnly) {
        await (await import('./waystones.mjs')).journey(page, width, errors, db, name)
        await page.close()
        continue
      }
      if (equipmentOnly) {
        await verifyEquipment(page, width)
        assert.deepEqual(errors, [])
        await page.close()
        continue
      }
      if (hudOnly) {
        if (spireOnly) {
          await (await import('./spire.mjs')).verifySpire(page, db, name, visits)
          assert.deepEqual(errors, [])
          await page.close()
          continue
        }
        if (petsOnly) {
          await (await import('./pets.mjs')).verifyPets(page, db, name)
          assert.deepEqual(errors, [])
          if (!process.argv.includes('--hud')) {
            await page.close()
            continue
          }
        }
        if (installOnly) {
          await install.testMenu(page, width)
          assert.deepEqual(errors, [])
          if (!process.argv.includes('--hud')) {
            await page.close()
            continue
          }
        }
        if (geared) {
          const equipped = await page.evaluate(() =>
            window
              .fixtureHero()
              .growth.gear.filter((g) => g.worn && g.tier === 2)
              .map((g) => g.slot)
              .sort(),
          )
          assert.deepEqual(equipped, [0, 1, 2])
          console.log('Active Rare set', width, equipped)
        }
        const quality = graphicsOnly ? (process.argv.includes('--high') ? 'High' : 'Low') : undefined
        if (quality) await (await import('./graphics.mjs')).verifyGraphics(page, quality)
        const fps = await verifyHud(page, visits, errors, quality)
        if (fps !== undefined) hudPerformance.push({ width, fps })
        await page.close()
        continue
      }
      if (mountsOnly) {
        await verifyMounts(page, visits, errors)
        await page.close()
        continue
      }
      if (hunt) {
        await page.waitForFunction(() =>
          document.querySelector('#qname').textContent.includes('Tracks in the snow'),
        )
        await click('#questLog')
        await click('[data-go=story]')
        await page.waitForSelector('#routePill')
        assert.ok(await page.isHidden('#overlay'))
        await page.keyboard.press('ArrowLeft')
        await page.waitForSelector('#routePill', { state: 'hidden' })
        await click('#quest')
        await page.waitForFunction(() => window.fixtureHero().riding >= 0)
        await page.waitForFunction(
          () => document.querySelector('#routePill').textContent.includes('Fighting Frost Stalker'),
          undefined,
          { timeout: 40000 },
        )
        await page.waitForSelector('#assist.running')
        assert.equal(await page.innerText('#zone'), 'Frostveil Highlands')
        assert.equal(await page.evaluate(() => window.fixtureHero().riding), -1)
        await snap('hunt')
        const overlaps = await page.evaluate(() => {
          const pill = document.querySelector('#routePill').getBoundingClientRect()
          return ['#target', '#quest', '#mountBar', '#auto', '#pad'].filter((id) => {
            const b = document.querySelector(id)?.getBoundingClientRect()
            return (
              b &&
              b.width &&
              b.height &&
              b.right > pill.left &&
              b.left < pill.right &&
              b.top < pill.bottom &&
              b.bottom > pill.top
            )
          })
        })
        assert.deepEqual(overlaps, [])
        await click('#auto')
        await page.waitForSelector('#routePill', { state: 'hidden' })
        assert.ok(!(await page.locator('#assist.running').count()))
        const first = realmPosts.length,
          firstRequest = visits.length
        await page.evaluate(() => (window.framesSeen.length = 0))
        await click('#quest')
        await page.waitForFunction(() => window.fixtureHero().journal.stage === 2, undefined, {
          timeout: 70000,
        })
        const fps = await page.evaluate(
          () => (1000 * window.framesSeen.length) / window.framesSeen.reduce((a, b) => a + b, 0),
        )
        await page.waitForSelector('#questReward[open][data-quest="zone:1"]')
        const saves = realmPosts.slice(first)
        assert.equal(visits.length - firstRequest, saves.length, 'unexpected HTTP traffic during the hunt')
        // Allow one immediate committed payout and normal 25s saves only.
        // The first save interval starts at hydration, before control returns to the user.
        assert.deepEqual(
          saves.flatMap((post) => post.rewards),
          ['zone:1'],
        )
        const calls = saves.filter(
          (post, i) =>
            post.commands || (!post.rewards.length && post.ms - realmPosts[first + i - 1].ms < 24500),
        ).length
        assert.ok(!(await page.locator('#assist.running').count()))
        console.log('Frost Stalker', { width, fps, calls, saves, errors })
        await page.waitForSelector('#routePill', { state: 'hidden', timeout: 40000 })
        assert.equal(await page.textContent('#zone'), 'Frostveil Highlands')
        await snap('field-reward')
        await closeReward(page, /Tracks in the snow/i)
        for (const k of ['Daily', 'Weekly', 'Monthly']) {
          await click('#questLog')
          await click('[data-cycle=' + k + ']')
          await click('[data-go="' + k + ':0"]')
          await page.waitForSelector('#routePill')
          assert.ok(await page.isHidden('#overlay'))
          await page.waitForSelector('#assist.running')
          await click('#routePill')
          await page.waitForSelector('#assist.running', { state: 'detached' })
        }
        assert.deepEqual(errors, [])
        assert.ok(fps >= 59)
        assert.equal(calls, 0)
        await page.close()
        continue
      }
      if (mastery) {
        const quest = async (text) =>
          page.waitForFunction((t) => document.querySelector('#qname')?.textContent.includes(t), text)
        const saved = async () =>
          (
            await db.query(
              "select xp,gold,currencies->'mount_seals' seals,progress->'claimedQuestIds' ids,progress->'trail' trail from characters where nickname=$1",
              [name],
            )
          ).rows[0]
        await quest('Saddle Up')
        const before = await saved()
        await click('#quest')
        await quest('Ironwood')
        await page.waitForFunction(() => !window.fixtureHero().validatingQuest)
        await page.waitForTimeout(1800)
        const paid = await saved()
        await closeReward(page, /Saddle Up/)
        assert.equal(+paid.gold, +before.gold + 40)
        assert.equal(+paid.xp, +before.xp + 60)
        assert.equal(paid.seals[0], before.seals[0] + 1)
        assert.equal(paid.trail, 3)
        assert.equal(paid.ids.filter((x) => x === 'saddle-up').length, 1)
        assert.equal(await page.innerText('#zone'), 'Verdant Meadow')
        for (const mounted of [false, true]) {
          await page.waitForFunction(() => window.fixtureHero().cds[6] <= 0)
          await page.keyboard.press('f')
          await page.waitForFunction((v) => window.fixtureHero().riding >= 0 === v, mounted)
          await quest('Ironwood')
        }
        await page.keyboard.press('Enter')
        await page.fill('#entry', '/unstuck')
        await page.keyboard.press('Enter')
        await page.waitForFunction(() => document.querySelector('#zone').textContent === 'Sanctuary Haven')
        const idleStart = Date.now()
        const checkpoint = page.waitForResponse(
          (r) => Date.now() - idleStart >= 24000 && r.url().endsWith('/realm') && r.status() === 200,
          {
            timeout: 35000,
          },
        )
        await page.waitForTimeout(26000)
        await checkpoint
        await quest('Ironwood')
        assert.deepEqual(await saved(), paid)
        await page.reload()
        await quest('Ironwood')
        await page.waitForTimeout(1500)
        assert.deepEqual(await saved(), paid)
        assert.deepEqual(errors, [])
        await snap('mastery-reloaded')
        if (await page.isVisible('#enterFull')) await click('#enterFull button:last-child')
        await click('#questLog')
        const history = page.locator('.history article').filter({ hasText: 'Saddle Up' })
        await history.waitFor()
        assert.match(await history.innerText(), /Claimed ✓/)
        assert.equal(
          await page.locator('article[data-priority="1"]').filter({ hasText: 'Saddle Up' }).count(),
          0,
        )
        await snap('mastery-history')
        assert.deepEqual(errors, [])
        console.log('Ground mastery survived remount, zone, checkpoint and reload', paid, errors)
        await page.close()
        continue
      }
      if (area) {
        await page.waitForFunction((n) => document.querySelector('#zone').textContent === n, area.name)
        await page.waitForTimeout(1600)
        assert.equal(await page.innerText('#qname'), 'Beyond the last pine')
        assert.equal(await page.locator('#trackedQuest option[value="campaign"]').count(), 0)
        if (continuity) {
          await page.keyboard.down('a')
          await page.waitForTimeout(950)
          await page.keyboard.up('a')
          await page.waitForTimeout(450)
          const commit = page.waitForResponse((r) => r.url().endsWith('/realm') && r.status() === 200)
          const coords = await page.evaluate(() => {
            const { x, y, z } = window.fixtureHero()
            localStorage.windreachSolo = JSON.stringify({ x: 0, z: 11 })
            dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
            return [x, y, z]
          })
          await commit
          const saved = (await db.query('select world_pos from characters where nickname=$1', [name]))
            .rows[0].world_pos
          assert.ok(Math.abs(saved.x - area.x - 16) > 1)
          assert.deepEqual([saved.x, saved.y, saved.z], coords)
          await page.reload()
          await page.waitForFunction(() => window.spawnFrames.length > 0)
          await snap('restored')
          await page.waitForTimeout(10000)
          const frames = await page.evaluate(() => window.spawnFrames)
          assert.ok(frames.length > 100)
          for (const point of frames)
            for (const [i, x] of point.entries())
              assert.ok(Math.abs(x - coords[i]) < 0.001, JSON.stringify({ coords, point }))
          assert.equal(await page.innerText('#zone'), area.name)
          assert.deepEqual(errors, [])
          console.log('Reload continuity', saved, frames.length, 'frames', errors)
          // Reload directly without waiting for the tab's final request to complete.
          await page.keyboard.down('d')
          await page.waitForTimeout(680)
          await page.keyboard.up('d')
          await page.waitForTimeout(450)
          const exit = await page.evaluate(() => window.fixtureHero().x)
          await page.reload()
          await page.waitForFunction(() => window.spawnFrames.length > 0)
          const first = await page.evaluate(() => window.spawnFrames[0])
          const latest = (await db.query('select world_pos from characters where nickname=$1', [name]))
            .rows[0].world_pos
          assert.ok(
            Math.abs(exit - saved.x) > 1 && Math.abs(first[0] - exit) < 0.01,
            JSON.stringify({ exit, first, latest }),
          )
          assert.deepEqual(first, [latest.x, latest.y, latest.z])
          assert.deepEqual(errors, [])
          console.log('Immediate reload', first)
          await page.close()
          continue
        }
        if (dock) {
          await page.waitForFunction(() => Number(document.querySelector('#online').textContent) > 0)
          await page.keyboard.press('j')
          // Eligible chapters are accepted on hydration.
          assert.equal(await page.evaluate(() => window.fixtureHero().journal.accepted), true)
          await page.locator('[data-claim="report:0"]').waitFor()
          await snap('dispatch')
          for (const tab of ['Daily', 'Weekly', 'Monthly']) {
            await click('[data-cycle="' + tab + '"]')
            await page.locator('.contracts time').filter({ hasText: 'UTC reset' }).waitFor()
            assert.ok(
              await page.locator('.cycles').evaluate((el) => {
                const box = el.getBoundingClientRect(),
                  panel = el.closest('#panel').getBoundingClientRect()
                return (
                  box.left >= panel.left &&
                  box.right <= panel.right &&
                  box.top >= panel.top &&
                  box.bottom <= panel.bottom
                )
              }),
            )
            await snap(tab)
          }
          await page.keyboard.press('Escape')
          await page.evaluate(() =>
            Object.assign(window.fixtureHero(), { riding: 3, mounts: [3], lootGold: 10, collect: false }),
          )
          await page.waitForSelector('#mountBar button')
          await page.evaluate(() => {
            // Hold the pickup prompt open during the measurement even with auto-collect enabled.
            const loot = document.querySelector('#take')
            Object.defineProperty(loot, 'hidden', { get: () => false, set: () => {} })
            loot.removeAttribute('hidden')
          })
          await snap('mounted')
          const rects = await page.evaluate(() =>
            ['take', 'mountBar', 'ride']
              .map((id) => document.getElementById(id).getBoundingClientRect().toJSON())
              .filter((b) => b.height),
          )
          assert.equal(rects.length, 3)
          rects.forEach((b, i) => {
            assert.ok(b.left >= 0 && b.right <= width && b.bottom <= page.viewportSize().height)
            if (i)
              assert.ok(
                rects[i - 1].bottom + 7 <= b.top || rects[i - 1].right + 7 <= b.left,
                JSON.stringify(rects),
              )
          })
          const hud = await page.locator('#menuKey').boundingBox()
          for (const [delta, limit] of [
            [-8000, 3.3],
            [8000, 18],
          ]) {
            assert.ok(
              await page.evaluate(
                (deltaY) =>
                  !document
                    .querySelector('#world')
                    .dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY, cancelable: true })),
                delta,
              ),
            )
            await page.waitForFunction((n) => Math.abs(window.orbit - n) < 0.08, limit)
            assert.equal(await page.evaluate(() => visualViewport.scale), 1)
            assert.deepEqual(await page.locator('#menuKey').boundingBox(), hud)
          }
          if (mobile) {
            const session = await page.context().newCDPSession(page)
            const y = page.viewportSize().height * 0.55
            for (const [type, span] of [
              ['touchStart', 12],
              ['touchMove', 65],
              ['touchMove', 100],
              ['touchEnd', 0],
            ]) {
              await session.send('Input.dispatchTouchEvent', {
                type,
                touchPoints: span
                  ? [
                      { x: width / 2 - span, y, id: 0 },
                      { x: width / 2 + span, y, id: 1 },
                    ]
                  : [],
              })
            }
            await session.detach()
            await page.waitForFunction(() => window.orbit < 6)
            assert.equal(await page.evaluate(() => visualViewport.scale), 1)
            assert.deepEqual(await page.locator('#menuKey').boundingBox(), hud)
          }
          assert.deepEqual(errors, [])
          console.log(
            'Dock, zoom and journal passed',
            width,
            rects.map((r) => [r.y, r.bottom]),
          )
          await page.close()
          continue
        }
        await snap('ridge')
        for (const [w, h] of [
          [1280, 720],
          [844, 390],
          [390, 844],
        ]) {
          await page.setViewportSize({ width: w, height: h })
          await page.waitForTimeout(250)
          await page.screenshot({ path: 'playtest/' + area.name.split(' ')[0] + '-' + w + '.png' })
        }
        await page.setViewportSize(viewport)
        await page.keyboard.press('j')
        await page.getByText('Frontier Patrol · Completed').waitFor()
        await page.keyboard.press('Escape')
        await page.keyboard.press('m')
        await snap('ridge-map')
        assert.ok(
          await page
            .locator('#panel')
            .evaluate(
              (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1,
            ),
        )
        assert.match(await page.innerText('.atlasKey .here'), new RegExp(area.name))
        await page.keyboard.press('Escape')
        await page.evaluate(() => (window.framesSeen.length = 0))
        const before = visits.filter((p) => p.endsWith('/realm')).length
        await page.keyboard.press('z')
        await page.waitForSelector('#assist.running')
        if (process.argv.includes('--profile')) {
          const samples = []
          for (let i = 0; i < 4; i++) {
            await page.waitForTimeout(5000)
            samples.push(
              await page.evaluate(() => [
                window.renderStats.calls,
                window.renderStats.triangles,
                performance.memory.usedJSHeapSize,
                window.gpu.Buffer,
              ]),
            )
          }
          console.log(
            'PROFILE',
            width,
            JSON.stringify(samples),
            await page.evaluate(() => {
              const f = window.framesSeen.slice().sort((a, b) => a - b)
              return [f[Math.floor(f.length * 0.95)], f.at(-1)]
            }),
          )
        } else await page.waitForTimeout(6000)
        const fps = await page.evaluate(() =>
          Math.round((1000 * window.framesSeen.length) / window.framesSeen.reduce((a, b) => a + b, 0)),
        )
        const calls = visits.filter((p) => p.endsWith('/realm')).length - before
        console.log(area.name, { width, fps, calls, errors })
        await snap('ridge-combat')
        assert.ok(process.argv.includes('--profile') || fps >= 59, 'Expected 60 Hz combat rendering')
        if (!process.argv.includes('--profile')) assert.equal(calls, 0)
        assert.deepEqual(errors, [])
        await page.close()
        continue
      }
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
      await closeReward(page, /Awakening/)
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
      if (mobile && process.argv.includes('--ui')) {
        await db.query(
          "update character_quests set quest_id=5 where status='active' and character_id=(select id from characters where nickname=$1)",
          [name],
        )
        await db.query(
          'update characters set level=6,currencies=currencies||\'{"potions":4}\' where nickname=$1',
          [name],
        )
      }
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
      if (mobile && !process.argv.includes('--ui')) {
        await page.keyboard.press('Enter')
        await page.fill('#entry', '/unstuck')
        await page.keyboard.press('Enter')
        await page.waitForTimeout(750)
        await click('#quest')
        // The fixture already owns +6 gear, so Forge receives retroactive credit.
        await closeReward(page, /Thin the packs/)
        await closeReward(page, /Verdant Meadow Hunt/)
        await closeReward(page, /Art of the Forge/)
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
        await closeReward(page, /First Bridle/)
        await click('#close')
        await click('#quest')
        await snap('pony')
        await quest('Wings Over')
        await closeReward(page, /Saddle Up/)
        await page.waitForTimeout(300)
        await click('#quest')
        await page.waitForSelector('#loanBadge:not([hidden])')
        await click('#close')
        await click('#quest')
        await page.waitForTimeout(3600)
        await snap('fly')
        await quest('War Preparations')
        await closeReward(page, /Wings Over/)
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
      for (const [w, h, vh] of [
        [390, 844, 424],
        [844, 390, 175],
      ]) {
        await page.setViewportSize({ width: w, height: h })
        await click('#talk')
        for (const lane of ['Global', 'Party', 'Whisper', 'All']) {
          await click('#chat [data-lane=' + lane + ']')
          assert.ok(await page.evaluate(() => document.activeElement.id !== 'entry'))
        }
        await snap('read-' + w)
        await page.tap('#entry')
        await page.evaluate((height) => {
          Object.defineProperty(visualViewport, 'height', { configurable: true, value: height })
          Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 8 })
          visualViewport.dispatchEvent(new Event('resize'))
          visualViewport.dispatchEvent(new Event('scroll'))
        }, vh)
        await page.keyboard.type('Ready for the trail')
        assert.ok(
          await page.evaluate(() => {
            return (
              document.activeElement.id === 'entry' &&
              ['#entry', '#chatSend', '#chatClose', '#messages'].every((s) => {
                const r = document.querySelector(s).getBoundingClientRect()
                return (
                  r.top >= visualViewport.offsetTop &&
                  r.bottom <= visualViewport.height + visualViewport.offsetTop + 1 &&
                  r.height >= 24
                )
              })
            )
          }),
        )
        await snap('lift-' + w)
        await click('#chatClose')
        await page.evaluate(() => {
          delete visualViewport.height
          delete visualViewport.offsetTop
          visualViewport.dispatchEvent(new Event('resize'))
        })
      }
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
      assert.equal(await page.innerText('#recipient'), 'To: Kaelen')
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
      const touchSession = await page.context().newCDPSession(page)
      for (const [w, h] of [
        [390, 844],
        [844, 390],
      ]) {
        await page.setViewportSize({ width: w, height: h })
        const grid = page.locator('.gridBag')
        await grid.evaluate((el) => (el.scrollTop = 0))
        const b = await grid.boundingBox()
        const swipe = (type, ratio) =>
          touchSession.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [{ x: b.x + 25, y: b.y + ratio * b.height }],
          })
        await swipe('touchStart', 0.86)
        for (let i = 1; i <= 8; i++) {
          await swipe('touchMove', 0.86 - i * 0.09)
          await page.waitForTimeout(30)
        }
        await swipe('touchEnd', 0)
        await page.waitForTimeout(450)
        await snap('bag-' + w)
        assert.ok(await grid.evaluate((el) => el.scrollTop > 8), 'Inventory scroll at ' + w)
        await grid.evaluate((el) => (el.scrollTop = 0))
      }
      await touchSession.detach()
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
      for (const client of [desktop, page])
        await client.waitForFunction(() => document.querySelector('#online').textContent === '2')
      await desktop.locator('#party').getByText('guest7', { exact: false }).waitFor()
      await click('#network [data-op=close]')
      await click('#talk')
      await click('#chat [data-lane=Party]')
      await page.fill('#entry', 'Only our party')
      await page.locator('#chatSend').tap()
      await desktop.bringToFront()
      await desktop.screenshot({ path: 'playtest/party-expanded.png' })
      await desktop.locator('#chat [data-lane=Party] sup').filter({ hasText: '1' }).waitFor()
      await desktop.locator('#chat [data-lane=Party]').click()
      await desktop
        .locator('#messages [data-channel=Party]')
        .filter({ hasText: 'Only our party' })
        .waitFor()
      await desktop.locator('#chat [data-lane=All]').click()
      await desktop
        .locator('#messages [data-channel=Party]')
        .filter({ hasText: 'Only our party' })
        .waitFor()
      await desktop.fill('#entry', '/p Take the east road')
      await desktop.keyboard.press('Enter')
      await page.bringToFront()
      await click('#talk')
      await page
        .locator('#messages [data-channel=Party]')
        .filter({ hasText: 'Take the east road' })
        .waitFor()
      await click('#chat [data-lane=All]')
      await page
        .locator('#messages [data-channel=Party]')
        .filter({ hasText: 'Take the east road' })
        .waitFor()
      await click('#chatClose')
      for (const tab of [desktop, page]) {
        await tab.bringToFront()
        await tab.locator('#party header button').click()
        const pill = tab.locator('#party')
        const start = await pill.boundingBox()
        assert.ok(start.width < 150 && start.height < 46)
        const { width, height } = tab.viewportSize()
        if (tab === page) {
          const session = await tab.context().newCDPSession(tab)
          for (const [type, x, y] of [
            ['touchStart', start.x + 20, start.y + 14],
            ['touchMove', width / 2, height / 2],
            ['touchMove', width - 1, height - 1],
            ['touchEnd', 0, 0],
          ]) {
            await session.send('Input.dispatchTouchEvent', {
              type,
              touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
            })
          }
          await session.detach()
        } else {
          await tab.mouse.move(start.x + 20, start.y + 14)
          await tab.mouse.down()
          await tab.mouse.move(width - 1, height - 1, { steps: 6 })
          await tab.mouse.up()
        }
        const end = await pill.boundingBox()
        assert.ok(end.x > start.x && end.x + end.width <= width && end.y + end.height <= height)
        const saved = await tab.evaluate(() => JSON.parse(localStorage['windreach.partyHud']))
        assert.ok(saved.collapsed && Math.abs(saved.x - end.x) < 1 && Math.abs(saved.y - end.y) < 1)
        await tab.mouse.move(end.x + 20, end.y + 14)
        await tab.mouse.down()
        await tab.mouse.move(width * 0.56, 100, { steps: 5 })
        await tab.mouse.up()
        await tab.locator('#talk').click()
        await tab.locator('#chat [data-lane=Party]').click()
        await tab.screenshot({ path: 'playtest/cloud-party-' + width + '.png' })
        if (tab === page) {
          await tab.setViewportSize({ width: height, height: width })
          await tab.waitForFunction(() => {
            const rect = document.querySelector('#party').getBoundingClientRect()
            return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
          })
          await tab.screenshot({ path: 'playtest/cloud-party-' + height + '.png' })
          await tab.setViewportSize({ width, height })
        }
        await tab.locator('#chat [data-lane=All]').click()
        await tab.keyboard.press('Escape')
      }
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
      const market = page.locator('#merchant')
      const inspect = market.locator('.inspector')
      await click('#merchant [data-product="22"]')
      assert.match(await inspect.innerText(), /Locked/)
      await market.locator('[data-key=category]').selectOption('2')
      await market.locator('[data-key=rarity]').selectOption('1')
      assert.equal(await market.locator('[data-product="-1"]').count(), 0)
      await market.locator('[data-key=rarity]').selectOption('0')
      await market.locator('[data-key=sort]').selectOption('2')
      await click('#merchant [data-select]')
      assert.equal(await market.locator('[data-protected][aria-pressed=true]').count(), 0)
      await click('#merchant [data-add]')
      assert.ok(await market.locator('[data-staged="21"]').count())
      assert.equal(await market.locator('[data-staged="22"]').count(), 0)
      await click('#merchant [data-all]')
      await click('#merchant [data-return]')
      assert.equal(await market.locator('[data-staged]').count(), 0)
      await market.locator('[data-key=category]').selectOption('0')
      await click('#merchant [data-product="-1"]')
      await market.locator('input').press('ArrowRight')
      await click('#merchant [data-product="21"]')
      const details = await inspect.innerText()
      assert.match(details, /Unit Sell Price/)
      await click('#merchant [data-add]')
      await click('#merchant [data-staged="21"]')
      assert.equal(await inspect.innerText(), details)
      for (const [w, h] of [
        [1280, 720],
        [390, 844],
        [844, 390],
      ]) {
        await page.setViewportSize({ width: w, height: h })
        await page.screenshot({ path: 'playtest/cloud-merchant-' + w + '.png' })
        assert.ok(
          await market.evaluate((el) => {
            if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return false
            return [...el.querySelectorAll('.sellGrid')].every((grid) => {
              const slots = [...grid.children].map((b) => b.getBoundingClientRect())
              return (
                slots.length &&
                slots.every(
                  (r, i) =>
                    Math.abs(r.width - r.height) < 1 &&
                    slots
                      .slice(i + 1)
                      .every((t) => t.top >= r.bottom || t.left >= r.right || t.right <= r.left),
                )
              )
            })
          }),
        )
      }
      for (const word of [
        'Player Inventory',
        'NPC Sell Box',
        'Select All',
        'Add to Sell Box',
        'Return to Bag',
        'Total Payout: 38 Gold',
      ])
        assert.ok((await market.innerText()).includes(word))
      await click('#merchant [data-submit]')
      assert.match(await page.innerText('#confirmSale'), /3 items for 38 Gold/)
      await page.locator('#confirmSale').getByText('Cancel').click()
      assert.equal((await wallets())[1], lunaris - 9)
      await click('#merchant [data-submit]')
      await click('#confirmSale [data-confirm]')
      await page.waitForTimeout(700)
      assert.equal((await wallets())[1], lunaris - 9 + 38)
      assert.deepEqual(
        (
          await db.query(
            "select serial_no from character_items i join characters c on c.id=i.character_id where c.nickname='guest7' and serial_no in (21,22)",
          )
        ).rows,
        [{ serial_no: 22 }],
      )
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
      assert.ok(channels.has('realtime:windreach:raid:ignis:peers'))
      await snap('shared-raid')
      console.log('Two Chrome clients shared whisper and raid', rooms[0].active_room)
      assert.deepEqual(errors, [])
      await page.close()
      await desktop.close()
    }
  }
  for (const { width, fps } of hudPerformance) assert.ok(fps >= 59, width + ' sustained combat FPS ' + fps)
} finally {
  await browser.close()
  if (chromeDir) rmSync(chromeDir, { recursive: true, force: true })
  await server.close()
  await db.close()
  rmSync(outDir, { recursive: true, force: true })
}
