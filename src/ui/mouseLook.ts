// Pointer Lock may require a fresh user gesture, including after Escape. Never
// request it every frame or steal the cursor back after an explicit release.
export function mouseLook(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  blocked: () => boolean,
  dismiss: () => void,
  rotate: (x: number, y: number) => void,
  hint: (locked: boolean) => void,
) {
  const fine = matchMedia('(any-pointer: fine)')
  const locked = () => document.pointerLockElement === canvas
  const inPlay = () => document.hasFocus() && !document.hidden && !blocked()
  let enabled = true,
    owned = false,
    pending = false,
    releasing = false,
    alt = false,
    playing = false
  function release() {
    if (locked() && !releasing) {
      releasing = true
      document.exitPointerLock()
    }
  }
  function request() {
    if (
      !enabled ||
      pending ||
      releasing ||
      document.pointerLockElement ||
      !fine.matches ||
      !canvas.requestPointerLock ||
      !inPlay()
    )
      return
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
    pending = true
    try {
      canvas.requestPointerLock()?.then(
        () => {
          if (signal.aborted) release()
        },
        () => {
          pending = false
        },
      )
    } catch {
      pending = false
    }
  }
  function sync() {
    const active = inPlay()
    if (!active) release()
    else if (!playing) request()
    playing = active
  }
  document.addEventListener(
    'pointerlockerror',
    () => {
      pending = false
    },
    { signal },
  )
  document.addEventListener(
    'pointerlockchange',
    () => {
      pending = false
      if (locked()) {
        if (!enabled || !inPlay()) release()
      } else {
        if (owned && !releasing) enabled = false
        releasing = false
        playing = false
      }
      const changed = owned !== locked()
      owned = locked()
      document.body.classList.toggle('mouseLook', owned)
      if (changed && inPlay() && !releasing && owned === enabled) hint(owned)
    },
    { signal },
  )
  canvas.addEventListener(
    'mousemove',
    (e) => {
      if (locked() && playing && !releasing && (e.movementX || e.movementY))
        rotate(e.movementX, e.movementY)
    },
    { signal },
  )
  canvas.addEventListener(
    'click',
    (e) => {
      if (e.pointerType === 'mouse') request()
    },
    { signal },
  )
  function toggle() {
    // A second tap can arrive before the browser acknowledges exit.
    // Preserve the latest intent until pointerlockchange finishes.
    if (blocked() || (enabled && (locked() || pending) && !releasing)) {
      enabled = false
      release()
      dismiss()
      if (!owned && inPlay()) hint(false)
    } else {
      enabled = true
      if (!releasing) request()
    }
  }
  const capture = { signal, capture: true }
  window.addEventListener(
    'keydown',
    (e) => {
      const plain = !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.isComposing
      // Suppress the browser menu on every Alt keydown, but only toggle on
      // release. A fresh chord (Alt+H) cancels the tap, held movement doesn't.
      if (e.code === 'AltLeft') {
        if (plain) e.preventDefault()
        if (!e.repeat) alt = plain
        return
      }
      if (!e.repeat) alt = false
      if (
        e.code === 'Backquote' &&
        plain &&
        !e.altKey &&
        !(e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')
      ) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (!e.repeat) toggle()
        return
      }
      if (e.code === 'Escape' && locked() && !blocked()) {
        enabled = false
        release()
      }
      if (
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(e.code) &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey
      )
        request()
    },
    capture,
  )
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code !== 'AltLeft') return
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) e.preventDefault()
      if (!alt) return
      alt = false
      toggle()
    },
    capture,
  )
  window.addEventListener(
    'blur',
    () => {
      alt = playing = false
      release()
    },
    { signal },
  )
  document.addEventListener('visibilitychange', sync, { signal })
  signal.addEventListener(
    'abort',
    () => {
      release()
      document.body.classList.remove('mouseLook')
    },
    { once: true },
  )
  return { locked, sync }
}
