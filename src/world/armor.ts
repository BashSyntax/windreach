import type * as T from 'three'
import type { Role } from '../classes.ts'
import { Batch, bone } from './mesh.ts'

const ink = 0x182034,
  brass = 0xeeb656,
  leather = 0x79482e,
  sides = [-1, 1]
const dyes = [0xc29e77, 0x57d294, 0x55baff, 0xca78ff, 0xffc344]
const gems = [0xbca080, 0x95ffb2, 0x99efff, 0xffadff, 0xfff9ba]

// Rebatch onto existing animated bones at equip time. No per-voxel objects.
export function armorRig(role: Role, chest: T.Mesh, arms: T.Mesh[], forearms: T.Mesh[], head: T.Mesh) {
  const warrior = role === 'Warrior',
    mage = role === 'Mage',
    ranger = role === 'Archer',
    shade = role === 'Assassin'
  const parts = [chest, ...arms, ...forearms, head]
  const bases = parts.map((m) => {
    const g = m.geometry
    const b = new Batch()
    b.pos = Array.from(g.attributes.position.array)
    b.normals = Array.from(g.attributes.normal.array)
    b.colors = Array.from(g.attributes.color.array)
    b.index = Array.from(g.index!.array)
    return b
  })
  let last = -1,
    light = 0,
    bare = false
  function dress(t: number, plus: number, hideHelmet = false) {
    const band = plus === 10 ? 3 : plus >= 6 ? 2 : plus > 0 ? 1 : 0
    const sameArmor = last === t && light === band
    if (sameArmor && bare === hideHelmet) return
    bare = hideHelmet
    last = t
    light = band
    const hue = dyes[t],
      trim = t === 0 ? leather : t === 4 ? 0xffe28e : brass,
      gem = gems[t]
    const base = warrior ? 0x344664 : mage ? 0x432978 : ranger ? 0x155749 : 0x282039
    const metal = warrior ? 0x9baec8 : mage ? 0x7b4bd1 : ranger ? 0x995932 : 0x4e3b6b
    parts.forEach((m, index) => {
      if (sameArmor && m !== head) return
      const src = bases[index]
      const b = new Batch()
      b.pos = src.pos.slice()
      b.index = src.index.slice()
      b.colors = src.colors.slice()
      b.normals = src.normals.slice()
      const box = b.box.bind(b)
      if (t >= 0 && !index) {
        // Quilted front, articulated abdominal lames, raised gorget and belt.
        box(0, 16.6, -3.85, 10.55, 8, 1.14, base)
        for (const s of sides) {
          for (let j = 0; j < 2 + t; j++) {
            const y = 19.3 - j * 1.05
            box(s * (2.53 + j * 0.04), y, -4.51, 4.72 - j * 0.18, 1.15, 0.6, j % 2 ? base : metal)
            if (t > 1) box(s * (1.1 + j * 0.56), y, -4.91, 1.35, 0.42, 0.28, hue)
          }
          box(s * 4.62, 16.5, -4.49, 0.62, 7.24, 0.71, hue)
          if (t > 0) box(s * 4.52, 21, -0.2, 2.05, 2.5, 9.65, trim)
          if (warrior || t >= 2) {
            for (let j = 0; j < (warrior ? 3 : 2); j++) {
              box(s * (4.65 + j * 0.43), 12 - j * 1.27, -0.55, 2.84, 1.65, 6.56, metal)
              box(s * (4.65 + j * 0.43), 11.45 - j * 1.27, -0.55, 2.92, 0.35, 6.69, hue)
            }
          }
          if (shade) {
            for (let j = 0; j < 4; j++)
              box(s * (4.3 - j * 0.58), 12 - j * 0.65, -4, 1.63, 1.1, 1.1, j === 1 ? trim : ink)
            if (t >= 3)
              for (let j = 0; j < 5; j++)
                box(s * (5.2 + j * 0.65), 12 - j * 1.24, j * 1.32, 1.52, 1.75, 1.72, s < 0 ? 0xdb2a51 : hue)
          }
        }
        if (ranger || mage)
          for (let j = 0; j < 9; j++)
            box(-4 + j, 20 - j * 0.83, -5, 1.22, 1.73, 0.36, ranger ? leather : trim)
        box(0, 13, -4.53, 10.8, 1.54, 1.3, leather)
        if (t > 0) box(0, 13, -5.3, 2.8, 1.8, 0.52, trim)
        if (t >= 2) box(0, 12, -4.21, 10.7, 1.1, 1.68, hue)
        if (t >= 3)
          for (const s of sides)
            for (let j = 0; j < 4; j++) box(s * (j + 0.5), 17.9 + j * 0.75, -5.43, 1.2, 0.78, 0.35, trim)
        if (t >= 1) box(0, 18.7, -5.25, 1.68, 2.66, 0.9, gem)
        if (band || t === 4)
          for (const s of sides)
            for (let j = 0; j < Math.max(1, band); j++) {
              box(s * (1.56 + j * 0.94), 19.15 + j * 0.7, -5.61, 0.86, 0.64, 0.27, gem, 2.3)
            }
      } else if (t >= 0 && index <= 2) {
        const s = index === 1 ? -1 : 1
        const bulky = warrior || (ranger && s < 0) || (shade && s > 0)
        const w = bulky ? 6.68 : 5.62
        for (let j = 0; j <= t; j++) {
          const width = w + 0.42 * t - 0.43 * j
          box(s * 0.24, 1.31 + t * 0.23 - j * 1.09, 0, width, 1.22, width + 1, j === 0 ? hue : metal)
          box(s * 0.24, 0.84 + t * 0.23 - j * 1.09, 0, width + 0.21, 0.38, width + 1.25, j ? trim : ink)
        }
        if (t >= 2)
          for (let j = 0; j < (bulky ? 3 : 2); j++)
            box(s * (2 + j * 0.8), 2 + j * 0.81, 0, 1.05, 1.8, 4 - j * 0.85, j === 2 ? gem : hue)
        if (t >= 3)
          for (let j = 0; j < 4; j++)
            box(s * (1 + j * 0.78), j * 0.57 + 2, 2 + j * 0.84, 1.38, 2.24, 2, trim)
        if (t === 4 && s === (shade ? 1 : -1)) {
          box(s * 1.4, 3.34, -2, 4.2, 2.86, 4.55, metal)
          box(s * 1.6, 3.02, -4.58, 3.21, 1.72, 2.5, trim)
          box(s * 2.96, 3.98, -3.72, 1, 1, 1.1, gem, 2.6)
          for (let j = 0; j < 4; j++)
            box(s * (2.8 + j * 0.68), 4.6 + j * 0.87, -0.45 + j * 0.67, 1.54, 1.91, 1.7, j < 3 ? trim : gem)
        }
      } else if (t >= 1 && index < 5 && index > 2) {
        const s = index === 3 ? -1 : 1
        box(0, -1.6, 0, 4.6, 3.37, 4.76, metal)
        for (let j = 0; j < t; j++) box(0, -0.25 - j * 0.91, 0, 4.83, 0.41, 4.95, j % 2 ? trim : hue)
        if (t >= 2) box(s * 2.4, -1.5, 0, 0.72, 2.67, 1.6, gem, 1.6)
      } else if (t >= 3 && index === 5 && !bare) {
        for (const s of sides)
          for (let j = 0; j < t; j++)
            box(
              s * (6.2 + j * 0.85),
              9 + j * 1.27,
              0.8 + j * 0.76,
              1.25,
              2.56,
              1.8,
              j === t - 1 ? gem : hue,
            )
        if (mage)
          for (let j = 0; j < 16; j++)
            box(
              Math.sin((j * Math.PI) / 8) * 9,
              16,
              Math.cos((j * Math.PI) / 8) * 9,
              0.85,
              j % 2 ? 0.65 : 1.46,
              0.85,
              gem,
              2,
            )
      }
      const old = m.geometry
      m.geometry = b.mesh().geometry
      old.dispose()
    })
  }
  return dress
}

