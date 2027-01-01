import type { Hero } from '../game.ts'
import { activeSet } from '../equipment.ts'
import { compatible, derived, itemName, worn, type Gear, value } from '../progression.ts'

// Keep inventory, enhancement, set activation and class rules on one stat path.
// Stock and trade serials need not be unique in the local inventory.
function swap(h: Hero, g: Gear) {
  const gear = h.growth.gear.filter((v) => v.worn && v.slot !== g.slot)
  gear.push({ ...g, worn: true })
  return { ...h, growth: { ...h.growth, gear } }
}
export function upgrade(h: Hero, g: Gear) {
  return !g.worn && compatible(h, g) && (!worn(h, g.slot) || derived(swap(h, g)).cp > derived(h).cp)
}
const labels = {
  atk: 'Attack',
  def: 'Defense',
  hp: 'Max HP',
  mana: 'Max MP',
  crit: 'Crit Rate',
  damage: 'Crit Damage',
  speed: 'Attack Speed',
  evade: 'Evasion',
  lifesteal: 'Lifesteal',
}
export function compare(h: Hero, g: Gear) {
  if (g.worn || !compatible(h, g)) return ''
  const current = worn(h, g.slot),
    next = swap(h, g),
    a = derived(h),
    b = derived(next)
  const old = activeSet(h.role, h.growth.gear),
    fresh = activeSet(h.role, next.growth.gear)
  const before = current && value(current),
    after = value(g)
  let html =
    '<div class="gearDelta"><strong>' +
    (current
      ? 'vs Equipped: ' + itemName(current, h.role) + ' +' + current.plus
      : 'Comparing vs Empty Slot') +
    '</strong>'
  for (const key of Object.keys(labels) as (keyof typeof labels)[]) {
    const d = Math.round((b[key] - a[key]) * 100) / 100
    const unit = ['atk', 'def', 'hp', 'mana'].includes(key) ? '' : '%'
    const bonus = key === 'mana' ? 'mp' : key
    const base = bonus === 'speed' ? 'spd' : bonus
    // Unchanged stats are relevant only when either piece or set contributes them.
    const itemStat = base !== 'evade' && base !== 'lifesteal' && base !== 'damage'
    if (
      !d &&
      !old?.bonuses[bonus] &&
      !fresh?.bonuses[bonus] &&
      !(itemStat && (before?.[base] || after[base]))
    )
      continue
    const lost =
      d < 0 &&
      (b[key] === 0 ||
        ((key === 'lifesteal' ||
          key === 'evade' ||
          key === 'crit' ||
          key === 'damage' ||
          key === 'speed') &&
          old?.bonuses[bonus] &&
          !fresh?.bonuses[bonus]))
    const change = d > 0 ? '+' + d + unit + ' ▲' : d < 0 ? d + unit + ' ▼' : '='
    const text = lost
      ? 'Loses: ' + d + unit + ' ' + labels[key] + ' ▼'
      : labels[key] + ' ' + b[key] + unit + ' (' + change + ')'
    html += '<span class="' + (d > 0 ? 'up' : d < 0 ? 'down' : 'same') + '">' + text + '</span>'
  }
  if (old && (old.set !== fresh?.set || old.count > fresh.count))
    html += '<strong class="down">Warning: Breaks ' + old.set.name + ' (' + old.count + '/3) ▼</strong>'
  if (fresh && (fresh.set !== old?.set || fresh.count > old.count))
    html += '<strong>Equipping activates: ' + fresh.set.name + ' (' + fresh.count + '/3) ▲</strong>'
  return html + '</div>'
}
