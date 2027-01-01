import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function boot() {
  const html = readFileSync('index.html', 'utf8')
  const capture = /<script id="wr-install-capture">([\s\S]*?)<\/script>/.exec(html)
  assert.ok(
    capture &&
      capture.index < html.indexOf('rel="manifest"') &&
      capture.index < html.indexOf('type="module"'),
  )
  const win = new EventTarget() as EventTarget & {
    __wrInstall: { pending: Event | null; installed: boolean; toast: boolean }
  }
  runInNewContext(capture[1], { window: win, Event })
  return win
}

test('Boot captures one install offer before any DOM or game module and notifies on replacement', () => {
  const win = boot()
  let calls = 0,
    changes = 0
  win.addEventListener('wr-install-change', () => changes++)
  for (let i = 1; i <= 2; i++) {
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => calls++,
    })
    win.dispatchEvent(e)
    assert.ok(e.defaultPrevented)
    assert.equal(win.__wrInstall.pending, e)
    assert.equal(changes, i)
    assert.equal(calls, 0)
  }
})

test('appinstalled before UI mount clears the pending native offer and queues a status toast', () => {
  const win = boot()
  win.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }))
  let installed = false
  win.addEventListener('wr-install-change', () => (installed = win.__wrInstall.installed))
  win.dispatchEvent(new Event('appinstalled'))
  assert.ok(installed && win.__wrInstall.toast)
  win.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }))
  assert.equal(win.__wrInstall.pending, null)
})
