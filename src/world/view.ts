import { lifeScene } from './lifeSkills.ts'
import { follower } from '../pets/follow.ts'
import { GraphicsSettings, applyGraphics, quality, type Preferences } from '../graphics/graphicsSettings.ts'
import { duelRing, gesture, emoteOrnaments } from './socialStage.ts'
import type { Pose } from '../socialPlay.ts'
import { TelegraphManager } from './telegraphs.ts'
import { species } from './frontier.ts'
import { lesson, trail, skyRings } from '../mounts.ts'
import { arenas } from './arenas.ts'
import { portals } from '../encounters.ts'
import { auraBand, tones } from './weapon.ts'
import { mountMagic } from './mountMagic.ts'
import { haven } from './haven.ts'
import { groundMount } from './mountModels.ts'
import { spells } from './spells.ts'
import { FlightPose } from './flight.ts'
import { windEffects } from './wind.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { interaction, adventurers } from '../interaction.ts'
import { effects, pose } from './effects.ts'
import * as T from 'three'
import { crystals } from './waystone.ts'
import { landscape } from './scenery.ts'
import { sky } from './sky.ts'
import { creature, deathTime } from './creature.ts'
import { knight, dragon, crystal } from './models.ts'
import { Batch, painted, disposeTree } from './mesh.ts'
import { nest, town, clamp, distance, floorAt, mix } from './land.ts'
import type { Link } from '../link.ts'
import type { Body, Hero, Effect } from '../game.ts'

const shakePoint = new T.Vector3(),
  look = new T.Vector3(),
  aim = new T.Vector3()
const ease = (dt: number, s: number) => 1 - Math.exp(-dt * s)
const pos = (p: Body) => aim.set(p.x, p.y, p.z)

