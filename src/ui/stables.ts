import type { Hero } from '../game.ts'
import {
  atStable,
  lesson,
  mounts,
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
export function collection(h: Hero, filter: string, full: boolean, index = 8, confirm = 0) {
  const near = atStable(h) && h.level >= 3
  const loan = lesson(h) === 'fly' && !h.mounts.some((i) => i >= 6)
  const intro = `<h3>First Bridle · ${h.level < 3 ? 'Level 3' : !h.bridle ? 'Talk to the Stable Master' : h.bridle === 1 ? (h.straps === 3 ? 'Return for your pony' : 'Meadow straps ' + (h.straps ?? 0) + '/3') : 'Complete ✓'}</h3>
 ${lesson(h) === 'pilot' || loan ? '<p>Your Meadow Pony is a swift ground mount. Only A-rank flyers and S-rank dragons can take to the skies. ' + (h.mounts.some((i) => i >= 6) ? 'Use your own flyer.' : 'Take this temporary Trial Storm Gryphon to master aerial flight!') + '</p>' : ''}
 ${loan ? '<p>Trial Storm Gryphon · F to fly until scouting ends</p>' : ''}
 ${lesson(h) === 'straps' ? '<button data-route="bridle">Gather bridle straps</button>' : ''}
 ${!near ? '<button data-route="stable">Navigate to Stable Master</button>' : !h.bridle ? action('stable', 'Accept First Bridle') : ''}
 ${h.boxes ? action('openBox', 'Open Novice Mount Box · Meadow Pony') : ''}
 <div class="sealRow">${seals.map((name, i) => (h.seals[i] ? action('seal', 'Open ' + name + ' Seal ×' + h.seals[i], i) : '')).join('')}</div>`
  if (!full) return intro + '<button data-tab="stable">View mounts & seals · V</button>'

  const m = mounts[index],
    owned = h.mounts.includes(index),
    skills = mountSkills[index],
    recipe = mountRecipe(h, index)
  return `<div class="roost"><section><div class="sealRow">${['All', 'S', 'A', 'B', 'C'].map((f) => `<button data-filter="${f}" aria-pressed="${filter === f}">${f}</button>`).join('')}</div>
<div class="roster">${mounts.map((a, i) => (filter !== 'All' && filter !== a.rank ? '' : `<article data-tier="${a.rank}" class="${i === index ? 'chosen' : ''}"><button data-mount="${i}"><b>${a.rank}</b> ${a.name}<small>${i >= 6 ? 'Flying' : 'Ground'} · +${a.speed}% · ${h.equipped === i ? 'Equipped' : h.mounts.includes(i) ? 'Owned' : 'Locked'}</small></button>${h.mounts.includes(i) && h.riding < 0 ? action('summon', 'Summon', i) : ''}</article>`)).join('')}</div>
${intro}<h3>Seal odds</h3>
${seals.map((name, i) => `<p>${name} · ${odds[i].map((v, j) => (v ? ranks[j] + ' ' + v + '%' : '')).join(' ')}${near ? action(i === 2 ? 'craftSeal' : 'buySeal', i === 2 ? 'Craft · 8 Dragon Shards' : 'Buy · ' + sealPrices[i] + ' gold', i) : ''}</p>`).join('')}
</section>
<section class="exhibit" data-tier="${m.rank}">
<h3>${m.rank} ✦ ${m.name}</h3>
<div id="mountStage"></div>
<div class="sealRow"><button data-demo="run">Idle / Run</button><button data-demo="flight" ${index < 6 ? 'disabled' : ''}>${index < 6 ? 'Ground Only' : 'Preview Flight'}</button>${skills.length ? `<button class="primary" data-demo="${skills[0]}">Preview Skill</button>` : ''}</div>
<div class="sealRow">${skills.map((id, j) => `<button data-demo="${id}" title="${signatures[id].desc}">${j ? 'T' : 'G'} · ${signatures[id].name}<small>${signatures[id].desc} · ${signatures[id].cd}s</small></button>`).join('') || '<p>No Active Skill (Basic Mount)</p>'}</div>
${
  owned
    ? `<p>${m.source} · Owned</p>${h.equipped === index ? 'Equipped' : action('equip', 'Equip', index)}`
    : `<div class="recipe">
${'cost' in m && near ? action('buyMount', 'Buy · ' + m.cost + ' Gold', index) : ''}
<strong style="--rate:${recipe.rate}%">${recipe.rate}% Success Chance</strong>
<div>${recipe.costs
        .filter((c) => c[2])
        .map(([name, n, v]) => `<span class="${n < v ? 'short' : ''}">${name} <b>${n} / ${v}</b></span>`)
        .join('')}</div>
${recipe.rate < 100 ? '<p>Low Success Rate: On failure, Gold and crafting materials are consumed!</p>' : ''}
${near ? `<button data-attempt ${recipe.ready ? '' : 'disabled'}>Craft Mount</button>` : '<button data-route="stable">Visit Stable Master to craft</button>'}
${index >= 8 ? '<small>Ancient Dragon Core · Titan 14% · Ironwood elites 1.2%</small>' : ''}
</div>`
}
</section></div>
${
  confirm
    ? `<div class="decision" role="alertdialog"><section><h3>${m.name} · ${recipe.rate}%</h3>${recipe.costs
        .filter((c) => c[2])
        .map(([name, , v]) => v + ' ' + name)
        .join(
          ' · ',
        )}<p>Failure consumes everything listed. This cannot be undone.</p><button data-abort>Cancel</button><button data-attempt>${confirm === 1 ? 'I accept the risk' : 'Spend materials & craft'}</button></section></div>`
    : ''
}`
}
