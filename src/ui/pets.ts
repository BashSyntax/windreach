import { summoning, summonScale } from '../pets/follow.ts'
import * as T from 'three'
import type { Hero } from '../game.ts'
import { petIds, pets, isPet, rarities, groundedPet, type PetId } from '../pets.ts'
import { petRig } from '../pets/rig.ts'
import { disposeTree } from '../world/mesh.ts'
import './pets.css'

const order = Object.keys(rarities)
const roster = [...petIds].sort((a, b) => order.indexOf(pets[a].rarity) - order.indexOf(pets[b].rarity))
const lock =
  '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M6 9V6a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="2" fill="none"/><rect x="3" y="8" width="14" height="11" rx="2" fill="currentColor"/><path d="M10 12v4" stroke="#201407" stroke-width="2"/></svg>'

// The portraits and the rotatable preview share a renderer and the actual world rigs.
function preview(signal: AbortSignal) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  const canvas = renderer.domElement,
    scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 18)
  const sun = new T.DirectionalLight(0xffebcd, 2.5)
  sun.position.set(-2, 5, 4)
  scene.add(sun, new T.HemisphereLight(0xfffaff, 0xd3c1ea, 1.92))
  camera.position.set(0, 1.3, 6)
  camera.lookAt(0, 0.12, 0)
  const plinth = new T.Group()
  scene.add(plinth)
  const base = new T.Mesh(
    new T.CylinderGeometry(0.94, 1, 0.15, 32),
    new T.MeshStandardMaterial({ color: 0x443438 }),
  )
  base.position.y = -0.08
  plinth.add(base)
  for (const size of [0.66, 0.9, 0.97]) {
    const ring = new T.Mesh(
      new T.TorusGeometry(size, 0.011, 5, 48),
      new T.MeshBasicMaterial({ color: 0xefbe6c }),
    )
    ring.rotation.x = Math.PI / 2
    plinth.add(ring)
  }
  const rigs = new Map<PetId, ReturnType<typeof petRig>>()
  const portraits = new Map<PetId, string>()
  function frame(w: number, h: number, extent: number) {
    renderer.setSize(w, h, false)
    camera.top = Math.max(extent, (1.26 * h) / w)
    camera.bottom = -camera.top
    camera.right = (camera.top * w) / h
    camera.left = -camera.right
    camera.updateProjectionMatrix()
  }
  plinth.visible = false
  frame(160, 160, 1)
  for (const id of petIds) {
    const rig = petRig(id)
    rigs.set(id, rig)
    rig.root.rotation.y = -0.56
    rig.animate(0.64)
    scene.add(rig.root)
    camera.zoom = id === 'golem' ? 1.05 : 1.17
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    portraits.set(id, canvas.toDataURL())
    rig.root.visible = false
  }
  camera.zoom = 1
  plinth.visible = true
  let selected: PetId = 'ember',
    yaw = -0.64,
    previous = 0,
    raf = 0
  canvas.setAttribute('aria-label', 'Drag to rotate pet')
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    previous = e.clientX
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) {
      yaw += (e.clientX - previous) * 0.02
      previous = e.clientX
    }
  }
  let flash: ReturnType<typeof summoning> | undefined,
    started = 0
  function endFlash() {
    if (!flash) return
    flash.dispose()
    flash = undefined
    const rig = rigs.get(selected)!
    rig.root.scale.setScalar(1)
    rig.root.position.y = 0
  }
  function draw(ms: number) {
    if (!canvas.isConnected) {
      endFlash()
      raf = 0
      return
    }
    raf = requestAnimationFrame(draw)
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (canvas.width !== w * 2 || canvas.height !== h * 2) frame(w * 2, h * 2, 1.19)
    const rig = rigs.get(selected)!
    rig.root.rotation.y = yaw + 0.17 * Math.sin(ms * 0.0016)
    if (flash) {
      const u = T.MathUtils.clamp((ms - started) / 650, 0, 1)
      flash.tick(u, 0.7)
      rig.root.scale.setScalar(summonScale(u))
      rig.root.position.y = 0.21 * Math.sin(u * Math.PI)
      rig.root.rotation.y += 2 * Math.PI * (1 - u) ** 2
      if (u === 1) endFlash()
    }
    rig.animate(ms * 0.001)
    renderer.render(scene, camera)
  }
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(raf)
      endFlash()
      for (const model of rigs.values()) model.dispose()
      disposeTree(scene, true)
      renderer.dispose()
      renderer.forceContextLoss()
    },
    { once: true },
  )
  return {
    portraits,
    show(host: Element, id: PetId, summoned: boolean) {
      if (summoned || selected !== id) endFlash()
      rigs.get(selected)!.root.visible = false
      if (selected !== id) yaw = -0.64
      selected = id
      const model = rigs.get(id)!
      model.root.visible = true
      plinth.position.y = groundedPet(id) ? -0.45 : -0.71
      if (summoned) {
        started = performance.now()
        flash = summoning(pets[id].color, false)
        flash.root.position.y = plinth.position.y + 0.02
        flash.root.scale.setScalar(0.72)
        scene.add(flash.root)
      }
      host.append(canvas)
      if (!raf) raf = requestAnimationFrame(draw)
    },
  }
}

