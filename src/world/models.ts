import { armorRig, mageKit, rangerKit } from './armor.ts'
import { bowRig } from './archery.ts'
import { buildMount, builders } from '../mounts/builders/index.ts'
import { forgeShape, weaponAura, lengths } from './weapon.ts'
import type { Looks } from '../cosmetics.ts'
import type { Gear } from '../progression.ts'
import { socket, saddles } from './saddle.ts'
import type { Role } from '../classes.ts'
import type { FlightPose } from './flight.ts'
import * as T from 'three'
import { Batch, bone, part, leaves, type V } from './mesh.ts'
import { random } from './land.ts'
const edge = 0xdceafa,
  dark = 0x26324c,
  navy = 0x172336,
  leather = 0x59372e,
  gold = 0xf5b841,
  sun = 0xffdf79
const aqua = 0x4cffff
// The simulation counts down from 78 ms. Only the pose runs ahead of launch.
const jumpPose = { countdown: 0.078, push: 0.048, absorb: 0.055, recovery: 0.22 }

export function knight(role: Role = 'Warrior') {
  const rogue = role === 'Assassin',
    archer = role === 'Archer',
    mage = role === 'Mage',
    ranged = archer || mage
  const steel = rogue ? 0x292038 : archer ? 0x82512e : mage ? 0x6148a2 : 0x879eb4,
    gold = rogue ? 0xbc75fb : 0xf5b841
  const red = rogue ? 0x44206b : archer ? 0x197b5b : mage ? 0x6038af : 0xd71927,
    crimson = rogue ? 0x190e2f : archer ? 0x084836 : mage ? 0x2c2059 : 0x891426
  const root = new T.Group()
  const body = part(root)
  const hips = part(body),
    torso = part(body),
    knees: T.Mesh[] = [],
    elbows: T.Mesh[] = []
  const r = random(876)
  body.scale.setScalar(0.064)
  // Keep the seat of the trousers flat against the saddle as the upper body leans.
  const seatedHip = bone(hips, (b) => b.box(0, 10.5625, 0, 7.8, 3, 5.4, navy))
  seatedHip.visible = false
  const legs: T.Mesh[] = [],
    arms: T.Mesh[] = []
  for (const s of [-1, 1]) {
    const leg = bone(
      hips,
      (b) => {
        b.box(0, -3, 0, 3.95, 6.4, 4, navy)
      },
      s * 2.42,
      11.81,
      0,
    )
    const shin = bone(
      part(leg, 0, -5.9, 0),
      (b) => {
        b.box(0, -8.8, 0, 4.35, 5.9, 4.7, leather)
        b.box(0, -6.8, 0, 4.65, 1.82, 4.96, dark)
        b.box(0, -6.2, 0, 4.74, 0.55, 5.05, gold)
        b.box(0, -10.9, -0.92, 4.52, 1.72, 6.64, navy)
        b.box(s * 2.24, -8.4, 0, 0.44, 2.18, 3.2, steel)
      },
      0,
      0,
      0,
    )
    shin.geometry.translate(0, 5.9, 0)
    knees.push(shin)
    legs.push(leg)
    const arm = bone(
      torso,
      (b) => {
        b.box(0, -2.6, 0, 3.6, 5.4, 4, dark)

        if (ranged) {
          const guard = archer && s < 0
          b.box(0, -0.54, 0, guard ? 6.3 : 4.86, 3.97, guard ? 6.34 : 5.37, guard ? leather : red)
          b.box(0, -2.31, 0, guard ? 6.45 : 5, 0.56, guard ? 6.51 : 5.59, gold)
          if (guard) b.box(0, 0.88, 0, 6.45, 1.35, 6.59, 0x426261)
          return
        }
        for (let i = 0; i < 3; i++) {
          const w = 5.98 - i * 0.62
          b.box(0, 0.55 - i * 1.52, 0, w, 1.85, w + 1.3, i === 0 ? edge : steel, 0.6)
          b.box(0, -0.21 - i * 1.52, 0, w + 0.19, 0.68, w + 1.55, i === 2 ? gold : dark)
        }
      },
      s * 6.9,
      19.95,
      0,
    )
    const fore = bone(
      arm,
      (b) => {
        b.box(0, -9.3, 0, 3.46, 3.3, 3.8, leather)
        b.box(0, -6.34, 0, 4.25, 3, 4.34, steel)
        if (mage || (archer && s < 0)) b.box(0, -6.31, 0, 4.44, 1.14, 4.51, mage ? 0x64efff : 0x387c53, 1.8)
        for (const i of [-5, -7.62]) b.box(0, i, 0, 4.42, 0.68, 4.54, gold)
      },
      0,
      -5,
      0,
    )
    fore.geometry.translate(0, 5, 0)
    elbows.push(fore)
    arms.push(arm)
  }
  const chest = bone(torso, (b) => {
    b.box(0, 16, 0, ranged ? 9.36 : 10, 10.5, 5.8, ranged ? crimson : dark)
    if (ranged) {
      for (const s of [-1, 1]) {
        b.box(s * 4.3, 21.2, 0, 2.82, mage ? 6 : 4.75, 7.34, crimson)
        b.box(s * 4.3, mage ? 23.95 : 23.37, 0, 2.96, 0.61, 7.58, gold)
        if (mage) b.box(s * 2.45, 17, -3.42, 0.73, 7.5, 0.55, gold)
      }
      if (archer)
        for (let j = 0; j < 9; j++)
          b.box(4 - j, 20 - j * 0.81, -3.58, 1.51, 1.89, 0.61, j === 4 ? gold : leather)
    }
    b.box(0, 18, 0, 10.65, 5.64, 6.24, steel)
    b.box(0, 13, 0, 10.7, 2.16, 6.6, leather)
    b.box(0, 13, -3.43, 2.4, 2.27, 0.56, gold)
    for (const s of [-1, 1]) {
      b.box(s * 5, 11.8, 0, 2.2, 4, 5.5, dark)
      b.box(s * 5.11, 10.21, 0, 2.35, 0.74, 5.7, gold)
      b.box(s * 3.81, 18, -3.26, 1, 5, 0.2, gold)
    }
    b.box(0, 21.76, 0, 11, 3.2, 8.29, red)
    b.box(-2, 21.22, 3.96, 9, 2.42, 2, crimson)
    b.box(1.35, 22.19, 4, 7.7, 1.88, 2.15, ranged ? red : 0xfa3330)
  })
  const head = bone(
    torso,
    (b) => {
      b.box(0, ranged ? 6 : 5.35, 0, 11.1, ranged ? 9.4 : 10.7, 9.59, 0xf6b77a)
      if (ranged) {
        b.box(0, 1.15, 0, 9.46, 2.69, 9.11, 0xf6b77a)
        b.box(0, 1.6, -4.63, 1.85, 0.28, 0.22, 0x924632)
      }
      for (const s of [-1, 1]) {
        b.box(s * 2.65, 4.15, -4.86, 2.3, 2.1, 0.29, 0xffeee0)
        b.box(s * 2.26, 4.24, -5.02, 1.45, 2.13, 0.32, mage ? 0x6524a9 : archer ? 0x0b785b : 0x14738f)
        if (ranged) b.box(s * 2.48, 4.72, -5.23, 0.57, 0.6, 0.21, 0xf7ffff)
        b.box(s * 2.5, 5.57, -4.92, 2.8, 0.74, 0.34, leather)
        b.box(s * 5.68, 3.21, 0, 1.24, 2.6, 2, 0xe59a69)
        b.box(s * 5.8, 2, -0.5, 1, 0.9, 1, gold)
        b.box(s * 5.49, 7.34, -1.83, 1.89, 5.8, 4.7, 0x4b281d)
      }
      b.box(0, 9.64, 0, 12.25, 4.3, 10.92, 0x43251f)
      b.box(0, 6.17, 2.93, 11.82, 7.5, 4.42, 0x452320)
      const colors = [0x61331e, 0x4d281f, 0x371e1c, 0x703921, 0x874626]
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 1.78
        const y = r() * 2.2
        b.box(x, 4.7 + y, 4.74, 2, 5.1 + r() * 2, 1.4 + r() * 1.9, colors[i % 4], 0.58)
        b.box(x, (ranged ? 8.4 : 9.32) + y, 3.61, 2.36, 4.43, 4.1 + r() * 1.9, colors[(i + 1) % 5], 0.65)
        b.box(x + 0.38, (ranged ? 9.3 : 11.1) + y, -0.72, 2.4, 2.23, 6.34, colors[(i + 2) % 5])
        b.box(x, 9.06 + (ranged ? 0.44 : 1) * y, -4.91, 2.36, 4.8, 1.79, colors[(i + 1) % 5])
      }
      if (!ranged) {
        b.box(-2.41, 13, -0.3, 4.45, 1.5, 5.44, 0x733519)
        b.box(-3.9, 14.1, 0.65, 2.2, 1.5, 2.42, 0x854626)
      }
    },
    0,
    21.42,
    0,
  )
  let hat: T.Mesh | undefined
  if (ranged || rogue) {
    hat = bone(head, (b) => {
      if (mage) {
        b.box(0, 11.6, 0, 20.2, 1.63, 17.4, crimson)
        b.box(0, 11.25, 0, 20.44, 0.46, 17.66, gold)
        for (let j = 0; j < 7; j++)
          b.box(-j * j * 0.145, 13 + j * 1.47, 0, 14 - j * 1.96, 2.2, 13 - j * 1.78, j === 1 ? gold : red)
        b.box(0, 14, -6.92, 2.23, 3, 1.72, 0x99ffff, 2)
        return
      }
      if (archer) {
        b.box(0, 11.84, 0.45, 13.52, 3.7, 13.27, red)
        b.box(0.48, 13.82, 1.15, 11.18, 1.47, 10.16, red)
        b.box(1.16, 14.59, 2.07, 8, 1, 7.6, crimson)
        b.box(0, 10.24, -0.72, 14.12, 1.23, 13.93, crimson)
        for (let i = 0; i < 5; i++)
          b.box(5.27 + 0.81 * i, 10.88 + i * 1.26, i * 0.7, 1.58, 1.94, 1.54, i < 2 ? gold : 0xb4ffe1)
        return
      }
      b.box(0, 13, 0, 14, 4, 13, red)
      b.box(0, 7.2, 5, 14, 12, 5, crimson)
      for (const side of [-1, 1]) b.box(side * 6.4, 7, 0, 2.7, 12, 12, red)
      if (rogue) {
        b.box(0, 5, -5.68, 11.7, 10, 1.9, 0x110b20)
        b.box(0, 1.4, -6.69, 10.6, 4, 1.2, 0x38214a)
        for (const side of [-1, 1]) {
          b.box(side * 2.7, 5, -6.8, 3, 1.18, 0.45, 0xff195d)
          b.box(side * 3.7, 5.8, -6.8, 1.7, 0.65, 0.5, 0xff85ce)
          b.box(side * 5.4, 8, -5.9, 2.5, 5.6, 2, red)
        }
        b.box(0, 11, -6.45, 13.6, 3, 3.2, red)
        b.box(0, 9, -7.1, 3, 3, 2, crimson)
      }
    })
    hat.name = mage ? 'Archmage hat' : archer ? 'Feathered cap' : 'Shadow hood'
  }
  chest.name = role + ' cuirass'
  const armor = armorRig(role, chest, arms, elbows, head)
  const quiver = archer ? rangerKit(torso) : undefined
  const robes = mage ? mageKit(torso, legs, elbows[0]) : undefined
  const cloak = part(torso, 0, 20.94, 3.73)
  const cloth: T.Mesh[] = []
  let parent: T.Object3D = cloak
  for (let i = 0; i < 5; i++) {
    const row = bone(
      parent,
      (b) => {
        if (rogue || i >= 3) {
          for (const side of [-1, 1]) {
            b.box(side * (2.8 + i * 0.3), -1.71, 0, 4.1, 3.7, 1.2, side < 0 ? red : crimson)
            b.box(
              side * (4.5 + i * 0.3),
              -1.71,
              0.6,
              0.64,
              3.7,
              0.5,
              !rogue ? gold : i === 4 ? 0xff2254 : 0xb84ffe,
            )
          }
          return
        }
        const width = i > 2 ? 12 : 11
        b.box(0, -1.71, 0, width, 3.64, 1.21, i < 2 ? red : crimson, 0.81)
        for (const s of [-1, 1]) {
          b.box(s * (width * 0.5 - 0.44), -1.71, 0.21, 1.18, 3.65, 1.62, crimson)
          b.box(s * (width * 0.5 - 1.15), -1.71, 0.79, 0.48, 3.6, 0.22, gold)
          b.box(s * 3, -1.71, 0.62, 1.18, 3.57, 0.22, crimson)
        }
        if (i < 3) {
          // A stepped gold kite embroidered into the cloth.
          for (let j = 0; j < 4; j++) {
            const n = i * 4 + j
            const dx = [0, 0, 1, 2, 3, 2, 1, 0, 0, 0][n]
            if (dx != null)
              for (const s of [-1, 1]) b.box(s * dx * 0.89, -0.48 - j * 0.85, 0.93, 0.97, 0.95, 0.45, sun)
            if (n === 4 || n === 5) b.box(0, -0.48 - j * 0.85, 0.89, 1.3, 1, 1.2, aqua)
          }
        }
      },
      0,
      i ? -2.96 : 0,
      0,
    )
    parent = row
    cloth.push(row)
  }
  const scarf = part(torso, -3.6, 21.64, 4.8)
  bone(scarf, (b) => {
    for (let i = 0; i < 6; i++) {
      b.box(
        -1 - i * 1.75,
        Math.sin(i * 0.99) * 0.9 - i * 0.41,
        i * 0.74,
        2.13,
        1.98 - i * 0.145,
        1.12,
        i % 2 ? red : crimson,
      )
    }
  })
  const basic = (b: Batch) => forgeShape(b, role, 0)
  const left = rogue ? bone(elbows[0], basic, 0, -4.2, 0) : undefined
  const offhand = left ? { guard: part(left, 0, 2.4, 0), tip: part(left, 0, 12, 0) } : undefined
  const blade = bone(elbows[archer ? 0 : 1], basic, 0, archer ? -5.1 : -4.2, 0)
  const orb = mage
    ? bone(
        blade,
        (b) => {
          b.box(0, 0, 0, 3, 3, 3, 0xbb7dff)
          b.box(0, 0, 0, 1.4, 5.4, 1.4, 0x90ffff)
        },
        0,
        19,
        0,
      )
    : undefined
  const holster = part(torso, 0, 18, 6.3)
  // Shared geometry, so stowing weapons adds no new vertex buffers.
  const stowed = [blade, left].flatMap((weapon, i) => {
    if (!weapon) return []
    const copy = weapon.clone()
    holster.add(copy)
    copy.position.set(i ? -4 : 4, 4, 0)
    copy.rotation.z = (i ? -1 : 1) * 2.45
    copy.scale.setScalar(mage ? 0.61 : archer ? 0.72 : 0.85)
    return [copy]
  })
  holster.visible = false
  const bow = archer ? bowRig(blade, torso, arms, elbows) : undefined
  const aura = weaponAura([blade, ...(left ? [left] : []), ...stowed], role)
  const auraMaterial = aura.material
  let equippedId = -1,
    weaponTier = 0
  const halo = mage
    ? bone(
        blade,
        (b) => {
          for (let j = 0; j < 30; j++) {
            const angle = (j * Math.PI) / 15
            b.box(4 * Math.cos(angle), 4 * Math.sin(angle), 0, 0.8, 0.8, 0.5, 0xffda49)
            b.box(5 * Math.cos(angle), 0, 5 * Math.sin(angle), 0.79, 0.61, 0.86, 0xffaa28)
          }
        },
        0,
        19,
        0,
      )
    : undefined
  if (halo) halo.visible = false
  if (orb) orb.visible = false
  const rim = bone(blade, (b) => b.box(0, 0, 0, 2.4, 2.7, 2.5, 0xffb341), 0, 0, 0)
  rim.visible = false
  const trim = [
    bone(head, (b) => {
      if (ranged) {
        const y = mage ? 9.86 : 10.91,
          z = mage ? -6.56 : -7.13
        b.box(0, y, 0, 14.72, 1.19, -2 * z, steel)
        b.box(0, y, z, 2.22, 2.34, 1.11, gold)
        b.box(0, y, z - 0.67, 1.27, 1.42, 0.55, aqua, 2)
        for (const s of [-1, 1])
          for (let i = 0; i < 3; i++) b.box(s * (1.66 + i), y + 0.51 * i, z, 1.14, 0.64, 0.59, gold)
        return
      }
      b.box(0, 9, 0, 14.5, 4, 14.5, steel)
      b.box(0, 7, -7.2, 14.6, 1, 0.8, gold)
      b.box(0, 12, 0, 2, 4, 10, red)
    }),
    bone(torso, (b) => b.box(0, 19, -5, 2.65, 3.35, 0.74, aqua)),
    ...knees.map((k) => bone(k, (b) => b.box(0, -4, 0, 5, 3, 5.8, steel))),
  ]
  const tints = [0xd8c3a5, 0x44cf84, 0x3eaafc, 0xb05ef2, 0xffb534]
  const tiers = new Int8Array(6)
  const dyes = [...trim, ...cloth].map((mesh, j) => {
    const colors = mesh.geometry.getAttribute('color'),
      base = colors.array.slice()
    const slot = [2, 4, 5, 5][j] ?? 3
    let last = -2
    return () => {
      const tier = slot === 3 && tiers[3] < 0 && tiers[1] >= 2 ? tiers[1] : tiers[slot]
      if (last === tier) return
      last = tier
      if (j < 4) mesh.visible = tier >= 0
      const tone = new T.Color(tints[tier] ?? 0xffffff)
      for (let i = 0; i < colors.count; i++) {
        const mix = tier < 0 ? 0 : slot === 3 ? 0.42 : 0.68
        const shade = Math.max(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]) ** 0.35
        colors.setXYZ(
          i,
          ...([tone.r, tone.g, tone.b].map((c, u) => base[i * 3 + u] * (1 - mix) + c * mix * shade) as V),
        )
      }
      colors.needsUpdate = true
    }
  })
  for (const m of trim) m.visible = false
  let armed = true
  function dress(gear: Gear[], looks?: Looks, hideHelmet = false) {
    tiers.fill(-1)
    for (const i of gear) if (i.worn) tiers[i.slot] = i.tier
    if (tiers[0] >= 0) tiers[0] = looks?.weapon ?? tiers[0]
    if (tiers[1] >= 0) tiers[1] = looks?.armor ?? tiers[1]
    if (hat) hat.visible = !hideHelmet
    if (hideHelmet) tiers[2] = -1
    const weapon = gear.find((i) => i.worn && !i.slot)
    armed = !!weapon
    const plate = gear.find((i) => i.worn && i.slot === 1)
    armor(tiers[1], plate?.plus ?? 0, hideHelmet)
    cloak.scale.y = archer ? (tiers[1] >= 3 ? 0.84 : 0.63) : 1
    cloth[3].visible = tiers[1] >= 2 || tiers[3] >= 0 || mage || rogue
    scarf.scale.setScalar(rogue && tiers[1] >= 3 ? 1.4 : archer ? 0.78 : 1)
    if (weapon && (equippedId !== weapon.id || weaponTier !== tiers[0])) {
      equippedId = weapon.id
      weaponTier = tiers[0]
      const shape = new Batch()
      forgeShape(shape, role, weaponTier)
      if (weaponTier)
        for (let j = 0; j < 1 + (weapon.id % 3); j++)
          shape.box(0, -1.6 + j * 0.74, 0, 1.52, 0.29, 1.64, weapon.id % 2 ? 0xffc859 : 0xdafaff)
      aura.replace(shape.mesh().geometry)
      tip.position.y = mage ? 19 : rogue ? 12 + weaponTier : lengths[weaponTier]
      if (offhand) {
        tip.position.z = [0, 0.3, 2, 0.4, 2.22][weaponTier]
        offhand.tip.position.copy(tip.position)
      }
      if (orb) {
        orb.visible = true
        const colors = orb.geometry.attributes.color
        const c = new T.Color([0xffffff, 0x34ff91, 0x29bdff, 0xcf53ff, 0xffc32e][weaponTier])
        for (let j = 0; j < colors.count; j++) colors.setXYZ(j, c.r * 2, c.g * 2, c.b * 2)
        colors.needsUpdate = true
      }
      if (halo) halo.visible = weaponTier === 4
    }
    blade.visible = armed && !holster.visible
    if (left) left.visible = blade.visible
    for (const c of stowed) c.visible = armed
    for (const dye of dyes) dye()
  }
  const guard = part(blade, 0, 3.8, 0),
    tip = part(blade, 0, rogue ? 12 : 18.55, rogue ? 1.6 : 0)
  const up = new T.Vector3(0, 1, 0),
    direction = new T.Vector3(),
    local = new T.Quaternion()
  const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1)
  let stride = 0,
    gait = 0,
    air = 0,
    landingTime = Infinity,
    landingWeight = 0,
    fall = 0
  const springs = new Float32Array(cloth.length)
  function animate(
    t: number,
    dt: number,
    speed: number,
    ride: number,
    attack: number,
    vy: number,
    turn: number,
    dash: number,
    crouch: number,
    aim: number,
    skill: number,
    age: number,
    stage: number,
    seatId = -1,
    enhancement = 0,
    riderPose: (typeof saddles)[number]['riderPose'] = 'straddle',
    aboveGround = false,
    particles = 1,
  ) {
    const k = 1 - Math.exp(-14 * dt)
    const old = stride
    stride += dt * Math.min(15, speed * 1.6)
    gait += (Math.min(1, speed / 6) * (1 - ride) - gait) * k
    // Clearance keeps the float pose through a zero-velocity apex.
    const airborne = ride < 0.2 && (aboveGround || Math.abs(vy) > 0.35)
    const landed = !airborne && fall < -4 && vy === 0 && ride < 0.2
    fall = ride < 0.2 ? vy : 0
    if (airborne || ride || crouch) landingTime = Infinity
    else if (landed) {
      landingTime = 0
      landingWeight = 1
    } else landingTime += dt
    air += (Number(airborne) - air) * (1 - Math.exp(-dt * (airborne ? 16 : 32)))
    // Once locomotion or an attack takes over, don't reapply the squash
    // between successive swings or when movement ends early.
    const { countdown, push: pushTime, absorb, recovery } = jumpPose
    if (landingTime > 0 && landingTime < recovery)
      landingWeight *= Math.exp(-28 * dt * Math.min(1, speed / 4 + Math.abs(attack) * 2))
    const land =
      landingWeight *
      smooth(landingTime / absorb) *
      (1 - smooth((landingTime - absorb) / (recovery - absorb)))
    const windup = (countdown - crouch) / pushTime
    const push = (1 - ride) * Math.sin(Math.PI * T.MathUtils.clamp(windup, 0, 1))
    const bend = push * 0.44 + land * 0.54
    const extension = (1 - ride) * smooth(windup * 2 - 1) * smooth(crouch / (countdown - pushTime))
    const rise = air * smooth(vy / 8) + extension * 0.5
    const apex = airborne ? air * (1 - smooth(Math.abs(vy) / 7)) : 0
    const walk = Math.sin(stride) * gait * (1 - air) * (1 - bend),
      sprint = Math.min(1, speed / 10) * gait
    body.scale.y = 0.064 * (1 - 0.045 * bend + 0.026 * rise)
    // Drop the pelvis by the amount lost to flexion so boots stay planted.
    body.position.y =
      -0.34 * ride + 0.018 * Math.sin(t * 2.7) + Math.abs(walk) * 0.1 - 0.75 * (1 - Math.cos(bend))
    body.rotation.x = -0.2 * ride - 0.18 * sprint - 0.35 * dash - 0.08 * air - 0.24 * bend
    body.rotation.z = turn * 0.21 * (1 - ride)
    hips.rotation.y = walk * 0.19
    torso.rotation.set(0, -walk * 0.22 + attack * 0.95, 0)
    head.rotation.y = 0.07 * Math.sin(t * 1.31) + turn * 0.49 - torso.rotation.y * 0.55
    head.rotation.x = -aim * 0.42
    legs.forEach((leg, i) => {
      const s = i ? 1 : -1
      leg.rotation.x =
        0.9 * ride +
        walk * s * 0.76 +
        bend +
        air * (0.22 + s * 0.14) +
        rise * (0.05 + s * 0.25) +
        apex * (0.36 + s * 0.18)
      leg.rotation.z = s * (0.033 + ride * 0.61)
      knees[i].rotation.x =
        -Math.max(0, -Math.cos(stride) * s) * gait * (1 - air) * (1 - bend) * 0.76 -
        2 * bend -
        air * 0.39 -
        rise * 0.21 -
        apex * 0.64 -
        ride * 0.82
      arms[i].rotation.x = ride * 1.07 - walk * s * 0.7 + (i ? attack * 1.56 : -attack * 0.42)
      arms[i].rotation.x += (rise * 0.36 - bend * 0.44) * (1 - attack)
      arms[i].rotation.z =
        s * (0.13 + 0.04 * Math.sin(t * 2.7) + air * 0.66 + apex * 0.27) + (i ? attack * 0.58 : 0)
      elbows[i].rotation.x = 0.1 + sprint * 0.58 + Math.abs(attack) * 0.51
    })
    arms[1].rotation.z += 0.32
    // Solve in facing space, then cancel the animated forearm transform.
    // The grip stays in the palm even during counter-rotation and sprinting.
    const spin = skill === 1 ? smooth(age / 0.61) : 0
    const active = skill === 7 ? (age < 0.15 ? 1 : age < 0.31 ? 2 : 3) : skill === 3 ? 3 : stage
    const clock = skill === 7 ? age - (active === 1 ? 0 : active === 2 ? 0.15 : 0.31) : age
    const wind =
      skill === 7 ? 0.055 : skill === 3 ? 0.43 : active === 3 ? 0.19 : active === 2 ? 0.075 : 0.095
    const strike = smooth((clock - wind) / (skill === 7 ? 0.09 : skill === 3 ? 0.22 : 0.14))
    const duration =
      skill === 7 && active < 3 ? 0.285 : skill === 3 ? 0.91 : skill === 4 ? 0.85 : wind + 0.29
    const weight = smooth(clock / wind) * (1 - smooth((clock - duration + 0.14) / 0.14))
    const side = active === 3 || skill === 4 ? 0 : active === 2 ? -1 : 1
    let elevation = 0.314 + 0.025 * Math.sin(t * 2),
      azimuth = 0
    if (skill === 0 || skill === 7 || skill === 3 || skill === 4) {
      const high = active === 3 || skill === 4
      const cut = skill === 4 ? 0 : strike
      torso.rotation.y = -walk * 0.1 + side * (cut - 0.5) * 1.6 * weight
      arms[1].rotation.x = T.MathUtils.lerp(
        0.23 + arms[1].rotation.x * 0.48,
        (high ? 2.65 : 1.95) - cut * 1.52,
        weight,
      )
      arms[1].rotation.z = 0.49 + weight * (side * (1 - cut * 2) * 0.85 - (high ? 0.82 : 0))
      elbows[1].rotation.x = 0.42 + weight * 0.18
      azimuth = side * (1 - 2 * cut) * weight * 0.98
      elevation += weight * ((high ? 1.16 : 0.62) - cut * (high ? 2.1 : 1.46))
    } else if (skill === 1) {
      const reach = Math.sin(spin * Math.PI)
      torso.rotation.y = spin * Math.PI * 4
      arms[1].rotation.z = 0.16 + reach * 1.36
      elevation -= reach * 0.29
      azimuth = reach * 1.55 - spin * Math.PI * 4
    } else if (skill === 2) {
      torso.rotation.y = attack * 0.5
      elevation -= Math.abs(attack) * 0.33
    }
    direction.set(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      -Math.cos(azimuth) * Math.cos(elevation),
    )
    if (ranged) {
      const draw = age < 0.45 ? Math.sin((Math.PI * age) / 0.45) : 0
      torso.rotation.y = (archer ? 0.32 : 0.05) + draw * 0.17
      arms[1].rotation.set(1.18 + 0.23 * draw, 0, 0.2)
      arms[0].rotation.set(0.44 + draw * 0.78, 0, -0.25)
      elbows[0].rotation.x = draw * 0.7
      direction.set(0, 1, mage ? -0.4 - 0.48 * draw : 0).normalize()
      if (mage) {
        const lift = skill === 3 || skill === 7 || skill === 4
        const thrust = age < 0.42 ? Math.sin(Math.PI * smooth(age / 0.42)) : 0
        const slam = skill === 2 ? thrust : 0
        torso.rotation.y = 0.05 + thrust * (stage === 2 ? -0.36 : 0.22)
        arms[1].rotation.x += thrust * (lift ? 1.12 : skill === 2 ? -0.98 : 0.43)
        arms[0].rotation.x += lift ? thrust * 0.65 : 0
        body.position.y -= slam * 0.15
        direction
          .set(
            0.56 - 0.72 * thrust,
            1 + thrust * (lift ? 1 : -0.82),
            -0.29 + thrust * (lift ? 0.36 : skill === 2 ? 0.13 : -1),
          )
          .normalize()
        tip.position.y = 19 + 0.64 * Math.sin(t * 3)
      }
      if (mage) {
        arms[1].rotation.x += 0.072 * Math.sin(t * 2.76)
        elbows[0].rotation.x += 0.52
      }
      if (orb) {
        orb.rotation.set(0.77, t * 2, 0.77)
        orb.position.y = 19 + 0.64 * Math.sin(t * 3)
        orb.scale.setScalar((0.44 + weaponTier * 0.2) * (1 + draw * 0.45 + 0.08 * Math.sin(t * 5)))
        if (halo) halo.rotation.set(0.55 + t * 0.7, t * 1.3, t * 0.6)
      }
      if (archer && skill === 2 && age < 0.36) body.rotation.x += 2 * Math.PI * smooth(age / 0.36)
    }
    if (left) {
      const duration = skill === 7 ? 0.78 : skill === 2 ? 0.46 : skill === 1 ? 0.38 : 0.31
      const t = Math.min(1, age / duration),
        pulse = Math.sin(t * Math.PI)
      const spin = (skill === 0 && stage === 2) || skill === 7
      const thrust = skill === 0 && stage === 3
      const cut = Math.sin(t * Math.PI * (skill === 2 ? 8 : skill === 7 ? 10 : 2)) * pulse
      torso.rotation.y = spin ? Math.PI * 2 * smooth(t) : cut * 0.46
      head.rotation.y = -cut * 0.24
      hips.rotation.y = spin ? torso.rotation.y : walk * 0.18
      body.position.y -= spin ? 0.21 * pulse : 0
      body.rotation.x -= thrust ? 0.55 * pulse : 0.14
      for (let j = 0; j < 2; j++) {
        const side = j ? 1 : -1
        arms[j].rotation.set(
          0.58 + 0.83 * pulse + walk * 0.26 * side,
          0,
          side * (0.25 + (spin ? 0.8 * pulse : cut * 0.5)),
        )
        elbows[j].rotation.x = 0.31 + 0.17 * pulse
        const sweep = side * (spin ? 1.36 * pulse : thrust ? -0.12 * pulse : cut * 1.55)
        direction.set(Math.sin(sweep), 0.13 + side * cut * 0.79, -Math.cos(sweep)).normalize()
        local
          .copy(body.quaternion)
          .multiply(torso.quaternion)
          .multiply(arms[j].quaternion)
          .multiply(elbows[j].quaternion)
          .invert()
        const knife = j ? blade : left
        knife.quaternion.setFromUnitVectors(up, direction).premultiply(local)
      }
    }
    if (!left && !archer) {
      local
        .copy(body.quaternion)
        .multiply(torso.quaternion)
        .multiply(arms[1].quaternion)
        .multiply(elbows[1].quaternion)
        .invert()
      blade.quaternion.setFromUnitVectors(up, direction).premultiply(local)
    }
    cloth.forEach((m, i) => {
      const target =
        (i ? 0 : -0.17 - Math.min(1, speed * 0.047) - ride * 0.26) +
        0.084 * Math.sin(t * 4 - i * 0.93) +
        0.012 * vy
      const step = Math.min(dt, 0.032)
      springs[i] += ((target - m.rotation.x) * 185 - springs[i] * 20) * step
      m.rotation.x += springs[i] * step
      m.rotation.z = (i ? 0 : -0.13) + 0.04 * Math.cos(t * 3 - i * 0.6) - turn * 0.13
    })
    const seat = saddles[seatId]
    seatedHip.visible = !!seat && riderPose !== 'stand_surf'
    holster.visible = !!seat
    blade.visible = armed && !seat
    if (left) left.visible = blade.visible
    robes?.(t, age < 0.5 ? Math.sin(age * Math.PI * 2) : 0, !!seat)
    aura.update(t, enhancement, particles)
    rim.visible = enhancement === 10
    if (seat) {
      body.scale.y = 0.064
      body.rotation.set(0, 0, 0)
      const surfing = riderPose === 'stand_surf',
        throne = riderPose === 'throne_sit'
      // The bent front and rear knees put both boot soles on the page.
      body.position.y = surfing ? -0.064 * (11.81 - 5.9 * Math.cos(0.19) - 5.86) : -0.58
      hips.rotation.y = 0
      torso.rotation.set(-seat.tilt, 0, 0)
      // Pivot the lean around the belt, never the rider's feet.
      torso.position.set(0, 10 * (1 - Math.cos(seat.tilt)), 10 * Math.sin(seat.tilt))
      head.rotation.y = 0
      cloth[0].rotation.x = -1.13
      for (let j = 1; j < cloth.length; j++) cloth[j].rotation.x = -0.045 + 0.025 * Math.sin(t * 3 - j)
      for (let j = 0; j < 2; j++) {
        const side = j ? 1 : -1,
          leg = legs[j]
        leg.position.z = surfing ? side * 3.7 : 0
        if (surfing) {
          leg.position.x = side * 4.6
          leg.rotation.set(0.19, 0, 0)
          leg.scale.y = knees[j].parent!.scale.y = 1
          knees[j].rotation.set(-0.19, 0, 0)
          arms[j].rotation.set(0.32 + side * 0.26, 0, side * (1.05 + turn * 0.26 * side))
          elbows[j].rotation.x = 0.24
          continue
        }
        leg.position.x = side * 3.8
        leg.rotation.set(1.52, 0, side * seat.legSpreadAngle)
        leg.scale.y = (seat.width + 0.178 - 0.243) / (0.064 * 5.9 * Math.sin(seat.legSpreadAngle))
        knees[j].parent!.scale.y = 1 / leg.scale.y
        knees[j].quaternion.copy(leg.quaternion).invert()
        arms[j].rotation.set(throne ? 1.16 : 1.05, 0, side * (throne ? 0.38 : 0.19))
        elbows[j].rotation.x = throne ? 0.55 : 0.28
      }
    } else {
      torso.position.set(0, 0, 0)
      for (let j = 0; j < 2; j++) {
        legs[j].position.z = 0
        legs[j].position.x = (j ? 1 : -1) * 2.42
        legs[j].scale.y = 1
        knees[j].parent!.scale.y = 1
        knees[j].rotation.set(knees[j].rotation.x, 0, 0)
      }
    }
    if (bow) {
      const stance = bow.animate(t, age, skill, stage, weaponTier, walk, !!seat)
      if (!seat) {
        head.rotation.y = -torso.rotation.y * 0.94
        hips.rotation.y -= 0.27 * stance
        legs[0].rotation.x += stance * (stage === 2 ? 0.38 : 0.19)
        legs[1].rotation.x -= stance * 0.18
        body.rotation.x -= stage === 3 ? 0.077 * stance : 0
      }
    }
    scarf.rotation.z = 0.12 + 0.16 * Math.sin(t * 3.6)
    scarf.rotation.y = 0.17 * Math.sin(t * 2) + turn
    return landed
      ? 2
      : gait > 0.35 && air < 0.2 && Math.floor(old / Math.PI) !== Math.floor(stride / Math.PI)
        ? 1
        : 0
  }
  return {
    root,
    animate,
    guard,
    tip,
    dress,
    auraMaterial,
    blade,
    chest,
    bow,
    quiver,
    glitter: aura.glitter,
    offhand,
    hips,
    seatedHip,
    torso,
    head,
    arms,
    elbows,
    legs,
    knees,
    holster,
    weapon: rogue ? 'Twin daggers' : archer ? 'Longbow' : mage ? 'Crystal staff' : 'Greatsword',
  }
}
export function dragon(id = -1) {
  if (!builders[id]) return legacyDragon(id)
  const model = buildMount(id)
  return {
    ...model,
    animate(
      t: number,
      boost = 0,
      turn = 0,
      _pose?: FlightPose,
      speed = boost * 16,
      dt = 1 / 60,
      air = 0,
      cast = false,
    ) {
      model.animate(t, speed, dt, turn, air, cast)
    },
  }
}

