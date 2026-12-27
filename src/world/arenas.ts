import * as T from 'three'
import { center, portals } from '../encounters.ts'
import type { Snapshot } from '../game.ts'
import { Batch, painted } from './mesh.ts'
import { dragon } from './models.ts'
import { random } from './land.ts'

const gold = 0xe6a541
function build(raid: boolean, cut: { value: number }) {
  const group = new T.Group(),
    base = new Batch(),
    light = new Batch(),
    rng = random(raid ? 124 : 34)
  const accent = raid ? 0xff4a09 : 0x967aff
  const radius = raid ? 48 : 18
  for (let x = -radius; x < radius; x += 2)
    for (let z = -48; z < 48; z += 2) {
      const d = Math.hypot(x + 1, z + 1)
      if (raid && d > 49) continue
      const c = (
        raid ? [0x382b38, 0x352737, 0x40303b, 0x302634] : [0x465071, 0x525979, 0x424865, 0x596078]
      )[Math.floor(rng() * 4)]
      base.box(x + 1, -0.18, z + 1, 1.985, 0.36, 1.985, c)
      if (raid && d > 40 && rng() < 0.36) light.box(x + 1, 0.01, z + 1, 2, 0.04, 0.14, accent)
      if (!raid && Math.abs(x + 1) === 5) base.box(x + 1, 0.01, z + 1, 0.16, 0.035, 2, gold)
    }
  base.box(0, -0.42, 0, 2 * radius, 0.35, 96, 0x10091e)
  for (const z of raid ? [0] : [-28, 0, 28]) {
    for (const r of raid ? [12, 13, 38, 46] : [7, 7.6]) {
      for (let i = 0; i < r * 6; i++) {
        const a = (i * Math.PI * 2) / Math.floor(r * 6)
        light.box(r * Math.sin(a), 0.024, z + r * Math.cos(a), 0.42, 0.05, 0.42, i % 4 ? accent : gold)
      }
    }
  }
  if (raid) {
    for (let i = 0; i < 192; i++) {
      const a = (i * Math.PI) / 96,
        d = 50 + rng() * 9,
        h = 3 + rng() ** 3 * 20
      const x = d * Math.cos(a),
        z = d * Math.sin(a)
      base.box(x, h / 2 - 2, z, 4, h + 4, 5, 0x271825)
      light.box(x, h * 0.38, z, 0.37, h * 0.86, 5.1, accent)
      if (i % 6 === 0) light.box(x, h + 0.1, z, 2, 0.3, 3, 0xff8422)
    }
  } else {
    for (const side of [-1, 1])
      for (let i = 0; i < 12; i++) {
        const z = i * 8 - 44,
          x = side * 19
        base.box(x + side, 5, z, 2, 14, 8, 0x222038)
        base.box(x, 6, z, 2, 15, 2, 0x393459)
        for (const y of [0.5, 7, 12, 14]) base.box(x, y, z, 2.6, 0.45, 2.6, gold)
        light.box(x - side, 4, z, 0.18, 5, 0.28, accent)
        for (let j = 0; j < 5; j++) base.box(x - side * j * 0.63, 8 + j, z, 2.3, 1.2, 2, 0x655478)
        base.box(x - side * 2, 1.2, z, 1.5, 2.4, 1.5, 0x252031)
        base.box(x - side * 2, 2.4, z, 2, 0.4, 2, gold)
        light.box(x - side * 2, 3.2, z, 1.15, 1.5, 1.13, 0xff6314)
        light.box(x - side * 2, 4, z, 0.62, 0.94, 0.58, 0xffbd34)
      }
    for (const z of [-47, 47]) {
      base.box(0, 7, z, 38, 16, 2, 0x2d2949)
      for (let i = -8; i <= 8; i++) {
        const y = 13 - Math.floor((i * i) / 9)
        base.box(i, y, z + 1, 1.2, 2, 1, gold)
        light.box(i, y - 1, z + 1, 0.9, 0.25, 1.2, accent)
      }
      for (let i = -1; i <= 1; i++) base.box(i * 9, 6, z + 1, 4, 10, 0.3, 0x622257)
    }
  }
  // Cut away foreground walls and pillars as the camera orbits outside the arena.
  const stone = painted.clone(),
    glow = new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(2, 1.6, 2) })
  for (const mat of [stone, glow])
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.cut = cut
      shader.vertexShader =
        'varying vec2 wall;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nwall=vec2(position.y,-mvPosition.z);',
        )
      shader.fragmentShader =
        'varying vec2 wall;uniform float cut;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\nif(wall.x>.08 && wall.y<cut)discard;',
        )
    }
  group.add(base.mesh(stone), light.mesh(glow, false))
  return group
}
function runeGate(color: number) {
  const g = new T.Group(),
    b = new Batch()
  for (const s of [-1, 1]) {
    b.box(s * 2.2, 2, 0, 0.85, 5, 1, 0x302440)
    for (const y of [0.3, 3.8, 4.6]) b.box(s * 2.2, y, 0, 1.16, 0.37, 1.16, gold)
  }
  for (let j = -2; j <= 2; j++) b.box(j, 5.6 - 0.33 * Math.abs(j), 0, 1, 0.64, 0.88, gold)
  g.add(b.mesh())
  const disk = new T.Mesh(
    new T.CircleGeometry(1.96, 32),
    new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.62, side: T.DoubleSide }),
  )
  disk.position.y = 2.25
  const ring = new T.Mesh(new T.TorusGeometry(2, 0.13, 6, 24), new T.MeshBasicMaterial({ color }))
  disk.add(ring)
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6,
      node = new T.Mesh(new T.OctahedronGeometry(0.18), new T.MeshBasicMaterial({ color: 0xffdc76 }))
    node.position.set(Math.cos(a) * 1.65, Math.sin(a) * 1.65, 0.08)
    disk.add(node)
  }
  g.add(disk)
  return { g, disk }
}
export function arenas(scene: T.Scene) {
  const gates = portals.map((p, i) => {
    const gate = runeGate(i ? 0xff5414 : 0xa937ff)
    gate.g.position.set(p.x, 23.75, p.z - 2)
    if (i) {
      const stone = new T.Mesh(
        new T.OctahedronGeometry(0.66),
        new T.MeshStandardMaterial({ color: 0x240c20, emissive: 0x991400 }),
      )
      stone.scale.y = 3
      stone.position.set(0, 2.2, 0.4)
      gate.g.add(stone)
    }
    scene.add(gate.g)
    return gate
  })
  const root = new T.Group()
  root.position.set(center, 24, 0)
  scene.add(root)
  const cut = { value: 0 },
    dungeon = build(false, cut),
    rift = build(true, cut)
  root.add(dungeon, rift)
  const barriers = [14, -14].map((z) => {
    const g = new T.Group()
    const mat = new T.MeshBasicMaterial({ color: 0x9775ff, transparent: true, opacity: 0.43 })
    for (let x = -18; x <= 18; x++) {
      const column = new T.Mesh(new T.BoxGeometry(0.29, 6, 0.28), mat)
      column.position.set(x, 3, z)
      g.add(column)
    }
    dungeon.add(g)
    return g
  })
  const chest = new Batch()
  chest.box(0, 0.84, 0, 3, 1.65, 2, 0x862d22)
  for (const x of [-1.35, 0, 1.35]) chest.box(x, 0.86, 0, 0.23, 1.8, 2.12, gold)
  chest.box(0, 1.68, 0, 3.14, 0.29, 2.17, gold)
  chest.box(0, 0.9, 1.1, 0.55, 0.58, 0.22, 0x63eeff)
  const treasure = chest.mesh()
  const gem = new T.Mesh(new T.OctahedronGeometry(0.46), new T.MeshBasicMaterial({ color: 0xffdb56 }))
  treasure.add(gem)
  dungeon.add(treasure)
  const wyrm = dragon(8)
  rift.add(wyrm.root)
  const dome = new T.Mesh(
    new T.SphereGeometry(150, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { lava: { value: 0 } },
      vertexShader:
        'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(v,1.);}',
      fragmentShader: `varying vec3 v;uniform float lava;void main(){
 vec3 d=normalize(v);vec3 horizon=mix(vec3(.34,.15,.66),vec3(1.,.18,.043),lava);
 vec3 c=mix(horizon,vec3(.024,.018,.08),smoothstep(-.06,.46,d.y));
 c+=.45*step(.998,fract(sin(dot(floor(d.xy*350.),vec2(13.1,54.6)))*4237.));
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 }`,
    }),
  )
  dome.renderOrder = -1
  root.add(dome)
  const zones = Array.from({ length: 12 }, () => {
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { angle: { value: 0 }, ring: { value: 0 }, progress: { value: 0 } },
      vertexShader:
        'varying vec2 v;void main(){v=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 v;uniform float angle,ring,progress;void main(){
     float d=length(v);float a=abs(atan(v.x,-v.y));
     if(d>1.||d<ring||angle>0.&&a>angle)discard;
     float rim=max(step(.958,d),1.-step(.022,abs(d-progress)));
     if(angle>0.) rim=max(rim,step(angle-.035,a));
     gl_FragColor=vec4(mix(vec3(1.,.018,.006),vec3(1.6,.55,.07),rim),.36+.6*rim);
    }`,
    })
    const mesh = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat)
    root.add(mesh)
    return mesh
  })
  const rocks = Array.from({ length: 2 }, () => {
    const crystal = new T.Mesh(
      new T.OctahedronGeometry(1.5),
      new T.MeshStandardMaterial({ color: 0xff5327, emissive: 0xe1380d, flatShading: true }),
    )
    crystal.scale.y = 1.8
    rift.add(crystal)
    return crystal
  })
  const squad = Array.from({ length: 8 }, (_, i) => {
    const b = new Batch(),
      c = [0x3da4c8, 0xab70ff, 0x61a953, 0xab3d4e][i % 4]
    b.box(0, 1.14, 0, 0.75, 0.94, 0.51, c)
    b.box(0, 1.97, 0, 0.68, 0.66, 0.63, 0xe9ab77)
    b.box(0, 2.27, 0, 0.76, 0.27, 0.69, 0x362741)
    b.box(0, 2.14, 0, 0.79, 0.1, 0.73, gold)
    b.box(0, 1, 0.32, 0.87, 1.28, 0.14, c)
    for (const side of [-1, 1]) {
      b.box(side * 0.19, 0.38, 0, 0.31, 0.74, 0.39, 0x272536)
      b.box(side * 0.49, 1.27, -0.13, 0.26, 0.53, 0.53, gold)
    }
    b.box(0.55, 1.46, -0.62, 0.13, 1.8, 0.17, 0xe1eeff)
    const m = b.mesh()
    root.add(m)
    return m
  })
  const sparks = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0xffaf38 }), 512)
  sparks.frustumCulled = false
  root.add(sparks)
  const dummy = new T.Object3D(),
    jaw = new T.Vector3()
  let death = 0
  return function update(
    state: Snapshot,
    t: number,
    dt: number,
    arm: number,
    enemies: Map<string, T.Object3D>,
  ) {
    const room = state.encounters?.room
    gates.forEach(({ disk }) => {
      disk.rotation.z = t
      disk.material.opacity = 0.56 + 0.15 * Math.sin(t * 3)
    })
    root.visible = !!room
    if (!room) return
    cut.value = arm + 1
    const boss = state.foes[0]
    rift.visible = room.raid
    dungeon.visible = !room.raid
    dome.material.uniforms.lava.value = Number(room.raid)
    barriers.forEach((g, i) => (g.visible = room.stage <= i + 1))
    treasure.visible = room.won
    // Keep the chest beside the loot card when the party approaches from the south.
    treasure.position.set(boss.x - center + (boss.x > center ? -9 : 9), 0, boss.z)
    gem.position.y = 2.55 + 0.18 * Math.sin(3 * t)
    gem.rotation.y = t * 2
    death = room.won ? death + dt : 0
    if (room.raid) {
      wyrm.root.position.set(
        boss.x - center,
        4.2 + (room.phase === 2 ? 2.8 : 0) - Math.min(4, death * 4),
        boss.z,
      )
      wyrm.root.scale.setScalar(2.38)
      wyrm.root.rotation.set(
        Math.min(1.2, death) + (room.breakTime > 0 ? 0.48 : 0) + (boss.strike ? 0.18 : 0),
        -boss.yaw,
        Math.min(1.55, death * 1.8),
      )
      const fire = room.hazards.find((z) => z.kind === 'Dragonfire Breath')
      wyrm.animate(t, 0.35, fire ? (fire.left / fire.duration - 0.5) * 1.7 : 0)
      if (fire) root.worldToLocal(wyrm.jaw.getWorldPosition(jaw))
      if (boss.hp) enemies.set(boss.id, wyrm.root)
      rocks.forEach((rock, i) => {
        const stone = state.foes[i + 1]
        rock.visible = !room.won && !!stone?.hp
        if (rock.visible) {
          rock.position.set(stone.x - center, 3, stone.z)
          rock.rotation.y = t
          enemies.set(stone.id, rock)
        }
      })
    }
    squad.forEach((m, i) => {
      const a = room.allies[i]
      m.visible = !!a
      if (a) {
        m.position.set(a.x - center, 0.09 * Math.sin(t * 9 + i), a.z)
        m.rotation.set(a.clock > 1 ? 0.31 : 0, -a.yaw, 0)
      }
    })
    zones.forEach((m, i) => {
      const z = room.hazards[i]
      m.visible = !!z
      if (!z) return
      m.position.set(z.x - center, 0.095, z.z)
      m.rotation.y = -z.yaw
      m.scale.setScalar(z.r)
      const u = m.material.uniforms
      u.angle.value = z.angle / 2
      u.ring.value = z.ring ? 1 - 3 / z.r : 0
      u.progress.value = 1 - z.left / z.duration
    })
    sparks.count = room.won ? 160 : room.raid ? 85 : 30
    for (let i = 0; i < sparks.count; i++) {
      const a = i * 2.4,
        f = (t * 0.37 + i * 0.347) % 1
      const radius = room.won ? f * 16 : room.raid ? 45 : 16
      dummy.position.set(
        (room.won ? boss.x - center : 0) + Math.cos(a) * radius,
        room.won ? Math.sin(f * 3.14) * 19 : f * 9,
        (room.won ? boss.z : 0) + Math.sin(a) * radius,
      )
      dummy.scale.set(0.13, 0.38, 0.13)
      dummy.rotation.z = a + t
      dummy.updateMatrix()
      sparks.setMatrixAt(i, dummy.matrix)
    }
    for (const z of room.hazards) {
      const f = 1 - z.left / z.duration,
        bolt = z.kind === 'Ember Bolt',
        meteor = z.kind.includes('Meteor'),
        breath = z.kind === 'Dragonfire Breath'
      if (!bolt && !meteor && !z.angle) continue
      const n = bolt ? 10 : meteor ? 18 : breath ? 84 : 18
      for (let i = 0; i < n && sparks.count < 512; i++) {
        const u = i / n,
          a = z.yaw + z.angle * (f - 0.5),
          d = 3 + u * 5
        let x = z.x - center,
          y = 0.5,
          w = z.z,
          size = 0.16
        if (bolt) {
          const b = Math.min(1, 1 - f + u * 0.22)
          x += (z.fromX! - z.x) * b
          w += (z.fromZ! - z.z) * b
          y += b * 1.45
          size = 0.32 * (1 - u)
        } else if (meteor) {
          y += (1 - f) * 25 + u * 6
          size = 1.4 * (1 - u)
        } else {
          x += Math.sin(a) * d
          w -= Math.cos(a) * d
          if (breath) {
            x = jaw.x * (1 - u) + (z.x - center + Math.sin(a) * 29 + Math.cos(i * 7 + t * 19) * 1.7) * u
            w = jaw.z * (1 - u) + (z.z - Math.cos(a) * 29) * u
            y = jaw.y * (1 - u) + (0.7 + Math.sin(i * 13 + t * 18)) * u
            size = 0.6 + u * 0.8
          }
        }
        dummy.position.set(x, y, w)
        dummy.scale.setScalar(size)
        dummy.rotation.z = i + t * 5
        dummy.updateMatrix()
        sparks.setMatrixAt(sparks.count++, dummy.matrix)
      }
    }
    sparks.instanceMatrix.needsUpdate = true
  }
}
