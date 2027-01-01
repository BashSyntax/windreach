import { floorSeconds, spireFloor, towerBlocked, type Spire } from '../spire.ts'
import type { Hero, Snapshot } from '../game.ts'
import './spire.css'

const mark = `<svg class="spireMark" viewBox="0 0 240 160" fill="none" aria-hidden="true">
<defs>
<linearGradient id="spireGold" x2="0" y2="1"><stop stop-color="#fff5bd"/><stop offset="1" stop-color="#b07132"/></linearGradient>
<g id="spireWing" fill="#261f33" stroke="#d7a65c" stroke-linejoin="round">
<path d="M120 144L111 129 102 122 98 103 84 102 78 94 67 94 64 85 90 85 95 80 120 80"/>
<path d="M68 84V62L75 46 81 62V84M65 63H84L81 69H68ZM87 84V48L94 30 101 48V82M84 50H104L101 56H87Z"/>
<path fill="#ffdf85" d="M73 73H76V83H73ZM92 62H95V77H92Z"/>
<path d="M57 92L51 109 48 99ZM75 111L73 128 69 118ZM41 68L37 80 34 72Z"/>
</g></defs>
<g stroke="#f8cb73"><circle cx="120" cy="76" r="61" opacity=".5"/><circle cx="120" cy="76" r="56" opacity=".33"/>
<path opacity=".5" d="M5 78H235M120 4L192 76 120 148 48 76Z"/></g>
<use href="#spireWing"/><use href="#spireWing" transform="translate(240 0) scale(-1 1)"/>
<g stroke="url(#spireGold)" stroke-width="1.6" fill="#1b172c"><path d="M106 93V48L120 18 134 48V93Z"/>
<path d="M100 48H140L133 58H107ZM96 86H144L135 96H105ZM109 97L120 138 131 97Z"/></g>
<path fill="url(#spireGold)" d="M120 2L123 13 133 16 123 19 120 31 117 19 107 16 117 13ZM117 39H123V48H117ZM120 62L124 68V85H116V68ZM28 44L31 51 38 54 31 56 28 63 26 56 19 54 26 51ZM209 36L212 43 219 46 212 48 209 55 207 48 200 46 207 43Z"/>
</svg>`

export function towerEntry(h: Hero) {
  const best = h.highestTowerFloor ?? 0
  const last = Math.floor(best / 5) * 5
  const next = last + 5
  const f = spireFloor(next)
  const options = ['<option value="1">Floor 1</option>']
  for (let n = 5; n <= last; n += 5)
    options.push(`<option value="${n}">Floor ${n} · ${spireFloor(n).guardian}</option>`)
  return `<div id="spireEntry" hidden>
    <div class="spireArt">${mark}<small>ENDLESS ASCENT</small><h2>Sky Spire Tower</h2><p>Solo · 90 seconds per floor</p></div>
    <div class="spireBrief"><strong>Personal Best: Floor ${best}</strong>
      <div class="spireMilestone"><b>Next Milestone Boss: Floor ${next}</b>
        <div>${f.guardian} · ${f.biome}</div>
        <p>${f.gold} Gold · ${f.xp} XP · ${f.stones} Enhancement Stones</p>
        <p>First clear: +5 stones and guaranteed <span>Rare</span>, <em>Epic</em> or <b>Legendary</b> class gear.</p>
      </div>
      <label for="spireStart">Starting checkpoint</label>
      <select id="spireStart">${options.join('')}</select>
      <button class="primary" id="spireEnter" data-expedition="spire-enter">Enter Tower</button>
    </div></div>`
}

export function towerGate(h: Hero, duel: boolean) {
  const button = document.querySelector<HTMLButtonElement>('#spireEnter')
  if (!button) return
  const reason = towerBlocked(h, duel)
  button.disabled = !!reason
  if (button.textContent !== (reason || 'Enter Tower')) button.textContent = reason || 'Enter Tower'
}

function result(s: Spire) {
  const clear = s.status === 'cleared'
  if ((clear && !s.prize) || (!clear && s.status !== 'timeout' && s.status !== 'defeat')) return ''
  const loot = s.prize ?? s.total
  const detail = clear
    ? s.prize?.item || 'Chest collected'
    : `Highest floor reached: ${s.floor} · ${loot.gear} gear earned`
  return `<article role="dialog" aria-modal="true" aria-labelledby="spireTitle" class="${clear ? 'spireClear' : ''}">
    <small>${clear ? 'Gilded Spire Reward Chest' : s.status === 'defeat' ? 'Defeated · No penalty' : 'Time expired · No penalty'}</small>
    <h2 id="spireTitle">${clear ? 'FLOOR ' + s.floor + ' CLEARED' : 'TOWER RUN COMPLETE'}</h2>
    <strong>${detail}</strong>
    <div class="spireLoot"><div><b>+${loot.gold}</b>Gold</div><div><b>+${loot.xp}</b>XP</div><div><b>+${loot.stones}</b>Enhancement Stones</div></div>
    <p>${clear ? (s.prize?.first ? 'First clear bonus included · ' : '') + 'Recover 35% HP &amp; MP on ascent' : 'Total run rewards · All loot kept'}</p>
    <div class="spireActions"><button class="primary" data-expedition="${clear ? 'spire-next' : 'spire-retry'}">${clear ? 'Next Floor (Floor ' + (s.floor + 1) + ')' : 'Retry Floor'}</button><button data-expedition="leave">${clear ? 'Leave Tower' : 'Return to Haven'}</button></div>
  </article>`
}

export function towerHud(hud: HTMLElement, frame: Snapshot, write: (id: string, html: string) => void) {
  const r = frame.encounters?.room
  const s = r?.spire
  const pill = document.getElementById('spirePill')!
  hud.classList.toggle('inSpire', !!s)
  hud.classList.toggle('spireBoss', !!s && s.floor % 5 === 0)
  if (!s || !r) {
    pill.hidden = true
    write('spireResult', '')
    return
  }
  const card = result(s)
  write('spireResult', card)
  const seconds = Math.max(0, Math.ceil(floorSeconds - r.time))
  const clock = '0' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  const f = spireFloor(s.floor)
  const label =
    s.status === 'rest'
      ? 'Ascending · ' + Math.ceil(s.rest) + 's'
      : s.status === 'cleared'
        ? 'Collecting chest…'
        : (f.boss ? 'Boss' : 'Wave ' + s.wave + '/' + f.waves) +
          ' · ' +
          clock +
          ' · Enemies: ' +
          frame.foes.filter((m) => m.hp).length
  pill.hidden = !!card
  write('spireStats', `<b>FLOOR ${s.floor}</b> · ${label}`)
}
