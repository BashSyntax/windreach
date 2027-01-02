import { jobName } from '../advancement.ts'
import { compare, upgrade } from './compare.ts'
import { activeSet, bonusText, classRestriction, gearSet, setSlots } from '../equipment.ts'
import { closeButton } from './close.ts'
import * as R from '../progression.ts'
import { needed, type Hero } from '../game.ts'
import { seals } from '../mounts.ts'
import { dishes, firstStack, lifeItems } from '../lifeSkills.ts'
import { lifeArt } from './lifeArt.ts'

export const rarityInk = [
  'var(--ivory)',
  'var(--jade-light)',
  'var(--sapphire-light)',
  'var(--amethyst)',
  'var(--amber)',
]
const frame = ['#a99e91', 'var(--jade)', 'var(--sapphire)', 'var(--amethyst)', 'var(--amber)']
const categories = ['All items', 'Consumables', 'Equipment', 'Materials', 'Mounts & Keys']
const typeNames = [
  ...R.slots,
  'Potion',
  'Mineral',
  'Mount key',
  'Fish',
  'Meal',
  'Pouch',
  'Ore',
  'Ingredient',
  'Elixir',
]
const paths = [
  'M11 51L26 36L19 28L23 24L29 30L48 9L55 8L54 16L34 35L40 41L36 45L29 39L15 55Z',
  'M20 9L9 17L5 31L16 33L16 48L32 55L48 48L48 33L59 31L55 17L44 9L32 18Z M22 27L32 32L42 27L32 44Z',
  'M8 29L14 16L32 8L50 16L56 29L51 51L40 55L40 40L47 32L35 35L35 47L29 47L29 35L17 32L24 40L24 55L13 51Z',
  'M32 6L20 12L15 26L6 50L27 54L32 46L38 54L58 50L49 26L44 12Z M23 20L32 13L41 20L32 27Z',
  'M32 6L51 18L54 35L32 57L10 35L13 18Z M32 14L20 31L32 48L44 31Z',
  'M23 7L48 12L41 36L48 51L41 55L14 51L7 44L13 37L25 32Z M22 17L43 21L42 26L23 22Z',
  'M23 7H41V13H38V23L50 33L53 46L45 55H19L11 46L14 33L26 23V13H23Z',
  'M30 5L48 16L54 37L34 57L10 40L14 20Z M30 9L23 26L33 51L41 26Z',
  'M44 6L56 18L53 31L38 35L33 31L18 49L21 53L13 57L6 49L29 26L27 19L32 10Z M39 14L35 21L42 27L49 20Z',
]
const flavor = [
  'Honed for a rider of Windreach.',
  'Layered plates temper incoming blows.',
  'A sturdy guard against the northern winds.',
  'Woven with the colors of the realm.',
  'A fragment of ancient power.',
  'Supple leather and reinforced greaves.',
]
export function weaponIcon(job: Hero['role'], t: number) {
  const c = rarityInk[t],
    rim = t === 4 ? '#ffca50' : t === 3 ? '#dba7ff' : '#edfaff'
  const wings = [
    '',
    'M18 42L12 34L24 38L29 50L23 47Z',
    'M21 42L7 32L20 32L23 37L33 41L32 55Z',
    'M17 40L5 26L19 33L17 23L27 37L39 41L48 56L29 48Z',
    'M18 41L3 21L15 29L12 17L26 35L38 40L48 54L36 50L39 59Z',
  ][t]
  const blade = `<path d="M8 56L22 40L15 32L20 28L26 34L${48 - t * 2} 8L57 6L55 ${15 + t * 2}L32 40L37 46L32 50L26 44L12 59Z ${wings}"/><path d="M26 38L51 13" stroke="white" stroke-width="2"/>`
  const shape =
    job === 'Archer'
      ? `<path d="M9 10Q${50 + t * 4} 4 54 53L45 44Q42 20 18 18Z M8 53L41 18L38 11L54 9L52 25L45 21L13 57Z"/><path d="M11 12L52 52" stroke="${c}" stroke-width="2"/><path d="${wings}" transform="translate(6 -7)"/>`
      : job === 'Mage'
        ? `<path d="M8 54L34 28L29 16L38 7L35 19L44 28L57 20L48 35L38 33L13 58Z"/><circle cx="46" cy="16" r="${4 + t * 1.5}"/><path d="${wings}"/>`
        : job === 'Assassin'
          ? `<g transform="translate(0 1) scale(.82)">${blade}</g><g transform="translate(63 10) scale(-.8 .8)">${blade}</g>`
          : blade
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="${rim}" stroke-width="1.3" fill="${c}">${shape}</g></svg>`
}
export function armorIcon(role: Hero['role'], t: number) {
  const shoulders = [
    'M8 18L20 12 24 23 12 28Z',
    'M6 15L20 10 24 23 6 31Z',
    'M4 11L20 8 26 21 14 31 4 27 9 22Z',
    'M3 4L16 12 23 8 26 22 9 36 11 24 3 29Z',
    'M3 3L15 14 19 5 26 19 19 31 6 37 10 24 2 28Z',
  ][t]
  const motif = {
    Warrior: 'M23 24H41L39 37L32 43L25 37Z',
    Archer: 'M18 17L45 42L42 47L16 23Z',
    Mage: 'M32 20L41 31L32 45L23 31Z',
    Assassin: 'M19 23L32 31L45 23L32 43Z',
  }[role]
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#fff0c3" stroke-width="1.4" stroke-linejoin="round" fill="${rarityInk[t]}"><path d="M18 14L25 9L32 16L39 9L46 14L42 42L${role === 'Mage' ? '50 59 36 55 32 46 28 55 14 59' : '46 50 32 55 18 50'}L22 42Z"/><path d="${shoulders}"/>${role !== 'Archer' ? '<path transform="translate(64) scale(-1 1)" d="' + shoulders + '"/>' : ''}<path fill="#271e20" d="${motif}"/><path d="M20 43H44V48H20Z" fill="#ac7133"/>${t >= 2 ? '<path d="M32 26L36 32 32 38 28 32Z" fill="#ffdc78"/>' : ''}${t === 4 ? '<path d="M21 8L26 3 32 11 38 3 43 8 32 18Z" fill="#ffcb58"/>' : ''}</g></svg>`
}
function art(type: number, tier: number, job?: Hero['role']) {
  if (type === 1 && job) return armorIcon(job, tier)
  if (type === 0 && job) return weaponIcon(job, tier)
  const color =
    type === 6
      ? '#ff465e'
      : type === 7
        ? ['#a7d6e6', '#dee0ec', '#50d8ff', '#be85fa', '#ffe071'][tier]
        : type === 8
          ? '#ffca59'
          : tier
            ? rarityInk[tier]
            : ['#c6e7ff', '#99b8d6', '#aab9ce', '#ef5457', '#6fe1cd', '#c78355'][type]
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="${paths[type]}" fill="${color}" stroke="#16182b" stroke-width="5" fill-rule="evenodd"/><path d="${paths[type]}" fill="${color}" stroke="#ffe7b3" stroke-width="1.5" fill-rule="evenodd"/><path d="${['M17 45L48 14', 'M16 18L32 24L48 18', 'M14 26L32 19L50 26', 'M24 27L16 45', 'M31 22L26 31L31 38', 'M15 43L36 45', 'M21 34L27 28M26 13H38', 'M17 22L29 10', 'M12 47L31 28'][type]}" stroke="#fff" stroke-width="3" opacity=".8"/><path fill="#182040" opacity=".35" d="${['M31 34L54 11L53 16L35 36', 'M17 35L32 46L46 35V47L32 53L17 47Z', 'M12 30L31 23L51 30L33 28Z', 'M29 30L22 51L14 49Z', 'M32 54L51 35L47 21L45 35Z', 'M11 45L40 48L45 52L15 50Z', 'M15 42L26 48L50 43L43 53H20Z', 'M34 54L45 25L50 37Z', 'M11 50L29 32L16 51Z'][type]}"/><path d="M48 6l1 6 6 1-6 1-1 6-2-6-6-1 6-1Z" fill="#fff"/></svg>`
}
export type Entry = {
  id: number
  type: number
  category: number
  tier: number
  name: string
  qty: number
  description: string
  gear?: R.Gear
}
export function entry(h: Hero, g: R.Gear): Entry {
  return {
    id: g.id,
    type: g.slot,
    category: 2,
    tier: g.tier,
    name: R.itemName(g, h.role),
    qty: 0,
    description: flavor[g.slot],
    gear: g,
  }
}
export function inventory(h: Hero, allStacks = false) {
  const g = h.growth,
    items = g.gear.map((i) => entry(h, i))
  const counts = [
    h.potions,
    h.greater,
    g.stones,
    g.iron,
    g.stars,
    h.crystals,
    h.boxes,
    ...h.seals,
    h.shards,
    h.dragonShards,
    h.cores,
    h.orbs,
  ]
  const names = [
    'Health potion',
    'Greater potion',
    'Enhancement Stone',
    'Refined Iron',
    'Starlight Crystal',
    'Arcane Crystal',
    'Novice Mount Box',
    ...seals.map((s) => s + ' Seal'),
    'Mount Shard',
    'Dragon Shard',
    'Ancient Dragon Core',
    'Astral Mount Orb',
  ]
  const desc = [
    'Restores 60 HP.',
    'Restores 130 HP.',
    'Used at the forge for +1 through +6.',
    'Ironwood metal for +5 and +6.',
    'Titan crystal for +7 through +10.',
    'Temper a weapon or brew a potion.',
    'Contains a Meadow Strider.',
  ]
  counts.forEach((qty, i) => {
    if (qty || allStacks)
      items.push({
        id: -i - 1,
        type: i < 2 ? 6 : i < 6 ? 7 : 8,
        category: i < 2 ? 1 : i < 6 ? 3 : 4,
        tier: [0, 2, 0, 1, 4, 2, 1, 1, 3, 4, 2, 4, 4, 4][i],
        name: names[i],
        description:
          desc[i] ??
          (i === 13
            ? 'Summon any mount in the collection.'
            : i < 10
              ? 'Open to reveal a mount.'
              : 'Exchange at the Stable Master.'),
        qty,
      })
  })
  lifeItems.forEach((item, index) => {
    const qty = h.life?.stacks[index] ?? 0
    if (qty || allStacks)
      items.push({
        ...item,
        qty,
        id: -firstStack - index,
        category: item.type === 10 || item.type === 11 || item.type === 14 ? 1 : 3,
      })
  })
  return items
}
export const filters = () => ({ category: 0, type: 0, rarity: 0, job: 0, locked: false, sort: 0 })
type Filters = ReturnType<typeof filters>
const locked = (h: Hero, i: Entry) => i.gear?.locked || h.growth.stackLocks?.includes(-i.id)
export function filtered(h: Hero, f: Filters) {
  return inventory(h)
    .filter(
      (i) =>
        (!f.category || i.category === f.category) &&
        (!f.type || i.type === f.type - 1) &&
        (!f.rarity || i.tier === f.rarity - 1) &&
        (!f.job || !i.gear || R.compatible(h, i.gear)) &&
        (!f.locked || locked(h, i)),
    )
    .sort(
      (a, b) =>
        [
          b.tier - a.tier,
          (b.gear?.level ?? 0) - (a.gear?.level ?? 0),
          (b.gear?.plus ?? 0) - (a.gear?.plus ?? 0),
          b.id - a.id,
        ][f.sort] || b.id - a.id,
    )
}
// Keep the shop, bag, inspection and trade silhouettes identical.
const stackArt = new Map([
  [
    -2,
    `<path fill="#af153b" stroke="#ffe4b6" stroke-width="2" d="M23 6H41V20L52 29L56 45L48 56H16L8 45L12 29L23 20Z"/>
    <path fill="#f63353" d="M15 31L30 24L49 31L53 44L20 51L11 44Z"/>
    <path fill="#ffca59" d="M20 5H44V12H20ZM20 16H44V20H20Z"/>
    <path fill="#fffbe1" d="M29 26H35V33H42V39H35V46H29V39H22V33H29Z"/>`,
  ],
  [
    -4,
    `<path fill="#8393b6" stroke="#ffefcf" stroke-width="2" d="M5 34L34 12L53 17L59 33L29 54L5 49Z"/>
    <path fill="#e1f2ff" d="M6 34L34 13L52 17L25 39Z"/>
    <path fill="#495674" d="M25 39L52 17L58 32L29 53Z"/>
    <path fill="#b1c9db" d="M28 40L51 21L50 26L33 41Z"/>
    <path fill="#fff" d="M34 6L36 15L45 17L36 19L34 28L32 19L23 17L32 15Z"/>`,
  ],
  [
    -14,
    `<circle cx="32" cy="31" r="23" stroke="#ffc756" stroke-width="3" fill="#462876"/>
    <path fill="#965ed9" d="M14 32Q15 9 38 12L50 25L40 44L24 46Z"/>
    <path fill="#fff4be" d="M32 12L37 26L49 31L37 35L32 50L28 35L16 31L28 26Z"/>
    <ellipse cx="32" cy="32" rx="32" ry="10" fill="none" stroke="#ffd878" stroke-width="2" transform="rotate(-34 32 32)"/>
    <path fill="#fff" d="M49 3L51 10L58 12L51 14L49 21L47 14L40 12L47 10Z"/>`,
  ],
])
export function itemIcon(h: Hero, i: Entry) {
  if (i.type >= 9) return lifeArt(i.type, i.tier)
  const shape = stackArt.get(i.id)
  return shape
    ? `<svg viewBox="0 0 64 64" aria-hidden="true">${shape}</svg>`
    : art(i.type, i.tier, i.gear?.job ?? h.role)
}
export function itemSlot(
  h: Hero,
  i: Entry,
  attrs: string,
  selected = false,
  lock = locked(h, i),
  { price, pending, bagItem }: { price?: number; pending?: string; bagItem?: boolean } = {},
) {
  const g = i.gear
  return `<button type="button" class="tile" aria-label="${i.name}" style="--tone:${frame[i.tier]}" ${attrs} aria-pressed="${selected}">${bagItem && g && upgrade(h, g) ? '<span class="gearUp" aria-label="Upgrade">▲</span>' : ''}${itemIcon(h, i)}${lock ? '<b>🔒</b>' : ''}${g?.worn ? '<i>E</i>' : ''}${g?.plus || i.qty ? '<u>' + (i.qty ? '×' + i.qty : '+' + g!.plus) + '</u>' : ''}${price ? '<small>' + price + 'G</small>' : ''}${pending ? '<span class="pendingBadge">' + pending + '</span>' : ''}</button>`
}
function tile(h: Hero, i: Entry, id: number, slot = false) {
  return itemSlot(
    h,
    i,
    `title="${i.name}" data-${slot ? 'slot' : i.gear ? 'piece' : 'stack'}="${slot ? i.type : i.id}"`,
    id === i.id,
    undefined,
    { bagItem: !slot },
  )
}
export function gearDetails(h: Hero, g: R.Gear) {
  const job = classRestriction(g, h.role)
  const badge = job
    ? '<b class="classSeal' + (job === h.role ? '' : ' wrong') + '">' + job + ' Only</b>'
    : 'All Classes'
  const set = gearSet(g, h.role)
  if (!set) return badge + compare(h, g)
  const pieces = setSlots.map((_, i) => {
    const piece = R.worn(h, i)
    return !!piece && gearSet(piece, h.role) === set
  })
  const n = pieces.filter(Boolean).length
  return (
    badge +
    compare(h, g) +
    `<div class="gearSet"><strong>SET: ${set.name.toUpperCase()} (${n}/3)</strong>
  <div class="setPieces">${setSlots.map((label, i) => '<span class="' + (pieces[i] ? 'lit' : '') + '">' + (pieces[i] ? '✓ ' : '◇ ') + label + '</span>').join('')}</div>
  <div class="${n >= 2 ? 'lit' : ''}">(2) ${bonusText(set.two)}</div>
  <div class="${n >= 3 ? 'lit' : ''}">(3) ${bonusText(set.three)}</div></div>`
  )
}
function summary(h: Hero) {
  const active = activeSet(h.role, h.growth.gear)
  const stats = R.derived(h)
  return `<div class="setStats"><span>Evasion (Miss) <b>${stats.evade.toFixed(1)}%</b></span><span>Lifesteal <b>${stats.lifesteal}%</b></span></div>
 <div class="gearSet activeSets"><strong>Active Set Bonuses</strong>${active ? `<div class="lit">${active.set.name} (${active.count}/3)</div><div>${bonusText(active.bonuses)}</div>` : '<div>Equip two pieces of the same set.</div>'}</div>`
}
export function itemTooltip(i: Entry, h?: Hero) {
  const g = i.gear
  return `<strong style="color:${rarityInk[i.tier]}">${i.name}</strong> · ${R.rarity[i.tier]} · ${typeNames[i.type]} ${g ? 'Lv ' + g.level + ' · +' + g.plus + '<section>' + diff(g) + '</section>' + (h ? gearDetails(h, g) : '') : '×' + i.qty + ' · ' + i.description}`
}
function diff(i: R.Gear, other?: R.Gear) {
  const v = R.value(i),
    o = other && R.value(other)
  return R.statKeys
    .map((k) => {
      const d = Math.round((v[k] - (o?.[k] ?? 0)) * 100) / 100
      return v[k]
        ? `<div>${k.toUpperCase()} +${v[k]}${R.statUnit(k)} ${o && d ? `<span class="${d > 0 ? 'gain' : 'loss'}">${d > 0 ? '▲ +' : '▼ '}${d}</span>` : ''}</div>`
        : ''
    })
    .join('')
}
function inspect(h: Hero, i: Entry) {
  const g = i.gear,
    lock = locked(h, i),
    current = g && R.worn(h, g.slot)
  const action =
    i.id <= -firstStack
      ? i.type >= 10 && i.type !== 13
        ? `<button class="primary" data-life-use="${-i.id - firstStack}" ${lock ? 'disabled' : ''}>${i.type === 14 ? 'Drink' : i.type === 10 ? 'Eat meal' : i.type === 11 ? 'Open pouch' : 'Refine ore'}</button>`
        : ''
      : i.type === 6
        ? `<button data-drink="${-i.id}">Use potion</button>`
        : i.id === -14
          ? '<button data-tab="summoning">Summon</button>'
          : i.id === -7
            ? '<button data-stable="openBox">Open Mount Box</button>'
            : i.id <= -8 && i.id >= -10
              ? `<button data-stable="seal" data-index="${-i.id - 8}">Use seal</button>`
              : i.id === -6
                ? '<button data-act="brew">Brew potion · 5 gold</button><button data-act="forge">Temper · 2 crystals</button>'
                : i.type === 8
                  ? '<button data-tab="stable">Stables</button>'
                  : '<button data-tab="forge">Open forge</button>'
  return `<div class="inspect itemInfo"><div class="frameArt" style="--tone:${frame[i.tier]}">${itemIcon(h, i)}<button data-lock="${i.id}" title="${lock ? 'Unlock' : 'Lock'} item">${lock ? '🔒' : '🔓'}</button></div>
 <h3 style="color:${rarityInk[i.tier]}">${i.name}</h3><em>${R.rarity[i.tier]}</em> ${g ? 'Item Lv. ' + g.level + ' · +' + g.plus : '×' + i.qty} · ${g ? gearDetails(h, g) : 'All Classes'}
 <p>${i.description}</p>
 ${
   g
     ? `<div class="bonuses">${diff(g)}<small>${R.breakdown(g)}</small></div>
 <div class="choices"><button class="primary" data-${g.worn ? 'remove' : 'wear'}="${g.id}" ${current?.locked ? 'disabled title="Unlock equipped item first"' : !R.compatible(h, g) ? 'disabled title="Wrong class"' : ''}>${g.worn ? 'Unequip' : 'Equip'}</button>
 <button data-enhance="${g.id}" ${g.plus === 10 ? 'disabled' : ''}>Enhance (+${g.plus})</button></div>`
     : action
 }
 <div class="choices"><button data-lock="${i.id}">${lock ? 'Unlock' : 'Lock'}</button>${g ? `<button data-sell="${i.id}" ${lock ? 'disabled title="Unlock item first"' : g.worn ? 'disabled title="Unequip first"' : ''}>Sell · ${R.sale(g)} g</button>` : ''}</div></div>`
}
export function bag(h: Hero, f: Filters, id: number, confirm: string, expanding = false) {
  const cap = h.bagCapacity,
    cost = R.expansionPrice(cap),
    next = R.expansionPrice(cap + 5)
  const items = filtered(h, f),
    selected = items.find((i) => i.id === id),
    g = h.growth,
    junk = R.junk(h),
    stats = R.derived(h)
  const select = (key: 'type' | 'rarity' | 'job' | 'sort', labels: string[]) =>
    `<select aria-label="${key}" data-choice="${key}">${labels.map((v, j) => `<option value="${j}" ${j === f[key] ? 'selected' : ''}>${v}</option>`).join('')}</select>`
  return `<div class="pack"><section class="vault"><div class="rail">${categories.map((c, i) => `<button title="${c}" aria-label="${c}" data-category="${i}" aria-pressed="${i === f.category}">${i ? art([0, 6, 0, 7, 8][i], 0) : '∞'}</button>`).join('')}</div>
 <div class="shelf"><h3>${categories[f.category]} <small>${g.gear.length} / ${cap} gear slots</small>${cost ? `<button data-expand>+ Expand Bag (+5 Slots · ${cost} G)</button>` : '<small>MAX CAPACITY (100/100)</small>'}</h3>
 <div class="sorting">${select('type', ['All Types', ...typeNames])}${select('rarity', ['All Rarities', ...R.rarity])}${select('job', ['All Classes', 'My Class'])}<button data-locked aria-pressed="${f.locked}" title="Locked only">🔒</button>${select('sort', ['Rarity ↓', 'Item Level ↓', 'Enhancement ↓', 'Newest'])}</div>
 <div class="gridBag" data-scrollable="true">${items.map((i) => tile(h, i, id)).join('')}${'<div class="empty"></div>'.repeat(Math.max(0, cap - items.length))}</div></div>
 <div class="wallet"><div>◉ ${h.gold} Gold　◆ ${g.stones} Stones　✦ ${g.stars} Starlight<small>HP <span id="bagHP">${Math.ceil(h.hp)}</span>/${stats.hp}　MP <span id="bagMP">${Math.floor(h.mp)}</span>/${stats.mana}　ATK ${stats.atk}　DEF ${stats.def}</small></div><button data-junk ${junk.length ? '' : 'disabled'}>Clear Junk</button></div></section>
 <section class="viewer">${selected ? inspect(h, selected) : '<div class="prompt"><strong>◇</strong><h3>Select an item to inspect</h3>Click or tap any slot in your bag to view stats, compare gear, lock items, enhance, or use potions.</div>'}</section></div>
 ${expanding && cost ? `<div class="decision" role="alertdialog"><section>${closeButton('Cancel', 'data-cancel')}<h3>Expand Bag · ${cap} → ${cap + 5}</h3><p>Balance ${h.gold} Gold · Cost ${cost} Gold</p><p>${next ? 'Next tier · ' + next + ' Gold' : 'Final expansion'}</p><div class="choices"><button data-cancel>Cancel</button><button data-purchase="${cap}" ${h.gold < cost ? 'disabled' : ''}>${h.gold < cost ? 'Not enough gold' : 'Confirm · ' + cost + ' G'}</button></div></section></div>` : ''}
 ${confirm ? `<div class="decision" role="alertdialog"><section>${closeButton('Cancel', 'data-cancel')}Sell ${junk.length} unlocked, unequipped Common items at +0 for ${junk.reduce((n, i) => n + R.sale(i), 0)} gold?<div class="choices"><button data-cancel>Cancel</button><button data-clear="${confirm}">Sell junk</button></div></section></div>` : ''}`
}
export function sheet(h: Hero, slot: number, attributes: string) {
  const stats = R.derived(h),
    base = R.derived(h, undefined, false)
  const job = {
    Warrior: 'Vanguard Knight',
    Archer: 'Windstrider Ranger',
    Mage: 'Arcane Scholar',
    Assassin: 'Nightblade Rogue',
  }[h.role]
  const equipped = R.worn(h, slot),
    swap = h.growth.gear.filter((i) => !i.worn && i.slot === slot && R.compatible(h, i))
  const column = (slots: number[]) =>
    `<div class="sockets">${slots
      .map((s) => {
        const i = R.worn(h, s)
        return i
          ? tile(h, entry(h, i), s === slot ? i.id : 0, true)
          : `<button data-slot="${s}" aria-label="${R.slots[s]}" title="${R.slots[s]}" class="tile ghost" aria-pressed="${s === slot}">${art(s, 0)}</button>`
      })
      .join('')}</div>`
  return `<div class="pack"><section class="figure"><div class="identity"><div><strong>${h.name}</strong>　<em>LV. ${h.level}</em><small>${h.advancedJobId ? jobName(h) : `${h.role.toUpperCase()} · ${h.level >= 10 ? 'Grandmaster ' : h.level >= 6 ? 'Elite ' : h.level >= 3 ? 'Veteran ' : ''}${job}`}</small></div><b>✦ CP ${stats.cp}</b></div>
 <progress value="${h.xp}" max="${needed(h.level)}"></progress>
 <div class="stage">${column([0, 2, 1])}<div id="paper"></div>${column([3, 5, 4])}</div>
 <div class="readout"><span>HP ${stats.hp}</span><span>MP ${stats.mana}</span><span>Attack ${stats.atk} (+${Math.round((stats.atk - base.atk) * 100) / 100})</span><span>Defense ${stats.def} (+${Math.round((stats.def - base.def) * 100) / 100})</span><span>Crit ${stats.crit.toFixed(1)}%</span><span>SPD ${stats.speed.toFixed(1)}%</span></div>
 <small>✧ ${h.growth.ranks.slice(5).filter(Boolean).length} active passives　·　${h.xp} / ${needed(h.level)} XP</small>
 <div class="choices"><button data-best class="primary">✦ Auto-Equip Best</button><button data-strip>Unequip All</button></div></section>
 <section class="viewer">${h.meal ? '<span class="activeDish">' + dishes[h.meal.index].meal + ' · ' + dishes[h.meal.index].effect + '</span>' : ''}${summary(h)}${
   slot < 0
     ? attributes
     : `<button data-attributes>Upgrade Stats · ${R.points(h)} pts</button>${equipped ? inspect(h, entry(h, equipped)) : ''}
 <h3>Quick Swap · ${R.slots[slot]} (${swap.length})</h3>${swap.map((i) => `<button class="swap" data-wear="${i.id}" ${equipped?.locked ? 'disabled' : ''}>${itemIcon(h, entry(h, i))}<span style="color:${rarityInk[i.tier]}">${R.itemName(i, h.role)} +${i.plus}<small>Lv. ${i.level} · ${diff(i, equipped)}</small></span></button>`).join('') || '<small>No compatible gear in your bag.</small>'}`
 }</section></div>`
}