export function petPanel(host: HTMLElement, signal: AbortSignal, act: (command: string) => void) {
  let selected: PetId = 'ember',
    activeId: Hero['activePetId'] = null,
    signature = '',
    stage: ReturnType<typeof preview> | undefined
  function update(h: Hero) {
    const key = [selected, h.activePetId, h.petAutoLootEnabled, ...h.ownedPets].join(',')
    if (key === signature) return
    signature = key
    const pet = pets[selected],
      owned = h.ownedPets.includes(selected),
      active = h.activePetId === selected
    const enabled = h.petAutoLootEnabled
    host.innerHTML = `<div class="petGuide">Select a companion and choose <b>Summon Pet</b>. In the world, press <b>U</b> to summon or dismiss. Auto-Loot gathers nearby drops.</div><section class="petHall" style="--pet:${pet.color}">
      <div id="petStage"><small>✦　${pet.rarity}　✦</small><div></div><span>↔　Drag to rotate</span></div>
      <section class="petDetails">
        <div class="petRoster">${roster
          .map((id) => {
            const info = pets[id],
              available = h.ownedPets.includes(id)
            return `<button data-pet="${id}" style="--tier:${info.color}" aria-label="${info.name} · ${info.rarity} · ${available ? 'Owned' : 'Locked'}" aria-pressed="${id === selected}">
          <img src="${stage!.portraits.get(id)}" alt="">${available ? (h.activePetId === id ? '<b>✓</b>' : '') : lock}</button>`
          })
          .join('')}</div>
        <div class="petInfo"><h3>${pet.name}</h3>
        <span>${owned ? (active ? 'Summoned' : 'Owned') : 'Locked'} · ${pet.source}</span></div>
        <strong class="petBuff">✧　${pet.buff}</strong>
        <button id="petLoot" role="switch" aria-checked="${enabled}">Auto-Loot: <b>${enabled ? 'ON' : 'OFF'}</b></button>
        <button class="primary" id="petAction" ${owned ? '' : 'disabled'}>${owned ? (active ? 'Dismiss Pet [U]' : 'Summon Pet [U]') : 'Locked'}</button>
      </section>
    </section>`
    stage!.show(host.querySelector('#petStage div')!, selected, active && activeId !== selected)
    activeId = h.activePetId
  }
  return {
    open(h: Hero) {
      activeId = h.activePetId
      stage ??= preview(signal)
      selected =
        h.metCaretaker && !h.claimedQuestIds?.includes('companion')
          ? h.activePetId === 'owl'
            ? (h.ownedPets.find((id) => id !== 'owl') ?? 'owl')
            : 'owl'
          : (h.activePetId ?? 'ember')
      signature = ''
      update(h)
    },
    summon(h: Hero) {
      if (h.ownedPets.includes(selected)) act(h.activePetId === selected ? 'dismiss' : selected)
    },
    click(b: HTMLButtonElement, h: Hero) {
      if (isPet(b.dataset.pet)) {
        selected = b.dataset.pet
        update(h)
      } else if (b.id === 'petAction') this.summon(h)
      else if (b.id === 'petLoot') act(h.petAutoLootEnabled ? 'off' : 'on')
      else return false
      return true
    },
    update,
  }
}
