import { expertTitles } from './advancement.ts'
import type { Hero, Profile } from './game.ts'
import type { Gear } from './progression.ts'
import { stones } from './waystones.ts'

// Silhouettes are class-local rarity tiers. Inventory serial numbers can disappear
// on sale or transfer, and must never be used as collection keys.
export type LookSlot = 'weapon' | 'armor'
export type Looks = Record<LookSlot, number | null>
export type Cosmetics = {
  unlockedAppearances?: Record<LookSlot, number[]>
  transmog?: Looks
  hideHelmet?: boolean
  monsterKills?: number
  unlockedTitles?: TitleId[]
  activeTitleId?: TitleId | null
}

const validTier = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4
const tiers = (a?: number[]) => (Array.isArray(a) ? [...new Set(a.filter(validTier))] : [])

export function collectAppearance(p: Profile, g: Gear) {
  if ((g.job && g.job !== p.role) || !validTier(g.tier) || (g.slot !== 0 && g.slot !== 1)) return
  const collection = (p.unlockedAppearances ??= { weapon: [], armor: [] })
  const list = g.slot === 0 ? collection.weapon : collection.armor
  if (!list.includes(g.tier)) list.push(g.tier)
}

export const titles = [
  {
    id: 'adventurer',
    name: 'Windreach Adventurer',
    hint: 'Reach level 5',
    goal: 5,
    progress: (p: Profile) => p.level,
  },
  {
    id: 'beast',
    name: 'Beast Slayer',
    hint: 'Defeat 50 monsters',
    goal: 50,
    progress: (p: Profile) => p.monsterKills ?? 0,
  },
  {
    id: 'forger',
    name: 'Master Forger',
    hint: 'Enhance an item to +5',
    goal: 5,
    progress: (p: Profile) => p.growth.gear.reduce((n, g) => Math.max(n, g.plus), 0),
  },
  {
    id: 'sky',
    name: 'Sky Rider',
    hint: 'Ride a flying mount you own',
    goal: 1,
    progress: (p: Profile) =>
      Number('riding' in p && typeof p.riding === 'number' && p.riding >= 6 && p.mounts.includes(p.riding)),
  },
  { id: 'duel', name: 'Duel Champion', hint: 'Win a friendly 1v1 duel', goal: 1, progress: () => 0 },
  {
    id: 'dragon',
    name: 'Dragon Slayer',
    hint: 'Defeat the Titan or Ignis',
    goal: 1,
    progress: (p: Profile) =>
      Number(p.quest > 6 || !!p.ownedPets?.includes('golem') || !!p.claimedQuestIds?.includes('titan')),
  },
  {
    id: 'spire',
    name: 'Spire Conqueror',
    hint: 'Clear Sky Spire floor 10',
    goal: 10,
    progress: (p: Profile) => p.highestTowerFloor ?? 0,
  },
  {
    id: 'explorer',
    name: 'Grand Explorer',
    hint: 'Attune every Waystone',
    goal: stones.length,
    progress: (p: Profile) =>
      stones.reduce(
        (n, s) => n + Number(s.id === 'haven' || !!p.growth.unlockedWaystones?.includes(s.id)),
        0,
      ),
  },
  {
    id: 'angler',
    name: 'Master Angler',
    hint: 'Reach Fishing level 10',
    goal: 10,
    progress: (p: Profile) => p.life?.fishing ?? 1,
  },
  {
    id: 'delver',
    name: 'Deep Delver',
    hint: 'Reach Mining level 10',
    goal: 10,
    progress: (p: Profile) => p.life?.mining ?? 1,
  },
  {
    id: 'legend',
    name: 'Legend of Windreach',
    hint: 'Equip Legendary gear or reach Lv 30',
    goal: 30,
    progress: (p: Profile) => (p.growth.gear.some((g) => g.worn && g.tier === 4) ? 30 : p.level),
  },
  ...expertTitles,
] as const
export type TitleId = (typeof titles)[number]['id']
export const titleFor = (id: unknown) => titles.find((t) => t.id === id)
export function grantTitle(p: Cosmetics, id: TitleId) {
  const earned = (p.unlockedTitles ??= [])
  if (!earned.includes(id)) earned.push(id)
}

export function monsterDefeated(p: Profile) {
  p.monsterKills = Math.min(50, (p.monsterKills ?? 0) + 1)
  if (p.monsterKills === 50) grantTitle(p, 'beast')
}

