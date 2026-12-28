import type { Link } from '../link.ts'
import { tradeable, type TradeCommand } from '../trade.ts'
import './community.css'

export function tradeUI(link: Link, announce: (s: string) => void, signal: AbortSignal) {
  const box = document.createElement('dialog')
  box.id = 'trade'
  document.body.append(box)
  signal.addEventListener('abort', () => box.remove(), { once: true })
  let key = ''
  let draft: { id: string; gold: string; items: number[]; unlocking: boolean; submit: boolean } | undefined
  box.onkeydown = (e) => e.stopPropagation()
  return () => {
    const event = link.trade
    if (event?.message) {
      announce(event.message)
      event.message = undefined
      key = ''
    }
    const d = event?.deal
    if (!d || Date.now() >= d.expires) {
      if (box.open) {
        box.close()
        box.replaceChildren()
      }
      draft = undefined
      key = ''
      return
    }
    const i = d.ids.indexOf(link.hero.id)
    if (i < 0) return
    const partner = d.names[1 - i],
      mine = d.offers[i],
      theirs = d.offers[1 - i]
    const send = (op: TradeCommand['op'], gold?: number, items?: number[]) =>
      link.transact({ type: 'trade', op, to: partner, key: d.key, rev: d.rev, gold, items })
    const left = Math.ceil((d.expires - Date.now()) / 1000)
    const next = JSON.stringify(d)
    if (next === key) {
      box.querySelector('time')!.textContent = left + 's'
      return
    }
    key = next
    if (draft?.id !== d.key) draft = undefined
    const focused = box.querySelector('input') === document.activeElement
    const pane = (o: typeof mine) =>
      '<b>◉ ' +
      o.gold +
      ' gold</b><p>' +
      (o.labels.join('<br>') || 'No items') +
      '</p><em>' +
      (o.confirmed ? '✓ Confirmed' : o.locked ? '◆ Locked' : 'Editing') +
      '</em>'
    const locked = mine.locked && theirs.locked
    const items = [...link.hero.growth.gear.map((g) => g.id), -3, -4, -5].filter((id) =>
      tradeable(link.hero, id),
    )
    box.innerHTML =
      '<header>Direct trade <time>' +
      left +
      's</time></header>' +
      (d.accepted
        ? '<section><article><h3>Your offer</h3>' +
          pane(mine) +
          '</article><article><h3>' +
          partner +
          '</h3>' +
          pane(theirs) +
          '</article></section>' +
          '<form><label>Gold · ' +
          link.hero.gold +
          ' available <input type="number" inputmode="numeric" min="0" max="' +
          link.hero.gold +
          '" value="' +
          mine.gold +
          '" required></label><div>' +
          items
            .map(
              (id) =>
                '<label><input type="checkbox" value="' +
                id +
                '" ' +
                (mine.items.includes(id) ? 'checked' : '') +
                '>' +
                tradeable(link.hero, id) +
                '</label>',
            )
            .join('') +
          '</div><button>Update offer</button></form><small>Up to 4 items · Changes reset both locks</small><footer><button data-cancel>Cancel</button><button data-step ' +
          ((locked ? mine.confirmed : mine.locked) ? 'disabled' : '') +
          '>' +
          (locked
            ? mine.confirmed
              ? 'Confirmed'
              : 'Confirm Trade'
            : mine.locked
              ? 'Waiting…'
              : 'Lock Offer') +
          '</button></footer>'
        : '<p>' +
          (i ? partner + ' wants to trade with you.' : 'Waiting for ' + partner + '…') +
          '</p><footer><button data-cancel>' +
          (i ? 'Decline' : 'Cancel') +
          '</button>' +
          (i ? '<button data-step>Accept</button>' : '') +
          '</footer>')
    const step = box.querySelector<HTMLButtonElement>('[data-step]')
    if (step) step.onclick = () => send(!d.accepted ? 'accept' : locked ? 'confirm' : 'lock')
    box.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = () => send('cancel')
    box.oncancel = (e) => {
      e.preventDefault()
      send('cancel')
    }
    const form = box.querySelector('form')
    if (form) {
      const gold = form.querySelector('input')!
      const selectedIds = () =>
        [...form.querySelectorAll<HTMLInputElement>('input:checked')].map((b) => +b.value)
      if (draft) {
        gold.value = draft.gold
        for (const b of form.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))
          b.checked = draft.items.includes(+b.value)
        if (focused) gold.focus()
        if (step) step.disabled = true
        draft.unlocking = false
      }
      form.oninput = () => {
        if (step) step.disabled = true
        draft = {
          id: d.key,
          gold: gold.value,
          items: selectedIds(),
          unlocking: draft?.unlocking ?? false,
          submit: false,
        }
        // Revoke both signatures on the first keystroke, even for an incomplete number.
        if (!draft.unlocking && d.offers.some((o) => o.locked)) {
          draft.unlocking = true
          send('unlock')
        }
      }
      form.onsubmit = (e) => {
        e.preventDefault()
        if (draft?.unlocking) {
          draft.submit = true
          return
        }
        const selected = selectedIds()
        if (selected.length > 4) {
          form.querySelector('button')!.textContent = 'Select at most 4'
          return
        }
        draft = undefined
        send('edit', +form.querySelector('input')!.value, selected)
        form.querySelector('button')!.textContent = 'Updating…'
      }
      if (draft?.submit) form.requestSubmit()
    }
    if (!box.open) box.showModal()
  }
}
