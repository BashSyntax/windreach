import assert from 'node:assert/strict'
import test from 'node:test'
import { OrthographicCamera, Vector3 } from 'three'
import { still } from '../src/game.ts'
import { FollowCamera, HuntCamera, orbitMotion } from '../src/world/camera.ts'
import { floorAt } from '../src/world/land.ts'
import { Bird } from '../src/world/haven.ts'
import { townActor } from '../src/world/townsfolk.ts'
import { knight } from '../src/world/models.ts'
import { readdirSync, readFileSync } from 'node:fs'
import { joystick, actionPad } from '../src/ui/pointerControls.ts'
import { frameExhibit } from '../src/ui/stage.ts'

const rates = [30, 60, 144]
const close = (a: number, b: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)

test('Hunt turns take the short way, respect manual orbit and preserve travel and attack facing', () => {
  const results = rates.map((fps) => {
    const camera = new HuntCamera()
    const m = { ...still(), yaw: 2.7, x: 0.3, z: 0.8, face: -1.4 }
    const heading = () => m.yaw + Math.atan2(m.x, m.z)
    const original = heading()
    for (let i = 0; i < fps; i++) {
      const turn = camera.turn(1 / fps, m.yaw, -2.4, 9, true)
      assert.ok(turn >= 0 && turn <= 2.25 / fps)
      orbitMotion(m, turn)
      close(heading(), original)
      assert.equal(m.face, -1.4)
    }
    camera.lookAround()
    for (let i = 0; i < fps; i++) assert.equal(camera.turn(1 / fps, m.yaw, 0, 7, true), 0)
    return m.yaw
  })
  assert.ok(results[0] > Math.PI && Math.max(...results) - Math.min(...results) < 0.02)
})

test('Cliff edges compress before contact, reject flicker, and recover at the same rate', () => {
  const recovered = rates.map((fps) => {
    const rig = new FollowCamera(),
      from = new Vector3(-2, 2.44, 0),
      to = new Vector3()
    const floor = (x: number, z: number) => (x >= 0 && z >= 3.6 ? 14 : 0)
    const frame = () => rig.place(from, to, 0, 0.158, 7.25, 1 / fps, () => {}, floor)
    frame()
    close(to.z, 7.25)
    let previous = to.z
    for (let i = 1; i <= fps; i++) {
      from.x = -2 + (2.5 * i) / fps
      frame()
      assert.ok(to.z <= previous + 0.001 && (previous - to.z) * fps < 60)
      if (from.x >= 0) assert.ok(to.z < 3.6)
      previous = to.z
    }
    // Let the spring settle on the safety margin before alternating contact.
    for (let i = 0; i < fps / 2; i++) frame()
    previous = to.z
    // Intermittent occlusion must not cause pumping at a corner.
    for (let i = 0; i < fps; i++) {
      from.x = i % 2 ? -1.1 : 0.1
      frame()
      close(to.z, previous, 0.002)
    }
    // Start the exit clock on a known contact frame, not the clear half
    // of the alternating sequence.
    from.x = 0.1
    frame()
    from.x = -2
    const start = to.z
    previous = start
    for (let i = 1; i <= fps / 2; i++) {
      frame()
      assert.ok(to.z >= previous - 1e-9 && to.z <= 7.25)
      if (i / fps <= 0.05) close(to.z, start)
      if (i / fps >= 0.4) assert.ok(7.25 - to.z < (7.25 - start) * 0.05)
      previous = to.z
    }
    assert.ok(to.z < 7.25)
    const result = to.z
    rig.reset()
    frame()
    close(to.z, 7.25)
    return result
  })
  assert.ok(Math.max(...recovered) - Math.min(...recovered) < 0.1)
})