// Skywing, Aurelion and the ambient Haven dragon predate the Astral Mount Orb.
export function legacyDragon(id = -1) {
  const root = new T.Group(),
    frame = part(root)
  const [blue, ridge, black, ice] = (
    {
      8: [0x22192e, 0x4f213e, 0x140e22, 0xff2240],
      9: [0xfff7dd, 0xe49b31, 0x944221, 0xffec57],
    } as Record<number, number[]>
  )[id] ?? [0x193554, 0x325b81, 0x102038, 0x4dd4ed]
  bone(frame, (b) => {
    b.box(0, 0, 0, 1.51, 1.38, 2.91, blue)
    b.box(0, -0.51, 0, 1.19, 0.61, 2.32, 0xb39769)
    b.box(0, 0.79, 0, 1.44, 0.32, 1.35, leather)
    for (const s of [-1, 1]) {
      b.box(s * 0.75, 0.04, 0, 0.21, 1.1, 0.31, gold)
      b.box(s * 0.62, -0.55, 1, 0.7, 0.9, 1.14, ridge)
      b.box(s * 0.68, -0.99, 1.36, 0.48, 0.54, 1.22, black)
      b.box(s * 0.63, -0.56, -1.1, 0.45, 0.87, 0.64, blue)
      for (let i = 0; i < 3; i++) b.box(s * 0.66 + (i - 1) * 0.18, -1.19, 1.93, 0.12, 0.25, 0.46, sun)
    }
  })
  const spine: T.Mesh[] = []
  let base: T.Object3D = frame
  for (let i = 0; i < 6; i++) {
    const segment = bone(
      base,
      (b) => {
        const w = 1.21 - i * 0.1
        b.box(0, 0, 0, w, 1.25 - i * 0.077, 0.86, i % 2 ? blue : ridge)
        b.box(0, 0.73, 0.18, 0.16, 0.64, 0.38, ice)
        b.box(0, -0.47, -0.15, w * 0.71, 0.32, 0.72, 0xd8b978)
      },
      0,
      i ? 0.183 : 0.11,
      i ? -0.34 : -1.19,
    )
    base = segment
    spine.push(segment)
  }
  const head = bone(
    base,
    (b) => {
      if (id === 9)
        for (let j = 0; j < 16; j++) {
          const a = (j * Math.PI) / 8
          b.box(Math.sin(a) * 1.34, 0.52 + Math.cos(a) * 1.34, 0.61, 0.21, 0.21, 0.22, j % 2 ? gold : ice)
        }
      b.box(0, 0, 0, 1.18, 0.93, 1.24, blue)
      b.box(0, -0.18, -0.75, 0.88, 0.58, 0.93, ridge)
      b.box(0, -0.49, -0.59, 0.86, 0.16, 1.29, sun)
      for (const s of [-1, 1]) {
        b.box(s * 0.57, 0.05, -0.29, 0.12, 0.21, 0.42, ice)
        b.box(s * 0.59, 0.23, -0.25, 0.17, 0.18, 0.68, ridge)
        for (let j = 0; j < (id === 9 ? 7 : 5); j++)
          b.box(
            s * (0.42 + j * 0.093),
            0.42 + 0.132 * j,
            0.22 + j * 0.223,
            0.32 - j * 0.045,
            0.34 - j * 0.022,
            0.53,
            j < 2 ? gold : sun,
          )
      }
    },
    0,
    0.175,
    -0.29,
  )
  const tail: T.Mesh[] = []
  let parent: T.Object3D = frame
  for (let i = 0; i < 12; i++) {
    const w = 1.12 - i * 0.083
    const seg = bone(
      parent,
      (b) => {
        b.box(0, 0, 0.23, w, w * 0.86, 0.55, i % 2 === 0 ? blue : ridge)
        if (id === 9 && i >= 8)
          for (const s of [-1, 1])
            b.box(s * 0.17 * (i - 7), 0.04, 0.43, 0.27, 0.14, 1.1, i % 2 ? ice : gold)
        b.box(0, w * 0.52, 0.27, 0.138, w * 0.58, 0.21, ice)
        if (i === 11) b.box(0, 0, 0.55, 0.55, 0.17, 0.76, 0x16bac9)
      },
      0,
      0,
      i === 0 ? 1.24 : 0.458,
    )
    tail.push(seg)
    parent = seg
  }
  const tipsWorld: T.Group[] = []
  const wings: T.Group[] = []
  for (const s of [-1, 1]) {
    const shoulder = part(frame, s * 0.55, 0.4, -0.93)
    const outer = part(shoulder, s * 2.01, 0.91, -0.48)
    wings.push(shoulder, outer)
    const web = new Batch()
    const joint: V = [s * 2, 0.91, -0.48]
    web.quad([0, 0, 0], joint, [s * 2, -0.08, 2.55], [0, -0.2, 2.17], id < 0 ? 0x167394 : ridge)
    shoulder.add(web.mesh(leaves))
    bone(shoulder, (b) => {
      for (let j = 0; j < 7; j++)
        b.box(s * j * 0.33, j * 0.147, -j * 0.081, 0.54, 0.42, 0.52, j === 5 ? gold : blue)
    })
    const wing = new Batch()
    const tips: V[] = [
      [0, -1, 3.03],
      [s * 1.74, -1.32, 4],
      [s * 3.16, -1.04, 3.47],
      [s * 4.57, -0.72, 2.63],
      [s * 5.43, -0.47, 1.27],
    ]
    for (let i = 0; i < tips.length; i++) {
      const tip = tips[i]
      if (i) {
        const v = tips[i - 1]
        const middle: V = [(v[0] + tip[0]) * 0.44, (v[1] + tip[1]) * 0.37, (v[2] + tip[2]) * 0.396]
        wing.quad(
          [0, 0, 0],
          v,
          middle,
          tip,
          id < 0 ? (i % 2 ? 0x118ab3 : 0x17618b) : i % 2 ? ridge : blue,
          0.7,
          1.3,
        )
      }
      const n = i === 4 ? 16 : 10
      for (let j = 0; j <= n; j++) {
        const k = j / n,
          w = (1.06 - k) * 0.26 + 0.08
        wing.box(
          tip[0] * k,
          tip[1] * k,
          tip[2] * k,
          Math.max(w, 0.41),
          w,
          0.38,
          i === 4 && j === 4 ? gold : black,
        )
      }
    }
    for (let i = 0; i < 4; i++)
      wing.box(s * 0.083 * i, 0.17 * i, -0.174 * i, 0.26 - i * 0.043, 0.26, 0.41, sun)
    const tip = part(outer)
    tip.add(wing.mesh(leaves))
    tipsWorld.push(part(tip, s * 5.43, -0.47, 1.27))
  }
  // Only the eyes and dorsal crystal vertices brighten. Keep the shared material.
  const accents = [head, ...spine, ...tail].map((mesh) => {
    const colors = mesh.geometry.attributes.color
    const indices = []
    for (let i = 0; i < colors.count; i++)
      if (colors.getZ(i) > 0.5 && colors.getX(i) < 0.12) indices.push(i)
    return { colors, indices, base: colors.array.slice() }
  })
  let intensity = 0
  function animate(t: number, boost = 0, turn = 0, pose?: FlightPose) {
    const a = pose?.phase ?? t * 3.7,
      climb = pose?.climb ?? 0,
      dive = pose?.dive ?? 0
    const fold = pose?.fold ?? 0,
      flap = pose?.amplitude ?? 1 - boost * 0.94
    const thrust = pose?.thrust ?? 0
    const beat = a - (0.26 + 0.25 * climb) * Math.sin(a)
    const stream = Math.max(dive, boost)
    const glow = boost + thrust * 0.5
    if (Math.abs(intensity - glow) > 0.025 || (glow < 0.01 && intensity > 0.01)) {
      intensity = glow
      for (const { colors, indices, base } of accents) {
        for (const i of indices)
          colors.setXYZ(
            i,
            base[i * 3] + glow * 3.1,
            base[i * 3 + 1] + glow * 1.65,
            base[i * 3 + 2] + glow * 0.58,
          )
        colors.needsUpdate = true
      }
    }
    frame.position.y = Math.sin(a) * 0.14 * flap + 0.09 * climb
    frame.rotation.x = 0.044 * Math.sin(a + 0.3) * flap + 0.065 * climb - 0.095 * thrust
    frame.rotation.y = 0.036 * Math.sin(a) * (1 - stream) + turn * 0.19
    spine.forEach((joint, i) => {
      joint.position.z = i ? -0.34 - stream * 0.095 : -1.19
      joint.position.y = i ? 0.183 - 0.15 * stream : 0.11
      joint.rotation.y = (turn * 0.047 + 0.019 * Math.sin(a - 0.35 * i)) * (1 - stream)
      joint.rotation.x = 0.012 * Math.sin(a - i * 0.48) * flap + 0.022 * climb
    })
    head.rotation.y = (0.13 * Math.sin(t * 1.6) + turn * 0.54) * (1 - stream)
    head.rotation.x = 0.07 * climb - 0.035 * dive
    wings.forEach((wing, i) => {
      const s = i < 2 ? -1 : 1,
        outer = i % 2,
        phase = beat - outer * 0.72
      const recovery = Math.max(0, Math.cos(phase))
      const snap = pose
        ? 0.775 * Math.sin(2 * Math.PI * T.MathUtils.clamp((pose.launch - 0.016 * outer) / 0.22, 0, 1))
        : 0
      wing.rotation.order = 'YXZ'
      wing.rotation.z =
        s *
        ((Math.sin(phase) * 0.42 + 0.04) * flap + snap * (outer ? 0.72 : 1) - fold * (outer ? 0.22 : 0.12))
      wing.rotation.y = -s * ((outer ? 0.63 : 0.48) * fold + (0.13 + 0.19 * climb) * recovery * flap)
      if (outer) {
        wing.children[0].rotation.z =
          s * (0.16 * Math.sin(beat - 1.38) * flap + 0.052 * Math.sin(31 * t + i) * stream)
        wing.children[0].scale.z = 1 - 0.46 * fold
      }
    })
    tail.forEach((m, i) => {
      m.rotation.y =
        (0.078 * Math.sin(t * 2 - i * 0.38) - turn * 0.145) * (1 - 0.84 * stream) +
        0.018 * stream * Math.sin(t * 6 - i * 0.7)
      m.rotation.x =
        (0.053 * Math.sin(a - i * 0.51) + (i === 0 ? 0.24 : -0.026)) * (1 - 0.94 * stream) +
        (i === 0 ? 0.24 : -0.012) * climb +
        0.028 * dive * (i / 11) ** 4 * Math.sin(27 * t - i)
    })
  }
  return {
    root,
    animate,
    saddleSocket: socket(frame, id < 0 ? 8 : id),
    tipsWorld,
    jaw: part(head, 0, -0.25, -1.3),
  }
}

export function crystal() {
  const b = new Batch()
  for (const s of [-1, 0, 1]) {
    const h = s ? 0.73 : 1.31
    b.box(s * 0.38, h / 2, 0, 0.36, h, 0.35, 0x16bcdf)
    b.box(s * 0.38, h + 0.07, 0, 0.23, 0.21, 0.24, aqua)
    b.box(s * 0.38, h + 0.21, 0, 0.11, 0.11, 0.11, 0xeeffff)
  }
  b.box(0, 0.09, 0, 1.29, 0.26, 0.84, 0x4f5162)
  return b.mesh()
}
