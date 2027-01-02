import { branchPreview } from './advancement.ts'
import { showcase } from './showcase.ts'
import * as T from 'three'
import { classInfo, roles, validName, type Role } from '../classes.ts'
import { knight } from '../world/models.ts'
import { disposeTree } from '../world/mesh.ts'

import type { Entry, StorageProvider } from '../backend/protocol.ts'
export async function chooseCharacter(storage: StorageProvider, initial?: Partial<Entry>): Promise<Role> {
  const online = storage.mode === 'supabase'
  const token = online ? '' : sessionStorage.rider || localStorage.rider
  const selecting = location.hash === '#characters'
  const saved: Entry[] = online ? [] : JSON.parse(localStorage.heroes || '[]')
  const remember = (entry: Entry) => {
    if (online) return entry.role
    sessionStorage.rider = localStorage.rider = entry.token
    localStorage.heroes = JSON.stringify([entry, ...saved.filter((s) => s.token !== entry.token)])
    history.replaceState(null, '', location.pathname + location.search)
    return entry.role
  }
  let claim = false,
    legacyRole: Role = initial?.role ?? 'Warrior'
  if (token) {
    try {
      const current = await storage.current(token)
      if (current.name) {
        if (!selecting) return remember({ ...current, token } as Entry)
        const old = saved.find((s) => s.token === token)
        if (old) Object.assign(old, current)
        else saved.unshift({ ...current, token } as Entry)
      }
      claim = !!current.claim
      if (claim) legacyRole = current.role ?? 'Warrior'
    } catch {
      return saved.find((s) => s.token === token)?.role ?? 'Warrior'
    }
  } else if (!online && localStorage.windreachSolo && !selecting)
    return JSON.parse(localStorage.windreachSolo).role ?? 'Warrior'
  if (!online && !token) await storage.current('')
  const el = document.createElement('section')
  el.id = 'creation'
  document.body.append(el)
  el.innerHTML = `<div class="atelier"><section class="preview"><h1>Windreach</h1><small>◆　 D R A G O N　 R E A L M S　 ◆</small><canvas></canvas><footer><b id="archetype"></b><button type="button" id="previewSkill">↻ Preview Skill</button></footer></section>
 <form><small>✦　 SANCTUARY HAVEN</small><h2>${claim ? 'Claim your name' : 'Create your hero'}</h2>
 <div id="saved"></div><div id="roles">${roles.map((r) => '<button type="button" data-role="' + r + '">' + r + '</button>').join('')}</div>
 <p id="identity"></p><div id="bars"></div><section id="branches"></section>
 <label for="nickname">Nickname</label><input id="nickname" placeholder="Choose a unique name" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="16">
 <p id="availability" role="status"></p><button id="begin" disabled>Enter Windreach　 →</button></form></div>`
  const $ = <E extends HTMLElement = HTMLElement>(q: string) => el.querySelector<E>(q)!
  const renderer = new T.WebGLRenderer({
    canvas: $<HTMLCanvasElement>('canvas'),
    alpha: true,
    antialias: true,
  })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(33, 1, 0.1, 30)
  camera.position.set(0, 1.68, 6.45)
  camera.lookAt(0, 1.18, 0)
  scene.add(new T.HemisphereLight(0xfff3da, 0x89a4df, 2))
  const light = new T.DirectionalLight(0xffefcf, 2.6)
  light.position.set(3, 5, 4)
  scene.add(light)
  const rim = new T.DirectionalLight(0x61dfff, 3)
  rim.position.set(-2, 2, -4)
  scene.add(rim)
  for (const [radius, height, color] of [
    [1.16, -0.12, 0x1b324b],
    [1.18, -0.19, 0xd7ae60],
    [1.23, -0.27, 0x162336],
  ]) {
    const disk = new T.Mesh(
      new T.CylinderGeometry(radius, radius, 0.14, 12),
      new T.MeshStandardMaterial({ color }),
    )
    disk.position.y = height
    scene.add(disk)
  }
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = renderer.domElement
    camera.aspect = w / Math.max(h, 1)
    camera.zoom = Math.min(1, camera.aspect / 1.12)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
  })
  resize.observe(renderer.domElement)
  let role: Role = legacyRole,
    model = knight(role),
    start = performance.now()
  scene.add(model.root)
  const pose = showcase(scene),
    canvas = renderer.domElement
  let yaw = 0,
    x = 0,
    y = 0,
    base = 0
  function replay() {
    start = performance.now()
    yaw = 0
  }
  $('#previewSkill').onclick = replay
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    x = e.clientX
    y = e.clientY
    base = yaw
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) yaw = base + (e.clientX - x) * 0.016
  }
  canvas.onpointerup = (e) => {
    if (Math.hypot(e.clientX - x, e.clientY - y) < 6) replay()
  }
  function select(r: Role) {
    replay()
    if (r !== role) {
      scene.remove(model.root)
      disposeTree(model.root)
      model = knight(r)
      scene.add(model.root)
      start = performance.now()
    }
    role = r
    const tall = role === 'Mage' || role === 'Warrior'
    camera.position.z = role === 'Mage' ? 7.45 : tall ? 6.9 : 6.45
    camera.lookAt(0, tall ? 1.44 : 1.18, 0)
    const info = classInfo[role]
    el.style.setProperty('--hue', info.color)
    $('#archetype').textContent = info.title
    $('#branches').innerHTML = branchPreview(role)
    $('#identity').textContent = info.text
    $('#bars').innerHTML = info.stats
      .map(
        (n, i) => '<span>' + ['Power', 'Defense', 'Range'][i] + '<i style="--stat:' + n + '%"></i></span>',
      )
      .join('')
    el.querySelectorAll<HTMLButtonElement>('[data-role]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.role === r))
      b.disabled = claim
      b.onclick = () => select(b.dataset.role as Role)
    })
  }
  select(role)
  let first = true
  renderer.setAnimationLoop((now) => {
    const t = (now - start) / 1000
    const phase = pose(model, role, Math.max(0, t), yaw)
    if (canvas.dataset.action !== (phase === 1 ? 'idle' : role))
      canvas.dataset.action = phase === 1 ? 'idle' : role
    renderer.render(scene, camera)
    if (first && renderer.domElement.width > 0) {
      first = false
      void window.windreachBoot.ready()
    }
  })
  const name = $<HTMLInputElement>('#nickname'),
    status = $('#availability'),
    begin = $<HTMLButtonElement>('#begin')
  let timer = 0
  const hint = '3–16 letters & numbers only, no spaces or symbols'
  status.textContent = hint
  name.oninput = () => {
    clearTimeout(timer)
    const value = (name.value = name.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 16))
    begin.disabled = true
    status.dataset.ok = 'false'
    status.textContent = validName(value) ? 'Checking availability…' : hint
    if (!validName(value)) return
    timer = window.setTimeout(async () => {
      try {
        const result = await storage.check(value)
        if (value !== name.value) return
        begin.disabled = !result.available
        status.dataset.ok = String(result.available)
        status.textContent = result.available ? '✓ Available' : result.reason
      } catch {
        status.textContent = 'Realm unavailable. Reconnect to create a hero.'
      }
    }, 240)
  }
  if (initial?.name) {
    name.value = initial.name
    name.dispatchEvent(new Event('input'))
  }
  if (online) {
    const back = document.createElement('button')
    back.type = 'button'
    back.textContent = '← Character roster'
    back.onclick = () => {
      location.hash = 'characters'
      location.reload()
    }
    $('#saved').append(back)
  }
  return new Promise((resolve) => {
    function enter(entry: Entry) {
      clearTimeout(timer)
      resize.disconnect()
      renderer.setAnimationLoop(null)
      disposeTree(model.root)
      scene.remove(model.root)
      disposeTree(scene, true)
      renderer.dispose()
      renderer.forceContextLoss()
      el.remove()
      resolve(remember(entry))
    }
    if (!claim)
      for (const old of saved) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = 'Play as ' + old.name + ' · ' + old.role + '　↗'
        button.onclick = async () => {
          const current = await storage.current(old.token)
          if (current.name) enter({ ...old, ...current })
          else status.textContent = 'Character unavailable on this realm'
        }
        $('#saved').append(button)
      }
    $<HTMLFormElement>('form').onsubmit = async (e) => {
      e.preventDefault()
      if (begin.disabled || !validName(name.value)) return
      begin.disabled = true
      try {
        const entry = await storage.create(name.value, role, claim ? token : undefined)
        if (entry.token) enter(entry as Entry)
        else status.textContent = entry.reason ?? 'Name unavailable'
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : 'Unable to connect. Try again.'
        begin.disabled = false
      }
    }
  })
}