test('Fast orbits in both directions along Azure Run anticipate the corner and release smoothly', () => {
  const recovered = rates.map((fps) => {
    const rig = new FollowCamera(),
      from = new Vector3(),
      to = new Vector3()
    let previous = 0,
      recoveredAt = 0
    for (let i = 0; i <= fps * 3; i++) {
      const t = i / fps,
        x = -31 + 2 * t,
        z = -53 + Math.max(0, t - 2) * 3
      from.set(x, floorAt(x, z) + 2.44, z)
      const yaw = Math.PI * (t < 2 ? 2.5 - 1.5 * Math.cos(Math.PI * t) : 1 + Math.min(1, (t - 2) * 3))
      rig.place(from, to, yaw, 0.158, 7.25, 1 / fps, () => {})
      const length = Math.hypot(to.x - x, to.z - z)
      assert.ok(to.y > floorAt(to.x, to.z))
      if (i) assert.ok(Math.abs(length - previous) * fps < 45)
      if (t === 2) assert.ok(length < 3)
      if (t > 2 && length >= 7.03 && !recoveredAt) recoveredAt = t - 2
      previous = length
    }
    close(previous, 7.25)
    assert.ok(recoveredAt > 0 && recoveredAt < 0.6)
    return recoveredAt
  })
  assert.ok(Math.max(...recovered) - Math.min(...recovered) <= 1 / 30)
})

test('Approaching the 17.5-unit cliff near Azure Run keeps the camera in front of the rock', () => {
  for (const fps of rates) {
    const rig = new FollowCamera(),
      from = new Vector3(),
      to = new Vector3()
    let previous = 7.25
    for (let i = 0; i <= fps * 2; i++) {
      const z = -49 - (3 * i) / fps
      from.set(-28, floorAt(-28, z) + 2.44, z)
      rig.place(from, to, Math.PI, 0.158, 7.25, 1 / fps, () => {})
      const length = from.z - to.z
      assert.ok(to.z > -56.25 && to.y > floorAt(to.x, to.z))
      if (i) assert.ok(Math.abs(length - previous) * fps < 5)
      previous = length
    }
    assert.ok(previous > 0.9 && previous < 1.2)
  }
})

test('Hunt follow damps motion, blends out, and resets on teleport', () => {
  const lags = rates.map((fps) => {
    const rig = new FollowCamera(),
      point = new Vector3()
    rig.follow(point, true, 0)
    for (let i = 1; i <= fps; i++) rig.follow(point.setX((6 * i) / fps), true, 1 / fps)
    const x = rig.follow(point, true, 0).x
    assert.ok(x > 5.3 && x < 5.6)
    assert.ok(rig.follow(point, false, 1 / fps).x < 5.8)
    assert.equal(rig.follow(point.setX(100), true, 1 / fps).x, 100)
    return 6 - x
  })
  assert.ok(Math.max(...lags) - Math.min(...lags) < 0.09)
})

test('Birds touch down, hop, fold both wings, then take short level steps', () => {
  const poses = rates.map((fps) => {
    const b = new Bird(9)
    const advance = (seconds: number) => {
      const frames = Math.round(seconds * fps)
      for (let i = 0; i < frames; i++) b.step(seconds / frames, [])
    }
    advance(10 - b.age + 2.6)
    close(b.y, 0.19)
    advance(0.1)
    assert.ok(b.y > 0.27 && !b.walking && !b.folded)
    advance(0.28)
    close(b.y, 0.19)
    close(b.folded, 0.5)
    assert.equal(b.stepPhase, 0)
    advance(0.7)
    assert.equal(b.mode, 'peck')
    assert.ok(b.stepPhase > 0 && b.folded === 1 && b.walking === 1 && b.y < 0.21)
    return b.x
  })
  assert.ok(Math.max(...poses) - Math.min(...poses) < 1e-8)
})

test('Hop, fold and first steps meet continuously on the ground and fountain rim', () => {
  for (const index of [8, 9]) {
    for (const boundary of [2.6, 2.8, 3.16]) {
      const bird = new Bird(index)
      bird.step(6 + (index % 5) - bird.age + boundary - 0.0001, [])
      const pose = () => [bird.y, bird.wing, bird.folded, bird.walking, bird.dip]
      const before = pose()
      bird.step(0.0002, [])
      pose().forEach((value, i) => close(value, before[i], 0.000002))
    }
  }
})

