import { lifeSave, hearth } from '../src/lifeSkills.ts'
// Run with node tests/mastery.mjs. Use the real Vite bundle and an isolated LAN realm.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { Realm, starter } from '../src/game.ts'
import { roles } from '../src/classes.ts'
import { branches } from '../src/talents.ts'
import { floorAt, town } from '../src/world/land.ts'
import { paths, trial } from '../src/advancement.ts'
import { host } from '../server/realm.ts'
const dir = mkdtempSync(join(tmpdir(), 'wind-mastery-')),
  outDir = join(dir, 'dist')
const output = 'playtest/mastery'
mkdirSync(output, { recursive: true })
process.env.VITE_BACKEND_MODE = 'local'
process.env.VITE_PLAYTEST = 'true'
await build({ build: { outDir }, logLevel: 'error' })
const realm = new Realm()
const server = await preview({
  configFile: false,
  build: { outDir },
  plugins: [
    {
      name: 'mastery-fixture',
      configurePreviewServer(s) {
        s.middlewares.use(host(s.httpServer, dir, realm))
      },
    },
  ],
  preview: { host: '127.0.0.1', port: 4384 },
})
const browser = await chromium.launch({ channel: 'chrome' })
const report = [],
  activity = [],
  layouts = [],
  errors = [],
  issues = []
