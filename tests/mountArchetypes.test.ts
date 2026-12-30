import { MeshBVH } from 'three-mesh-bvh'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { Box3, Mesh, Vector3, InstancedMesh, Group, Matrix4 } from 'three'
import { glass } from '../src/mounts/builders/rig.ts'
import { buildMount, builders } from '../src/mounts/builders/index.ts'
import { bannerPools, rates, roster, tierOf, rollOrb, mountSkills, signatures } from '../src/mounts.ts'
import { migrate, starter, Realm } from '../src/game.ts'
import { knight } from '../src/world/models.ts'
import { roles } from '../src/classes.ts'
import { database } from './postgres.ts'

const anatomy = {
  meadow_strider: [2, 2, 0],
  ironwood_tuskboar: [4, 0, 0],
  mossback_scarab: [6, 4, 0],
  frostveil_direwolf: [4, 0, 2],
  embercrag_salamander: [4, 0, 8],
  obsidian_warbear: [4, 0, 0],
  arcane_grimoire: [0, 0, 0],
  stormwing_griffin: [4, 2, 0],
  emberfang_wyvern: [2, 2, 6],
  celestial_dragon: [0, 0, 8],
  astral_phoenix: [0, 2, 3],
}
const ids = bannerPools.flat()

test('Every banner silhouette has independent topology, articulation, seat, skill and disposal', () => {
  assert.deepEqual(
    Object.keys(builders).map(Number),
    ids.slice().sort((a, b) => a - b),
  )
  const names = new Set(),
    topologies = new Set(),
    shapes = new Set(),
    counts = new Set(),
    skills = new Set()
  for (const id of ids) {
    const rig = buildMount(id)
    const name = rig.archetypeId
    assert.equal(name, roster[id].archetypeId)
    assert.deepEqual([rig.legs, rig.wings, rig.segments], anatomy[name as keyof typeof anatomy])
    assert.equal(rig.riderPose, id === 5 ? 'throne_sit' : id === 10 ? 'stand_surf' : 'straddle')
    assert.ok(rig.seatOffset.toArray().every(Number.isFinite) && Number.isFinite(rig.seatRotation))
    assert.ok(
      rig.seatHeight > 0 && Math.abs(rig.body.position.y + rig.seatOffset.y - rig.seatHeight) < 1e-6,
    )
    assert.equal(rig.skill, signatures[mountSkills[id][0]])
    assert.ok(rig.skill.name && rig.skill.desc && rig.skill.cd > 0)
    names.add(name)
    skills.add(rig.skill.name)
    rig.animate(0, 0, 1 / 60)
    rig.root.updateMatrixWorld(true)
    const extent = new Box3()
    const meshes: string[] = []
    let geometries = 0,
      disposed = 0,
      instances = 0
    rig.root.traverse((node) => {
      if (!(node instanceof Mesh)) return
      node.geometry.addEventListener('dispose', () => disposed++)
      geometries++
      if (node instanceof InstancedMesh) {
        node.addEventListener('dispose', () => instances++)
        return
      }
      const geo = node.geometry
      // Compare the actual uncolored triangle layout, ignoring labels and transforms.
      meshes.push(geo.index.array.join(',') + '|' + geo.attributes.position.array.join(','))
      geo.computeBoundingBox()
      extent.union(geo.boundingBox!.clone().applyMatrix4(node.matrixWorld))
    })
    const { x, y, z } = extent.getSize(new Vector3())
    assert.ok(x * y * z > 0 && Number.isFinite(x + y + z))
    const ratio = [x / y, z / y].map((n) => n.toFixed(2)).join('/')
    const topology = meshes.sort().join(';')
    assert.ok(!topologies.has(topology) && !shapes.has(ratio), name + ' duplicates a silhouette')
    topologies.add(topology)
    shapes.add(ratio)
    counts.add(meshes.length)
    const wake = rig.root.getObjectByName('wake') as InstancedMesh
    assert.ok(!wake.visible)
    const buffer = wake.instanceMatrix.array
    for (let i = 0; i < 60; i++) rig.animate(i / 60, 18, 1 / 60, 0.42, 1, true)
    assert.ok(wake.visible && buffer.every(Number.isFinite))
    assert.equal(wake.instanceMatrix.array, buffer)
    const rider = new Group()
    rig.saddleSocket.add(rider)
    rig.dispose()
    rig.dispose()
    assert.equal(rider.parent, null)
    assert.equal(rig.root.children.length, 0)
    assert.equal(disposed, geometries)
    assert.equal(instances, 1)
  }
  assert.equal(names.size, 11)
  assert.equal(skills.size, 11)
  assert.ok(counts.size >= 8)
})