test('Both walking guides plant one shoe and advance gait by travelled distance', () => {
  for (const role of [6, 7]) {
    const results = rates.map((fps) => {
      const actor = townActor(role)
      actor.update(0, 0)
      const sole = () =>
        actor.feet.map(({ shoe }) => [-0.23, 0.14].map((z) => shoe.localToWorld(new Vector3(0, -0.13, z))))
      let min = Infinity,
        max = 0,
        steps = 0,
        travelled = 0
      for (let i = 1; i <= fps * 22; i++) {
        const before = actor.root.position.clone()
        const planted = sole()
        const prev = actor.feet.map(({ shoe }) => shoe.position.clone())
        actor.update(i / fps, 1 / fps)
        const distance = before.distanceTo(actor.root.position)
        travelled += distance
        min = Math.min(min, distance * fps)
        max = Math.max(max, distance * fps)
        const feet = actor.feet.map(({ shoe }) => shoe.position)
        const after = sole()
        close(Math.min(...feet.map((p) => p.y)), 0.13)
        for (const [j, p] of feet.entries()) {
          if (p.y !== 0.13) continue
          if (prev[j].y > 0.13) steps++
          else for (const k of [0, 1]) close(planted[j][k].distanceTo(after[j][k]), 0)
        }
      }
      close(min, 0.522, 0.001)
      close(max, 1.015, 0.001)
      assert.equal(steps, Math.floor((2 * travelled) / 1.04))
      const pose = sole()
        .flat()
        .flatMap((v) => v.toArray())
      const paused = sole()
      for (let i = 0; i < fps / 4; i++) actor.update(22, 1 / fps)
      for (const [j, [toe]] of sole().entries()) {
        close(toe.y, 0)
        close(toe.x, paused[j][0].x)
        close(toe.z, paused[j][0].z)
      }
      actor.update(22 + 1 / fps, 1 / fps)
      assert.ok(actor.feet.some(({ shoe }) => shoe.position.y > 0.13))
      return [steps, ...pose]
    })
    for (const result of results) result.forEach((value, i) => close(value, results[0][i]))
  }
})

test('Unmounted knees compress for takeoff, tuck at the apex and recover after one landing', () => {
  for (const fps of rates) {
    const rig = knight()
    let t = 0
    const pose = (vy: number, airborne = false, crouch = 0, speed = 0, attack = 0, dt = 1 / fps) =>
      rig.animate(
        (t += dt),
        dt,
        speed,
        0,
        attack,
        vy,
        0,
        0,
        crouch,
        0,
        0,
        2,
        1,
        -1,
        0,
        'straddle',
        airborne,
      )
    const knee = () => rig.knees[0].rotation.x
    pose(0, false, 0.078 - 0.024)
    assert.ok(knee() < -0.8)
    pose(0, false, 0.078 - 0.048)
    assert.ok(knee() > -0.12 && knee() < 0)
    for (let i = 0; i < fps / 3; i++) pose(8, true)
    const takeoff = knee()
    assert.equal(pose(0, true), 0)
    assert.ok(knee() < takeoff && knee() < -0.99)
    for (let i = 0; i < fps / 3; i++) pose(-7, true)
    assert.equal(pose(0), 2)
    const recover = (seconds: number) => {
      const frames = Math.ceil(seconds * fps)
      for (let i = 0; i < frames; i++) assert.equal(pose(0, false, 0, 0, 0, seconds / frames), 0)
    }
    recover(0.055)
    assert.ok(knee() < -0.98)
    recover(0.145)
    assert.ok(knee() < -0.03)
    recover(0.02)
    close(knee(), 0, 0.001)
    for (const [speed, attack] of [
      [0, 1],
      [6, 0],
    ]) {
      pose(-7, true)
      assert.equal(pose(0, false, 0, speed, attack), 2)
      for (let i = 0; i < fps * 0.06; i++) pose(0, false, 0, speed, attack)
      assert.ok(Math.max(...rig.knees.map((k) => k.rotation.x)) > -0.35)
    }
  }
})

test('Mount framing stays centred on the orbit axis for all thirteen exhibits and viewport shapes', () => {
  const camera = new OrthographicCamera()
  for (let id = 0; id < 13; id++)
    for (const aspect of [0.7, 1, 2.5, 3.5]) {
      frameExhibit(camera, id, aspect)
      assert.ok(camera.top > camera.bottom && camera.right > 0)
      close(camera.left, -camera.right)
      close((camera.right - camera.left) / (camera.top - camera.bottom), aspect)
      assert.equal(camera.zoom, 1)
    }
})