function rider(role: Hero['role']) {
  const model = knight(role)
  let airId = 8,
    mount = dragon(airId),
    groundId = -1,
    ground: ReturnType<typeof groundMount> | undefined,
    seat = 0
  const root = new T.Group()
  let ornaments: ReturnType<typeof emoteOrnaments> | undefined
  const magic = mountMagic(root)
  root.add(model.root, mount.root)
  mount.root.position.y = -1
  let blend = 0,
    bank = 0
  let stage = 1,
    actorTime = 0,
    elapsed = 2,
    skill = 0,
    dodge = 0
  const poseState = new FlightPose()
  const state = { step: 0, pose: poseState, focus: 2.44 }
  const trail = new T.Mesh(
    new T.PlaneGeometry(1, 1, 1, 12),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { tone: { value: new T.Color() } },
      vertexShader:
        'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 v; uniform vec3 tone;void main(){gl_FragColor=vec4(tone*(.38+2.*pow(v.x,5.))*v.y*v.y,1.);}',
    }),
  )
  root.add(trail)
  trail.frustumCulled = false
  trail.visible = false
  const secondary = model.offhand ? new T.Mesh(trail.geometry.clone(), trail.material.clone()) : undefined
  if (secondary) {
    root.add(secondary)
    secondary.visible = false
    secondary.frustumCulled = false
    secondary.material.uniforms.tone.value.setHex(0xbc40ff)
  }
  const sample = new T.Vector3()
  let size = 0
  function update(p: Hero, dt: number, pitch = 0) {
    const t = (actorTime += dt)
    // Keep the hero out of the subtree being retired, including direct mount swaps.
    if (model.root.parent !== root && (p.riding < 0 || p.riding !== (p.flying ? airId : groundId)))
      root.add(model.root)
    if (p.flying && p.riding !== airId) {
      root.remove(mount.root)
      if ('dispose' in mount) mount.dispose()
      else disposeTree(mount.root)
      mount = dragon((airId = p.riding))
      mount.root.position.y = 'archetypeId' in mount ? -1.9 : -1
      root.add(mount.root)
    }
    const riding = p.riding >= 0 && !p.flying
    if (riding && groundId !== p.riding) {
      if (ground) {
        root.remove(ground.root)
        ground.dispose()
      }
      ground = groundMount((groundId = p.riding))
      root.add(ground.root)
    }
    // Flyers already carry a 1.9-unit clearance in their simulation origin.
    state.focus = p.flying
      ? 'seatHeight' in mount
        ? mount.seatHeight - (mount.riderPose === 'stand_surf' ? 1.32 : 2.21)
        : 2.77
      : riding
        ? ground!.seatHeight - 0.6
        : 2.44
    const anchor = p.flying ? mount.saddleSocket : riding ? ground!.saddleSocket : root
    if (model.root.parent !== anchor) anchor.add(model.root)
    seat = mix(seat, riding ? 1 : 0, ease(dt, 14))
    const yaw = p.yaw
    poseState.update(p, dt)
    elapsed += dt
    const attack = pose(elapsed, skill)
    dodge = mix(dodge, p.dash > 0 ? 1 : 0, ease(dt, 24))
    // Bank into the actual displayed turn. Snapshot cadence must not modulate roll.
    const turn = -yaw - root.rotation.y
    const delta = Math.atan2(Math.sin(turn), Math.cos(turn)) * ease(dt, 17 - p.speed * 0.17)
    blend = mix(blend, p.flying ? 1 : 0, ease(dt, 9))
    bank = mix(bank, clamp((delta / Math.max(dt, 0.001)) * 0.16, -0.64, 0.64), ease(dt, 6))
    root.rotation.order = 'YXZ'
    root.rotation.y += delta
    root.rotation.z = bank * blend
    root.rotation.x = mix(root.rotation.x, blend * poseState.pitch, ease(dt, 20))
    if (role === 'Archer' && !riding && elapsed < 0.32 && skill !== 4) root.rotation.y = -yaw
    model.dress(p.growth.gear)
    state.step = model.animate(
      t,
      dt,
      p.speed,
      p.riding < 0 ? 0 : 1,
      attack,
      p.vy,
      bank,
      dodge,
      p.crouch,
      pitch,
      skill,
      elapsed,
      stage,
      p.riding,
      p.growth.gear.find((g) => g.slot === 0 && g.worn)?.plus ?? 0,
      p.flying ? ('riderPose' in mount ? mount.riderPose : 'straddle') : ground?.riderPose,
    )
    const geom = trail.geometry,
      attr = geom.attributes.position
    const sweeping =
      role === 'Assassin'
        ? elapsed < (skill === 7 ? 0.78 : skill === 2 ? 0.46 : [1, 3, 0].includes(skill) ? 0.35 : 0)
        : elapsed < (skill === 7 ? 0.67 : skill === 1 ? 0.62 : skill === 3 ? 0.76 : skill === 0 ? 0.35 : 0)
    if (sweeping && (role === 'Assassin' || role === 'Warrior')) {
      attr.array.copyWithin(6, 0, 72)
      model.guard.getWorldPosition(sample)
      attr.setXYZ(0, sample.x, sample.y, sample.z)
      model.tip.getWorldPosition(sample)
      attr.setXYZ(1, sample.x, sample.y, sample.z)
      size = Math.min(12, size + 1)
    } else size = 0
    trail.visible = size > 1 && (role === 'Warrior' || role === 'Assassin')
    if (secondary && model.offhand) {
      secondary.visible = trail.visible
      const a = secondary.geometry.attributes.position
      if (sweeping) {
        a.array.copyWithin(6, 0, 72)
        model.offhand.guard.getWorldPosition(sample)
        a.setXYZ(0, sample.x, sample.y, sample.z)
        model.offhand.tip.getWorldPosition(sample)
        a.setXYZ(1, sample.x, sample.y, sample.z)
        a.needsUpdate = true
      }
      secondary.geometry.setDrawRange(0, Math.max(0, size - 1) * 6)
    }
    geom.setDrawRange(0, Math.max(0, size - 1) * 6)
    attr.needsUpdate = true
    trail.material.uniforms.tone.value.setHex(
      role === 'Assassin'
        ? 0xff1455
        : skill === 0
          ? stage === 1
            ? 0x71baff
            : stage === 2
              ? 0xeaffff
              : 0xffca71
          : 0xffb54a,
    )
    const band = auraBand(p.growth.gear.find((g) => !g.slot && g.worn)?.plus ?? 0)
    if (band >= 3) trail.material.uniforms.tone.value.setHex(tones[band]).multiplyScalar(band * 0.78)
    if (secondary) secondary.material.uniforms.tone.value.copy(trail.material.uniforms.tone.value)
    mount.root.visible = p.flying || blend > 0.01
    mount.root.scale.setScalar(p.flying ? 1 : blend)
    if (mount.root.visible)
      mount.animate(
        t,
        poseState.boost,
        bank,
        poseState,
        p.speed,
        dt,
        clamp(p.y - floorAt(p.x, p.z) - 1.9),
        p.castTime > 0,
      )
    if (ground) {
      ground.root.visible = riding || seat > 0.01
      ground.root.scale.setScalar(riding ? 1 : seat)
      if (
        ground.root.visible &&
        ground.animate(t, p.speed, dt, bank, Math.min(1, Math.abs(p.vy) / 4), p.castTime > 0)
      )
        state.step = groundId === 3 ? 4 : 1
    }
    magic.update(p.castMount, 2 - p.castTime, t, mount.jaw, undefined, false, p.radiance > 0)
    return blend
  }
  return {
    root,
    magic,
    update,
    trail,
    secondary,
    model,
    state,
    get jaw() {
      return mount.jaw
    },
    get tips() {
      return mount.tipsWorld
    },
    emote(pose?: Pose) {
      const now = Date.now()
      if (pose) {
        gesture(model, pose, now)
        if (!ornaments && (pose.name === 'Wave' || pose.name === 'Cheer'))
          ornaments = emoteOrnaments(root, label('✧ Wave ✧', '#ffdc84'))
      }
      ornaments?.(pose, now)
    },
    phantom: () =>
      role === 'Assassin' &&
      elapsed < (skill === 7 ? 0.68 : skill === 1 || (skill === 0 && stage === 3) ? 0.22 : 0),
    cast: (id: number, hit = 1) => {
      size = 0
      stage = hit
      elapsed = 0
      skill = id
    },
  }
}

function label(text: string, color: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.font = 'bold 34px sans-serif'
  ctx.textAlign = 'center'
  ctx.lineWidth = 7
  ctx.strokeStyle = '#1e1724'
  ctx.strokeText(text, 192, 43, 370)
  ctx.fillStyle = color
  ctx.fillText(text, 192, 43, 370)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthWrite: false }))
  sprite.layers.set(1)
  sprite.scale.set(4, 0.667, 1)
  return sprite
}