export function rangerKit(torso: T.Object3D) {
  const quiver = bone(
    torso,
    (b) => {
      b.box(0, 0, 0, 4.85, 12, 4.52, leather)
      for (const y of [-5, 4.2, 5.84]) b.box(0, y, 0, 5.35, 0.9, 4.87, brass)
      b.box(0, 0, 2.36, 1.24, 9.35, 0.55, ink)
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 1.42,
          y = 10.9 + (i % 2) * 1.87,
          z = (i % 2) * 1.75 - 0.85
        b.box(x, y - 3.2, z, 0.4, 8.4, 0.4, 0xf7d59e)
        for (const s of sides)
          for (let j = 0; j < 3; j++)
            b.box(
              x + s * (0.26 + j * 0.18),
              y - 1.5 + j * 0.92,
              z,
              0.53,
              1,
              0.74,
              j === 1 ? 0xf6fff4 : 0x5ff3b6,
            )
      }
    },
    1.5,
    19.4,
    7.4,
  )
  quiver.name = 'Fletched quiver'
  quiver.rotation.z = -0.56
  return quiver
}
export function mageKit(torso: T.Object3D, legs: T.Mesh[], wrist: T.Mesh) {
  const panels = legs.map((leg, i) => {
    const s = i ? 1 : -1
    const p = bone(leg, (b) => {
      for (let j = 0; j < 4; j++) {
        b.box(s * j * 0.32, -1 - j * 2.1, -3.04, 4.8, 2.32, 1.3, 0x472878)
        b.box(s * (-2 + j * 0.32), -1 - j * 2.1, -3.8, 0.62, 2.32, 0.45, brass)
        b.box(s * (2.1 + j * 0.32), -1 - j * 2.1, 0, 1.5, 2.32, 6.8, 0x623cac)
      }
      b.box(s * 0.98, -8.21, -3, 5.03, 0.74, 1.74, brass)
    })
    p.name = 'Split robe'
    return p
  })
  const tome = bone(
    torso,
    (b) => {
      b.box(0, 0, 0, 1.33, 4.7, 3.61, 0xffdf9c)
      for (const s of sides) {
        b.box(s * 0.81, 0, 0, 0.36, 5.14, 4.16, leather)
        b.box(0, s * 2.18, 0, 2.2, 0.61, 4.36, brass)
      }
      b.box(-1.1, 0, 0, 0.54, 1.82, 1.37, 0x8ffaff, 2)
      b.box(0.78, -0.63, -3.23, 1.44, 2.53, 1.5, 0x57efff, 2.2)
      b.box(0.78, 0.93, -3.23, 1, 1, 1, brass)
    },
    -6.64,
    12,
    -1,
  )
  tome.name = 'Hip grimoire'
  const spark = bone(
    wrist,
    (b) => {
      for (let i = 0; i < 8; i++)
        b.box(
          Math.sin((i * Math.PI) / 4) * 1.58,
          0,
          Math.cos((i * Math.PI) / 4) * 1.58,
          0.7,
          0.6,
          0.7,
          0xbaffff,
          3,
        )
      b.box(0, 0, 0, 1.5, 1.5, 1.5, 0xa563ff, 3)
    },
    0,
    -6.84,
    0,
  )
  spark.visible = false
  return (t: number, cast: number, mounted: boolean) => {
    tome.position.y = 12 + Math.sin(t * 3) * 0.23
    tome.rotation.z = 0.14 + 0.08 * Math.sin(t * 3)
    spark.visible = !mounted && cast > 0
    spark.scale.setScalar(cast)
    spark.rotation.set(0.54, t * 4, 0.21)
    for (const p of panels) p.visible = !mounted
  }
}
