// Capture belongs to the pad or the button that was pressed. Neither changes
// owners when a second finger crosses the screen.
export function joystick(
  pad: HTMLElement,
  base: HTMLElement,
  signal: AbortSignal,
  start: () => boolean,
  move: (x: number, y: number) => void,
) {
  const knob = base.querySelector('i')!
  let activeJoystickPointerId: number | null = null
  let cx = 0,
    cy = 0,
    radius = 0
  function valid(e: PointerEvent) {
    return Number.isFinite(e.clientX) && Number.isFinite(e.clientY) && !!(e.clientX || e.clientY)
  }
  function steer(e: PointerEvent) {
    if (e.pointerId !== activeJoystickPointerId || !valid(e)) return
    const dx = e.clientX - cx,
      dy = cy - e.clientY
    const distance = Math.hypot(dx, dy)
    const strength = Math.min(1, Math.max(0, (distance / radius - 0.12) / 0.88))
    const scale = distance ? strength / distance : 0
    const x = dx * scale,
      y = dy * scale
    knob.style.transform = `translate(${x * radius * 0.75}px,${-y * radius * 0.75}px)`
    move(x || 0, y || 0)
  }
  function reset(e?: PointerEvent) {
    if (activeJoystickPointerId === null || (e && e.pointerId !== activeJoystickPointerId)) return
    const id = activeJoystickPointerId
    activeJoystickPointerId = null
    pad.classList.remove('steering')
    knob.style.transform = ''
    move(0, 0)
    if (pad.hasPointerCapture(id)) pad.releasePointerCapture(id)
  }
  pad.addEventListener(
    'pointerdown',
    (e) => {
      e.stopPropagation()
      if (activeJoystickPointerId !== null || e.button !== 0 || !valid(e)) return
      const box = base.getBoundingClientRect()
      if (!(box.width > 0 && box.height > 0) || !start()) return
      e.preventDefault()
      cx = box.left + box.width / 2
      cy = box.top + box.height / 2
      radius = Math.min(box.width, box.height) * 0.35
      activeJoystickPointerId = e.pointerId
      pad.setPointerCapture(e.pointerId)
      pad.classList.add('steering')
      steer(e)
    },
    { signal },
  )
  pad.addEventListener('pointermove', steer, { signal })
  for (const type of ['pointercancel', 'pointerup', 'lostpointercapture'] as const)
    pad.addEventListener(type, reset, { signal })
  return { reset, owns: (id: number) => activeJoystickPointerId === id }
}

export function actionPad(
  dock: HTMLElement,
  signal: AbortSignal,
  press: (button: HTMLButtonElement) => void,
) {
  const keys = new Map([
    ['jump', 'Space'],
    ['lower', 'KeyC'],
    ['boost', 'ShiftLeft'],
  ])
  const held = new Map<number, string>()
  dock.addEventListener(
    'pointerdown',
    (e) => {
      const button = (e.target as Element).closest('button')
      if (!button || e.button !== 0 || button.disabled) return
      e.preventDefault()
      e.stopPropagation()
      button.setPointerCapture(e.pointerId)
      const key = keys.get(button.id)
      if (key) held.set(e.pointerId, key)
      press(button)
    },
    { signal },
  )
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    dock.addEventListener(
      type,
      (e) => {
        e.stopPropagation()
        held.delete(e.pointerId)
      },
      { signal },
    )
  dock.addEventListener(
    'click',
    (e) => {
      // Keyboard activation and assistive technology have no preceding pointerdown.
      e.stopPropagation()
      const button = (e.target as Element).closest('button')
      if (!e.detail && button && !button.disabled) press(button)
    },
    { signal },
  )
  return {
    reset: () => held.clear(),
    has(key: string) {
      for (const value of held.values()) if (value === key) return true
      return false
    },
  }
}
