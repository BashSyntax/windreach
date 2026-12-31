// Deterministic frames of the real articulated rigs, combat resolution and VFX.
import * as T from 'three'
import { creature } from '../src/world/creature.ts'
import { knight } from '../src/world/models.ts'
import { spells } from '../src/world/spells.ts'
import { effects } from '../src/world/effects.ts'
import { addGear, derived, rarity } from '../src/progression.ts'
import { Realm, starter } from '../src/game.ts'
import { bowCycle } from '../src/classes.ts'

const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
document.body.append(renderer.domElement)
export function show(mode, role) {
  const action = mode === 'draw' || mode === 'loose',
    combat = mode === 'combat'
  const jobs = action || combat ? ['Archer'] : mode === 'tiers' ? [role, role, role] : ['Archer', 'Mage']
  const scene = new T.Scene()
  if (combat) scene.background = new T.Color(0x1b2030)
  const height = combat ? 5 : action ? 3.68 : 4.2,
    w = ((innerWidth / innerHeight) * height) / 2
  const camera = new T.OrthographicCamera(-w, w, height / 2, -height / 2, 0.1, 50)
  const aim = combat ? 1.92 : 1.39
  camera.position.set(0, aim + 1.2, 10)
  camera.lookAt(0, aim, 0)
  const key = new T.DirectionalLight(0xffecd8, 2.65)
  key.position.set(3, 6, 5)
  const rim = new T.DirectionalLight(0x97d6ff, 3.4)
  rim.position.set(-3, 5, -4)
  scene.add(key, rim, new T.HemisphereLight(0xfff6e4, 0xd3d0ff, 1.67))
  const realm = new Realm()
  camera.layers.enable(1)
  const labels = []
  let details = {}
  for (const [i, job] of jobs.entries()) {
    const tier = mode === 'tiers' ? i * 2 : action || combat ? 2 : 3
    const model = knight(job)
    const p = realm.join('hero' + i, { ...starter(), role: job, level: 20 })
    Object.assign(p, {
      x: action
        ? -0.74
        : combat
          ? -1.65
          : ((i - (jobs.length - 1) / 2) * w * 1.72) / jobs.length -
            (mode === 'tiers' && job === 'Archer' ? 0.27 : 0),
      y: 0,
      z: 0,
    })
    Object.assign(p.growth.gear[0], { tier, plus: tier === 4 ? 7 : 0, level: 12 })
    addGear(p, 1, 12, tier, true)
    if (combat) addGear(p, 2, 12, tier, true)
    model.dress(p.growth.gear)
    model.root.position.set(p.x, 0, 0)
    model.root.rotation.y = action ? -1.72 : mode === 'back' ? 0.58 : Math.PI + (combat ? 1.04 : 0.54)
    scene.add(model.root)
    for (const [r, c] of [
      [0.96, 0xb88d55],
      [0.89, 0x956738],
    ]) {
      const ring = new T.Mesh(
        new T.RingGeometry(r - 0.012, r, 64),
        new T.MeshBasicMaterial({ color: c, side: T.DoubleSide }),
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.set(p.x, 0, 0)
      scene.add(ring)
    }
    for (let n = 0; n < 18; n++) model.animate(n / 60, 1 / 60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1)
    const age = action ? (mode === 'draw' ? 0.54 : 0.667) * bowCycle(0, 3) : 2
    model.animate(1, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, age, 3)
    model.root.updateMatrixWorld(true)
    if (action) {
      const magic = spells(scene)
      magic.cast(p, { actor: p.id, skill: 0, stage: 3, endpoint: { x: p.x + 6, z: -0.65 } }, model.bow.rest)
      const release = bowCycle(0, 3) * 0.62
      if (age > release) magic.update(release, [p])
      magic.update(age > release ? age - release : age, [p])
      details = { nock: model.bow.nockOffset, shaft: model.bow.shaft.visible, arrows: magic.arrows.count }
    }
    if (combat) {
      const foe = realm.foes.find((f) => f.level === 3)
      Object.assign(foe, { x: 1.65, y: 0, z: 0, hp: 4000, max: 4000 })
      const enemy = creature(foe.level)
      enemy.mesh.position.set(foe.x, 0, 0)
      enemy.mesh.rotation.y = 2.01
      enemy.update(foe, 0.016, 0)
      scene.add(enemy.mesh)
      p.hp = derived(p).hp - 100
      realm.events = []
      p.combatSeed = 1
      realm.hurt(p, foe, 72)
      realm.hit(p, foe, 0, 3)
      for (let frame = 0; frame < 12; frame++) enemy.update(foe, 1 / 60, 0)
      const fx = effects(scene, camera, renderer, model.root)
      for (const e of realm.events)
        if (e.miss || e.siphon || e.amount)
          fx.cast(e, e.actor === p.id ? p : foe, e.target === p.id ? p : foe)
      for (const trail of fx.trails) trail(model.bow.rest, false, 0, 0)
      for (let frame = 0; frame < 12; frame++) fx.update(1 / 60, p.id, 0, false)
      details = { miss: realm.events.some((e) => e.miss), heal: realm.events.find((e) => e.siphon)?.amount }
    }
    labels.push(
      mode === 'tiers'
        ? rarity[tier]
        : action
          ? mode === 'draw'
            ? 'Full draw'
            : 'Power loose'
          : combat
            ? 'Galehawk Ranger · 3/3'
            : job,
    )
  }
  document.querySelector('footer').innerHTML = labels.map((l) => '<span>' + l + '</span>').join('')
  renderer.setRenderTarget(null)
  renderer.clear()
  renderer.render(scene, camera)
  return details
}
