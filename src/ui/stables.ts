import { closeButton } from './close.ts'
import type { Hero } from '../game.ts'
import {
  atStable,
  lesson,
  roster as mounts,
  colors,
  rarities,
  tierOf,
  rates,
  bannerPools as pools,
  seals,
  odds,
  ranks,
  mountRecipe,
  mountSkills,
  signatures,
  sealPrices,
  type StableAction,
} from '../mounts.ts'

const action = (what: StableAction, label: string, i = 0) =>
  `<button data-stable="${what}" data-index="${i}">${label}</button>`
export function collection(h: Hero, filter: string, full: boolean, index = 8, confirm = 0, hub = false) {
  if (hub && index > 9) index = 8
  const near = atStable(h) && h.level >= 3
  const loan = lesson(h) === 'fly' && !h.mounts.some((i) => i >= 6)
  const intro =
    h.bridle === 2 && lesson(h) !== 'pilot' && !loan
      ? ''
      : `<h3>First Bridle · ${h.level < 3 ? 'Level 3' : !h.bridle ? 'Talk to the Stable Master' : h.bridle === 1 ? (h.straps === 3 ? 'Return for your Strider' : 'Meadow straps ' + (h.straps ?? 0) + '/3') : 'Complete ✓'}</h3>
 ${lesson(h) === 'pilot' || loan ? '<p>Your Meadow Strider is a swift ground mount. Winged and levitating mounts can take to the skies. ' + (h.mounts.some((i) => i >= 6) ? 'Use your own flyer.' : 'Take this temporary Trial Stormwing Griffin to master aerial flight!') + '</p>' : ''}
 ${loan ? '<p>Trial Stormwing Griffin · F to fly until scouting ends</p>' : ''}
 ${lesson(h) === 'straps' ? '<button data-route="bridle">Gather bridle straps</button>' : ''}
 ${!near ? '<button data-route="stable">Navigate to Stable Master</button>' : !h.bridle ? action('stable', 'Accept First Bridle') : ''}
`
  const pulls = ` ${h.boxes ? action('openBox', 'Open Novice Mount Box · Meadow Strider') : ''}
 <div class="sealRow">${seals.map((name, i) => (h.seals[i] ? action('seal', 'Open ' + name + ' Seal ×' + h.seals[i], i) : '')).join('')}</div>`
  if (!full && !hub)
    return (
      intro +
      '<button data-tab="stable">View mounts · V</button><button data-tab="summoning">Summon</button>'
    )

  const m = mounts[index],
    owned = h.mounts.includes(index),
    skills = mountSkills[index],
    recipe = mountRecipe(h, index)
  if (!hub)
    return `<div class="roost"><section><div class="sealRow">${['All', 'M', 'S', 'A', 'B', 'C'].map((f) => `<button data-filter="${f}" aria-pressed="${filter === f}">${f}</button>`).join('')}</div>
<button data-tab="summoning">Get More Mounts → Summon</button><div class="roster">${mounts.map((a, i) => (filter !== 'All' && filter !== a.rank ? '' : `<article style="--tier:${colors[tierOf(i)]};order:${h.mounts.includes(i) ? 0 : 1}" data-tier="${a.rank}" class="${i === index ? 'chosen' : ''}"><button data-mount="${i}"><b>${rarities[tierOf(i)]}</b> ${a.name}<small>${i >= 6 ? 'Flying' : 'Ground'} · +${a.speed}% · ${h.equipped === i ? 'Equipped' : h.mounts.includes(i) ? 'Owned' : 'Locked'}</small></button>${h.mounts.includes(i) && h.riding < 0 ? action('summon', 'Ride', i) : ''}</article>`)).join('')}</div>
${lesson(h) || !h.mounts.length ? intro : ''}</section>
<section class="exhibit" style="--tier:${colors[tierOf(index)]}" data-tier="${m.rank}">
<h3>${rarities[tierOf(index)]} ✦ ${m.name}</h3>
<div id="mountStage"></div>
<div class="sealRow"><button data-demo="run">Idle / Run</button><button data-demo="flight" ${index < 6 ? 'disabled' : ''}>${index < 6 ? 'Ground Only' : 'Preview Flight'}</button>${skills.length ? `<button class="primary" data-demo="${skills[0]}">Preview Skill</button>` : ''}</div>
<div class="sealRow">${skills.map((id, j) => `<button data-demo="${id}" title="${signatures[id].desc}">${j ? 'T' : 'G'} · ${signatures[id].name}<small>${signatures[id].desc} · ${signatures[id].cd}s</small></button>`).join('') || '<p>No Active Skill (Basic Mount)</p>'}</div>
${owned ? (h.riding >= 0 ? '<button id="unride">Dismount</button>' : (h.equipped === index ? 'Equipped' : action('equip', 'Equip', index)) + `<button data-ride="summon" data-index="${index}">Ride now</button>`) : 'Locked · ' + m.source}
</section></div>`
  return `<section class="orbBanner"><div class="orbGem" aria-hidden="true">✧</div><small>✦ ALL ${pools.flat().length} MOUNTS ✦</small><h3>Astral Mount Orb ×${h.orbs}</h3>
<p>Epic+ in ${10 - h.epicPity} pulls · Legendary+ in ${50 - h.legendPity}</p>
<button id="rates">Rates / Info</button><button class="primary" data-stable="orb" data-index="0" ${!h.orbs || h.level < 3 ? 'disabled' : ''}>Summon 1×</button>
<p>Earn from dispatches, contracts and elites · 500 gold at the Quartermaster${h.level < 3 ? ' · Unlocks at Lv 3' : ''}</p>
<dialog id="rateInfo">${closeButton('Close rates', 'id="closeRates"')}<h3>Astral rates</h3>
${pools.map((ids, t) => `<h4 style="color:${colors[t]}">${rarities[t]} · ${rates[t].toFixed(1)}%</h4>${ids.map((i) => '<p>' + mounts[i].name + ' · ' + rates[t] + '% ÷ ' + ids.length + ' ≈ ' + (rates[t] / ids.length).toFixed(4) + '%</p>').join('')}`).join('')}
<p>After 9 misses, lower rolls upgrade to Epic. After 49, lower rolls upgrade to Legendary. Each counter resets on its tier or higher. Duplicates grant 50 / 100 / 200 / 350 / 450 gold by tier.</p></dialog></section>
<button data-tab="stable">View collection</button><h3>Boxes & seals</h3>${!near ? '<button data-route="stable">Navigate to Stable Master</button>' : ''}${pulls}<h3>Seal odds</h3><p>Seal grades follow forge recipes. C includes Strider, Tuskboar and Scarab. B includes Direwolf, Salamander and War-Bear. A includes Griffin and Phoenix.</p>
${seals.map((name, i) => `<p>${name} · ${odds[i].map((v, j) => (v ? ranks[j] + ' ' + v + '%' : '')).join(' ')}${near ? action(i === 2 ? 'craftSeal' : 'buySeal', i === 2 ? 'Craft · 8 Dragon Shards' : 'Buy · ' + sealPrices[i] + ' gold', i) : ''}</p>`).join('')}

<h3>Mount forge</h3><div class="sealRow">${mounts
    .slice(0, 10)
    .map((a, i) => `<button data-recipe="${i}" aria-pressed="${index === i}">${a.name}</button>`)
    .join('')}</div>
<h3>${m.name}</h3>${
    owned
      ? '<p>Owned</p>'
      : `<div class="recipe">
${'cost' in m && near ? action('buyMount', 'Buy · ' + m.cost + ' Gold', index) : ''}
<strong style="--rate:${recipe.rate}%">${recipe.rate}% Success Chance</strong>
<div>${recipe.costs
          .filter((c) => c[2])
          .map(([name, n, v]) => `<span class="${n < v ? 'short' : ''}">${name} <b>${n} / ${v}</b></span>`)
          .join('')}</div>
${recipe.rate < 100 ? '<p>Low Success Rate: On failure, Gold and crafting materials are consumed!</p>' : ''}
${near ? `<button data-attempt ${recipe.ready ? '' : 'disabled'}>Craft Mount</button>` : 'Visit Stable Master to craft'}
${index >= 8 ? '<small>Ancient Dragon Core · Titan 14% · Ironwood elites 1.2%</small>' : ''}
</div>`
  }

${
  confirm
    ? `<div class="decision" role="alertdialog"><section>${closeButton('Cancel crafting', 'data-abort')}<h3>${m.name} · ${recipe.rate}%</h3>${recipe.costs
        .filter((c) => c[2])
        .map(([name, , v]) => v + ' ' + name)
        .join(
          ' · ',
        )}<p>Failure consumes everything listed. This cannot be undone.</p><button data-abort>Cancel</button><button data-attempt>${confirm === 1 ? 'I accept the risk' : 'Spend materials & craft'}</button></section></div>`
    : ''
}`
}

