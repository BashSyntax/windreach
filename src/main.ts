import { storageProvider } from './backend/storage.ts'
import { accountGate } from './ui/account.ts'
import { chooseCharacter } from './ui/creation.ts'
import './ui/windreach.css'
import { Timer } from 'three'
import { Link } from './link.ts'
import { createView, prepareView } from './world/view.ts'
import { mouseLook } from './ui/mouseLook.ts'
import { hud } from './ui/hud.ts'
import { HuntCamera, orbitMotion } from './world/camera.ts'
import { clamp } from './world/land.ts'

declare global {
  interface Window {
    windreachBoot: { files: Promise<void>; step(n: number): Promise<void>; ready(): Promise<void> }
  }
}
const splash = window.windreachBoot
await splash.files
await Promise.all(
  [...document.querySelectorAll<HTMLLinkElement>('link[as="style"]')].map((css) =>
    css.sheet ? undefined : new Promise((resolve) => css.addEventListener('load', resolve, { once: true })),
  ),
)
await Promise.all(
  ['700 16px Cinzel', '500 16px Inter', '700 16px Inter'].map((f) => document.fonts.load(f)),
)
await splash.step(1)
const canvas = document.querySelector<HTMLCanvasElement>('#world')!
const prepared = await prepareView(canvas, () => splash.step(2))
await splash.step(3)
const storage = storageProvider()
const role = storage.mode === 'supabase' ? await accountGate(storage) : await chooseCharacter(storage)
const link = new Link(storage.mode === 'supabase' ? storage : undefined)
if (link.cloud) {
  try {
    await link.hydrate()
  } catch {
    link.dispose()
    const box = document.querySelector('#accountGate article')!
    box.innerHTML =
      '<h2>Could not restore your character</h2><p>Your saved position is still on the server.</p><button>Reconnect</button>'
    box.querySelector('button')!.onclick = () => location.reload()
    await new Promise<never>(() => {})
  }
} else link.hero.role = role
const view = createView(link, prepared)
const timer = new Timer()
timer.connect(document)
const controller = new AbortController()
const { signal } = controller
const ui = hud(link, view, signal)
if (import.meta.env.VITE_PLAYTEST === 'true')
  Object.assign(window, {
    fixtureHero: () => link.hero,
    fixtureRefresh: async () => {
      await link.cloud?.sdk.auth.refreshSession()
    },
    fixtureCamera: view.input,
    fixtureWorld: () => link.state,
    fixtureRoster: () => link.roster,
    fixtureTrade: (notice: Link['trade']) => (link.trade = notice),
  })