test('Folded wings open for gallop and close again, including the six-legged Scarab wing cases', () => {
  for (const id of [0, 2, 6, 11]) {
    const m = buildMount(id)
    const wings: Mesh[] = []
    m.body.traverse((node) => {
      if (node instanceof Mesh && node.material === glass) wings.push(node)
    })
    if (id === 2) assert.equal(wings.length, 2)
    const span = (speed: number, cast = false) => {
      for (let i = 0; i < 50; i++) m.animate(i / 60, speed, 1 / 60, 0, 0, cast)
      const [a, b] = m.tipsWorld.map((tip) => tip.getWorldPosition(new Vector3()))
      return a.distanceTo(b)
    }
    const folded = span(7.5)
    assert.ok(wings.every((wing) => !wing.visible))
    assert.ok(span(16) > folded * 1.65, m.archetypeId)
    assert.ok(wings.every((wing) => wing.visible))
    assert.ok(span(0) < folded * 1.05)
    if (id === 2) {
      assert.ok(span(0, true) > folded * 2)
      assert.ok(wings.every((wing) => wing.visible))
    }
    m.dispose()
  }
})

test('Celestial vertebrae ripple independently and the floating Grimoire banks into both turns', () => {
  const serpent = buildMount(12)
  const spine = serpent.body.children.filter((node) => node.name.startsWith('vertebra-'))
  assert.equal(spine.length, 8)
  serpent.animate(0, 9, 0.1)
  const before = spine.map((joint) => joint.rotation.x)
  serpent.animate(0.47, 9, 0.1)
  const after = spine.map((joint) => joint.rotation.x)
  assert.ok(after.every((angle, i) => angle !== before[i]))
  assert.equal(new Set(after).size, 8)
  serpent.dispose()
  const tome = buildMount(10)
  for (const side of [-1, 1]) {
    tome.animate(0.4, 12, 0.1, side * 0.58)
    assert.ok(tome.body.rotation.z * side > 0.2)
    assert.ok(new Box3().setFromObject(tome.body, true).min.y > 0)
  }
  tome.dispose()
})

test('Rider limbs, belt and head clear the moving mount through a stride, takeoff and bank', () => {
  for (const id of ids) {
    const m = buildMount(id)
    const targets: { mesh: Mesh; tree: MeshBVH }[] = []
    m.root.traverse((mesh) => {
      if (mesh instanceof Mesh && !(mesh instanceof InstancedMesh))
        targets.push({ mesh, tree: new MeshBVH(mesh.geometry) })
    })
    const inverse = new Matrix4(),
      relative = new Matrix4()
    for (const role of roles) {
      const k = knight(role)
      m.saddleSocket.add(k.root)
      const belt = k.torso.children.find(
        (child) => child instanceof Mesh && child.position.length() === 0,
      ) as Mesh
      const parts = [k.head, belt, ...k.arms, ...k.elbows, ...k.legs, ...k.knees]
      for (let j = 0; j < 32; j++) {
        const t = 0.138 * j,
          bank = 0.58 * Math.sin(t * 3),
          speed = j < 7 ? 0 : j < 16 ? 6 : 19
        m.animate(t, speed, 0.1, bank, j < 16 ? 0 : 1, j > 22)
        k.animate(t, 0.016, speed, 1, 0, 0, bank, 0, 0, 0, 0, 2, 1, id, 8, m.riderPose)
        m.root.updateMatrixWorld(true)
        assert.equal(k.seatedHip.visible, m.riderPose !== 'stand_surf')
        if (k.seatedHip.visible) {
          k.seatedHip.geometry.computeBoundingBox()
          relative.copy(m.saddleSocket.matrixWorld).invert().multiply(k.seatedHip.matrixWorld)
          const contact = k.seatedHip.geometry.boundingBox!.clone().applyMatrix4(relative)
          assert.ok(Math.abs(contact.min.y) < 1e-5, m.archetypeId + ' saddle gap')
        }
        for (const { mesh, tree } of targets) {
          if (!mesh.visible) continue
          inverse.copy(mesh.matrixWorld).invert()
          for (const part of parts) {
            relative.multiplyMatrices(inverse, part.matrixWorld)
            if (tree.intersectsGeometry(part.geometry, relative))
              assert.fail(
                [
                  role,
                  m.archetypeId,
                  'pose',
                  j,
                  'rider mesh',
                  parts.indexOf(part),
                  'mount mesh',
                  targets.findIndex((o) => o.mesh === mesh),
                ].join(' '),
              )
          }
        }
      }
      m.saddleSocket.remove(k.root)
    }
    m.dispose()
  }
})

