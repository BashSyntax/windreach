type Size = 'flexible' | 'compact'
type Turnstile = {
  render(
    container: HTMLElement,
    options: {
      sitekey: string
      size: Size
      theme: 'dark'
      retry: 'never'
      'response-field': false
      'refresh-expired': 'manual'
      'refresh-timeout': 'manual'
      callback: (token: string) => void
      'error-callback': () => boolean
      'expired-callback': () => void
      'timeout-callback': () => void
      'unsupported-callback': () => void
    },
  ): string | undefined
  reset(id: string): void
  remove(id: string): void
}

declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

export interface TurnstileController {
  getToken(): string
  reset(): void
  destroy(): void
}

const widgets = new WeakMap<HTMLElement, TurnstileController>()
type Action = 'retry' | 'reload'
type Status = (verified: boolean, message: string, action?: Action) => void

// The script loads asynchronously in the head, often before the account gate mounts.
function waitForTurnstile(ready: (api: Turnstile) => void, blocked: () => void) {
  const deadline = performance.now() + 10000
  let timer: number
  function check() {
    if (window.turnstile?.render) return ready(window.turnstile)
    if (performance.now() >= deadline) return blocked()
    timer = window.setTimeout(check, 100)
  }
  check()
  return () => clearTimeout(timer)
}

export function mountTurnstile(host: HTMLElement, status: Status): TurnstileController {
  const existing = widgets.get(host)
  if (existing) return existing
  const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim()
  let api: Turnstile | undefined
  let widget: string | undefined
  let size: Size | undefined
  let token = ''
  let generation = 0
  let disposed = false
  let cancelWait: (() => void) | undefined
  const invalidate = (message: string, action?: Action) => {
    token = ''
    status(false, message, action)
  }
  const blocked = () =>
    invalidate(
      'Security check unavailable. Check your connection or content blocker, then reload.',
      'reload',
    )
  function remove() {
    generation++
    token = ''
    const id = widget
    widget = undefined
    try {
      if (id !== undefined) api?.remove(id)
    } catch {
      // An extension can remove the frame while the SDK still holds its ID.
    }
    host.replaceChildren()
  }
  function render() {
    if (disposed || !api || !sitekey || !host.isConnected) return
    const width = host.getBoundingClientRect().width
    if (!width) return
    const next = width < 300 ? 'compact' : 'flexible'
    if (size === next) return
    remove()
    size = next
    const current = generation
    invalidate('')
    function fail(message: string) {
      if (current === generation) invalidate(message, 'retry')
    }
    try {
      widget = api.render(host, {
        sitekey,
        theme: 'dark',
        size,
        'response-field': false,
        retry: 'never',
        'refresh-expired': 'manual',
        'refresh-timeout': 'manual',
        callback(value) {
          if (current !== generation) return
          if (!value?.trim()) return fail('Security check failed. Please try again.')
          token = value
          status(true, '')
        },
        'expired-callback': () => fail('Security check expired. Verify again to continue.'),
        'timeout-callback': () => fail('Security check timed out. Please try again.'),
        'unsupported-callback': () => fail('Security check unavailable. Try an updated browser.'),
        'error-callback': () => {
          fail('Security check failed. Check your connection and try again.')
          return true
        },
      })
      if (widget === undefined) blocked()
    } catch {
      blocked()
    }
  }

  const resize = new ResizeObserver(render)
  const unmount = new MutationObserver(() => {
    if (!host.isConnected) controller.destroy()
  })
  const controller: TurnstileController = {
    getToken: () => token,
    reset() {
      if (disposed || !api || widget === undefined) return
      invalidate('')
      try {
        api.reset(widget)
      } catch {
        blocked()
      }
    },
    destroy() {
      if (disposed) return
      disposed = true
      cancelWait?.()
      resize.disconnect()
      unmount.disconnect()
      remove()
      widgets.delete(host)
    },
  }
  widgets.set(host, controller)
  unmount.observe(document.body, { childList: true, subtree: true })
  if (!sitekey || sitekey === 'YOUR_CLOUDFLARE_TURNSTILE_SITE_KEY') {
    invalidate('Online sign-in is unavailable. The Turnstile site key is missing.')
  } else {
    invalidate('Loading security check…')
    cancelWait = waitForTurnstile((sdk) => {
      api = sdk
      resize.observe(host)
      render()
    }, blocked)
  }
  return controller
}