export function refreshCosmetics(p: Profile) {
  for (const item of p.growth.gear) collectAppearance(p, item)
  for (const item of p.growth.pending) collectAppearance(p, item)
  for (const t of titles)
    if (!p.unlockedTitles?.includes(t.id) && t.progress(p) >= t.goal) grantTitle(p, t.id)
}

export function restoreCosmetics(p: Profile) {
  const old = p.unlockedAppearances
  p.unlockedAppearances = { weapon: tiers(old?.weapon), armor: tiers(old?.armor) }
  // Only legacy saves need to infer a ride from flight tutorial progress. A new
  // purchase after a borrowed ride must wait for the player's first owned flight.
  if (p.unlockedTitles === undefined && (p.sky ?? 0) > 0 && p.mounts.some((i) => i >= 6))
    grantTitle(p, 'sky')
  p.unlockedTitles = Array.isArray(p.unlockedTitles)
    ? [...new Set(p.unlockedTitles.filter((id) => titleFor(id)))]
    : []
  // Journal periods overlap. Seed the lifetime milestone once, before a calendar reset.
  const count = (n = 0) => (Number.isSafeInteger(n) ? Math.max(0, Math.min(50, n)) : 0)
  p.monsterKills = Math.max(
    count(p.monsterKills),
    count(p.journal?.Daily?.counts?.kills),
    count(p.journal?.Weekly?.counts?.kills),
    count(p.journal?.Monthly?.counts?.kills),
  )
  refreshCosmetics(p)
  const owned = (slot: LookSlot) => {
    const id = p.transmog?.[slot]
    return validTier(id) && p.unlockedAppearances![slot].includes(id) ? id : null
  }
  p.transmog = { weapon: owned('weapon'), armor: owned('armor') }
  p.hideHelmet = p.hideHelmet === true
  if (!p.activeTitleId || !p.unlockedTitles.includes(p.activeTitleId)) p.activeTitleId = null
}

export function customize(p: Profile, command: string) {
  refreshCosmetics(p)
  const [slot, value, extra] = command.split(':')
  if (extra !== undefined) return false
  if (slot === 'title') {
    const id = titleFor(value)?.id
    if (value !== 'clear' && (!id || !p.unlockedTitles?.includes(id))) return false
    p.activeTitleId = id ?? null
  } else if (slot === 'helmet' && (value === 'hide' || value === 'show')) {
    p.hideHelmet = value === 'hide'
  } else if (slot === 'weapon' || slot === 'armor') {
    const id = value === 'actual' ? null : Number(value)
    if (id !== null && (!/^[0-4]$/.test(value) || !p.unlockedAppearances?.[slot].includes(id))) return false
    const looks = (p.transmog ??= { weapon: null, armor: null })
    looks[slot] = id
  } else return false
  return true
}

export function visualStyle(p: Cosmetics) {
  return {
    transmogWeaponId: p.transmog?.weapon ?? null,
    transmogArmorId: p.transmog?.armor ?? null,
    hideHelmet: p.hideHelmet === true,
    activeTitleId: titleFor(p.activeTitleId)?.id ?? null,
  }
}

// Peers send a display choice only. Never copy ownership, free text or item data.
export function readStyle(load?: Partial<ReturnType<typeof visualStyle>>) {
  return {
    transmog: {
      weapon: validTier(load?.transmogWeaponId) ? load.transmogWeaponId : null,
      armor: validTier(load?.transmogArmorId) ? load.transmogArmorId : null,
    },
    hideHelmet: load?.hideHelmet === true,
    activeTitleId: titleFor(load?.activeTitleId)?.id ?? null,
  }
}

// Friendly duels run peer to peer. Remember their cosmetic receipt per character
// on this device, outside the authoritative economy and combat journal.
type DuelReceipt = 'earned' | 'equipped'
const sessionReceipts = new Map<string, DuelReceipt>()
export function duelTitle(h: Hero, state?: DuelReceipt) {
  let receipt = state ?? sessionReceipts.get(h.id)
  if (state) sessionReceipts.set(h.id, state)
  try {
    const key = 'windreach.duelTitle:' + h.id
    if (typeof window !== 'undefined') {
      if (state) window.localStorage.setItem(key, state)
      else if (!receipt) {
        const saved = window.localStorage.getItem(key)
        if (saved === 'equipped' || saved === 'earned') receipt = saved
      }
    }
  } catch {
    // Keep the session receipt if storage is blocked in private browsing.
  }
  if (receipt) grantTitle(h, 'duel')
  if (receipt === 'equipped') h.activeTitleId = 'duel'
}
