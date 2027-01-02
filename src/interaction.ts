import { gateRoute } from './world/gateRoute.ts'
import { npc, patrolNames, playerTarget } from './entities.ts'
import * as T from 'three'
import { spawn, starter, type Motion } from './game.ts'
import { BOUND, clamp, distance, floorAt, type Point } from './world/land.ts'
import type { Link } from './link.ts'

export const adventurers = patrolNames.map((name, i) => {
  const x = i ? 8.4 : -8.7,
    z = i ? 3.2 : 2
  return {
    ...spawn('guide' + i, { ...starter(name), level: i ? 6 : 4, blade: i + 1 }),
    ...npc,
    x,
    z,
    y: floorAt(x, z),
    yaw: i ? -1.97 : 1.92,
    hp: i ? 220 : 180,
  }
})
export class Navigation {
  destination?: Point
  private planned?: Point
  private waypoints: Point[] = []
  beacon?: Point
  turn = 0
  cancel() {
    this.destination = this.planned = undefined
    this.waypoints = []
  }
  steer(m: Motion, p: Point & { flying?: boolean; y?: number }, dt: number, rotation: number) {
    this.turn += (rotation * 2.32 - this.turn) * (1 - Math.exp(-dt * 13))
    m.yaw += this.turn * dt
    if (!this.destination) return
    if (this.destination !== this.planned) {
      this.planned = this.destination
      this.waypoints = gateRoute(p, this.destination)
    }
    while (this.waypoints.length && distance(p, this.waypoints[0]) < 1.4) this.waypoints.shift()
    const d = this.waypoints[0] ?? this.destination
    if (p.flying && p.y !== undefined && this.waypoints.length && !m.lift) {
      // Lose altitude before reaching the lintel. Explicit climb input always wins.
      m.lift = clamp((floorAt(p.x, p.z) + 5 - p.y) * 0.4, -1, 1)
    }
    const len = distance(p, d)
    if (m.x || m.z || len < 0.36) {
      this.cancel()
      return
    }
    const angle = Math.atan2(d.x - p.x, p.z - d.z) - m.yaw
    const speed = clamp(len * (p.flying ? 0.1 : 0.5), 0.05, 1)
    m.x = Math.sin(angle) * speed
    m.z = Math.cos(angle) * speed
  }
}
export function interaction(
  scene: T.Scene,
  camera: T.Camera,
  link: Link,
  others: Map<string, { root: T.Group }>,
  enemies: Map<string, T.Object3D>,
  npcs: Map<string, T.Object3D>,
) {
  const nav = new Navigation()
  const ray = new T.Raycaster(),
    cursor = new T.Vector2(),
    point = new T.Vector3()
  function ring(color: number) {
    const m = new T.Mesh(
      new T.RingGeometry(0.92, 1, 60),
      new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true, depthWrite: false }),
    )
    m.material.depthTest = false
    m.renderOrder = 2
    m.rotation.x = -Math.PI / 2
    scene.add(m)
    return m
  }
  const goal = ring(0xffdc85),
    lock = ring(0xff4335),
    halo = ring(0xffaa36)
  const shaft = new T.Mesh(
    new T.CylinderGeometry(0.16, 0.72, 7, 8),
    new T.MeshBasicMaterial({
      color: 0x60fff2,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  scene.add(shaft)
  const arrow = new T.Mesh(new T.ConeGeometry(0.19, 0.3, 4), new T.MeshBasicMaterial({ color: 0xffbc4c }))
  arrow.rotation.z = Math.PI
  scene.add(arrow)
  for (const marker of [arrow, goal, shaft, lock, halo]) marker.layers.set(1)
  function clear() {
    link.selected = ''
  }
  function pick(x: number, y: number, preview = false) {
    cursor.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2)
    ray.setFromCamera(cursor, camera)
    let ground: Point | undefined
    for (let t = 0.2; t < 160; t += 0.12) {
      ray.ray.at(t, point)
      if (point.y <= floorAt(point.x, point.z)) {
        if (link.hero.room || Math.max(Math.abs(point.x), Math.abs(point.z)) <= BOUND)
          ground = { x: point.x, z: point.z }
        ray.far = t + 0.25
        break
      }
      ray.far = 160
    }
    function nearest(items: Map<string, T.Object3D>) {
      let best = Infinity,
        id = ''
      for (const [key, obj] of items) {
        const hit = ray.intersectObject(obj, true).find((h) => {
          if (h.object instanceof T.Mesh && h.object.material instanceof T.ShaderMaterial) return false
          for (let o: T.Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false
          return true
        })
        if (hit && hit.distance < best) {
          id = key
          best = hit.distance
        }
      }
      return id
    }
    const friend = nearest(new Map([...others].map(([id, o]) => [id, o.root])))
    // A primary-button drag may orbit empty ground. Testing its starting
    // point must not click, change the selected target or interrupt travel.
    if (preview) return friend || nearest(enemies) || nearest(npcs)
    clear()
    nav.cancel()
    if (friend && !link.state.heroes.some((h) => h.id === friend && playerTarget(h))) {
      link.selected = ''
      return ''
    }
    link.selected = friend || nearest(enemies)
    if (!link.selected) {
      const npc = nearest(npcs)
      if (npc) return npc
      nav.destination = ground
    }
    return friend
  }
  function target() {
    return (
      link.state.heroes.find((h) => playerTarget(h) && h.id === link.selected) ??
      link.state.foes.find((m) => m.id === link.selected && m.hp)
    )
  }
  function cycle() {
    nav.cancel()
    const list = link.state.foes
      .filter((m) => m.hp && distance(m, link.hero) < 50)
      .sort((a, b) => distance(a, link.hero) - distance(b, link.hero))
    link.selected = list[(list.findIndex((m) => m.id === link.selected) + 1) % list.length]?.id ?? ''
  }
  let alpha = 0
  function update(t: number, dt: number) {
    const dest = nav.beacon ?? nav.destination
    shaft.visible = !!nav.beacon
    if (nav.beacon)
      shaft.position.set(nav.beacon.x, floorAt(nav.beacon.x, nav.beacon.z) + 3.5, nav.beacon.z)
    alpha = dest ? 1 : Math.max(0, alpha - 5 * dt)
    goal.visible = alpha > 0
    if (dest) goal.position.set(dest.x, floorAt(dest.x, dest.z) + 0.16, dest.z)
    goal.material.opacity = alpha
    goal.scale.setScalar(alpha * (0.54 + 0.09 * Math.cos(t * 7)))
    const p = target()
    arrow.visible = lock.visible = halo.visible = !!p
    if (!p || distance(p, link.hero) > 52) {
      clear()
      return
    }
    const hostile = 'boss' in p
    const size = hostile && p.boss ? 2.5 : 0.98
    lock.material.color.setHex(hostile ? 0xff3136 : 0x22deff)
    halo.material.color.setHex(hostile ? 0xffb13b : 0xb7fdff)
    lock.position.set(p.x, p.y + 0.14, p.z)
    halo.position.copy(lock.position)
    lock.scale.setScalar(size)
    halo.scale.setScalar(size * (1.14 + 0.05 * Math.sin(t * 5)))
    halo.material.opacity = 0.65
    arrow.material.color.copy(halo.material.color)
    arrow.position.set(p.x, p.y + (hostile ? size * 2.32 : 3.2) + 0.13 * Math.sin(t * 4), p.z)
  }
  return { pick, target, nav, cycle, clear, update }
}
