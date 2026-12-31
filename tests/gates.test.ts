import test from 'node:test'
import assert from 'node:assert/strict'
import { Assist } from '../src/assist.ts'
import { move, spawn, starter, still, Realm } from '../src/game.ts'
import { Navigation } from '../src/interaction.ts'
import { QuestNavigator } from '../src/questNavigator.ts'
import { storyHunt } from '../src/questHunt.ts'
import { distance, floorAt, zone } from '../src/world/land.ts'
import {
  across,
  along,
  gates,
  barriers,
  localPoint,
  crossing,
  wallClearance,
  type Solid,
} from '../src/world/gates.ts'
import { moveFoe, verticalLimit } from '../src/world/gateCollision.ts'
import { slide } from '../src/world/collision.ts'

const dt = 0.025
const walls = barriers.filter((b) => b.kind !== 'span')
function faces(b: Solid) {
  const axis =
    b.x === b.gate.x && b.gate.axis === 'x'
      ? 'x'
      : b.z === b.gate.z && b.gate.axis === 'z'
        ? 'z'
        : b.w < b.d
          ? 'x'
          : 'z'
  const side = axis === 'x' ? 'z' : 'x'
  const half = axis === 'x' ? b.w : b.d
  return { axis, side, half } as const
}
for (const g of gates) {
  const parts = walls.filter((b) => b.gate === g)
  for (const riding of [-1, 0]) {
    const mode = riding < 0 ? 'foot' : 'gallop'
    test(g.id + ' · ' + mode + ' · stops and slides on every wall segment and pillar', () => {
      const r = riding < 0 ? 0.43 : 0.95
      for (const b of parts) {
        const { axis, side, half } = faces(b)
        // Sample the exposed face, including short masonry end caps at corners.
        const s =
          g.id === 'frost'
            ? -1
            : g.id === 'sunspire'
              ? axis === 'x'
                ? Math.sign(b.x - g.x)
                : b.z === -99
                  ? -1
                  : 1
              : g.direction
        for (const tangent of [0, 0.15]) {
          const p = spawn('gate', starter())
          Object.assign(p, { x: b.x, z: b.z, riding })
          const face = b[axis] + s * (half + r)
          p[axis] = face + s * 0.65
          p.y = floorAt(p.x, p.z)
          const vx = axis === 'x' ? -s : tangent,
            vz = axis === 'z' ? -s : tangent
          const message = () => JSON.stringify([b.x, b.z, face, p.x, p.y, p.z, tangent])
          let last = p[side]
          for (let i = 0; i < 10; i++) {
            move(p, { ...still(), x: vx, z: -vz, manual: true, fast: true }, dt)
            assert.ok((p[axis] - face) * s >= -1e-6, message())
            if (tangent) assert.ok(p[side] > last, message())
            last = p[side]
          }
          assert.ok(Math.abs(p[axis] - face) < 1e-6, message())
        }
      }
    })
    test(g.id + ' · ' + mode + ' · flat road, entry and return', () => {
      for (const direction of [1, -1]) {
        const p = spawn('gate', starter())
        const sign = direction * g.direction
        Object.assign(p, localPoint(g, -5 * sign), { riding, y: g.base })
        assert.equal(zone(p.x, p.z), direction > 0 ? g.from : g.to)
        let entries = 0
        for (let i = 0; i < 100 && across(g, p) * sign < 5; i++) {
          const prev = { x: p.x, z: p.z }
          move(
            p,
            {
              ...still(),
              manual: true,
              fast: true,
              x: g.axis === 'x' ? sign : 0,
              z: g.axis === 'z' ? -sign : 0,
            },
            dt,
          )
          assert.ok(across(g, p) * sign > across(g, prev) * sign)
          assert.equal(p.y, g.base)
          if (crossing(prev, p)) {
            entries++
            assert.equal(crossing(prev, p)?.name, direction > 0 ? g.to : g.from)
          }
        }
        assert.equal(entries, 1)
        assert.equal(zone(p.x, p.z), direction > 0 ? g.to : g.from)
      }
    })
  }
  test(g.id + ' · clear width, flying clearance, knockback, dash and jump', () => {
    for (let i = -5; i <= 5; i++)
      for (let j = -5; j <= 5; j++) {
        const { x, z } = localPoint(g, i, j)
        assert.equal(floorAt(x, z), g.base)
      }
    const span = barriers.find((b) => b.gate === g && b.kind === 'span')!
    assert.equal(span.bottom - g.base, 12)
    const body = { ...localPoint(g, 0), y: g.base + 5, flying: true }
    assert.ok(verticalLimit(body, span.top) + 3.8 <= span.bottom)
    for (const b of parts.filter((b) => b.kind === 'post')) {
      const offset = along(g, b)
      assert.equal(Math.abs(offset) - (g.axis === 'x' ? b.d : b.w), 6)
      const dx = g.axis === 'x' ? 10 : 0,
        dz = g.axis === 'z' ? 10 : 0
      const start = localPoint(g, -5, offset)
      for (const high of [false, true]) {
        const flyer = { ...start, y: b.top + (high ? wallClearance : -0.01), flying: true }
        slide(flyer, dx, dz)
        assert.ok(high ? across(g, flyer) > 4 : across(g, flyer) < -3)
      }
      const foe = { ...start, y: g.base }
      moveFoe(foe, dx, dz)
      assert.ok(across(g, foe) <= -2.85 + 1e-6)
      const p = Object.assign(spawn('me', starter()), start, {
        y: g.base,
        yaw: Math.atan2(dx, -dz),
        dash: 0.45,
        vy: 10,
      })
      for (let i = 0; i < 18; i++) move(p, still(), dt)
      assert.ok(across(g, p) < -2)
    }
  })
  for (const click of [false, true])
    test(
      g.id +
        (click ? ' · click' : ' · quest') +
        ' · off-axis approaches from both faces, including a flyer at lintel height',
      () => {
        for (const direction of [-1, 1])
          for (const gap of [3, 6, 11])
            for (const offset of [-12, -4, 4, 12])
              for (const riding of [-1, 0, 8]) {
                // The keep has a six-block courtyard before the central tower.
                if (g.id === 'sunspire' && (gap > 6 || Math.abs(offset) > 5)) continue
                const start = localPoint(g, gap * direction, offset),
                  goal = localPoint(g, -gap * direction, offset)
                const flying = riding === 8
                const p = Object.assign(spawn('me', starter()), start, {
                  y: floorAt(start.x, start.z) + (flying ? 10 : 0),
                  flying,
                  riding,
                })
                const pointer = new Navigation()
                const nav = new QuestNavigator(new Assist(), {
                  interact() {},
                  announce() {},
                  select() {},
                  mount() {
                    p.riding = -1
                    p.flying = false
                  },
                })
                if (click) pointer.destination = goal
                else nav.travel(p, goal, g.to)
                const via: string[] = []
                for (let i = 0; i < 850 && (pointer.destination || nav.active); i++) {
                  const m = still(),
                    prev = { x: p.x, z: p.z }
                  if (click) {
                    m.manual = true
                    pointer.steer(m, p, dt, 0)
                  } else nav.tick(dt, p, [], m)
                  move(p, m, dt)
                  const entry = crossing(prev, p)
                  if (entry) via.push(entry.gate.id)
                }
                const context = JSON.stringify([direction, gap, offset, riding, p.x, p.z])
                assert.deepEqual(via, [g.id], context)
                assert.ok(
                  !nav.active && !pointer.destination && distance(p, goal) < (click ? 0.6 : 2.65),
                  context,
                )
              }
      },
    )
  test(g.id + ' · click and quest navigation cross the portal in both directions', () => {
    for (const direction of [-1, 1])
      for (const click of [false, true]) {
        const sign = g.direction * direction
        const p = Object.assign(spawn('me', starter()), localPoint(g, -sign * 6, 4), { y: g.base })
        const goal = localPoint(g, sign * 6, -4)
        const nav = new QuestNavigator(new Assist(), {
          interact() {},
          mount() {},
          announce() {},
          select() {},
        })
        const pointer = new Navigation()
        if (click) pointer.destination = goal
        else nav.travel(p, goal, g.to)
        let crossed = false
        for (let i = 0; i < 360 && (pointer.destination || nav.active); i++) {
          const m = still(),
            prev = { x: p.x, z: p.z }
          if (click) pointer.steer(m, p, dt, 0)
          else nav.tick(dt, p, [], m)
          move(p, m, dt)
          if (crossing(prev, p)?.gate === g) {
            crossed = true
            assert.ok(Math.abs(along(g, p)) < 1, JSON.stringify([direction, click, p.x, p.z]))
          }
        }
        assert.ok(
          crossed && !nav.active && !pointer.destination && distance(p, goal) < 2.8,
          JSON.stringify([direction, click, p.x, p.z]),
        )
      }
  })
}
test('QuestNavigator reaches a live Frost Stalker via Haven, Ironwood and Frostveil', () => {
  const realm = new Realm(),
    p = realm.join('hunter', { ...starter(), quest: 7, level: 30 })
  p.journal!.stage = 1
  realm.act(p.id, 'journal', 'accept:1')
  const auto = new Assist(),
    nav = new QuestNavigator(auto, { interact() {}, mount() {}, announce() {}, select() {} })
  nav.startHunt(p, storyHunt(1)!)
  const path: string[] = []
  for (let i = 0; i < 2200 && !auto.enabled; i++) {
    const m = still(),
      prev = { x: p.x, z: p.z }
    nav.tick(dt, p, realm.foes, m)
    move(p, m, dt)
    const entry = crossing(prev, p)
    if (entry) {
      path.push(entry.gate.id)
      assert.ok(Math.abs(along(entry.gate, p)) < 1)
    }
  }
  assert.deepEqual(path, ['haven', 'ironwood', 'frost'])
  assert.equal(realm.foes.find((f) => f.id === auto.target)?.level, 11)
})

test('Auto-travel clears the roof before trying to land at a nearby destination', () => {
  const arch = barriers.find((b) => b.kind === 'span' && b.gate.id === 'ironwood')!
  const p = Object.assign(spawn('rider', starter()), {
    x: arch.x,
    z: arch.z,
    y: arch.top + wallClearance,
    riding: 8,
    flying: true,
  })
  const goal = localPoint(arch.gate, 9)
  const nav = new QuestNavigator(new Assist(), {
    mount() {
      p.riding = -1
      p.flying = false
    },
    interact() {},
    select() {},
    announce() {},
  })
  nav.travel(p, goal, 'Ironwood')
  for (let i = 0; i < 450 && nav.active; i++) {
    const m = still()
    nav.tick(dt, p, [], m)
    move(p, m, dt)
  }
  assert.ok(!nav.active && !p.flying && distance(p, goal) < 2.7)
})