export async function prepareView(canvas: HTMLCanvasElement, terrain: () => Promise<void>) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const graphics = new GraphicsSettings()
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 620)
  // The second render layer contains world-space HUD only.
  camera.layers.enable(1)
  const magic = spells(scene)
  const light = sky(scene)
  applyGraphics(graphics.current, renderer, camera, scene, light.sun, window.devicePixelRatio)
  await renderer.compileAsync(scene, camera)
  await terrain()
  const terrainUpdate = landscape(scene, quality(graphics.current).range)
  return { renderer, scene, camera, magic, light, terrainUpdate, graphics }
}
export function createView(link: Link, prepared: Awaited<ReturnType<typeof prepareView>>) {
  const { renderer, scene, camera, magic, light, terrainUpdate, graphics } = prepared
  terrainUpdate.prepare(link.hero.x, link.hero.z)
  const grace = new T.Mesh(
    new T.CylinderGeometry(1.12, 0.84, 2.85, 16, 1, true),
    new T.MeshBasicMaterial({
      color: 0x52faff,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  scene.add(grace)
  const eliteLabels = new Map<number, T.Sprite>()
  const alerts: T.Sprite[] = []
  const waystones = crystals(scene, camera)
  const arena = arenas(scene)
  const plaza = haven(scene, terrainUpdate.havenObstacles)
  const nearby: Hero[] = []
  const ambience = { water: 0, flutter: false }
  const local = rider(link.hero.role),
    pet = dragon()
  const breathLight = new T.PointLight(0xff4629, 0, 9)
  scene.add(local.root, pet.root, breathLight)
  const gathering = lifeScene(scene, local.model)
  local.root.position.copy(pos(link.hero))
  const enemies = new Map<string, T.Object3D>(),
    gems = new Map<string, T.Mesh>()
  const marker = new T.Mesh(
    new T.TorusGeometry(1, 0.045, 6, 48),
    new T.MeshBasicMaterial({ color: 0xffcf60 }),
  )
  marker.rotation.y = Math.PI / 2
  const halo = new T.Mesh(
    new T.TorusGeometry(1.07, 0.026, 8, 64),
    new T.MeshBasicMaterial({ color: 0x54ffff, transparent: true, depthWrite: false, fog: false }),
  )
  marker.material.fog = false
  marker.add(halo)
  const beam = new T.Mesh(
    new T.CylinderGeometry(0.18, 0.5, 28, 8),
    new T.MeshBasicMaterial({
      color: 0x67ffff,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  const signs = skyRings.map((_, i) => label('Ring ' + (i + 1) + '/' + skyRings.length, '#92ffff'))
  const arrow = new T.ArrowHelper(new T.Vector3(1, 0, 0), new T.Vector3(), 3, 0xffda66, 1, 0.65)
  for (const hint of [marker, beam, arrow]) hint.traverse((o) => o.layers.set(1))
  scene.add(marker, beam, arrow, ...signs)
  const companion = follower(scene, true)
  const companions = new Map<string, ReturnType<typeof follower>>()
  const others = new Map<string, ReturnType<typeof rider>>()
  // Static town warriors share the picking path but need only one draw per body.
  const pickable = new Map<string, { root: T.Group }>()
  // Pool separate indicators so simultaneous Ironhide slams remain readable.
  const ring = duelRing(scene),
    poses = new Map<string, Pose>()
  const decals = new TelegraphManager(scene)
  const npcs = new Map<string, T.Object3D>()
  const landmarks = [...town, ...portals],
    frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    bounds = new T.Sphere(new T.Vector3(), 6)
  for (const p of [
    ...adventurers,
    ...[...town, ...portals].map((n, i) => ({
      ...n,
      id: 'npc' + i,
      y: floorAt(n.x, n.z),
      yaw: [Math.PI, -Math.PI / 2, 0, Math.PI / 2, Math.PI, Math.PI][i],
    })),
  ]) {
    const npc = p.id.startsWith('npc')
    const model = knight(),
      parts: T.BufferGeometry[] = []
    model.animate(1, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1)
    model.root.updateMatrixWorld(true)
    model.root.traverse((o) => {
      if (
        o instanceof T.Mesh &&
        o.visible &&
        o.parent !== model.holster &&
        (!npc || o !== model.tip.parent)
      )
        parts.push(o.geometry.applyMatrix4(o.matrixWorld))
    })
    if (npc) {
      const outfit = new Batch()
      if (p.id === 'npc0') {
        outfit.box(0, 1.38, -0.39, 0.54, 0.33, 0.24, 0xe3ddd1)
        outfit.box(0, 1.14, -0.4, 0.34, 0.24, 0.21, 0xc4c9cb)
        outfit.box(0, 1.98, 0, 0.87, 0.24, 0.76, 0xe4dfd6)
        outfit.box(0.66, 0.93, -0.26, 0.08, 1.88, 0.08, 0x774928)
        outfit.box(0.66, 1.87, -0.26, 0.21, 0.2, 0.2, 0xffbc47)
        outfit.box(0.66, 2.05, -0.26, 0.13, 0.21, 0.13, 0x78fee5)
        outfit.box(0, 0.71, 0, 0.78, 0.92, 0.57, 0x174769)
        outfit.box(0, 0.29, 0, 0.85, 0.09, 0.62, 0xffc45c)
      } else if (p.id === 'npc3') {
        outfit.box(0, 1.84, 0, 0.95, 0.18, 0.92, 0x414555)
        outfit.box(0, 0.88, -0.29, 0.83, 1, 0.25, 0x6c3324)
        outfit.box(0, 0.73, -0.43, 0.86, 0.14, 0.08, 0xe28b39)
        outfit.box(0.63, 0.91, -0.34, 0.1, 1.17, 0.12, 0x6c3324)
        outfit.box(0.63, 1.43, -0.34, 0.64, 0.36, 0.36, 0x423c4a)
        outfit.box(0.63, 1.43, -0.34, 0.22, 0.38, 0.38, 0xff9734)
      } else if (p.id === 'npc2') {
        outfit.box(0, 1.96, 0, 1.24, 0.12, 1.22, 0x492936)
        outfit.box(0, 2.13, 0, 0.78, 0.34, 0.75, 0x653941)
        outfit.box(0, 2.05, 0, 0.81, 0.08, 0.8, 0xffbc57)
        outfit.box(0, 0.79, -0.29, 0.72, 0.85, 0.19, 0x176052)
        outfit.box(0, 1.25, -0.32, 0.78, 0.2, 0.23, 0xeeab47)
      } else {
        outfit.box(0, 1.98, 0, 1.14, 0.12, 1.08, 0x763d1d)
        outfit.box(0, 2.12, 0, 0.82, 0.24, 0.72, 0xa25921)
        outfit.box(0, 2.05, 0, 0.85, 0.07, 0.76, 0xfeb940)
        outfit.box(0, 0.78, -0.3, 0.64, 0.86, 0.15, 0x93542f)
        outfit.box(0, 0.69, -0.4, 0.68, 0.16, 0.08, 0x422a21)
        outfit.box(0, 0.69, -0.46, 0.18, 0.2, 0.06, 0xffb544)
      }
      parts.push(outfit.mesh().geometry)
    }
    const mesh = new T.Mesh(mergeGeometries(parts), painted)
    mesh.castShadow = mesh.receiveShadow = true
    disposeTree(model.root)
    const root = new T.Group(),
      tag = label(
        npc ? ['◆  ', '⚗  ', '♞  ', '⚒  ', '◈  ', '♛  '][Number(p.id.at(-1))] + p.name : p.name,
        npc ? '#ffdf87' : '#90ffe2',
      )
    tag.position.y = 2.84
    root.add(mesh, tag)
    root.position.set(p.x, p.y, p.z)
    root.rotation.y = -p.yaw
    scene.add(root)
    if (npc) {
      npcs.set(p.id, root)
      const colors = mesh.geometry.attributes.color
      for (let i = 0; i < colors.count; i++) {
        if (colors.getX(i) > 0.5 && colors.getY(i) < 0.04) colors.setXYZ(i, 0.12, 0.38, 0.49)
        if (p.id === 'npc0' && colors.getX(i) < 0.1 && colors.getY(i) < 0.025)
          colors.setXYZ(i, 0.67, 0.62, 0.54)
      }
    } else pickable.set(p.id, { root })
  }
  const world = interaction(scene, camera, link, pickable, enemies, npcs)
  const input = { yaw: 0, pitch: 0.158, zoom: 1 }
  const vfx = effects(scene, camera, renderer, local.model.root)
  const rigs = new Map<string, ReturnType<typeof creature>>()
  let flight = 0,
    focus = 2.44,
    t = 0,
    arm = 7.25,
    velocity = 0,
    rush = 0,
    impulse = 0
  const wind = windEffects(scene)
  const resize = () => {
    const w = innerWidth,
      h = innerHeight
    camera.aspect = w / h
    const q = applyGraphics(graphics.current, renderer, camera, scene, light.sun, window.devicePixelRatio)
    vfx.options.particles = q.particles
    light.detail(q.range, q.particles)
    terrainUpdate.detail(q.range, q.particles)
    // The composer resizes the renderer and its HDR buffers at the new pixel ratio.
    vfx.composer.setSize(w, h, false)
  }
  function configure(options: Preferences) {
    const before = graphics.current
    graphics.save(options)
    if (
      before.preset !== options.preset ||
      before.shadows !== options.shadows ||
      before.distance !== options.distance ||
      before.dpr !== options.dpr
    )
      resize()
  }
  resize()
  // Compile surface, instancing and trail programs before the first cast.
  vfx.composer.inputBuffer.texture.name = 'Windreach HDR'
  renderer.setRenderTarget(vfx.composer.inputBuffer)
  renderer.compile(scene, camera)
  renderer.setRenderTarget(null)
  window.addEventListener('resize', resize)
  if (import.meta.env.VITE_PLAYTEST === 'true')
    Object.assign(window, {
      fixtureGraphics: () => ({
        dpr: renderer.getPixelRatio(),
        far: camera.far,
        fog: (scene.fog as T.FogExp2).density,
        shadows: renderer.shadowMap.enabled,
        cast: light.sun.castShadow,
        map: light.sun.shadow.map?.width ?? 0,
        radius: light.sun.shadow.camera.right,
        particles: vfx.options.particles,
        current: graphics.current,
      }),
    })
  const body = (id: string) =>
    link.state.heroes.find((p) => p.id === id) ?? link.state.foes.find((p) => p.id === id)
  let phantomOrigin: Effect['origin']
  function fx(e: Effect) {
    if (e.skill === 1 && e.actor === link.hero.id && e.origin) phantomOrigin = e.origin
    if (e.burst && distance(e.burst, link.hero) < e.burst.r + 14) {
      decals.show(e.burst, !!link.hero.room, undefined, true)
      vfx.options.sound(30)
      if (!vfx.options.reduced) vfx.options.impact.trigger(true, e.actor)
    }
    if (e.amount && !e.heal && !vfx.options.reduced) {
      if (
        e.target === link.hero.id &&
        !e.damageOnly &&
        link.state.foes.some((m) => m.id === e.actor && (m.boss || species[m.level]?.elite || m.windup))
      )
        vfx.options.impact.trigger(true, e.actor, e.target)
      if (e.actor === link.hero.id && [6, 13].includes(link.hero.castMount))
        vfx.options.impact.trigger(true, e.actor, e.target)
    }
    if (e.skill < 0) return
    const p = body(e.actor)
    if (!p) return
    const id =
      e.skill === 7 && !('flying' in p) ? 10 : e.skill === 0 && 'flying' in p && p.flying ? 8 : e.skill
    const actor = e.actor === link.hero.id ? local : others.get(e.actor)
    if (!e.damageOnly && !e.landing && !e.chain) actor?.cast(id, e.stage)
    if ('role' in p && p.role !== 'Warrior' && !p.flying && !e.damageOnly && ![5, 6].includes(id)) {
      magic.cast(
        p as Hero,
        e,
        p.role === 'Mage' ? actor?.model.tip : actor?.model.bow?.rest,
        e.target ? body(e.target) : undefined,
      )
      return
    }
    if (id === 3 && !e.landing && !e.damageOnly) return
    vfx.cast(e, p, e.target ? body(e.target) : undefined, actor?.jaw)
  }
  function despawn(id: string, v: ReturnType<typeof rider>) {
    v.root.parent?.removeFromParent()
    v.root.removeFromParent()
    v.magic.dispose()
    v.root.userData.pickMaterial.dispose()
    v.trail.material.dispose()
    v.secondary?.material.dispose()
    v.model.auraMaterial.dispose()
    v.model.glitter.dispose()
    disposeTree(v.root)
    companions.get(id)?.dispose()
    companions.delete(id)
    others.delete(id)
    pickable.delete(id)
  }
  function actors(dt: number) {
    const { foes, nodes, heroes } = link.state
    const live = new Set<string>()
    for (const bot of adventurers) pickable.get(bot.id)!.root.visible = distance(bot, link.hero) < 38
    for (const p of heroes) {
      if (p.id === link.hero.id || distance(p, link.hero) > 52) continue
      let other = others.get(p.id)
      if (other && other.root.userData.role !== p.role) {
        despawn(p.id, other)
        other = undefined
      }
      if (!other) {
        other = rider(p.role)
        others.set(p.id, other)
        companions.set(p.id, follower(scene))
        pickable.set(p.id, other)
        // Keep the world anchor at the network coordinates. Separate only the
        // rendered models when two riders occupy the same point.
        const anchor = new T.Group()
        anchor.name = 'player:' + p.id
        anchor.add(other.root)
        scene.add(anchor)
        const volume = new T.Mesh(
          new T.BoxGeometry(1.5, 2.9, 1.5),
          new T.MeshBasicMaterial({ visible: false }),
        )
        volume.position.y = 1.45
        other.root.add(volume)
        other.root.userData.pickMaterial = volume.material
        const tag = label(p.name, '#90ffe2')
        tag.position.y = 2.84
        other.root.add(tag)
        other.root.userData.tag = tag
        other.root.userData.role = p.role
        anchor.position.set(p.x, p.y, p.z)
      }
      const data = other.root.userData
      if (import.meta.env.VITE_PLAYTEST === 'true')
        data.plus = p.growth.gear.find((g) => g.worn && g.slot === 0)?.plus ?? -1
      if (data.level !== p.level) {
        if (data.subtitle) {
          other.root.remove(data.subtitle)
          disposeTree(data.subtitle)
        }
        data.level = p.level
        data.subtitle = label(p.role + ' · Lv ' + p.level, '#ffe7ab')
        data.subtitle.scale.multiplyScalar(0.78)
        other.root.add(data.subtitle)
      }
      data.tag.position.y = p.riding < 0 ? (p.role === 'Mage' ? 3.63 : 3.24) : 4.5
      data.subtitle.position.y = data.tag.position.y - 0.41
      const anchor = other.root.parent!
      const overlap = Math.max(
        0,
        1 - Math.hypot(p.x - link.hero.x, p.z - link.hero.z, p.y - link.hero.y) / 1.5,
      )
      const y = Math.max(p.y, floorAt(p.x, p.z))
      anchor.position.set(p.x, y, p.z)
      other.root.visible = true
      other.root.position.set(Math.cos(input.yaw) * overlap * 2, 0, Math.sin(input.yaw) * overlap * 2)
      other.update(p, dt)
      companions.get(p.id)!.update(p, dt, t, p.x + other.root.position.x, p.z + other.root.position.z)
      const pose = poses.get(p.id)
      other.emote(pose)
      anchor.updateMatrixWorld()
      live.add(p.id)
    }
    let alertIndex = 0
    for (const tag of eliteLabels.values()) tag.visible = false
    for (const sign of alerts) sign.visible = false
    const hazards = link.state.encounters?.room?.hazards
    if (hazards)
      for (const z of hazards) {
        if (z.owner && !foes.some((m) => m.id === z.owner && m.hp)) continue
        decals.show(
          z,
          true,
          z.owner && z === hazards.find((h) => h.owner === z.owner) ? vfx.options.hum : undefined,
        )
      }
    for (const { mesh } of rigs.values()) mesh.visible = false
    enemies.clear()
    arena(link.state, t, dt, arm, enemies, vfx.options.impact, input.yaw)
    for (const [id, rig] of rigs)
      if (id.startsWith('vault') && !foes.some((m) => m.id === id)) {
        rig.mesh.removeFromParent()
        rig.dispose()
        rigs.delete(id)
      }
    for (const [id, o] of npcs) o.visible = distance(landmarks[Number(id.at(-1))], link.hero) < 43
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const m of foes) {
      const range = (m.x - link.hero.x) ** 2 + (m.z - link.hero.z) ** 2
      if (range > 52 ** 2) continue
      bounds.center.set(m.x, m.y + 2, m.z)
      if (range > 18 ** 2 && !m.boss && !m.special && !m.warning && !frustum.intersectsSphere(bounds))
        continue
      if (m.alert && m.hp) {
        let sign = alerts[alertIndex++]
        if (!sign) {
          sign = label('!', '#ff233d')
          alerts.push(sign)
          scene.add(sign)
        }
        sign.visible = true
        sign.scale.set(9, 1.5, 1)
        sign.position.set(
          m.x,
          m.y + (m.special === 'ignis' ? 11 : m.level >= 6 ? 6 : 4.4) + Math.sin(m.alert * 5) * 0.3,
          m.z,
        )
      }
      if (m.special === 'ignis' || m.special === 'stone') continue
      if (m.hp && m.warning && m.blast && m.level >= 6) {
        if (m.danger) decals.show(m.danger, false, range < 24 ** 2 ? vfx.options.hum : undefined)
        else
          decals.show(
            {
              ...m.blast,
              kind: m.id,
              r: m.boss ? 6 : 3,
              left: m.warning,
              duration: m.boss ? 1.25 : 0.45,
              angle: 0,
              yaw: 0,
              ring: false,
            },
            false,
          )
      }
      if (!m.hp && m.wait < (m.boss ? 55 : 18) - deathTime) continue
      let rig = rigs.get(m.id)
      if (!rig) {
        if (!m.hp) continue
        rig = creature(m.level)
        rigs.set(m.id, rig)
        scene.add(rig.mesh)
        rig.mesh.position.copy(pos(m))
      }
      const { mesh } = rig
      mesh.visible = true
      mesh.castShadow = range < 32 ** 2
      if (m.hp) enemies.set(m.id, mesh)
      const beforeX = mesh.position.x,
        beforeZ = mesh.position.z
      if (Math.hypot(beforeX - m.x, beforeZ - m.z) > 4) mesh.position.set(m.x, m.y, m.z)
      mesh.position.lerp(aim.set(m.x, m.y, m.z), ease(dt, 14))
      const turn = -m.yaw - mesh.rotation.y
      mesh.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * ease(dt, 19)
      const wild = species[m.level]
      // Fade a large creature only when it crosses the line from the rider to the camera.
      let obscures = false
      if (wild && m.hp) {
        const dx = m.x - link.hero.x,
          dz = m.z - link.hero.z
        const sin = Math.sin(input.yaw),
          cos = Math.cos(input.yaw)
        const behind = dz * cos - dx * sin
        obscures =
          behind > 0.65 &&
          behind < arm + 1 &&
          Math.abs(dx * cos + dz * sin) < 1.55 &&
          Math.abs(m.y - link.hero.y) < 4
      }
      const fx = rig.update(
        m,
        vfx.options.impact.delta(m.id, dt),
        Math.hypot(mesh.position.x - beforeX, mesh.position.z - beforeZ),
        vfx.options.reduced,
        obscures,
      )
      if (wild?.elite && m.hp) {
        let tag = eliteLabels.get(m.level)
        if (!tag) {
          tag = label('Lv ' + m.level + ' · ' + wild.name, '#ffd581')
          tag.scale.set(8, 1.33, 1)
          eliteLabels.set(m.level, tag)
          scene.add(tag)
        }
        tag.visible = true
        tag.position.copy(mesh.position)
        tag.position.y += wild.heavy ? 6.5 : 6.1
      }
      if (fx.died || (fx.dust && distance(m, link.hero) < 23))
        vfx.cast({ actor: m.id, skill: 9 }, m, undefined, undefined, fx.died ? 3 : 1)
    }
    for (const n of nodes) {
      if (n.wait || distance(n, link.hero) > 55) continue
      if (!gems.has(n.id)) {
        const mesh = crystal()
        mesh.position.set(n.x, floorAt(n.x, n.z), n.z)
        scene.add(mesh)
        gems.set(n.id, mesh)
      }
      live.add(n.id)
    }
    for (const [id, v] of others)
      if (!live.has(id)) {
        despawn(id, v)
      }
    for (const [id, v] of gems)
      if (!live.has(id)) {
        v.removeFromParent()
        disposeTree(v)
        gems.delete(id)
      }
  }

  let duelZoom = 0
  function draw(dt: number) {
    const p = link.presentation()
    const mode = lesson(p)
    const gate = mode === 'ride' ? trail[p.trail ?? 0] : mode === 'fly' ? skyRings[p.sky ?? 0] : undefined
    marker.visible = beam.visible = !!gate && !p.room
    arrow.visible = marker.visible && mode === 'fly'
    for (let i = 0; i < signs.length; i++) signs[i].visible = arrow.visible && i === p.sky
    if (gate) {
      const air = mode === 'fly'
      marker.position.set(gate.x, air ? skyRings[p.sky ?? 0].y : floorAt(gate.x, gate.z) + 0.16, gate.z)
      marker.rotation.set(air ? 0 : -Math.PI / 2, air ? Math.PI / 2 : 0, 0)
      marker.scale.setScalar(air ? 6 : 5.5)
      halo.material.opacity = vfx.options.reduced ? 0.8 : 0.75 + 0.24 * Math.sin(performance.now() * 0.004)
      beam.material.opacity = halo.material.opacity * 0.36
      beam.position.copy(marker.position)
      beam.position.y += air ? -20 : 14
      if (air) {
        const sign = signs[p.sky ?? 0]
        sign.position.copy(marker.position)
        sign.position.y += 8
        sign.scale.set(14, 2.33, 1)
        arrow.position.set(p.x, p.y + 4, p.z)
        arrow.setDirection(marker.position.clone().sub(arrow.position).normalize())
      }
    }
    const reduced = vfx.options.reduced
    const pose = local.state.pose
    rush = Math.max(pose.boost, pose.dive * 0.77)
    vfx.update(dt, p.id, rush, p.charge > 0 || local.phantom(), local.phantom(), phantomOrigin)
    phantomOrigin = undefined

    t += dt
    nearby.length = 0
    nearby.push(p)
    for (const h of link.state.heroes) if (h.id !== p.id && h.y < 27) nearby.push(h)
    ambience.flutter = plaza.update(t, dt, nearby)
    ambience.water = clamp(1 - Math.hypot(p.x, p.z, p.y - 24) / 19)
    for (let j = 0; j < adventurers.length; j++) {
      const a = adventurers[j],
        o = pickable.get(a.id)?.root
      if (o?.visible) {
        a.z = 1.75 + 3.5 * Math.cos(t * 0.29 + j * 2)
        a.x = (j ? 9 : -9) + Math.sin(t * 0.29 + j * 2) * 1.8
        o.position.set(a.x, a.y + Math.abs(Math.sin(5 * t)) * 0.048, a.z)
        o.rotation.y = -Math.atan2(1.8 * Math.cos(t * 0.29 + j * 2), 3.5 * Math.sin(t * 0.29 + j * 2))
      }
    }
    grace.visible = p.grace > 0
    if (grace.visible) {
      grace.position.set(p.x, p.y + 1.4, p.z)
      grace.material.opacity = Math.min(1, p.grace * 2) * (0.19 + 0.09 * Math.sin(t * 9))
    }
    const point = local.root.position
    aim.set(p.x, p.y, p.z)
    if (point.distanceToSquared(aim) > 2500) point.copy(aim)
    point.lerp(aim, ease(dt, 22))
    const yaw = input.yaw
    flight = local.update(p, vfx.options.impact.delta(p.id, dt), input.pitch - 0.158)
    const emote = poses.get(p.id)
    local.emote(emote)
    gathering.update(p, t, reduced)
    breathLight.intensity = 0
    if (!reduced && (p.castMount === 5 || p.castMount === 7)) {
      local.jaw.getWorldPosition(breathLight.position)
      breathLight.color.setHex(p.castMount === 5 ? 0xff351c : 0xffcc57)
      breathLight.intensity = (21 + Math.sin(t * 19) * 4) * Math.min(1, p.castTime * 4)
    }
    wind(local.root, local.tips, pose, dt, reduced, p.riding, vfx.options.particles)
    if (pose.burst) {
      if (!reduced) impulse = 1
      vfx.options.sound(21)
    }
    impulse *= Math.exp(-dt * 6)
    vfx.options.wind(rush)
    for (let i = 0; i < 2; i++)
      vfx.trails[i](local.tips[i], flight > 0.72 && (p.speed > 3 || Math.abs(p.vy) > 4), rush, p.riding)
    if (local.state.step)
      vfx.cast({ actor: p.id, skill: 9, amount: undefined }, p, undefined, undefined, local.state.step)
    if (pose.downbeat && flight > 0.8 && pose.amplitude > 0.35) vfx.options.sound(9, pose.climb)
    if (!p.room) terrainUpdate(point.x, point.y, point.z, t)
    waystones.update(p, t, dt)
    actors(dt)
    companion.update(link.hero, dt, t, point.x, point.z)
    magic.update(dt, link.state.heroes, vfx.options.particles)
    world.update(t, dt)

    pet.root.visible = !p.room && flight < 0.95 && p.mounts.includes(8)
    if (pet.root.visible) {
      const mobile = clamp(camera.aspect / 0.95, 0.47, 1)
      pet.root.position.set(
        (-10.68 + Math.sin(t * 0.21) * 1.5) * mobile,
        29.8 + 0.38 * Math.cos(t * 0.7),
        -29 + 2 * Math.sin(t * 0.39),
      )
      pet.root.rotation.y = -0.94 - 0.11 * Math.sin(t * 0.26)
      pet.root.rotation.z = 0.05
      pet.root.scale.setScalar(1.05 * (1 - flight) * Math.sqrt(mobile))
      pet.animate(t * 0.73, 0.31)
    }
    const raid = link.state.encounters?.room?.raid
    duelZoom = mix(duelZoom, ring.active ? 1 : 0, ease(dt, 6))
    const pitch = clamp(input.pitch + duelZoom * 0.41, -0.3, 1.04) + flight * 0.158 + (p.room ? 0.16 : 0)
    const zoom = input.zoom * (camera.aspect < 1 ? 1.18 + flight * 0.37 : 1)
    const goal = clamp(
      (7.25 +
        duelZoom * 7 +
        (raid ? 15 : p.room ? 6 : 0) +
        flight * 10 +
        impulse * 4 +
        (1 - flight) * clamp((48 - distance(p, nest)) / 9) * 4) *
        zoom,
      3.3,
      18,
    )
    const offset = arm - goal,
      decay = Math.exp(-11 * dt),
      c = velocity + 11 * offset
    arm = goal + (offset + c * dt) * decay
    velocity = (velocity - c * 11 * dt) * decay
    const length = arm
    focus = mix(focus, local.state.focus, ease(dt, 12))
    look.set(point.x, point.y + (raid ? 7.6 : focus), point.z)
    camera.position.set(
      point.x - Math.sin(yaw) * length,
      look.y + Math.tan(pitch) * length,
      point.z + Math.cos(yaw) * length,
    )
    // Test the sightline as well as the endpoint on stepped cliffs.
    for (let i = 1; i <= 18; i++) {
      const u = i / 18
      const ground = floorAt(mix(look.x, camera.position.x, u), mix(look.z, camera.position.z, u))
      if (ground + 0.44 > mix(look.y, camera.position.y, u)) {
        if (i < 16 && ground > look.y + 2) {
          camera.position.lerp(look, 1 - Math.max(0.12, (i - 1) / 18))
          arm = Math.max(2, (length * (i - 1)) / 18)
          velocity = 0
          break
        }
        camera.position.y = look.y + (ground + 0.44 - look.y) / u
      }
    }
    terrainUpdate.clip(look, camera.position)
    decals.end(dt)
    vfx.shake(shakePoint)
    vfx.options.impact.tick(dt)
    camera.position.add(shakePoint)
    camera.lookAt(look)
    if (!reduced) camera.rotateZ(local.root.rotation.z * (-0.08 - rush * 0.13))
    const fov =
      54 + flight * 7 + (reduced ? 0 : Math.min(p.speed * 0.2, 8) + rush * 6 + impulse * 3 + pose.dive * 3)
    camera.fov = mix(camera.fov, fov, ease(dt, 4))
    camera.updateProjectionMatrix()
    light.update(camera, point, t)
    if (import.meta.env.VITE_PLAYTEST === 'true') {
      renderer.info.autoReset = false
      renderer.info.reset()
    }
    vfx.composer.render(dt)
    if (import.meta.env.VITE_PLAYTEST === 'true') {
      const log = (window as Window & { spawnFrames?: number[][] }).spawnFrames
      if (log && log.length < 900) log.push([point.x, point.y, point.z])
    }
    if (import.meta.env.VITE_PLAYTEST === 'true')
      Object.assign(window, {
        socialScene: { ring: ring.active, poses: Object.fromEntries(poses) },
        companionScene: { local: companion.id, peers: Array.from(companions.values(), (v) => v.id) },
        renderStats: renderer.info.render,
        orbit: arm,
        gateCameraDistance: camera.position.distanceTo(look),
      })
    if (import.meta.env.VITE_PLAYTEST === 'true')
      renderer.domElement.dataset.peers = JSON.stringify(
        [...others.values()].map(({ root }) => {
          const point = root.getWorldPosition(new T.Vector3())
          point.y += 1.4
          point.project(camera)
          return [
            ((point.x + 1) * innerWidth) / 2,
            ((1 - point.y) * innerHeight) / 2,
            root.parent!.position.x,
            root.parent!.position.z,
            root.userData.plus,
            root.parent!.position.y,
            root.visible &&
              root.parent!.parent === scene &&
              root.userData.tag.visible &&
              root.userData.subtitle.visible &&
              root.matrixWorld.elements.every(Number.isFinite) &&
              root.scale.lengthSq() > 0,
            root.parent!.name,
          ]
        }),
      )
  }
  function dispose() {
    window.removeEventListener('resize', resize)
    companion.dispose()
    gathering.dispose()
    for (const [id, v] of others) despawn(id, v)
    marker.material.dispose()
    magic.dispose()
    ring.dispose()
    decals.dispose()
    vfx.dispose()
    for (const rig of rigs.values()) {
      rig.mesh.removeFromParent()
      rig.dispose()
    }
    rigs.clear()
    disposeTree(scene, true)
    renderer.dispose()
  }
  return {
    configure,
    graphics,
    ring,
    waystones,
    poses,
    resetPose() {
      vfx.reset()
      local.cast(5)
      local.root.position.copy(pos(link.hero))
    },
    remoteVisible(id: string) {
      const v = others.get(id)
      return v?.root.visible && v.root.parent?.parent === scene
    },
    ambience,
    world,
    options: vfx.options,
    draw,
    renderer,
    dispose,
    input,
    fx,
    resize,
    camera,
  }
}