test('Surf stance puts both soles on the banking Grimoire for all classes, and resets after dismount', () => {
  const m = buildMount(10)
  for (const role of roles) {
    const rider = knight(role)
    m.saddleSocket.add(rider.root)
    for (const bank of [-0.64, 0, 0.64]) {
      m.animate(2 + bank, 18, 0.1, bank, 1, true)
      rider.animate(2, 0.016, 18, 1, 0, 5, bank, 0, 0, 0, 0, 2, 1, 10, 0, m.riderPose)
      m.root.updateMatrixWorld(true)
      for (const boot of rider.knees) {
        const transform = new Matrix4().copy(m.saddleSocket.matrixWorld).invert().multiply(boot.matrixWorld)
        boot.geometry.computeBoundingBox()
        const bounds = boot.geometry.boundingBox!.clone().applyMatrix4(transform)
        assert.ok(Math.abs(bounds.min.y) < 1e-5, role + ' ' + bounds.min.y)
        assert.ok(bounds.min.z >= -1.14 && bounds.max.z <= 1.14)
      }
    }
    m.saddleSocket.remove(rider.root)
    rider.animate(3, 0.016, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1)
    assert.ok(rider.legs.every((l) => !l.position.z && l.scale.y === 1))
  }
  m.dispose()
})

test('Exact base odds cover eleven distinct upgrades, preserving every legacy save key', () => {
  assert.deepEqual(rates, [52, 30, 13, 4.2, 0.8])
  assert.equal(
    rates.reduce((a, b) => a + b),
    100,
  )
  assert.deepEqual(bannerPools, [
    [0, 1],
    [2, 3],
    [4, 5, 10],
    [6, 11],
    [7, 12],
  ])
  const all = roster.map((_, i) => i)
  const p = migrate({ ...starter(), mounts: all, equipped: 9 })
  assert.deepEqual(p.mounts, all)
  assert.equal(p.equipped, 9)
  const counts = all.map(() => 0)
  for (let i = 0; i < 30000; i++) {
    p.epicPity = p.legendPity = 0
    counts[rollOrb(p, (i + 0.5) / 30000)]++
  }
  for (const id of all) {
    const tier = tierOf(id)
    assert.equal(counts[id], ids.includes(id) ? (rates[tier] * 300) / bannerPools[tier].length : 0)
    const realm = new Realm()
    const hero = realm.join('rider', { ...p, level: 30, equipped: id, quest: 7 })
    realm.act('rider', 6)
    assert.equal(hero.riding, id)
    realm.act('rider', 'mountSkill', '0')
    assert.equal(hero.castMount, mountSkills[id][0])
  }
})

test('Migration 011 upgrades existing rows and normalizes legacy writes without reissuing ownership', async () => {
  const db = await database()
  try {
    await db.exec(`select public.rpc_create_character('Rostera','mage');
    drop trigger mount_rarity on character_mounts;
    insert into character_mounts(character_id,mount_id,rarity,unlocked_at)
    select id,i::text,substr('CCCBBBAASSASM',i+1,1),'2025-06-01T00:00:00Z'
    from characters cross join generate_series(0,12) i;
    update characters set active_mount_id='7';`)
    const upgrade = readFileSync('supabase/migrations/011_mount_archetypes.sql', 'utf8')
    await db.exec(upgrade)
    await db.exec(upgrade)
    await db.exec("update character_mounts set rarity='C' where mount_id='12'")
    const rows = (
      await db.query<{ mount_id: string; rarity: string; original: boolean }>(`select mount_id,rarity,
    unlocked_at='2025-06-01T00:00:00Z' as original from character_mounts order by mount_id::int`)
    ).rows
    assert.deepEqual(
      rows,
      roster.map((m, i) => ({ mount_id: String(i), rarity: m.rank, original: true })),
    )
    assert.equal(
      (await db.query<{ active_mount_id: string }>('select active_mount_id from characters')).rows[0]
        .active_mount_id,
      '7',
    )
  } finally {
    await db.close()
  }
})