export function ritual(
  index: number,
  message: string,
  preview: (el: HTMLElement) => void,
  again: () => void,
  equip: () => void,
  reduced: boolean,
) {
  const dialog = document.createElement('dialog'),
    t = tierOf(index),
    m = mounts[index]
  dialog.id = 'ritual'
  dialog.style.setProperty('--glow', colors[t])
  dialog.className = t === 4 ? 'mythic' : ''
  dialog.innerHTML = `<button id="skip">Skip</button><div class="runes">✦ ◇ ✧ ◇ ✦ ◇ ✧ ◇</div>
 ${Array.from({ length: 20 }, (_, i) => '<i style="--angle:' + i * 18 + 'deg"></i>').join('')}
 <div class="pillar"></div><div class="wave"></div>
 <section>${closeButton('Close reward', 'id="dismiss"')}<strong>${rarities[t]} · +${m.speed}%</strong><h2>${m.name}</h2>
 <div id="prize"></div><p>${mountSkills[index].map((n) => signatures[n].name + ' · ' + signatures[n].desc).join(' / ')}</p>
 <b>${message.includes(' duplicate') ? 'Duplicate Converted · ' + message.split(' · ').at(-1) : 'NEW!'}</b>
 <footer><button id="equipPrize">Equip Now</button><button id="again">Summon Again</button></footer></section>`
  document.body.append(dialog)
  dialog.showModal()
  const show = () => {
    dialog.classList.add('shown')
    preview(dialog.querySelector('#prize')!)
    dialog.querySelector<HTMLButtonElement>('#dismiss')!.focus()
  }
  const timer = setTimeout(show, reduced ? 0 : t === 4 ? 1820 : 1500)
  dialog.onclose = () => {
    clearTimeout(timer)
    dialog.remove()
  }
  dialog.onkeydown = (e) => e.stopPropagation()
  dialog.querySelector<HTMLButtonElement>('#skip')!.onclick = () => {
    clearTimeout(timer)
    show()
  }
  dialog.querySelector<HTMLButtonElement>('#dismiss')!.onclick = () => dialog.close()
  dialog.querySelector<HTMLButtonElement>('#again')!.onclick = () => {
    dialog.close()
    again()
  }
  dialog.querySelector<HTMLButtonElement>('#equipPrize')!.onclick = () => {
    dialog.close()
    equip()
  }
}
