import { Group, Vector3 } from 'three'
import { bone, type Batch } from './mesh.ts'
import { clamp, mix, smooth } from './land.ts'

// Order matches town, portals, then Mira and Bram. Keep the service NPCs at
// their interaction anchors. Only the two roaming adventurers change position.
const costumes = [
  // coat, trim, hair, skin, height
  [0x285676, 0x86ebdf, 0xe4dfd6, 0xc98251, 1.01], // Kael
  [0x9b3541, 0xffd38a, 0x432431, 0x965031, 0.96], // Quartermaster
  [0x176052, 0xf1bd55, 0xc36c30, 0xe7a36a, 1.02], // Stable Master
  [0x603628, 0xff8837, 0x302331, 0xa55734, 0.94], // Blacksmith
  [0x29446b, 0x9bdbea, 0x2e2630, 0xc98251, 1.09], // Gatekeeper
  [0x66358b, 0xffcd56, 0xe8bc74, 0x8f4c36, 1.04], // Herald
  [0x287b65, 0xeecc75, 0x912e1b, 0xe7a36a, 0.97],
  [0x35435d, 0xd85b36, 0x422927, 0xb26e44, 1.06],
]
const brass = 0xeab755,
  boot = 0x392738,
  belt = 0x583029,
  steel = 0x73869d
const stride = 1.04
const radiusX = 1.8,
  radiusZ = 3.5,
  centerZ = 1.75

// Both guides walk the same ellipse. Index its arc length once so a foot
// lands at the exact same point regardless of which frame crossed contact.
const segments = 256
const angleStep = (2 * Math.PI) / segments
const arc = new Float64Array(segments + 1)
for (let i = 0; i < segments; i++) {
  const a = (i + 0.5) * angleStep
  arc[i + 1] = arc[i] + angleStep * Math.hypot(radiusX * Math.cos(a), radiusZ * Math.sin(a))
}
const lap = arc[segments]
function distanceAt(angle: number) {
  const index = angle / angleStep
  const i = Math.floor(index) % segments
  return Math.floor(index / segments) * lap + mix(arc[i], arc[i + 1], index % 1)
}
function footfall(distance: number, side: number, out: Vector3) {
  const d = distance - Math.floor(distance / lap) * lap
  let lo = 0,
    hi = segments
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (arc[mid] < d) lo = mid
    else hi = mid
  }
  const a = (lo + (d - arc[lo]) / (arc[hi] - arc[lo])) * angleStep
  const yaw = -Math.atan2(radiusX * Math.cos(a), radiusZ * Math.sin(a))
  out.set(radiusX * Math.sin(a) + side * Math.cos(yaw), 0, radiusZ * Math.cos(a) - side * Math.sin(yaw))
  return yaw
}

function headgear(b: Batch, role: number, hair: number, trim: number) {
  if (role === 0) {
    b.box(0, 0.02, -0.33, 0.56, 0.29, 0.18, hair)
    b.box(0, -0.18, -0.36, 0.33, 0.18, 0.15, hair)
    b.box(0, 0.52, 0, 0.82, 0.12, 0.72, brass)
    b.box(0, 0.52, -0.37, 0.13, 0.17, 0.06, trim)
  } else if (role === 1 || role === 6) {
    b.box(0, 0.56, 0.36, 0.34, 0.34, 0.32, hair)
    b.box(0, 0.53, 0, 0.8, 0.12, 0.71, trim)
    b.box(0, 0.21, 0.41, 0.28, role === 6 ? 0.83 : 0.41, 0.24, hair)
  } else if (role === 2) {
    b.box(0, 0.57, 0, 1.2, 0.1, 1.14, 0x663525)
    b.box(0, 0.74, 0, 0.8, 0.3, 0.74, 0x945234)
    b.box(0, 0.67, 0, 0.82, 0.09, 0.76, trim)
  } else if (role === 3) {
    b.box(0, 0.48, 0, 0.83, 0.16, 0.72, boot)
    for (const side of [-1, 1]) {
      b.box(side * 0.18, 0.48, -0.37, 0.29, 0.27, 0.09, brass)
      b.box(side * 0.18, 0.48, -0.43, 0.2, 0.19, 0.04, 0x34526a)
    }
    b.box(0, 0, -0.33, 0.59, 0.19, 0.12, hair)
  } else if (role === 5) {
    b.box(0, 0.62, 0, 0.85, 0.17, 0.73, brass)
    for (const x of [-0.32, 0, 0.32]) b.box(x, 0.76, -0.29, 0.12, x ? 0.24 : 0.41, 0.14, trim)
  } else {
    b.box(0, 0.63, 0, 0.81, 0.33, 0.73, steel)
    b.box(0, 0.49, 0, 0.91, 0.12, 0.85, brass)
    b.box(0, 0.89, 0.1, 0.14, 0.24, 0.67, trim)
  }
}