// Some mobile browsers synthesize a click after a short drag below
// their native pan threshold. Leave scrolling entirely to the browser.
let swipe: { id: number; y: number; dragged: boolean } | undefined
const capture = { signal, capture: true, passive: true }
document.addEventListener(
  'pointerdown',
  (e) => {
    swipe =
      e.pointerType === 'touch' && (e.target as Element).closest('[data-scrollable=true],#messages')
        ? { id: e.pointerId, y: e.clientY, dragged: false }
        : undefined
  },
  capture,
)
document.addEventListener(
  'pointermove',
  (e) => {
    if (swipe?.id === e.pointerId && Math.abs(e.clientY - swipe.y) > 8) swipe.dragged = true
  },
  capture,
)
document.addEventListener(
  'click',
  (e) => {
    if (swipe?.dragged && e.detail && (e.target as Element).closest('[data-scrollable=true],#messages')) {
      e.stopImmediatePropagation()
      e.preventDefault()
    }
    swipe = undefined
  },
  { signal, capture: true },
)
const held = new Set<string>()
const actions = ['KeyR', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyH', 'KeyF', 'Digit5']
const camera = view.input
const huntCamera = new HuntCamera()
function rotate(x: number, y: number) {
  if (drag && mouse.locked()) moved += Math.hypot(x, y)
  camera.yaw -= x * 0.0053
  camera.pitch = clamp(camera.pitch - y * 0.004, -0.3, 1.04)
  huntCamera.lookAround()
}
const mouse = mouseLook(
  canvas,
  signal,
  () => link.hero.id === 'guest' || !!document.getElementById('boot') || ui.cursorUI(),
  ui.dismissUI,
  rotate,
  ui.cursorHint,
)
const touches = new Map<number, { x: number; y: number }>()
function span() {
  const [a, b] = touches.values()
  return Math.hypot(a.x - b.x, a.y - b.y)
}
let pinch = 0
let drag = false,
  moved = 0,
  dx = 0,
  dy = 0,
  stickX = 0,
  stickY = 0
const axis = (positive: string, negative: string) => Number(held.has(positive)) - Number(held.has(negative))
let jumpUntil = 0,
  jumpReset = 0,
  interactAt = 0,
  delayedTurn = 0
function queueJump() {
  jumpReset = link.hero.resetSeq
  jumpUntil = performance.now() + 90
}
const auto = ui.assist.auto
const quest = ui.navigator
let entered = false
let lastReset = 0
function frame() {
  if (lastReset !== link.hero.resetSeq) {
    lastReset = link.hero.resetSeq
    quest.cancel(link.hero)
    if (auto.enabled) auto.toggle(link.hero)
    view.world.nav.cancel()
    view.world.clear()
    link.selected = ''
    view.resetPose()
    huntCamera.reset()
    camera.yaw = link.hero.yaw
    // An input received after the respawn packet can precede its first rendered frame.
    if (jumpReset !== lastReset) jumpUntil = 0
    delayedTurn = interactAt = 0
  }
  timer.update()
  const dt = clamp(timer.getDelta(), 0, 0.1)
  const controls = !ui.modal()
  camera.hunting = false
  if (controls) {
    camera.pitch = clamp(camera.pitch + axis('ArrowDown', 'ArrowUp') * dt, -0.3, 1.04)
  }
  link.motion = {
    x: controls ? axis('KeyD', 'KeyA') + stickX : 0,
    z: controls ? axis('KeyW', 'KeyS') + stickY : 0,
    lift: controls ? (performance.now() < jumpUntil ? 1 : axis('Space', 'KeyC')) : 0,
    pitch: clamp((camera.pitch - 0.158) * 1.55, -1, 1),
    fast:
      controls && (held.has('ShiftLeft') || held.has('ShiftRight') || Math.hypot(stickX, stickY) > 0.98),
    yaw: camera.yaw,
  }
  if (controls) {
    // Accumulate the short tap interval, then ease it into a held orbit.
    const tapping = interactAt > 0 && performance.now() - interactAt < 155
    if (tapping) delayedTurn += dt * 2.32
    else if (delayedTurn) {
      const extra = delayedTurn * (1 - Math.exp(-dt * 11))
      link.motion.yaw += extra
      delayedTurn -= extra
      if (delayedTurn < 0.0001) delayedTurn = 0
    }
    link.motion.manual = !!(
      link.motion.x ||
      link.motion.z ||
      link.motion.lift ||
      view.world.nav.destination
    )
    view.world.nav.steer(
      link.motion,
      link.hero,
      dt,
      clamp((tapping ? 0 : axis('KeyE', 'KeyQ')) + axis('ArrowRight', 'ArrowLeft'), -1, 1),
    )
    quest.tick(dt, link.hero, link.state.foes, link.motion)
    const waypoint = quest.nodes[0] ?? quest.destination
    camera.hunting = !!waypoint && quest.mode === 'hunt'
    if (!camera.hunting) huntCamera.reset()
    if (drag || Math.abs(view.world.nav.turn) >= 0.01) huntCamera.lookAround()
    else if (waypoint) {
      const target = link.motion.face ?? Math.atan2(waypoint.x - link.hero.x, link.hero.z - waypoint.z)
      const range = Math.hypot(waypoint.x - link.hero.x, waypoint.z - link.hero.z)
      const delta = target + (auto.enabled ? clamp((8 - range) / 5) * 1.04 : 0) - link.motion.yaw
      const turn = camera.hunting
        ? huntCamera.turn(dt, link.motion.yaw, target, range, auto.enabled)
        : Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 4))
      orbitMotion(link.motion, turn)
    }
    camera.yaw = link.motion.yaw
    if (auto.enabled && !link.hero.validatingQuest) {
      if (view.world.nav.destination) auto.yield()
      else {
        auto.tick(dt, link.hero, link.state.foes, link.motion, (skill, id) => {
          link.selected = id
          link.act(skill)
        })
        if (auto.target) link.selected = auto.target
      }
    }
  }
  view.world.nav.beacon = auto.enabled ? undefined : quest.destination
  link.advance(dt)
  quest.checkCompletion(link.hero)
  ui.update(dt)
  mouse.sync()
  view.draw(dt)
  if (link.cloud && !entered) {
    entered = true
    document.getElementById('accountGate')?.remove()
  }
  if (link.hero.id !== 'guest' && document.getElementById('boot')) void splash.ready()
}
window.addEventListener(
  'keydown',
  (e) => {
    if (link.needsReload) return
    if (
      (e.altKey && e.code === 'KeyH' && !e.ctrlKey && !e.metaKey) ||
      (e.code === 'Escape' && ui.movie.active())
    ) {
      if (
        ui.movie.active() ||
        (!ui.modal() &&
          !(e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')))
      ) {
        e.preventDefault()
        if (!e.repeat) ui.movie.toggle()
      }
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.repeat) {
      if (!ui.modal()) e.preventDefault()
      return
    }
    if (!ui.modal() && quest.active && e.code.startsWith('Arrow')) quest.cancel(link.hero)
    const selected = link.selected
    if (
      !ui.modal() &&
      quest.active &&
      (quest.mode !== 'hunt' || ['Escape', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ'].includes(e.code)) &&
      [
        'Escape',
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'KeyF',
        'KeyZ',
        'Tab',
        'Space',
        'KeyC',
        'KeyR',
        'KeyG',
        'KeyT',
        'Digit1',
        'Digit2',
        'Digit3',
        'Digit4',
        'Digit5',
      ].includes(e.code)
    ) {
      const hunting = auto.enabled || quest.mode === 'hunt'
      quest.cancel(link.hero)
      if (e.code === 'Escape' || (e.code === 'KeyZ' && hunting)) return
    }
    if (ui.key(e.code)) {
      if (['Enter', 'Escape'].includes(e.code) || (e.code === 'Space' && !ui.modal())) e.preventDefault()
      return
    }
    if (!ui.movie.active() && e.code === 'KeyE' && ui.assist.nearby() >= 0) interactAt = performance.now()
    if (e.code === 'KeyF' && auto.enabled && quest.mode !== 'hunt') ui.assist.key('KeyZ')
    if (e.code === 'Digit6') link.act(5)
    if (e.code === 'Space') queueJump()
    if (e.code === 'Tab') {
      e.preventDefault()
      view.world.cycle()
      return
    }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) view.world.nav.cancel()
    held.add(e.code)
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    const i = actions.indexOf(e.code)
    if (i >= 0) {
      if (auto.enabled) auto.yield()
      view.world.nav.cancel()
      link.act(i, selected)
    }
    if (e.code === 'KeyG' || e.code === 'KeyT') {
      if (!e.shiftKey && link.hero.riding >= 0 && link.hero.mounts.includes(link.hero.riding))
        link.act('mountSkill', e.code === 'KeyG' ? '0' : '1')
      else if (e.code === 'KeyG') link.act('gather')
    }
  },
  { signal },
)
window.addEventListener(
  'keyup',
  (e) => {
    held.delete(e.code)
    if (e.code === 'KeyE' && interactAt) {
      if (performance.now() - interactAt < 155) {
        delayedTurn = 0
        if (!ui.modal() && !ui.movie.active()) ui.assist.interact()
      }
      interactAt = 0
    }
  },
  { signal },
)
let movieStick: { id: number; x: number; y: number } | undefined
let movieLift: { id: number; key: string } | undefined
function stopGesture(e: PointerEvent) {
  if (movieStick?.id === e.pointerId) {
    stickX = stickY = 0
    movieStick = undefined
    return true
  }
  if (movieLift?.id === e.pointerId) {
    held.delete(movieLift.key)
    movieLift = undefined
    return true
  }
  return false
}
function release() {
  movieStick = movieLift = undefined
  view.world.nav.cancel()
  delayedTurn = interactAt = 0
  touches.clear()
  drag = false
  jumpUntil = 0
  held.clear()
  stickX = stickY = 0
  link.motion = { x: 0, z: 0, yaw: camera.yaw, fast: false, lift: 0 }
  link.advance(0.04)
}
window.addEventListener('blur', release, { signal })
canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
canvas.addEventListener(
  'pointerdown',
  (e) => {
    if (ui.modal()) return
    if (!mouse.locked()) canvas.setPointerCapture(e.pointerId)
    if (e.pointerType === 'touch') {
      if (ui.movie.active()) {
        if (
          !movieStick &&
          touches.size === 0 &&
          e.clientX < innerWidth * 0.4 &&
          e.clientY > innerHeight * 0.55
        ) {
          quest.cancel(link.hero)
          view.world.nav.cancel()
          movieStick = { id: e.pointerId, x: e.clientX, y: e.clientY }
          return
        }
        if (!movieLift && e.clientX > innerWidth - 56 && e.clientY > 70) {
          const key = link.hero.flying && e.clientY > innerHeight * 0.58 ? 'KeyC' : 'Space'
          movieLift = { id: e.pointerId, key }
          held.add(key)
          if (key === 'Space') queueJump()
          return
        }
      }
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.size >= 2) {
        moved = 6
        pinch = span()
        return
      }
    }
    drag = true
    moved = 0
    dx = e.clientX
    dy = e.clientY
  },
  { signal },
)
canvas.addEventListener(
  'pointermove',
  (e) => {
    if (movieStick?.id === e.pointerId) {
      stickX = clamp((e.clientX - movieStick.x) / 36, -1, 1)
      stickY = clamp((movieStick.y - e.clientY) / 36, -1, 1)
      return
    }
    if (!drag || mouse.locked() || movieLift?.id === e.pointerId) return
    const touch = touches.get(e.pointerId)
    if (touch) {
      touch.x = e.clientX
      touch.y = e.clientY
    }
    if (touches.size >= 2) {
      const now = span()
      camera.zoom = clamp((camera.zoom * pinch) / Math.max(1, now), 0.15, 2.5)
      pinch = now
      return
    }
    const x = e.clientX - dx,
      y = e.clientY - dy
    if (moved < 6 && Math.hypot(x, y) < 6) return
    moved = 6
    dx = e.clientX
    dy = e.clientY
    rotate(x, y)
  },
  { signal },
)
canvas.addEventListener(
  'pointerup',
  (e) => {
    if (stopGesture(e)) return
    touches.delete(e.pointerId)
    if (touches.size) {
      const [rest] = touches.values()
      dx = rest.x
      dy = rest.y
      moved = 6
      return
    }
    if (drag && moved < 6 && e.button === 0 && Math.hypot(e.clientX - dx, e.clientY - dy) < 6) {
      const x = mouse.locked() ? innerWidth / 2 : e.clientX
      const y = mouse.locked() ? innerHeight / 2 : e.clientY
      const stone = !ui.movie.active() && view.waystones.pick(x, y)
      if (stone) {
        drag = false
        ui.openStone(stone)
        return
      }
      quest.cancel(link.hero)
      const friend = view.world.pick(x, y)
      if (auto.enabled) auto.yield()
      if (ui.movie.active()) {
        drag = false
        return
      }
      if (friend.startsWith('npc')) ui.assist.interact(Number(friend.at(-1)))
      else if (friend) ui.social.open(x, y)
    }
    drag = false
  },
  { signal },
)
canvas.addEventListener(
  'pointercancel',
  (e) => {
    if (stopGesture(e)) return
    touches.delete(e.pointerId)
    drag = false
  },
  { signal },
)
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    camera.zoom = clamp(camera.zoom * Math.exp(e.deltaY * (e.ctrlKey ? 0.012 : 0.0015)), 0.15, 2.5)
  },
  { signal, passive: false },
)
for (const type of ['gesturestart', 'gesturechange', 'touchmove']) {
  canvas.addEventListener(
    type,
    (e) => {
      if (!('touches' in e) || (e as TouchEvent).touches.length > 1) e.preventDefault()
    },
    { signal, passive: false },
  )
}
const stick = document.querySelector<HTMLElement>('#stick')!
const pad = document.getElementById('pad')!
let thumb = -1
function joystick(e: PointerEvent) {
  const box = stick.getBoundingClientRect()
  stickX = clamp((e.clientX - box.x - box.width / 2) / 32, -1, 1)
  stickY = clamp((box.y + box.height / 2 - e.clientY) / 32, -1, 1)
  stick.querySelector('i')!.style.transform = 'translate(' + stickX * 24 + 'px,' + -stickY * 24 + 'px)'
}
pad.addEventListener(
  'pointerdown',
  (e) => {
    if (ui.modal() || thumb !== -1) return
    thumb = e.pointerId
    quest.cancel(link.hero)
    view.world.nav.cancel()
    pad.setPointerCapture(e.pointerId)
    const bounds = pad.getBoundingClientRect()
    stick.style.left = clamp(e.clientX - bounds.left, 46, bounds.width - 46) - 46 + 'px'
    stick.style.top = clamp(e.clientY - bounds.top, 46, bounds.height - 46) - 46 + 'px'
    joystick(e)
  },
  { signal },
)
pad.addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerId === thumb) joystick(e)
  },
  { signal },
)
pad.addEventListener(
  'lostpointercapture',
  (e) => {
    if (e.pointerId !== thumb) return
    thumb = -1
    stick.style.left = stick.style.top = ''
    stickX = stickY = 0
    stick.querySelector('i')!.style.transform = ''
  },
  { signal },
)
for (const [name, key] of [
  ['jump', 'Space'],
  ['lower', 'KeyC'],
  ['boost', 'ShiftLeft'],
]) {
  const el = document.getElementById(name)!
  el.addEventListener(
    'pointerdown',
    (e) => {
      quest.cancel(link.hero)
      el.setPointerCapture(e.pointerId)
      if (key === 'Space') queueJump()
      held.add(key)
    },
    { signal },
  )
  el.addEventListener('lostpointercapture', () => held.delete(key), { signal })
}
view.renderer.setAnimationLoop(frame)
function dispose() {
  view.renderer.setAnimationLoop(null)
  controller.abort()
  timer.dispose()
  link.dispose()
  ui.dispose()
  view.dispose()
}
window.addEventListener(
  'pagehide',
  (e) => {
    if (!e.persisted) dispose()
  },
  { signal },
)
if (import.meta.hot) import.meta.hot.dispose(dispose)