function audit(selector) {
  const found = [],
    problems = []
  for (const el of document.querySelectorAll(selector)) {
    if (!el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }) || !el.clientWidth) continue
    const r = el.getBoundingClientRect(),
      id = el.id || el.ariaLabel || el.textContent.slice(0, 18)
    if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
      problems.push([id, 'viewport', r.toJSON()])
    // Visible overflow (the minimap clock and keyboard badges) is measured
    // against the viewport and adjacent controls as its own element.
    const css = getComputedStyle(el)
    if (
      (css.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 1) ||
      (css.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1)
    )
      problems.push([id, 'clipped', el.scrollWidth, el.clientWidth, el.scrollHeight, el.clientHeight])
    for (const [other, b, label] of found) {
      if (el.contains(other) || other.contains(el)) continue
      if (
        Math.min(r.right, b.right) - Math.max(r.left, b.left) > 0.5 &&
        Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 0.5
      )
        problems.push([id, 'overlap', label])
    }
    found.push([el, r, id])
  }
  return problems
}
const sizes = [
  [844, 390],
  [390, 844],
  [1280, 720],
  [740, 360],
  [915, 412],
]
try {
  for (const [width, height] of sizes) {
    if (process.env.WIDTHS && !process.env.WIDTHS.split(',').includes(String(width))) continue
    const mobile = width !== 1280,
      proof = ![740, 915].includes(width)
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    page.setDefaultTimeout(10000)
    page.on('console', (m) => {
      if (m.type() === 'error') {
        errors.push(m.text())
        console.error(m.text())
      }
    })
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e)
    })
    const tap = async (q) => (mobile ? page.tap(q) : page.click(q))
    const shot = async (id) => {
      await page.waitForTimeout(260)
      await page.screenshot({ path: output + '/' + id + '-' + width + '.png' })
    }
    const check = async (id, selector) => {
      const list = await page.evaluate(audit, selector)
      layouts.push({ width, height, id, issues: list.length })
      if (list.length) {
        issues.push([width, id, list])
        console.log(width, id, JSON.stringify(list))
      }
    }
    const wait = async (cond) => page.waitForFunction(cond)
    const ready = async () => {
      await page.waitForSelector('#boot', { state: 'detached', timeout: 25000 })
      await page.evaluate(() => document.fonts.ready)
      if (await page.isVisible('#enterFull')) await tap('#enterFull button:last-child')
    }
    const track = async (id) => {
      await page.selectOption('#trackedQuest', id, { force: true })
      await page.waitForTimeout(130)
      await tap('#quest')
    }
    const key = (k) => page.keyboard.press(k)
    const close = async () => {
      await tap('#close')
      await page.waitForSelector('#overlay', { state: 'hidden' })
    }
    const hud =
      '#vitals,#name,#level,#questFrame,#task,#north,#mini,#clock,#online,#target,#assist,#party,#pad,#chat,#grit,#notifications>div,#routePill,#arrival,#loanBadge,#toast,#autoStatus,#hudBase button,#dock kbd,#movieMode,#menuKey'
    try {
      console.log('starting', width)
      await page.goto(server.resolvedUrls.local[0])
      await ready()
      for (const role of [...roles].reverse()) {
        await tap('[data-role="' + role + '"]')
        assert.deepEqual(
          await page.locator('#branches b').allTextContents(),
          branches[role].map((b) => b.name),
        )
        await check(
          role,
          '#creation form,#creation h1,#creation canvas,#creation button,#creation h2,#creation #identity,#bars,#branches,#branches div,#nickname,#availability,#creation label',
        )
      }
      await tap('[data-role=Warrior]')
      await shot('creation')
      const name = 'Aster' + width
      await page.fill('#nickname', name)
      await tap('#begin')
      await page.waitForSelector('#vitals')
      await wait(() => fixtureHero().id !== 'guest')
      await ready()
      let h = [...realm.heroes.values()].find((p) => p.name === name)
      const place = async ({ x, z }) => {
        Object.assign(h, { x, z, y: floorAt(x, z), vx: 0, vy: 0, vz: 0, speed: 0 })
        await page.waitForTimeout(300)
      }
      Object.assign(h, {
        level: 30,
        quest: 7,
        patrols: 1,
        mounts: [11],
        equipped: 11,
        trail: 3,
        hp: 700,
        potions: 40,
      })
      h.growth.ranks.fill(3)
      Object.assign(h.growth.gear[0], { tier: 3, level: 20, plus: 10, job: 'Warrior' })
      await wait(() => fixtureHero().level === 30)
      await tap('#menuKey')
      await shot('menu')
      assert.equal(await page.innerText('#petsKey span'), 'Pets')
      await check(
        'drawer',
        '#drawer,#drawer button,#drawer>div kbd,#drawer>div b:not(:empty),#drawer>div svg',
      )
      const shortcuts = (await page.locator('#drawer kbd').allTextContents()).filter(Boolean)
      assert.equal(new Set(shortcuts).size, shortcuts.length)
      assert.ok(shortcuts.includes('Y') && !shortcuts.includes('U'))
      await tap('#petsKey')
      await page.waitForSelector('#petStage canvas')
      assert.match(await page.innerText('.petGuide'), /Summon Pet.*U.*Auto-Loot/)
      assert.equal(await page.innerText('#petAction'), 'Summon Pet [U]')
      await shot('pets')
      await check('pets', '#panel,#content,#panel button,#title,#petStage,.petGuide,.petInfo,.petBuff')
      for (const id of [
        'owl',
        'golem',
        'kitsune',
        'drake',
        'moth',
        'griffin',
        'tortoise',
        'pup',
        'sprout',
        'wolf',
        'otter',
      ]) {
        await tap('[data-pet=' + id + ']')
        assert.ok(await page.isDisabled('#petAction'))
        await check(
          'pets-' + id,
          '#panel,#content,#panel button,#title,#petStage,.petGuide,.petInfo,.petBuff',
        )
      }
      await close()
      await key('Escape')
      await page.waitForSelector('#content.settings')
      assert.match(await page.innerText('.settings .controls'), /Pets.*summon or dismiss\s*Y \/ U/i)
      await close()
      await key('Alt+h')
      await page.waitForSelector('#restoreUI')
      assert.ok(await page.isHidden('#petQuick'))
      await key('Escape')
      await page.waitForSelector('#restoreUI', { state: 'hidden' })
      await key('y')
      await page.waitForSelector('.petHall')
      await close()
      await track('companion')
      await page.waitForSelector('[data-mentor=companion]')
      await tap('[data-mentor=companion]')
      await page.waitForSelector('[data-pet=owl][aria-pressed=true]')
      assert.ok(h.ownedPets.includes('owl'))
      await close()
      await track('companion')
      await page.waitForSelector('[data-pet=owl][aria-pressed=true]')
      await tap('#petAction')
      await page.waitForSelector('#questReward[open][data-quest=companion]')
      await shot('companion')
      await tap('#questReward button')
      await page.waitForSelector('#questReward', { state: 'hidden' })
      await page.waitForSelector('.petReward')
      await key('u')
      await wait(() => !fixtureHero().activePetId)
      await tap('#petQuick')
      await wait(() => fixtureHero().activePetId === 'owl')
      await track('ascension')
      await page.waitForSelector('[data-mentor=ascension]')
      await tap('[data-mentor=ascension]')
      await wait(() => fixtureHero().trialKills === 0)
      await track('ascension')
      await page.waitForSelector('#routePill:not([hidden])')
      assert.match(await page.innerText('#routePill'), /Astral/)
      for (const panel of ['j', 'k', 'm', 'b', 'c']) {
        await key(panel)
        await page.waitForSelector('#overlay:not([hidden])')
        const before = { x: h.x, z: h.z }
        await page.waitForTimeout(530)
        if (panel === 'm') await shot('travel-map')
        const distance = Math.hypot(h.x - before.x, h.z - before.z)
        assert.ok(distance > 1, 'Navigation stopped in ' + panel)
        activity.push({ width, panel, distance })
        await close()
      }
      await tap('#routePill')
      if (h.riding >= 0) {
        await wait(() => fixtureHero().cds[6] === 0)
        await tap('#ride')
        await wait(() => fixtureHero().riding === -1)
      }
      // The full five-foe gateway route runs in advancement.test.ts.
      h.trialKills = trial.total
      await wait(() => fixtureHero().trialKills === 5)
      await track('ascension')
      await tap('[data-job=vanguard]')
      assert.equal(await page.innerText('#confirmJob'), 'Advance to Vanguard Bulwark')
      await shot('jobs')
      await check('ceremony', '#panel,#content,#panel button,#title,.oath,.ceremony>div,.ceremony button>*')
      await tap('#confirmJob')
      await page.waitForSelector('#questReward[open][data-quest=ascension]')
      await tap('#questReward button')
      await page.waitForSelector('#questReward', { state: 'hidden' })
      await shot('ascended')
      await wait(() => document.querySelector('#name').textContent.includes('Vanguard Bulwark'))
      await key('c')
      await page.waitForSelector('#paper canvas')
      assert.match(await page.innerText('.identity'), /Vanguard Bulwark/i)
      await shot('character')
      await close()
      await page.reload()
      await ready()
      await wait(() => fixtureHero().advancedJobId === 'vanguard')
      assert.equal(
        await page.evaluate(
          () => JSON.parse(localStorage['windreach.talents:' + fixtureHero().name]).advancedJobId,
        ),
        'vanguard',
      )
      h = [...realm.heroes.values()].find((p) => p.name === name)
      if (proof) {
        await place(town[3])
        await tap('#npc')
        await page.waitForSelector('#forgeWeapon canvas')
        const tiles = []
        for (const n of [2, 4, 6, 8, 10]) {
          h.growth.gear[0].plus = n
          await page.waitForSelector('#forgeWeapon canvas[aria-label$="+' + n + '"]')
          await page.waitForTimeout(250)
          const tile = await page.locator('#forgeWeapon').screenshot()
          const { width: w, height: ht } = await sharp(tile).metadata()
          const top = (tiles.length / 2) * ht
          tiles.push(
            { input: tile, top, left: 0 },
            {
              input: Buffer.from(
                `<svg width="${w}" height="${ht}"><text fill="#ffda8f" font-family="Georgia" font-size="18" x="12" y="25">+${n}</text></svg>`,
              ),
              top,
              left: 0,
            },
          )
          if (n === 10) {
            await sharp({ create: { width: w, height: ht * 5, channels: 3, background: '#16100a' } })
              .composite(tiles)
              .png()
              .toFile(output + '/auras-' + width + '.png')
            await shot('forge')
          }
        }
        await close()
      }
      h.growth.gear[0].plus = 2
      await place({ x: 5, z: 9 })
      await key('u')
      await wait(() => !fixtureHero().activePetId)
      await page.evaluate(() =>
        Object.assign(fixtureCamera, { yaw: fixtureHero().yaw + 0.48, pitch: 0.62, zoom: 1.12 }),
      )
      await page.waitForTimeout(680)
      await tap('#petQuick')
      await wait(() => fixtureHero().activePetId === 'owl')
      await shot('summon')
      h.growth.gear[0].plus = 10
      h.life = lifeSave()
      h.life.stacks.fill(4, 0, 16)
      await place(hearth)
      await tap('#lifePrompt')
      await tap('#hearth nav button:nth-child(2)')
      await shot('brewing')
      await tap('[data-brew="0"]')
      await tap('[data-brew="2"]')
      await wait(() => fixtureHero().life.stacks[16] === 1 && fixtureHero().life.stacks[18] === 1)
      for (const n of [2, 1, 3]) {
        await tap('#hearth nav button:nth-child(' + n + ')')
        await check(
          'hearth-' + n,
          '#hearth,#hearthName,#hearth button,#hearth strong,#hearth .needs,#hearth .dish,#hearth p,#hearth footer,#vitals',
        )
      }
      await tap('#hearth header button')
      h.hp = 100
      await wait(() => fixtureHero().hp < 150)
      await key('h')
      await wait(() => fixtureHero().hp > 400 && fixtureHero().brothRegen > 0)
      await key('b')
      await tap('[data-stack="-33"]')
      await tap('[data-life-use="18"]')
      await wait(() => fixtureHero().meal?.index === 6 && fixtureHero().meal.remaining > 595)
      await close()
      await page.waitForSelector('#mealBuff:not([hidden])')
      await check('active-tonic', '#mealBuff,#avatar,#stats,#mini,#north,#quest')
      await key('c')
      await page.waitForSelector('#content.status')
      await page.waitForSelector('#notifications > div', { state: 'detached' })
      assert.match(await page.innerText('.activeDish'), /Ember-Spiced Attack Tonic.*15% Attack/)
      await shot('tonic')
      await close()
      await place({ x: 1, z: 9 })
      await check('walking', hud)
      if (mobile) {
        const cdp = await page.context().newCDPSession(page)
        const neutral = async () => {
          await wait(() => fixtureHero().speed === 0 && !fixtureHero().boosting)
          const before = [h.x, h.z]
          await page.waitForTimeout(260)
          assert.deepEqual([h.x, h.z, h.speed, Math.hypot(h.vx, h.vz)], [...before, 0, 0])
        }
        const center = async (q, id) => {
          const b = await page.locator(q).boundingBox()
          assert.ok(b, q)
          return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
        }
        const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
        for (const mount of [0, 11]) {
          h.equipped = mount
          h.mounts = [mount]
          await page.waitForTimeout(200)
          await tap('.a6')
          await page.waitForFunction((n) => fixtureHero().riding === n, mount)
          await neutral()
          const pad = await center('#stick', 1),
            boost = await center('#boost', 2)
          await touch('touchStart', pad)
          pad.y -= 40
          await touch('touchMove', pad)
          await page.waitForTimeout(540)
          const speed = h.speed
          assert.ok(speed > 3 && !h.boosting)
          await touch('touchStart', pad, boost)
          await page.waitForTimeout(470)
          assert.ok(h.boosting && h.speed > speed * 1.15, 'Boost ' + mount + ' ' + speed + ' -> ' + h.speed)
          await touch('touchEnd', pad)
          await neutral()
          await touch('touchEnd')
          await wait(() => fixtureHero().cds[6] === 0)
          await tap('#ride')
          await wait(() => fixtureHero().riding === -1 && fixtureHero().cds[6] === 0)
          await place({ x: 1, z: 9 })
        }
        const left = await center('#stick', 1)
        let right
        const start = async (q) => {
          right = await center(q, 2)
          await touch('touchStart', left, right)
        }
        // Chrome dispatches the contacts in a touchEnd list as released.
        const up = async () => {
          await touch('touchEnd', right)
        }
        const moving = () => assert.ok(realm.inputs.get(h.id).z > 0.22, 'walking stopped')
        await touch('touchStart', left)
        left.y -= 19
        await touch('touchMove', left)
        await page.waitForTimeout(180)
        moving()
        await start('.a6')
        await wait(() => fixtureHero().flying)
        moving()
        await up()
        await start('#jump')
        await page.waitForTimeout(220)
        assert.equal(realm.inputs.get(h.id).lift, 1)
        await shot('mounted')
        await check('mounted', hud)
        await up()
        await start('#lower')
        await page.waitForTimeout(160)
        assert.equal(realm.inputs.get(h.id).lift, -1)
        moving()
        await up()
        await start('#boost')
        await wait(() => fixtureHero().boosting)
        moving()
        await up()
        await start('[data-cast="0"]')
        await wait(() => fixtureHero().castMount === 13)
        moving()
        await up()
        await start('#ride')
        await wait(() => fixtureHero().riding === -1)
        moving()
        await up()
        await start('#jump')
        await page.waitForTimeout(135)
        assert.equal(realm.inputs.get(h.id).lift, 1)
        moving()
        await up()
        const received = []
        const act = realm.act
        realm.act = function (id, k, ...args) {
          if (id === h.id && typeof k === 'number') received.push(k)
          return act.call(this, id, k, ...args)
        }
        try {
          for (const skill of [0, 1, 2, 3, 4, 7]) {
            await start('.a' + skill)
            await page.waitForTimeout(110)
            assert.equal(received.shift(), skill)
            moving()
            await up()
          }
        } finally {
          realm.act = act
        }
        await touch('touchEnd')
        await page.waitForTimeout(200)
        assert.equal(realm.inputs.get(h.id).z, 0)
      } else {
        await tap('.a6')
        await wait(() => fixtureHero().flying)
        await shot('mounted')
        await check('mounted', hud)
        await wait(() => fixtureHero().cds[6] === 0)
        await tap('#ride')
        await wait(() => fixtureHero().riding === -1)
      }
      if (proof && !process.env.SKIP_COMBAT) {
        await place({ x: 238, z: 213 })
        const guests = roles.slice(1).map((role, i) => {
          const id = 'guest' + role,
            job = paths[role][0].id
          const p = realm.join(id, { ...starter('Star' + role), role, level: 30, advancedJobId: job })
          const x = h.x + [-3, 3, 1.8][i],
            z = h.z - [2, 2, 6][i]
          Object.assign(p, { x, z, y: floorAt(x, z), hp: 700, yaw: Math.PI })
          Object.assign(p.growth.gear[0], { job: role, tier: 3, plus: 10 })
          return p
        })
        await wait(
          () =>
            JSON.parse(document.querySelector('#world').dataset.peers).filter((p) => p[4] === 10 && p[6])
              .length >= 3,
        )
        if (!mobile) {
          // The LAN server sends its roster separately from world snapshots.
          // Keep the simulated party in sync when a peer's HP refreshes that roster.
          await wait(() => fixtureRoster().peers.length === 3)
          await page.evaluate(() => {
            const party = fixtureWorld()
              .heroes.filter((p) => p.advancedJobId)
              .map(({ name, role, level }) => ({ name, role, level }))
            const sync = () => {
              fixtureRoster().party = party
              window.partyFrame = requestAnimationFrame(sync)
            }
            sync()
          })
          await wait(() => document.querySelectorAll('#party .partyJob').length === 4)
          assert.match(await page.innerText('#party'), /Vanguard Bulwark/)
          assert.match(await page.innerText('#party'), /Deadeye Marksman/)
          await shot('party')
          await page.evaluate(() => {
            cancelAnimationFrame(window.partyFrame)
            fixtureRoster().party = []
          })
          const [x, y] = await page.evaluate(() =>
            JSON.parse(document.querySelector('#world').dataset.peers).find((p) => p[4] === 10 && p[6]),
          )
          await page.mouse.click(x, y)
          await tap('[data-social="6"]')
          await page.waitForSelector('#peerInspect canvas')
          assert.match(
            await page.innerText('#peerInspect header'),
            /Deadeye Marksman|Pyromancer|Shadow Burst/i,
          )
          await shot('inspect')
          await tap('#peerInspect header button')
          await key('Escape')
          if (await page.isVisible('#content.settings')) await close()
        }
        const foe = realm.foes.find((f) => f.level === 26)
        Object.assign(foe, {
          x: h.x,
          z: h.z - 2,
          y: h.y,
          hp: 100000,
          max: 100000,
          wait: 0,
          home: { x: h.x, z: h.z - 2 },
        })
        await tap('#auto')
        await wait(() => fixtureHero().cds[0] > 0)
        for (const panel of ['j', 'k', 'm', 'b', 'c']) {
          await key(panel)
          await page.waitForSelector('#overlay:not([hidden])')
          const hp = foe.hp
          for (let tries = 0; tries < 24 && hp === foe.hp; tries++) await page.waitForTimeout(100)
          assert.ok(foe.hp < hp, 'Combat stopped in ' + panel)
          activity.push({ width, panel, damage: hp - foe.hp })
          if (panel === 'j') await shot('battle-quests')
          await close()
        }
        const http = []
        const count = (r) => {
          if (/^https?:/.test(r.url())) http.push(r.url())
        }
        page.on('request', count)
        const stats = await page.evaluate(async () => {
          const gl = document.querySelector('#world').getContext('webgl2')
          const gpu = gl.getParameter(
            gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER,
          )
          const frames = []
          const draw = gl.drawElements
          let drew = false
          gl.drawElements = function (...args) {
            drew = true
            return draw.apply(this, args)
          }
          await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('World rendering stalled')), 15000)
            function step(t) {
              if (drew) frames.push(t)
              drew = false
              if (t - frames[0] >= 10000) {
                clearTimeout(timeout)
                resolve()
              } else requestAnimationFrame(step)
            }
            requestAnimationFrame(step)
          })
          gl.drawElements = draw
          return {
            gpu,
            preset: fixtureGraphics().current.preset,
            fps: (1000 * (frames.length - 1)) / (frames.at(-1) - frames[0]),
          }
        })
        page.off('request', count)
        console.log(width, stats, http, foe.hp)
        report.push({ width, height, ...stats, seconds: 10, mythicPlayers: guests.length + 1, http })
        assert.ok(foe.hp < 100000)
        assert.ok(stats.fps >= 59, width + ' sustained combat FPS ' + stats.fps)
        assert.deepEqual(http, [])
        await shot('combat')
        for (const p of guests) realm.leave(p.id)
      }
      console.log('passed', width)
    } catch (e) {
      await shot('failure')
      console.error(width, await page.evaluate(() => document.body.innerText.slice(0, 660)))
      throw e
    } finally {
      await page.close()
    }
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(issues, [])
} finally {
  writeFileSync(
    output + '/report.json',
    JSON.stringify({ report, errors, issues, layouts, activity }, null, 2),
  )
  await browser.close()
  await server.close()
  rmSync(dir, { recursive: true, force: true })
}