function prop(b: Batch, role: number, trim: number) {
  if (role === 0 || role === 4) {
    b.box(0, -0.43, -0.17, 0.085, 1.85, 0.085, belt)
    b.box(0, 0.51, -0.17, 0.23, 0.13, 0.23, brass)
    b.box(0, 0.71, -0.17, 0.15, role === 0 ? 0.2 : 0.42, 0.15, trim)
  } else if (role === 1) {
    b.box(0, -0.83, -0.03, 0.24, 0.32, 0.25, 0x45dad6)
    b.box(0, -1.03, -0.03, 0.13, 0.11, 0.14, brass)
  } else if (role === 3) {
    b.box(0, -0.87, 0, 0.1, 0.74, 0.11, belt)
    b.box(0, -1.22, 0, 0.36, 0.32, 0.56, 0x474456)
    b.box(0, -1.22, 0, 0.37, 0.33, 0.15, trim)
  } else if (role === 5) {
    b.box(0, -0.76, 0, 0.48, 0.28, 0.08, 0xffe2ab)
    for (const x of [-0.25, 0.25]) b.box(x, -0.76, 0, 0.08, 0.36, 0.12, brass)
  }
}

export function townActor(role: number) {
  const [coat, trim, hair, skin, height] = costumes[role]
  const patrol = role >= 6
  const root = new Group()
  const body = bone(root, (b) => {
    b.box(0, 1.06, 0, 0.67, 0.79, 0.43, coat)
    b.box(0, 0.86, 0, 0.72, 0.14, 0.47, belt)
    b.box(0, 0.86, -0.25, 0.16, 0.14, 0.08, brass)
    b.box(0, 1.39, 0, 0.77, 0.16, 0.52, trim)
    b.box(-0.14, 1.2, -0.23, 0.1, 0.36, 0.07, trim)
    b.box(0, 1, 0.26, 0.71, 0.88, 0.15, coat)
    if (role === 0 || role === 5) {
      b.box(0, 0.48, 0, 0.81, 0.67, 0.58, coat)
      b.box(0, 0.19, 0, 0.84, 0.09, 0.61, trim)
    }
    if (role === 3) b.box(0, 0.94, -0.26, 0.59, 0.84, 0.12, 0x984623)
    if (role === 6) b.box(0, 1.09, 0.38, 0.58, 0.65, 0.32, 0x8e5235)
    for (const side of [-1, 1]) {
      if (!patrol) {
        b.box(side * 0.18, 0.52, 0, 0.29, 0.52, 0.31, 0x273349)
        b.box(side * 0.18, 0.17, -0.04, 0.31, 0.34, 0.4, boot)
        b.box(side * 0.18, 0.33, 0, 0.32, 0.06, 0.35, brass)
      }
      b.box(side * 0.44, 1.32, 0, 0.29, 0.25, 0.46, role === 4 || role === 7 ? steel : coat)
      b.box(side * 0.44, 1.23, 0, 0.3, 0.06, 0.47, trim)
    }
  })
  body.scale.set(role === 3 || role === 7 ? 1.12 : 1, height, 1)
  const head = bone(
    body,
    (b) => {
      b.box(0, 0.31, 0, 0.68, 0.61, 0.56, skin)
      b.box(0, 0.6, 0, 0.76, 0.22, 0.65, hair)
      b.box(0, 0.32, 0.22, 0.74, 0.49, 0.2, hair)
      for (const side of [-1, 1]) {
        b.box(side * 0.34, 0.39, 0, 0.08, 0.36, 0.47, hair)
        b.box(side * 0.16, 0.26, -0.29, 0.125, 0.12, 0.035, 0xffeed5)
        b.box(side * 0.135, 0.26, -0.31, 0.078, 0.11, 0.032, 0x152134)
        b.box(side * 0.16, 0.36, -0.3, 0.16, 0.045, 0.04, hair)
        b.box(side * 0.37, 0.2, 0, 0.08, 0.14, 0.14, skin)
      }
      b.box(0, 0.109, -0.29, 0.12, 0.035, 0.04, 0x813825)
      headgear(b, role, hair, trim)
    },
    0,
    1.41,
    0,
  )
  const arms = [-1, 1].map((side) =>
    bone(
      body,
      (b) => {
        b.box(0, -0.26, 0, 0.22, 0.54, 0.25, coat)
        b.box(0, -0.46, 0, 0.24, 0.13, 0.28, trim)
        b.box(0, -0.6, 0, 0.22, 0.21, 0.23, skin)
        if (side > 0) prop(b, role, trim)
      },
      side * 0.46,
      1.32,
      0,
    ),
  )
  // Keep the boots out of the wider coat's nonuniform X scale. Otherwise
  // turning a planted boot shears the toe even with its center locked.
  const soles = new Group()
  if (patrol) {
    soles.scale.y = height
    root.add(soles)
  }
  const feet = patrol
    ? [-1, 1].map((side) => ({
        anchor: new Vector3(),
        next: new Vector3(),
        contact: NaN,
        yaw: 0,
        nextYaw: 0,
        leg: bone(body, (b) => b.box(0, -0.31, 0, 0.27, 0.64, 0.3, 0x273349), side * 0.18, 0.76),
        shoe: bone(
          soles,
          (b) => {
            b.box(0, 0, -0.045, 0.29, 0.26, 0.37, boot)
            b.box(0, 0.12, 0, 0.3, 0.055, 0.32, brass)
          },
          side * 0.18,
        ),
      }))
    : []
  for (const { shoe } of feet) shoe.scale.x = body.scale.x

  const start = patrol ? distanceAt((role - 6) * 2) : 0
  let moving = 1
  function update(t: number, dt: number) {
    const time = t + role * 1.73
    head.rotation.y = (role === 4 ? 0.52 : 0.22) * Math.sin(time * 1.17)
    head.rotation.x = 0.055 * Math.sin(time * 2.55)
    const gesture = smooth(Math.sin(time * 1.27))
    arms[0].rotation.x = 0.11 + 0.045 * Math.sin(time * 2.5)
    arms[1].rotation.x = 0.1
    if (patrol) {
      const a = t * 0.29 + (role - 6) * 2
      const travel = (distanceAt(a) - start) / stride
      const center = role === 7 ? 9 : -9
      const x = center + Math.sin(a) * radiusX,
        z = centerZ + radiusZ * Math.cos(a)
      const step = Math.hypot(x - root.position.x, z - root.position.z)
      // Lower the raised heel during a pause without moving either contact.
      moving = clamp(moving + (step > 0 ? dt : -dt) / 0.12)
      root.position.x = x
      root.position.z = z
      root.rotation.y = -Math.atan2(radiusX * Math.cos(a), radiusZ * Math.sin(a))
      for (let i = 0; i < 2; i++) {
        const foot = feet[i]
        const { leg, shoe } = foot
        const cycle = travel + i * 0.5
        const phase = cycle % 1
        const swing = Math.max(0, phase * 2 - 1)
        const back = stride * (phase < 0.5 ? phase - 0.25 : 0.25 - smooth(swing) * 0.5)
        const lift = 0.13 * smooth(moving) * Math.sin(Math.PI * swing) ** 2
        // Anchor under the hip at mid-stance. Only interpolate in the air,
        // with zero horizontal velocity at both ends, even through turns.
        const contact = Math.floor(cycle)
        if (contact !== foot.contact) {
          foot.contact = contact
          const d = start + (contact + 0.25 - i * 0.5) * stride
          const lateral = leg.position.x * body.scale.x
          foot.yaw = footfall(d, lateral, foot.anchor)
          foot.nextYaw = footfall(d + stride, lateral, foot.next)
        }
        const release = smooth(swing)
        const turn = foot.nextYaw - foot.yaw
        const yaw = foot.yaw + release * Math.atan2(Math.sin(turn), Math.cos(turn))
        shoe.rotation.y = yaw - root.rotation.y
        shoe.position.lerpVectors(foot.anchor, foot.next, release)
        shoe.position.x += center
        shoe.position.z += centerZ
        soles.worldToLocal(shoe.position)
        shoe.position.y = 0.13 + lift
        const side = shoe.position.x / body.scale.x - leg.position.x
        const span = Math.hypot(0.63 - lift, shoe.position.z)
        leg.rotation.x = Math.atan2(-shoe.position.z, 0.63 - lift)
        leg.rotation.z = Math.atan2(side, span)
        leg.scale.y = Math.hypot(span, side) / 0.63
        arms[i].rotation.x = 0.14 + back * 1.23
      }
    } else if (role === 3) {
      const blow = smooth(0.5 + 0.5 * Math.sin(time * 4.6)) * gesture
      arms[1].rotation.x = 0.32 + 1.64 * blow
      head.rotation.x += 0.23 * gesture
    } else if (role === 1 || role === 5) {
      arms[1].rotation.x = 0.62 + gesture * 0.86
      head.rotation.x += gesture * 0.24
      head.rotation.y -= gesture * 0.42
    } else if (role !== 4) {
      arms[0].rotation.x += gesture * (role === 2 ? 1.98 : 0.98)
      arms[0].rotation.z = -gesture * (0.36 + 0.19 * Math.sin(time * 8))
    }
  }
  return { root, update, feet }
}
