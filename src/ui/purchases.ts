import type { Hero } from '../game.ts'
import { breakdown, rarity } from '../progression.ts'
import { cartSummary, limitFor, product, products, stockLevels, shopGear, type Cart } from '../shop.ts'
import { entry, gearDetails, inventory, itemIcon, itemSlot, rarityInk, type Entry } from './items.ts'

const categories = ['All', 'Consumables', 'Equipment', 'Materials', 'Mounts']
const stackNames = new Map([
  [-1, 'Health Potion'],
  [-2, 'Greater Health Potion'],
])
function catalogue(h: Hero) {
  const stacks = inventory(h, true)
  return products.map(({ id, price }) => {
    const item = id > 0 ? entry(h, shopGear(id, h.role)) : stacks.find((i) => i.id === id)!
    const name = stackNames.get(id) ?? item.name
    const owned = item.gear
      ? h.growth.gear.filter(
          (g) =>
            g.slot === item.gear!.slot &&
            g.level === item.gear!.level &&
            g.tier === item.tier &&
            (!g.job || g.job === h.role),
        ).length
      : item.qty
    return { ...item, name, id, price, owned, qty: 0 }
  })
}
type Selection = { source: 'stock' | 'bag' | 'cart'; id: number }
export function purchases(
  box: HTMLDialogElement,
  getHero: () => Hero,
  redraw: () => void,
  checkout: () => void,
) {
  const cart: Cart = new Map()
  let tier = 0,
    category = 0,
    selection: Selection = { source: 'stock', id: -1 },
    editing = false
  const visible = (i: Entry) => (!category || i.category === category) && (!i.gear || i.gear.tier === tier)
  function reset() {
    cart.clear()
    tier = 0
    category = 0
    selection = { source: 'stock', id: -1 }
    editing = false
  }
  function details(h: Hero, stock: ReturnType<typeof catalogue>, bag: Entry[]) {
    const { source, id } = selection
    const offer = source === 'bag' ? undefined : stock.find((i) => i.id === id)
    const item = offer ?? bag.find((i) => i.id === id)
    if (!item) return 'Select an item to inspect it.'
    const limit = limitFor(h, cart, id)
    const n = cart.get(id) ?? 0
    const label = item.gear?.slot === 0 ? (item.gear.job ?? h.role) : categories[item.category]
    const desc = item.gear ? breakdown(item.gear) : item.description
    const pending = source === 'cart' && offer
    return `<div class="waresInfo">
    <span class="waresIcon" style="--tone:${rarityInk[item.tier]}">${itemIcon(h, item)}</span>
    <div class="waresCopy">
      <div><strong style="color:${rarityInk[item.tier]}">${item.name}</strong> <small>${rarity[item.tier]} · ${label}</small></div>
      <div>${desc}</div>${item.gear ? gearDetails(h, item.gear) : ''}
      ${offer ? `<div class="offerStats"><b>Unit Price: ${offer.price} Gold</b><span>Owned: ${offer.owned}</span>${pending ? `<b>Staged: ${n} · ${n * offer.price} Gold</b>` : `<span>Max Affordable: ${limit.max}</span>`}</div>` : `<b>Owned: ${item.qty || 1}</b>`}
    </div></div>
    ${
      pending
        ? `<div class="cartActions"><button data-minus aria-label="Remove one">−1</button><button data-remove>Remove from Cart</button></div>`
        : offer
          ? `<div class="buyActions">
     ${
       editing
         ? `<form id="buyQuantity" novalidate><button type="button" data-change="-1" aria-label="Decrease quantity">−</button>
     <input type="text" inputmode="numeric" pattern="[0-9]*" aria-label="Quantity" autocomplete="off" value="${limit.max ? 1 : ''}" ${limit.max ? '' : 'disabled'}>
     <button type="button" data-change="1" aria-label="Increase quantity">+</button>
     <button type="button" data-max>Max</button><button class="primary" data-stage ${limit.max ? '' : 'disabled'}>Confirm Add</button></form>`
         : `<button class="primary" data-quantity ${limit.max ? '' : 'disabled'}>Add to Inventory →</button>`
     }
     <output id="buyHint" aria-live="polite">${!limit.max ? limit.reason : editing ? 'Subtotal: ' + offer.price + ' Gold' : ''}</output>
    </div>`
          : ''
    }`
  }

  function render() {
    const h = getHero(),
      stock = catalogue(h),
      bag = inventory(h),
      summary = cartSummary(h, cart)
    const active = (source: Selection['source'], id: number) =>
      selection.source === source && selection.id === id
    const staged = (i: Entry, id: number, n: number, fresh: boolean) =>
      itemSlot(h, i, `data-pending="${id}" ${fresh ? 'data-new' : ''}`, active('cart', id), undefined, {
        pending: (fresh ? 'NEW ' : '') + '+' + n,
      })
    const slots = bag.map((i) => {
      const n = i.id < 0 ? cart.get(i.id) : 0
      return n ? staged(i, i.id, n, false) : itemSlot(h, i, `data-owned="${i.id}"`, active('bag', i.id))
    })
    let gearCount = h.growth.gear.length
    for (const [id, n] of cart) {
      const i = stock.find((i) => i.id === id)!
      if (id > 0) {
        gearCount += n
        for (let k = 0; k < n; k++) slots.push(staged(i, id, 1, true))
      } else if (!i.owned) slots.push(staged(i, id, n, true))
    }
    const total = [...cart].reduce((a, [id, n]) => a + n * product(id)!.price, 0)
    return `<nav class="wareFilters" aria-label="Shop categories">${categories.map((name, i) => `<button data-category="${i}" aria-pressed="${category === i}">${name}</button>`).join('')}</nav>
    <div class="counter">
      <section><h3>${category === 2 || !category ? `<select class="stockTier" aria-label="Equipment tier">${rarity.map((name, i) => '<option value="' + i + '" ' + (tier === i ? 'selected' : '') + '>' + name + ' gear · Lv ' + stockLevels[i] + '</option>').join('')}</select>` : 'NPC Shop Inventory'}</h3><div class="sellGrid stockGrid" data-scrollable="true">${stock
        .filter(visible)
        .map((i) =>
          itemSlot(h, i, `data-stock="${i.id}" title="${i.name}"`, active('stock', i.id), false, {
            price: i.price,
          }),
        )
        .join('')}</div></section>
      <section><h3>Player Inventory</h3><div class="sellGrid previewGrid" data-scrollable="true">${slots.join('')}${'<span class="emptySlot" aria-hidden="true"></span>'.repeat(Math.max(0, h.bagCapacity - gearCount))}</div></section>
    </div>
    <div class="inspector buyInspector" data-scrollable="true">${details(h, stock, bag)}</div>
    <footer class="checkout"><aside role="status"></aside><div class="balance"><strong>Pending Total: ${total} Gold</strong><span>Remaining Gold: ${h.gold - total} Gold</span>${summary.error ? `<em>${summary.error}</em>` : ''}</div>
    <button data-clear-cart ${cart.size ? '' : 'disabled'}>Clear</button><button data-buy class="primary" ${cart.size && !summary.error ? '' : 'disabled'}>Buy</button></footer>`
  }
  function clampQuantity(raw: string) {
    const input = box.querySelector<HTMLInputElement>('#buyQuantity input')!
    const id = selection.id,
      { max, reason } = limitFor(getHero(), cart, id)
    const valid = /^[1-9]\d*$/.test(raw)
    const n = valid ? Math.min(Number(raw), max) : 0
    input.value = n ? String(n) : ''
    const value = Number(input.value)
    box.querySelector<HTMLButtonElement>('[data-stage]')!.disabled = !value || value > max
    box.querySelector('output')!.textContent =
      !max || Number(raw) > max
        ? reason
        : !valid
          ? 'Enter a positive whole number.'
          : 'Subtotal: ' + value * product(id)!.price + ' Gold'
    return valid && n === Number(raw) ? n : 0
  }
  function bind() {
    const select = box.querySelector<HTMLSelectElement>('.stockTier')
    if (select)
      select.onchange = () => {
        tier = Number(select.value)
        editing = false
        selection = { source: 'stock', id: tier ? tier * 10 : 1 }
        redraw()
      }
    const form = box.querySelector<HTMLFormElement>('#buyQuantity')
    if (!form) return
    const input = form.querySelector('input')!
    input.onbeforeinput = (e) => {
      if (e.data && /\D/.test(e.data)) e.preventDefault()
    }
    input.oninput = () => clampQuantity(input.value)
    input.onfocus = () => input.select()
    form.onsubmit = (e) => {
      e.preventDefault()
      const id = selection.id
      const n = clampQuantity(input.value)
      if (!n) return
      cart.set(id, (cart.get(id) ?? 0) + n)
      editing = false
      selection = { source: 'cart', id }
      redraw()
      const grid = box.querySelector('.previewGrid')!
      const target = grid.querySelector<HTMLElement>(`[data-pending="${id}"]`)!
      target.scrollIntoView({ block: 'nearest' })
    }
  }
  function click(d: DOMStringMap) {
    if ('stage' in d) return // handled by the form, including Enter
    if (d.change || 'max' in d) {
      const input = box.querySelector<HTMLInputElement>('#buyQuantity input')!
      const { max } = limitFor(getHero(), cart, selection.id)
      clampQuantity(String(d.change ? Math.max(1, Number(input.value) + Number(d.change)) : max))
      return
    }
    if ('buy' in d) return checkout()
    if ('quantity' in d) editing = true
    else {
      editing = false
      if (d.category) {
        category = +d.category
        selection = {
          source: 'stock',
          id: catalogue(getHero()).find(visible)!.id,
        }
      } else if (d.stock) selection = { source: 'stock', id: +d.stock }
      else if (d.owned) selection = { source: 'bag', id: +d.owned }
      else if (d.pending) selection = { source: 'cart', id: +d.pending }
      else if ('clearCart' in d) {
        cart.clear()
        selection = { source: 'stock', id: -1 }
      } else if ('remove' in d || 'minus' in d) {
        const id = selection.id,
          n = cart.get(id) ?? 0
        if ('minus' in d && n > 1) cart.set(id, n - 1)
        else {
          cart.delete(id)
          selection = { source: 'stock', id }
        }
      } else return
    }
    redraw()
    if (d.category) box.querySelector('.stockGrid')!.scrollTop = 0
  }
  function checkoutDetails() {
    const h = getHero(),
      summary = cartSummary(h, cart),
      stock = catalogue(h)
    if (summary.error || !cart.size) return
    const lines = [...cart]
      .map(([id, n]) => {
        const i = stock.find((i) => i.id === id)!
        return `<li><span>${n}× ${i.name}</span><strong>${i.price * n} Gold</strong></li>`
      })
      .join('')
    return { ...summary, lines }
  }
  return { render, click, bind, reset, checkoutDetails }
}
