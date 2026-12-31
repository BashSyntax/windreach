import { closeButton } from './close.ts'
import { entry, inventory, itemSlot, itemTooltip, type Entry } from './items.ts'
import type { Link } from '../link.ts'
import { tradeable, type TradeCommand } from '../trade.ts'

export function tradeUI(link: Link, announce: (s: string) => void, signal: AbortSignal) {
  const box = document.createElement('dialog')
  box.id = 'trade'
  document.body.append(box)
  signal.addEventListener('abort', () => box.remove(), { once: true })
  let key = '',
    previous = '',
    revision = -1,
    signed = false
  let draft: { id: string; gold: string; items: number[]; unlocking: boolean; submit: boolean } | undefined
  box.onkeydown = (e) => e.stopPropagation()
  return () => {
    if (document.body.classList.contains('movieMode') || link.needsReload) return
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
      const clock = box.querySelector('time')!
      if (clock.textContent !== left + 's') clock.textContent = left + 's'
      return
    }
    key = next
    if (draft?.id !== d.key) draft = undefined
    const focused = box.querySelector('input') === document.activeElement
    const reset = previous === d.key && signed && revision !== d.rev
    previous = d.key
    revision = d.rev
    signed = d.offers.some((o) => o.locked)
    const bag = inventory(link.hero, true)
    const tips: Entry[] = []
    const inspect = (item: Entry) => 'data-tip="' + (tips.push(item) - 1) + '"'
    const pane = (o: typeof mine) => {
      const cells = o.items.map((id) => {
        const gear = o.gear?.find((g) => g.id === id)
        const item = gear ? entry(link.hero, gear) : bag.find((i) => i.id === id)
        if (!item) return '<span class="vacant">?</span>'
        const shown = gear ? item : { ...item, qty: 1 }
        return itemSlot(link.hero, shown, inspect(shown), false, false)
      })
      return (
        '<b>◉ ' +
        o.gold +
        ' gold</b><em class="' +
        (o.locked ? 'sealed' : '') +
        '">' +
        (o.confirmed ? '✓ Confirmed' : o.locked ? '◆ Locked' : 'Editing') +
        '</em><div class="offerGrid">' +
        cells.join('') +
        '<span class="vacant"></span>'.repeat(8 - cells.length) +
        '</div>'
      )
    }
    const locked = mine.locked && theirs.locked
    const items = bag.filter((item) => item.gear || (item.qty && item.id <= -3 && item.id >= -5))
    box.innerHTML =
      `<header>${closeButton('Close trade', 'data-exit')}Direct trade <time>` +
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
          '<aside class="details" aria-live="polite">Tap an item to inspect · Up to four per offer</aside><form><label>Gold · ' +
          link.hero.gold +
          ' available <input type="number" inputmode="numeric" min="0" max="' +
          link.hero.gold +
          '" value="' +
          mine.gold +
          '" required></label><button>Update offer</button><div class="picker">' +
          items
            .map((item) => {
              const disabled = !tradeable(link.hero, item.id)
              return (
                '<label ' +
                inspect(item) +
                '>' +
                itemSlot(link.hero, item, 'tabindex="-1" disabled', false, disabled && !item.gear?.worn) +
                '<input aria-label="Offer ' +
                item.name +
                '" type="checkbox" value="' +
                item.id +
                '" ' +
                (disabled ? 'disabled' : '') +
                (mine.items.includes(item.id) ? ' checked' : '') +
                '></label>'
              )
            })
            .join('') +
          '</div></form><footer><small ' +
          (reset ? 'class="reset"' : '') +
          '>' +
          (reset ? 'Offer changed · Both locks reset' : 'Changes reset both locks') +
          '</small><button data-cancel>Cancel</button><button data-step ' +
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
    const show = (e: Event) => {
      const el = (e.target as Element).closest<HTMLElement>('[data-tip]')
      if (el)
        box.querySelector('.details')!.innerHTML = itemTooltip(tips[Number(el.dataset.tip)], link.hero)
    }
    box.onpointerover = box.onclick = show
    const step = box.querySelector<HTMLButtonElement>('[data-step]')
    if (step) step.onclick = () => send(!d.accepted ? 'accept' : locked ? 'confirm' : 'lock')
    for (const button of box.querySelectorAll<HTMLButtonElement>('[data-cancel],[data-exit]'))
      button.onclick = () => send('cancel')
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
          form.querySelector('button:not(.tile)')!.textContent = 'Select at most 4'
          return
        }
        draft = undefined
        send('edit', +form.querySelector('input')!.value, selected)
        form.querySelector('button:not(.tile)')!.textContent = 'Updating…'
      }
      if (draft?.submit) form.requestSubmit()
    }
    if (!box.open) box.showModal()
  }
}
