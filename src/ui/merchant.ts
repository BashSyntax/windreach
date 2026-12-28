import type { Link } from '../link.ts'
import { inventory, itemSlot, itemTooltip } from './items.ts'
import { junk, quote, saleOrder } from '../progression.ts'

export function merchant(link: Link, signal: AbortSignal) {
  const box = document.createElement('dialog')
  box.id = 'merchant'
  document.body.append(box)
  signal.addEventListener('abort', () => box.remove(), { once: true })
  const selected = new Map<number, number>()
  let category = 0,
    current = 0,
    review = ''
  box.onkeydown = (e) => e.stopPropagation()
  function render() {
    const h = link.hero,
      bag = inventory(h).filter((i) => i.id > 0 || i.id >= -5)
    const item = bag.find((i) => i.id === current),
      unit = quote(h, current)
    box.innerHTML = `<header>Quartermaster　·　Sell <button data-exit>×</button></header>
  <nav>${['All', 'Equipment', 'Consumable', 'Material'].map((v, k) => '<button data-filter="' + k + '" aria-pressed="' + (category === k) + '">' + v + '</button>').join('')}<button data-junk>Sell Common/Junk</button></nav>
  <main><div class="stock">${
    bag
      .filter((i) => !category || i.category === [0, 2, 1, 3][category])
      .map((i) => {
        const price = quote(h, i.id)
        return itemSlot(
          h,
          i,
          'data-product="' + i.id + '" ' + (price ? '' : 'disabled'),
          selected.has(i.id),
          !price && !i.gear?.worn,
          price?.unit,
        )
      })
      .join('') || 'No items'
  }</div>
  <aside class="details">${item && unit ? itemTooltip(item) + '<p>Unit price · ' + unit.unit + ' gold</p>' + (unit.max > 1 && selected.has(current) ? '<label>Quantity <output>' + selected.get(current) + '</output><input aria-label="Quantity" type="range" min="1" max="' + unit.max + '" value="' + selected.get(current) + '"></label>' : '') : 'Select items to review their stats and sale price.'}</aside></main>
  <footer><button data-clear>Clear</button><strong></strong><button data-submit>Confirm sale</button></footer><div role="status"></div>`
    total()
  }
  function total() {
    const order = saleOrder(link.hero, selected)
    box.querySelector('footer strong')!.textContent = 'Total · ' + (order?.total ?? 0) + ' gold'
    const submit = box.querySelector<HTMLButtonElement>('[data-submit]')!
    submit.disabled = !order
    submit.textContent = review ? 'Sell valuable items' : 'Confirm sale'
    box.querySelector('[role=status]')!.textContent = review
      ? 'Rare or enhanced items selected. Confirm again to sell.'
      : selected.size && !order
        ? 'Inventory changed. Clear your selection.'
        : ''
  }
  box.oninput = (e) => {
    const slider = e.target as HTMLInputElement
    selected.set(current, +slider.value)
    review = ''
    box.querySelector('output')!.textContent = slider.value
    total()
  }
  box.onclick = (e) => {
    const b = (e.target as Element).closest('button')
    if (!b || b.disabled) return
    const d = b.dataset
    if ('exit' in d) return box.close()
    if ('submit' in d) {
      const check = saleOrder(link.hero, selected)
      if (!check) return total()
      if (check.risk && review !== check.order) {
        review = check.order
        total()
        return
      }
      link.act('sellBatch', (check.risk ? 'rare' : 'sell') + '|' + check.order)
      box.close()
      return
    }
    review = ''
    if (d.product) {
      current = +d.product
      if (!selected.delete(current)) selected.set(current, 1)
    } else if (d.filter) {
      category = +d.filter
      current = 0
    } else {
      selected.clear()
      current = 0
      if ('junk' in d) {
        category = 0
        for (const g of junk(link.hero)) selected.set(g.id, 1)
      }
    }
    render()
  }
  document.getElementById('openMerchant')!.onclick = () => {
    category = current = 0
    review = ''
    selected.clear()
    render()
    box.showModal()
  }
}