test('World input is pointer-lock free', () => {
  for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' }))
    if (file.endsWith('.ts'))
      assert.doesNotMatch(
        readFileSync('src/' + file, 'utf8'),
        /requestPointerLock|pointerlockchange|exitPointerLock/i,
      )
})
test('Isolated pad ownership, radial clamping, invalid samples and release paths', () => {
  const signal = new AbortController().signal
  let width = 92,
    left = 60,
    capture = 0
  const pad = Object.assign(new EventTarget(), {
    classList: { add() {}, remove() {} },
    setPointerCapture(id: number) {
      capture = id
    },
    hasPointerCapture(id: number) {
      return id === capture
    },
    releasePointerCapture() {
      capture = 0
    },
    getBoundingClientRect: () => ({ width, height: 92, left, top: 200 }),
    querySelector: () => ({ style: {} }),
  }) as unknown as HTMLElement
  let vector = [0, 0]
  const controller = joystick(
    pad,
    pad,
    signal,
    () => true,
    (x, y) => (vector = [x, y]),
  )
  const emit = (type: string, id = 1, x = 106, y = 246) =>
    pad.dispatchEvent(Object.assign(new Event(type), { pointerId: id, button: 0, clientX: x, clientY: y }))
  emit('pointerdown', 1, 0, 0)
  assert.equal(capture, 0)
  width = 0
  emit('pointerdown')
  assert.equal(capture, 0)
  width = 92
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    const cx = left + 46
    emit('pointerdown', 1, cx, 246)
    assert.equal(capture, 1)
    emit('pointermove', 1, cx + 1, 246)
    assert.deepEqual(vector, [0, 0])
    for (const [x, y] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
      [1, -1],
    ]) {
      emit('pointermove', 1, cx + 60 * x, 246 - 60 * y)
      const len = Math.hypot(x, y)
      close(vector[0], x / len)
      close(vector[1], y / len)
      const before = vector
      emit('pointermove', 1, 0, 0)
      emit('pointerdown', 2)
      emit('pointermove', 2, 1, 1)
      emit('pointerup', 2)
      assert.equal(vector, before)
    }
    if (end === 'blur') controller.reset()
    else emit(end)
    assert.equal(controller.owns(1), false)
    assert.deepEqual(vector, [0, 0])
    left += 100
  }
})

test('Finger 2 activates every ride and combat control on press while finger 1 walks', () => {
  const signal = new AbortController().signal
  class Control extends EventTarget {
    id = ''
    disabled = false
    closest() {
      return this
    }
    querySelector() {
      return { style: {} }
    }
    getBoundingClientRect() {
      return { left: 10, top: 10, width: 92, height: 92 }
    }
    classList = { add() {}, remove() {} }
    setPointerCapture() {}
    hasPointerCapture() {
      return false
    }
    send(type: string, pointerId: number) {
      this.dispatchEvent(
        Object.assign(new Event(type), { pointerId, clientX: 56, clientY: 19, button: 0, detail: 1 }),
      )
    }
  }
  const pad = new Control(),
    dock = new Control(),
    fired: string[] = []
  let y = 0
  const base = pad as unknown as HTMLElement
  joystick(
    base,
    base,
    signal,
    () => true,
    (_, z) => (y = z),
  )
  const buttons = actionPad(dock as unknown as HTMLElement, signal, (b) => fired.push(b.id))
  pad.send('pointerdown', 1)
  for (const [id, key] of [
    ['Mount'],
    ['jump', 'Space'],
    ['lower', 'KeyC'],
    ['boost', 'ShiftLeft'],
    ['Mount Skill'],
    ['Dismount'],
    ['Jump'],
    ['Basic Attack'],
    ['Skills'],
  ]) {
    dock.id = id
    dock.send('pointerdown', 2)
    assert.equal(fired.shift(), id)
    if (key) assert.ok(buttons.has(key))
    dock.send('pointerup', 2)
    if (key) assert.ok(!buttons.has(key))
    dock.send('click', 2)
    assert.equal(fired.length, 0)
    assert.equal(y, 1)
  }
  pad.send('pointerup', 1)
  assert.equal(y, 0)
})
