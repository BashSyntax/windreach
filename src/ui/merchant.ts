import { closeButton } from './close.ts'
import { purchases } from './purchases.ts'
import { atMerchant } from '../shop.ts'
import type { Effect } from '../game.ts'
import type { Link } from '../link.ts'
import { filtered, filters, inventory, itemSlot, itemTooltip } from './items.ts'
import { rarity, quote, saleOrder, unitPrice } from '../progression.ts'

export function merchant(link: Link, signal: AbortSignal) {
  const box = document.createElement('dialog'),
    confirm = document.createElement('dialog')
  box.id = 'merchant'
  box.setAttribute('aria-label', 'Quartermaster')
  confirm.setAttribute('aria-labelledby', 'merchantDecision')
  confirm.onclick = (e) => {
    if ((e.target as Element).closest('.wr-close-btn')) confirm.close()
  }
  for (const dialog of [box, confirm]) {
    document.body.append(dialog)
    signal.addEventListener('abort', () => dialog.remove(), { once: true })
    dialog.onkeydown = (e) => e.stopPropagation()
  }
  const staged = new Map<number, number>(),
    picked = new Map<number, number>(),
    returning = new Set<number>()
  let f = filters(),
    current = 0,
    right = false
  const buy = purchases(box, () => link.hero, render, checkout)
  let selling = false,
    waiting = '',
    sentAt = 0,
    last = '',
    next = 0
  function signature() {
    const h = link.hero,
      g = h.growth
    return JSON.stringify([
      h.gold,
      h.level,
      h.bagCapacity,
      h.potions,
      h.greater,
      h.orbs,
      h.boxes,
      h.crystals,
      h.seals,
      h.shards,
      h.dragonShards,
      h.cores,
      g.gear,
      g.stones,
      g.iron,
      g.stars,
      g.stackLocks,
    ])
  }
  function header() {
    const h = link.hero
    return `<div id="shop"><header><h2>Quartermaster</h2>
      <nav aria-label="Merchant mode"><button data-mode="buy" aria-pressed="${!selling}">Buy Items</button><button data-mode="sell" id="openMerchant" aria-pressed="${selling}">Sell Items</button></nav>
      <div class="walletPill"><b>${h.gold} Gold</b><span>${h.growth.gear.length}/${h.bagCapacity} Slots</span></div>
      ${closeButton('Close merchant', 'data-exit')}</header></div>`
  }
  function notice(text: string) {
    const toast = box.querySelector<HTMLElement>('[role=status]')!
    toast.textContent = text
    toast.animate([{ opacity: 1 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }], 3100).onfinish = () => {
      toast.textContent = ''
    }
  }
  function checkout() {
    const order = buy.checkoutDetails()
    if (!order || waiting) return
    confirm.id = 'confirmPurchase'
    confirm.innerHTML = `<header><h2 id="merchantDecision">Confirm Purchase</h2>${closeButton('Cancel purchase')}</header>
      <ul>${order.lines}</ul><p>Buy for <b>${order.total} Gold</b>?</p><p>Remaining Gold: ${order.remaining} Gold</p>
      <form method="dialog"><button autofocus>Cancel</button><button type="button" data-confirm>OK</button></form>`
    confirm.querySelector<HTMLButtonElement>('[data-confirm]')!.onclick = () => {
      confirm.close()
      const fresh = buy.checkoutDetails()
      if (!fresh || fresh.order !== order.order || fresh.remaining !== order.remaining) {
        render()
        return notice('Inventory changed. Review your order.')
      }
      if (link.status === 'Reconnecting' || link.status === 'Save paused')
        return notice('Reconnect to purchase items.')
      waiting = order.order
      sentAt = performance.now()
      render()
      link.act('buyBatch', waiting)
    }
    confirm.showModal()
  }
  function receipt(result: NonNullable<Effect['purchase']>, message: string) {
    if (result.order !== waiting) return false
    waiting = ''
    if (result.ok) buy.reset()
    if (!box.open) return false
    render()
    notice(message)
    return true
  }
  function render(resetScroll = false) {
    last = signature()
    const scroll = resetScroll ? [] : Array.from(box.querySelectorAll('.sellGrid'), (el) => el.scrollTop)
    box.classList.toggle('buyMode', !selling)
    box.innerHTML = header() + (selling ? renderSale() : buy.render())
    box.querySelectorAll('.sellGrid').forEach((el, i) => (el.scrollTop = scroll[i] ?? 0))
    if (!selling && !waiting) buy.bind()
    if (waiting) {
      box
        .querySelectorAll<HTMLButtonElement | HTMLInputElement>('input,button:not([data-exit])')
        .forEach((b) => (b.disabled = true))
      box.querySelector('[data-buy]')!.textContent = 'Buying…'
    }
  }
  box.onclick = (event) => {
    const b = (event.target as Element).closest('button')
    if (!b || b.disabled) return
    const d = b.dataset
    if ('exit' in d) return box.close()
    if (d.mode) {
      selling = d.mode === 'sell'
      return render(true)
    }
    if (selling) saleClick(d)
    else buy.click(d)
  }
  let saleClick: (d: DOMStringMap) => void
  function renderSale() {
    const h = link.hero
    const all = inventory(h),
      bag = filtered(h, f).filter((i) => i.id >= -5 && (i.qty || 1) > (staged.get(i.id) ?? 0))
    const remaining = (id: number) => (quote(h, id)?.max ?? 0) - (staged.get(id) ?? 0)
    const slots = (sell: boolean) =>
      (sell ? all.filter((i) => staged.has(i.id)) : bag)
        .map((i) => {
          const count = staged.get(i.id) ?? 0
          return itemSlot(
            h,
            { ...i, qty: i.gear ? 0 : sell ? count : i.qty - count },
            (sell ? 'data-staged' : 'data-product') +
              '="' +
              i.id +
              '"' +
              (!quote(h, i.id) ? ' data-protected title="Unavailable for sale"' : ''),
            (sell ? returning : picked).has(i.id),
          )
        })
        .join('')
    const item = all.find((i) => i.id === current),
      price = quote(h, current),
      order = saleOrder(h, staged)
    const count = [...staged.values()].reduce((a, b) => a + b, 0)
    const select = (key: 'category' | 'rarity' | 'sort', label: string, values: string[]) =>
      '<select aria-label="' +
      label +
      '" data-key="' +
      key +
      '">' +
      values
        .map(
          (v, i) => '<option value="' + i + '" ' + (f[key] === i ? 'selected' : '') + '>' + v + '</option>',
        )
        .join('') +
      '</select>'
    const html = ` <div class="filters">${select('category', 'Category', ['All', 'Consumables', 'Equipment', 'Materials'])}${select('rarity', 'Rarity', ['All Rarities', ...rarity])}${select('sort', 'Sort', ['Rarity ↓', 'Item Level ↓', 'Enhancement ↓', 'Newest'])}</div>
 <div class="counter">
 <section><div>Player Inventory<button data-select>Select All</button></div>
 <div class="sellGrid" data-scrollable="true">${slots(false) || 'No matching items'}</div>
 <button data-add ${picked.size ? '' : 'disabled'}>Add to Sell Box →</button></section>
 <section><div>NPC Sell Box<button data-all>Select All</button></div>
 <div class="sellGrid" data-scrollable="true">${slots(true) || 'No items staged'}</div>
 <button data-return ${count ? '' : 'disabled'}>← Return to Bag</button></section></div>
 <div class="inspector" data-scrollable="true">${
   item
     ? itemTooltip(
         {
           ...item,
           qty: item.gear ? 0 : right ? staged.get(current)! : item.qty - (staged.get(current) ?? 0),
         },
         h,
       ) +
       (item.gear ? ' · ' + item.description : '') +
       ' <b>Unit Sell Price: ' +
       unitPrice(current, item.gear) +
       ' Gold</b>' +
       (price ? '' : ' <b>🔒 ' + (item.gear?.worn ? 'Equipped' : 'Locked') + ' · Unavailable for sale</b>')
     : 'Select items to inspect and stage them for sale.'
 }
 ${!right && picked.has(current) && remaining(current) > 1 ? '<label>Quantity <output>' + picked.get(current) + '</output><input aria-label="Quantity" type="range" min="1" max="' + remaining(current) + '" value="' + picked.get(current) + '"></label>' : ''}</div>
 <div class="checkout"><strong>${count} item${count === 1 ? '' : 's'} · ${count && !order ? 'Inventory changed. Return items to review.' : 'Total Payout: ' + (order?.total ?? 0) + ' Gold'}</strong><button data-submit ${order ? '' : 'disabled'}>Sell</button></div>`
    box.onchange = (e) => {
      const el = e.target as HTMLSelectElement
      if (!selling || !el.dataset.key) return
      f[el.dataset.key as 'category' | 'rarity' | 'sort'] = +el.value
      picked.clear()
      current = 0
      render()
    }
    box.oninput = (e) => {
      const slider = e.target as HTMLInputElement
      if (slider.type !== 'range') return
      picked.set(current, +slider.value)
      box.querySelector('output')!.textContent = slider.value
    }
    saleClick = (d) => {
      if ('submit' in d && order) {
        confirm.id = 'confirmSale'
        confirm.innerHTML = `<header><h2 id="merchantDecision">Confirm Sale</h2>${closeButton('Cancel sale')}</header>Sell ${count} item${count === 1 ? '' : 's'} for ${order.total} Gold?
 ${order.risk ? '<p>Valuable, rare or enhanced items are included.</p>' : ''}
 <form method="dialog"><button autofocus>Cancel</button><button type="button" data-confirm>Confirm Sell</button></form>`
        confirm.querySelector<HTMLButtonElement>('[data-confirm]')!.onclick = () => {
          confirm.close()
          const fresh = saleOrder(link.hero, staged)
          if (!fresh || fresh.order !== order.order || fresh.risk !== order.risk) return render()
          link.act('sellBatch', (fresh.risk ? 'rare' : 'sell') + '|' + fresh.order)
          staged.clear()
          box.close()
        }
        return confirm.showModal()
      }
      if (d.product || d.staged) {
        right = !!d.staged
        current = Number(d.product ?? d.staged)
        if (right) {
          if (!returning.delete(current)) returning.add(current)
        } else if (remaining(current) > 0 && !picked.delete(current)) picked.set(current, 1)
      } else if ('select' in d) {
        for (const i of bag) if (remaining(i.id) > 0) picked.set(i.id, remaining(i.id))
      } else if ('all' in d) {
        for (const id of staged.keys()) returning.add(id)
      } else if ('add' in d) {
        for (const [id, n] of picked) staged.set(id, (staged.get(id) ?? 0) + n)
        current = [...picked.keys()].at(-1) ?? 0
        right = true
        picked.clear()
      } else if ('return' in d) {
        if (returning.size) for (const id of returning) staged.delete(id)
        else staged.clear()
        returning.clear()
        current = 0
      }
      render()
    }

    return html
  }
  function open() {
    if (box.open) return
    selling = false
    if (!waiting) buy.reset()
    f = filters()
    current = 0
    right = false
    staged.clear()
    picked.clear()
    returning.clear()
    render(true)
    box.showModal()
  }
  function update() {
    if (!box.open) return
    if (!atMerchant(link.hero)) {
      confirm.close()
      box.close()
      return
    }
    const now = performance.now()
    // A dropped connection can lose the receipt after a successful commit.
    // Never resubmit a payment. Make the player review the refreshed bag.
    if (waiting && now - sentAt > 15000) {
      waiting = ''
      buy.reset()
      render()
      return notice('Purchase unconfirmed. Check your bag before reordering.')
    }
    if (now < next || confirm.open || waiting) return
    next = now + 150
    if (last !== signature()) render()
  }
  return { open, update, receipt }
}
