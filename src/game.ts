import {
  ascension,
  companion,
  mentors,
  trial,
  jobFor,
  restoreAdvancement,
  type Advancement,
} from './advancement.ts'
import {
  petState,
  pets,
  unlockPet,
  managePet,
  petGain,
  lootTotals,
  locateDrop,
  petPickup,
  type PetState,
  type PetRun,
  type Drop,
} from './pets.ts'
import { activeSet } from './equipment.ts'
import {
  lifeAction,
  lifeQuests,
  available,
  broth,
  elixir,
  mealGold,
  mealStats,
  type LifeEvent,
  lifeSave,
  mealXP,
  tickLife,
  tickLifeTimers,
  type Life,
  type LifeRuntime,
} from './lifeSkills.ts'
import { buyBatch } from './shop.ts'
import { beginReward, type QuestReward } from './questRewards.ts'
import { element, frontierPacks, species } from './world/frontier.ts'
import type { TradeCommand, TradeNotice } from './trade.ts'
import {
  customize,
  monsterDefeated,
  refreshCosmetics,
  restoreCosmetics,
  type Cosmetics,
} from './cosmetics.ts'
import { boundSpire, spirePrefix, towerRecord, type TowerRecord } from './spire.ts'
import { hitsZone, type Hazard, Encounters, center as arenaX, type Overview } from './encounters.ts'
import * as RPG from './progression.ts'
import {
  has,
  moveFactor,
  radiusFactor,
  skillDamage,
  skillCooldown,
  readTalents,
  tickTalents,
  clearTalentEffects,
  type Talent,
  type TalentRun,
} from './talents.ts'
import {
  roster as mounts,
  initialStable,
  mountSkills,
  signatures,
  stableActions,
  stableAction,
  lesson,
  trail,
  rideChoice,
  mountLoot,
  unlock,
  type StableAction,
} from './mounts.ts'
import { bowLoose, rangedImpact, techniques, type Role } from './classes.ts'
import { eject, moveFoe, verticalLimit } from './world/gateCollision.ts'
import { slide } from './world/collision.ts'
import type { SocialCommand, Notice, Roster } from './community.ts'
import {
  arrival,
  clamp,
  distance,
  floorAt,
  arenaRadius,
  excluded,
  huntingGround,
  huntBounds,
  town,
  meadow,
  ironwood,
  nest,
  terrain,
} from './world/land.ts'
import type { Point } from './world/land.ts'

export const swings = [0.43, 0.38, 0.58]
export const skills = [
  {
    key: 'R',
    name: 'Basic Attack',
    cost: 0,
    cd: 0.43,
    range: 4,
    power: 24,
    text: 'Chain two cuts and a staggering 150% overhead finisher. Breathe flame while mounted.',
  },
  {
    key: '1',
    name: 'Whirlwind Cleave',
    cost: 12,
    cd: 3,
    range: 5,
    power: 15,
    text: 'Spin through nearby foes three times.',
  },
  {
    key: '2',
    name: 'Vanguard Charge',
    cost: 12,
    cd: 4,
    range: 10,
    power: 36,
    text: 'Shoulder rush. Knock back and stun enemies in your path.',
  },
  {
    key: '3',
    name: 'Earthshatter Leap',
    cost: 16,
    cd: 6,
    range: 6,
    power: 49,
    text: 'Leap forward and stagger foes around your landing.',
  },
  {
    key: '4',
    name: 'Warlord’s Roar',
    cost: 12,
    cd: 16,
    range: 0,
    power: 0,
    text: '8s of +25% attack and defense. Recover up to 5 HP per second.',
  },
  {
    key: 'H',
    name: 'Health potion',
    cost: 0,
    cd: 4,
    range: 0,
    power: 60,
    text: 'Uses Vitality Fish Broth first, then health potions or an Astral Elixir.',
  },
  { key: 'F', name: 'Mount', cost: 0, cd: 0.6, range: 0, power: 0, text: 'Mount or dismount anywhere.' },
  {
    key: '5',
    name: 'Execution Cross',
    cost: 24,
    cd: 12,
    range: 17,
    power: 32,
    text: 'Twin diagonal cuts followed by a crushing blade wave.',
  },
]
const daggerTimes = [0.29, 0.31, 0.44]
export const comboTimes = (role: Role) => (role === 'Assassin' ? daggerTimes : swings)
export function kit(role: Role) {
  if (role === 'Warrior') return skills
  return skills.map((s, i) => {
    const info = techniques[role][i === 7 ? 5 : i]
    if (!info || i === 5) return s
    return {
      ...s,
      name: info[0],
      cd: role === 'Assassin' ? [0.29, 5, 5.5, 7, 17, 0, 0, 15][i] : s.cd,
      text: info[1],
      range:
        role === 'Assassin'
          ? [3.8, 11, 4.4, 11, 0, 0, 0, 9][i]
          : i === 4
            ? 0
            : i === 2 && role === 'Mage'
              ? 7
              : 20,
      power: (role === 'Assassin'
        ? [21, 57, 17, 49, 0, 0, 0, 24]
        : role === 'Mage'
          ? [31, 73, 45, 64, 0, 0, 0, 156]
          : [29, 23, 36, 65, 0, 0, 0, 26])[i],
    }
  })
}
export const kits = { Assassin: kit('Assassin'), Warrior: skills, Archer: kit('Archer'), Mage: kit('Mage') }
export const quests: Record<
  number,
  { name: string; task: string; count: number; xp: number; goal: { x: number; z: number }; reward: string }
> = {
  0: {
    name: 'Adventurer’s Readiness',
    task: 'Meet Elder Kael, then the Quartermaster',
    count: 2,
    xp: 60,
    goal: town[0],
    reward: '10 potions · 35 gold',
  },
  1: {
    name: 'Clearing Verdant Meadow',
    task: 'Defeat meadow beasts · Lv 1–2',
    count: 5,
    xp: 120,
    goal: meadow,
    reward: '5 potions · Uncommon weapon',
  },
  2: {
    name: 'Steel Mastery',
    task: 'Use class attacks on Lv 2–3 beasts',
    count: 6,
    xp: 160,
    goal: meadow,
    reward: '5 potions · Defense charm',
  },
  3: {
    name: 'Frontier of Ironwood Plains',
    task: 'Defeat Ironwood hunters · Lv 4–5',
    count: 6,
    xp: 770,
    goal: ironwood,
    reward: '11 greater potions · Rare weapon',
  },
  5: {
    name: 'War Preparations',
    task: 'Defeat Ironhide elites or stock 6 potions',
    count: 6,
    xp: 650,
    goal: ironwood,
    reward: '8 greater potions · Epic cloak · Obsidian War-Bear · Royal Seal',
  },
  6: {
    name: 'Trial of Titan’s Sanctum',
    task: 'Defeat the Titan · Lv 7+',
    count: 1,
    xp: 500,
    goal: nest,
    reward: '3 crystals · 80 gold',
  },
  7: {
    name: 'Frontier Patrol',
    task: 'Defeat any foes',
    count: 6,
    xp: 170,
    goal: ironwood,
    reward: '15 gold',
  },
}
export function questFor(p: Profile, index = p.quest) {
  const q = quests[index]
  if (!p.growth.legacy) {
    if (index === p.quest) {
      const mode = lesson(p)
      const step = (
        name: string,
        task: string,
        goal: { x: number; z: number },
        reward: string,
        xp = 0,
      ) => ({ ...q, name, task, goal, reward, xp, count: 1 })
      if (mode === 'stable' || mode === 'straps' || mode === 'box')
        return step(
          mode === 'box' ? 'Open your Novice Mount Box' : 'First Bridle · Earn Your Mount',
          mode === 'box'
            ? 'Inventory [B] → Use Novice Mount Box'
            : mode === 'straps'
              ? 'Defeat meadow beasts · Straps [' + (p.straps ?? 0) + '/3]'
              : p.straps === 3
                ? 'Return to the Stable Master'
                : 'Talk to the Stable Master',
          mode === 'straps' ? meadow : town[2],
          'Meadow Strider · C',
        )
      if (mode === 'ride')
        return step(
          'Saddle Up · Ground Mount Mastery',
          (p.trail === undefined ? 'F · Summon mount [0/1]' : 'Mounted [1/1] · Shift gallop / Space jump') +
            ' · Trail [' +
            (p.trail ?? 0) +
            '/3]',
          trail[p.trail ?? 0],
          '40 gold · Novice Seal',
          60,
        )
      if (mode === 'titanLevel')
        return step(
          'Prepare for Titan’s Sanctum',
          'Reach Lv 7 in Ironwood · ' + p.level + '/7',
          ironwood,
          'Titan’s Sanctum',
        )
    }
    if (index === 0)
      return {
        ...q,
        name: 'Adventurer’s Awakening',
        count: 1,
        task: !p.progress
          ? '1 · Talk to Elder Kael in Sanctuary Haven'
          : !p.growth.ranks.slice(0, 5).some(Boolean)
            ? '2 · ☰ → Skills [K] → Active · Unlock Skill 1 [0/1]'
            : '3 · Active ✓ → Skills [K] → Passive · Unlock one [0/1]',
      }
    if (index === 1)
      return { ...q, name: 'Verdant Meadow Hunt', xp: 65, reward: '5 potions · Meadow weapon · 3 stones' }
    // Offset the replaced Steel Mastery kills and deferred meadow XP before War Preparations.
    if (index === 3) return { ...q, xp: q.xp + 6 * 24 + 55 }
    if (index === 2)
      return {
        ...q,
        name: 'Art of the Forge',
        goal: town[3],
        count: 2,
        xp: 160,
        task: p.progress ? 'Enhance equipment to +1' : 'Visit the Blacksmith',
      }
  }
  return q
}
export const patrolComplete = (p: Profile) => p.quest === 7 && !!p.patrols && !p.patrolActive
export const goalFor = (p: Profile) =>
  patrolComplete(p) ? undefined : !p.quest && p.growth.legacy ? town[p.progress] : questFor(p).goal
export const matchesQuest = (q: number, m: Foe) =>
  q === 1
    ? m.level <= 2
    : q === 2
      ? m.level === 2 || m.level === 3
      : q === 3
        ? m.level === 4 || m.level === 5
        : q === 5
          ? m.level === 6
          : q === 6
            ? m.boss
            : q === 7 && !m.boss
export const canFight = (p: Hero) =>
  p.quest >= 6 && p.level >= 7 && !p.flying && distance(p, nest) <= arenaRadius && p.y < 29
export const maxHP = (lv: number) => 120 + 20 * (lv - 1)
export const needed = (lv: number) => 100 * lv
export type Profile = Advancement &
  ReturnType<typeof initialStable> &
  TowerRecord &
  Cosmetics &
  Partial<PetState> & {
    life?: Life
    journal?: Journal
    claimedQuestIds?: string[]
    patrols?: number
    patrolActive?: boolean
    straps?: number
    trail?: number
    sky?: number
    activeQuests?: unknown[]
    trackedQuests?: unknown[]
    bagCapacity: number
    growth: RPG.Growth
    selectedTalents?: Talent[]
    role: Role
    story: number
    greater: number
    charm: boolean
    cloak: boolean
    armor: boolean
    lootGold: number
    lootPotions: number
    lootGear: number
    lootArmor: boolean
    name: string
    level: number
    xp: number
    gold: number
    crystals: number
    potions: number
    blade: number
    quest: number
    progress: number
  }
export const starter = (name = 'Kael'): Profile => ({
  name,
  role: 'Warrior',
  ...initialStable(),
  bagCapacity: 40,
  growth: RPG.initialGrowth(),
  level: 1,
  xp: 0,
  gold: 0,
  crystals: 0,
  story: 2,
  potions: 0,
  greater: 0,
  charm: false,
  cloak: false,
  armor: false,
  lootGold: 0,
  lootPotions: 0,
  lootGear: 0,
  lootArmor: false,
  blade: 1,
  quest: 0,
  progress: 0,
})
export type Body = Point & { y: number; yaw: number; hp: number; id: string }
export type Hero = Body &
  LifeRuntime &
  Profile &
  PetState & {
    entityKind: 'player'
    petRun?: PetRun
    awaitingTrail?: boolean
    validatingQuest?: boolean
    combatSeed?: number
    talentRun?: TalentRun
    remoteMaxHP?: number
    room: string
    stage: number
    downed: boolean
    revive: number
    resetSeq: number
    grace: number
    collect: boolean
    riding: number
    ward: number
    flying: boolean
    vx: number
    vz: number
    energy: number
    crouch: number
    combo: number
    window: number
    queued: boolean
    roar: number
    jumpGrace: number
    facingLock: number
    boosting: boolean
    locked: string
    charge: number
    leap: number
    speed: number
    vy: number
    mp: number
    mountCD: number[]
    castMount: number
    castTime: number
    radiance: number
    cds: number[]
    dash: number
    travelCombat?: number
    recovery: number
  }
export type Motion = {
  manual?: boolean
  x: number
  z: number
  yaw: number
  lift: number
  pitch?: number
  face?: number
  fast: boolean
}
export const still = (): Motion => ({ x: 0, z: 0, yaw: 0, lift: 0, fast: false })
export type Foe = Body & {
  entityKind: 'monster'
  kind: string
  level: number
  max: number
  room?: string
  special?: string
  aggroTargetId?: string
  alert?: number
  evading?: boolean
  slow?: number
  chill?: { actor: string; left: number }
  wounds?: { actor: string; kind: 'scorch' | 'bleed'; total: number; age: number; ticks: number }[]
  poise?: number
  ready?: boolean
  victim?: string
  strike?: number
  warning?: number
  danger?: Hazard
  pattern?: number
  windup?: number
  blast?: Point
  passive?: boolean
  stun?: number
  stagger?: number
  boss: boolean
  home: Point
  wait: number
  cd: number
}
export type Node = Point & { id: string; wait: number }
import {
  campaignIds,
  claimed,
  completeOnce,
  reconcileClaims,
  retireFlight,
  reconcileLevels,
  milestones,
  storyId,
} from './questState.ts'
import {
  stories,
  periods,
  tasks,
  report,
  claim,
  ready,
  record,
  creditStory,
  reconcileJournal,
  type Journal,
} from './journal.ts'
import { discover, denied, stones } from './waystones.ts'
export const extras = [
  'wardrobe',
  'waystone',
  'journal',
  ...RPG.actions,
  ...stableActions,
  'mountSkill',
  'encounter',
  'unstuck',
  'elder',
  'acceptPatrol',
  'merchant',
  'buy',
  'buyBatch',
  'gear',
  'collect',
  'pet',
  'mentor',
  'advanceJob',
  'manualLoot',
  'autoLoot',
  'gather',
  'forge',
  'brew',
  'return',
] as const
export type Action = (typeof extras)[number] | number | 'gather' | 'forge' | 'brew' | 'return'
export type Effect = {
  petPickup?: boolean
  questReward?: QuestReward
  purchase?: { order: string; ok: boolean }
  actor: string
  skill: number
  target?: string
  burst?: Hazard
  endpoint?: Point
  origin?: Point
  chain?: Point[]
  reveal?: number
  pull?: { action: 'orb' | 'seal' | 'openBox'; lock: string }
  amount?: number
  crit?: boolean
  stage?: number
  damageOnly?: boolean
  talent?: Talent
  landing?: boolean
  heal?: boolean
  miss?: boolean
  siphon?: boolean
  message?: string
}
export type Snapshot = {
  encounters?: Overview
  heroes: Hero[]
  foes: Foe[]
  nodes: Node[]
  events: Effect[]
}
export type ServerMessage =
  | TradeNotice
  | Notice
  | { type: 'roster'; data: Roster }
  | { type: 'state'; tick: number; ack: number; data: Snapshot }
  | { type: 'hello'; id: string; token: string }
  | {
      type: 'chat'
      name: string
      text: string
      lane?: 'Party' | 'Whisper'
      peer?: string
      key?: string
      delivery?: string
    }
export type Command =
  | TradeCommand
  | SocialCommand
  | { type: 'join'; token: string }
  | { type: 'move'; seq: number; motion: Motion }
  | { type: 'act'; action: Action; lock?: string }
  | { type: 'chat'; text: string; key?: string }
export const spawn = (id: string, p: Profile): Hero => ({
  ...p,
  ...petState(p),
  entityKind: 'player',
  id,
  ...arrival,
  y: floorAt(arrival.x, arrival.z),
  yaw: 0,
  hp: RPG.derived(p).hp,
  mp: RPG.derived(p).mana,
  room: '',
  stage: 0,
  downed: false,
  revive: 0,
  resetSeq: 0,
  grace: 0,
  collect: true,
  petRun: undefined,
  riding: -1,
  ward: 0,
  talentRun: undefined,
  flying: false,
  vy: 0,
  vx: 0,
  vz: 0,
  energy: 0,
  crouch: 0,
  combo: 0,
  window: 0,
  queued: false,
  roar: 0,
  jumpGrace: 0,
  facingLock: 0,
  boosting: false,
  locked: '',
  charge: 0,
  leap: 0,
  speed: 0,
  dash: 0,
  recovery: 0,
  mountCD: [0, 0],
  castMount: -1,
  castTime: 0,
  radiance: 0,
  cds: skills.map(() => 0),
})
export function migrate(data: Partial<Profile>): Profile {
  const p = { ...starter(), ...data, ...petState(data), ...towerRecord(data) }
  if (!Array.isArray(data.mounts)) {
    p.mounts = [8]
    p.equipped = 8
  } else {
    p.mounts = [...p.mounts]
    p.seals = [...p.seals]
  }
  if (data.story !== 2) {
    // Old objectives have no equivalent counters. Keep inventory and map to a safe tier.
    p.quest = p.quest === 0 ? 0 : p.level >= 5 ? 5 : p.level >= 4 ? 3 : p.level >= 3 ? 2 : 1
    p.progress = 0
    p.story = 2
    if (p.quest) p.potions = Math.max(p.potions, 10)
    if (p.quest >= 3) p.charm = true
    if (p.quest >= 4) p.blade = Math.max(4, p.blade)
  }
  RPG.restoreGrowth(p, data.growth)
  if (data.selectedTalents !== undefined) p.selectedTalents = readTalents(p)
  if (data.life) p.life = lifeSave(data.life)
  restoreAdvancement(p)
  restoreCosmetics(p)
  retireFlight(p)
  p.bagCapacity = Math.min(
    100,
    5 *
      Math.ceil(
        Math.max(40, Number.isFinite(p.bagCapacity) ? p.bagCapacity : 40, p.growth.gear.length) / 5,
      ),
  )
  return p
}
const optionalKeys = [
  'metCaretaker',
  'trialKills',
  'advancedJobId',
  'unlockedAppearances',
  'transmog',
  'hideHelmet',
  'monsterKills',
  'unlockedTitles',
  'activeTitleId',
  'selectedTalents',
  'life',
  'highestTowerFloor',
  'claimedMilestoneFloors',
  'ownedPets',
  'activePetId',
  'petAutoLootEnabled',
  'petFractions',
  'groundLoot',
  'claimedQuestIds',
  'activeQuests',
  'trackedQuests',
  'straps',
  'trail',
  'sky',
  'patrols',
  'patrolActive',
  'journal',
] as const
export function replaceProfile(h: Hero, save: Profile) {
  const selected = readTalents(save)
  const previous = h.selectedTalents ?? []
  const before = previous.join() !== selected.join() ? RPG.derived(h) : undefined
  const record = towerRecord(save)
  // A late checkpoint must not lower an earned record or reopen a first-clear bonus.
  if (h.highestTowerFloor) {
    record.highestTowerFloor = Math.max(h.highestTowerFloor, record.highestTowerFloor)
    for (const n of h.claimedMilestoneFloors ?? [])
      if (!record.claimedMilestoneFloors.includes(n)) record.claimedMilestoneFloors.push(n)
  }
  for (const key of optionalKeys) if (save[key] === undefined) delete h[key]
  Object.assign(h, save, petState(save), record)
  restoreAdvancement(h)
  restoreCosmetics(h)
  retireFlight(h)
  if (save.life) h.life = lifeSave(save.life)
  if (save.selectedTalents !== undefined) h.selectedTalents = selected
  if (before) {
    if (previous.some((id) => !selected.includes(id))) clearTalentEffects(h)
    const after = RPG.derived(h)
    h.hp = Math.min(after.hp, (h.hp * after.hp) / before.hp)
    h.mp = Math.min(after.mana, (h.mp * after.mana) / before.mana)
  }
}
const savedKeys = Object.keys(starter()) as (keyof Profile)[]
export const profile = (p: Hero): Profile => {
  RPG.sanitizeEquipment(p)
  refreshCosmetics(p)
  return {
    ...Object.fromEntries(savedKeys.map((k) => [k, p[k]])),
    ...Object.fromEntries(
      optionalKeys
        .filter((k) => p[k as keyof Profile] !== undefined)
        .map((k) => [k, p[k as keyof Profile]]),
    ),
  } as Profile
}

export const kinds = [
  '',
  'Meadow Boar',
  'Moss Slime',
  'Young Wolf',
  'Timber Stalker',
  'Ironwood Direwolf',
  'Ironhide Golem',
  'Sanctum Titan',
]
const health = [0, 405, 475, 550, 640, 710, 815, 1850]
const surgeMotion: Motion = { ...still(), z: 1, fast: true }
const rushSkill = (id: number) => id === 0 || id === 1 || id === 2 || id === 4 || id === 10 || id === 13
export function move(p: Hero, input: Motion, dt: number) {
  if (!Number.isFinite(dt) || dt <= 0) return
  if (
    !Number.isFinite(input.x) ||
    !Number.isFinite(input.z) ||
    !Number.isFinite(input.yaw) ||
    !Number.isFinite(input.lift)
  )
    input = still()
  const surge =
    p.castTime > 1.48 &&
    (rushSkill(p.castMount) ||
      p.castMount === 11 ||
      p.castMount === 12 ||
      p.castMount === 3 ||
      p.castMount === 14)
  if (surge) input = surgeMotion
  const { x, z, lift, fast } = input
  const yaw = surge ? p.yaw : input.yaw
  if (input.manual || input.lift > 0) {
    p.facingLock = p.dash = p.charge = p.leap = 0
    if (p.speed > 16 && !p.flying) p.speed = 10
  }
  const dash = p.dash > 0
  p.dash = Math.max(0, p.dash - dt)
  // Motion.yaw is the camera basis. Body.yaw persists independently in snapshots.
  const len = Math.hypot(x, z)
  const desired = len < 0.001 ? (Number.isFinite(input.face) ? input.face! : p.yaw) : yaw + Math.atan2(x, z)
  const diff = (!input.manual && Number.isFinite(input.face) ? input.face! : desired) - p.yaw
  const error = Math.atan2(Math.sin(diff), Math.cos(diff))
  const rate = p.flying ? 5.6 : 15
  if ((len || input.face !== undefined) && !dash && !p.facingLock)
    p.yaw += clamp(error, -rate * dt, rate * dt)
  p.facingLock = Math.max(0, p.facingLock - dt)
  p.boosting = (p.flying || p.riding >= 0) && fast && len > 0.001
  const floor = floorAt(p.x, p.z)
  const grounded = p.y <= floor + 0.02
  p.jumpGrace = Math.max(0, p.jumpGrace - dt)
  if (!p.flying && (grounded || p.jumpGrace > 0) && lift > 0 && !p.crouch) {
    p.jumpGrace = 0
    p.crouch = 0.078
  }
  const jumping = p.crouch > 0 && p.crouch <= dt
  p.crouch = Math.max(0, p.crouch - dt)
  const pitch = z > 0 && Number.isFinite(input.pitch) ? input.pitch! : 0
  const climb = surge && p.castMount === 3 ? 0.8 : surge && p.castMount === 13 ? -0.68 : lift || -pitch
  if (p.flying && lift > 0 && p.vy === 0 && p.y <= floor + 2.01) p.vy = 14 * lift
  const charge = p.flying ? clamp((p.boosting ? 0.8 : 0) + Math.max(0, -climb) * 0.72) : 0
  p.energy += (charge - p.energy) * (1 - Math.exp(-dt * (charge > p.energy ? 2.9 : climb > 0 ? 2.2 : 1.35)))
  const multiplier = p.riding < 0 ? 1 : 1 + mounts[p.riding].speed / 100
  const walkingFlyer = (p.riding === 6 || p.riding === 11) && p.y <= floor + 1.93 && !fast && climb <= 0
  const speed = dash
    ? p.flying
      ? 54
      : 28
    : walkingFlyer
      ? 7.5
      : p.flying
        ? (19.7 + 24 * p.energy) * (p.riding < 0 ? 1 : multiplier / 1.85)
        : floor < 0
          ? 4
          : fast
            ? 10 * multiplier
            : (6.3 + Math.min(2, p.growth.stats[1] * 0.025)) * multiplier
  // Brake into reversals and accelerate out, keeping thrust on the nose.
  const independent = !p.flying && !dash && len > 0 && (input.manual || input.face !== undefined)
  const alignment = independent ? 1 : Math.max(0, Math.cos(desired - p.yaw))
  const target =
    speed *
    (p.riding < 0 ? moveFactor(p) : 1) *
    (p.meal ? mealStats(p.meal.index).move : 1) *
    (p.activePetId ? 1 + pets[p.activePetId].speed / 100 : 1) *
    (surge ? 1.65 : 1) *
    (p.radiance > 0 ? 1.25 : 1) *
    (p.role === 'Assassin' && p.roar && !p.flying && p.riding < 0 ? 1.3 : 1) *
    Math.min(1, len) *
    alignment
  const gain = 1 - Math.exp(-dt * (p.flying ? (len ? 5.8 : 9) : grounded ? 14 : 3))
  p.speed = dash ? speed : p.speed + (target - p.speed) * gain
  if (p.speed < 0.001 || (p.riding >= 0 && !len && !dash)) p.speed = 0
  const travel = independent ? desired : p.yaw
  p.vx = Math.sin(travel) * p.speed
  p.vz = -Math.cos(travel) * p.speed
  if (dash && p.role === 'Archer' && !p.flying) {
    p.vx *= -1
    p.vz *= -1
  }
  slide(p, p.vx * dt, p.vz * dt)
  if (p.room) {
    if (p.room.startsWith(spirePrefix)) boundSpire(p, arenaX)
    else if (p.room.startsWith('rift')) {
      const radius = Math.hypot(p.x - arenaX, p.z)
      if (radius > 46) {
        p.x = arenaX + ((p.x - arenaX) * 46) / radius
        p.z *= 46 / radius
      }
    } else {
      p.x = clamp(p.x, arenaX - 17, arenaX + 17)
      p.z = clamp(p.z, p.stage === 1 ? 15 : p.stage === 2 ? -13 : -45, 46)
    }
  }
  if (p.castMount === 6 && p.castTime > 1.26)
    p.vy = -Math.max(12, (p.y - floorAt(p.x, p.z) - 1.9) / Math.max(0.025, p.castTime - 1.26))
  const ground = floorAt(p.x, p.z) + (p.flying ? 1.9 : 0)
  if (p.flying) p.vy += (climb * ((climb < 0 ? 15 : 12) + 13 * p.energy) - p.vy) * (1 - Math.exp(-7 * dt))
  else p.vy = jumping ? (p.riding === 2 ? 12 : 9) : Math.max(-26, p.vy - 24 * dt)
  const nextY = clamp(p.y + p.vy * dt, ground, 130)
  p.y = verticalLimit(p, nextY)
  if (p.y !== nextY) p.vy = 0
  if (dash && !p.dash) {
    p.speed *= 0.26
    p.vx *= 0.26
    p.vz *= 0.26
  }
  if (p.y <= ground && p.vy < 0) p.vy = 0
}

function constrainFoe(m: Foe) {
  if (m.room?.startsWith(spirePrefix)) return boundSpire(m, arenaX, 17)
  if (m.boss) return
  if (excluded(m)) Object.assign(m, m.home)
  // Authored packs stay inside the plateau even during knockback or overlapping pushes.
  if (species[m.level]) {
    const area = element(m.level)
    const hunting = m.aggroTargetId || m.evading
    const center = hunting ? m.home : area
    const dx = hunting ? 40 : 28,
      dz = hunting ? 40 : 24
    m.x = clamp(m.x, center.x - dx, Math.min(300, center.x + dx))
    m.z = clamp(m.z, center.z - dz, center.z + dz)
  } else if (huntingGround(m.home) && (m.aggroTargetId || m.evading)) {
    m.x = clamp(m.x, 29, 188)
    m.z = clamp(m.z, -36, 36)
  } else if (huntingGround(m.home)) {
    m.x = clamp(m.x, huntBounds.west, huntBounds.east)
    m.z = clamp(m.z, -huntBounds.side, huntBounds.side)
  }
  eject(m, 1.25)
  m.y = floorAt(m.x, m.z)
}
// Critical hits and evades must agree when the Edge Function replays an input
// journal. Only the server seeds online combat. Loot remains independently rolled.
function combatRoll(h: Hero) {
  if (h.combatSeed === undefined) return Math.random()
  let x = h.combatSeed
  x ^= x << 13
  x ^= x >>> 17
  x ^= x << 5
  h.combatSeed = x >>> 0
  return h.combatSeed / 4294967296
}

export class Realm {
  encounters = new Encounters(this)
  enemies(p: Hero) {
    return p.room ? (this.encounters.room(p)?.foes ?? []) : this.foes
  }
  heroes = new Map<string, Hero>()
  inputs = new Map<string, Motion>()
  foes: Foe[] = []
  nodes: Node[] = []
  events: Effect[] = []
  assists = new Map<string, Set<string>>()
  time = 0
  predicting = false
  constructor() {
    const monster = (x: number, z: number, level: number) => {
      if (level !== 7 && !huntingGround({ x, z })) return
      const wild = species[level],
        max = wild?.hp ?? health[level]
      this.foes.push({
        id: wild ? 'ridge' + this.foes.length : level === 7 ? 'm40' : 'm' + this.foes.length,
        x,
        z,
        level,
        entityKind: 'monster',
        kind: wild ? (wild.elite ? 'Elite · ' : '') + wild.name : kinds[level],
        max,
        hp: max,
        y: floorAt(x, z),
        yaw: -1.57,
        boss: level === 7,
        home: { x, z },
        wait: 0,
        cd: 0,
        passive: level <= 2,
      })
    }
    for (const field of [meadow, ironwood]) {
      for (let row = 0; row < 4; row++)
        for (let col = 0; col < 5; col++) {
          const tier = field === meadow ? 1 : 4
          monster(
            field === meadow ? Math.min(100, 52 + col * 13) : 117 + col * 13,
            (row - 1.5) * 10 + (col % 2 ? 2 : 0),
            tier + ((row + col) % 3),
          )
        }
      for (const z of [-37, 37]) this.nodes.push({ x: field.x, z, wait: 0, id: 'c' + this.nodes.length })
    }
    for (const { x, z, level } of frontierPacks()) monster(x, z, level)
    monster(nest.x, 0, 7)
  }
  private freeSpot(p: Hero) {
    // Southern plaza stays south of the fountain and well inside the outer towers.
    const occupied: Point[] = [
      ...town,
      ...Array.from(this.heroes.values()).filter((h) => h !== p),
      { x: 9, z: 5.25 },
      { x: -9, z: 5.25 },
    ]
    let best = arrival,
      clear = -1
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8,
        r = i % 2 ? 3 : 5.5
      const spot = { x: r * Math.cos(angle), z: arrival.z + r * Math.sin(angle) }
      if (floorAt(spot.x, spot.z) !== 23.75) continue
      const gap = Math.min(...occupied.map((h) => distance(h, spot)))
      if (gap > clear) {
        clear = gap
        best = spot
      }
    }
    return best
  }
  resetHero(p: Hero, spot = this.freeSpot(p)) {
    delete p.activity
    this.attacks = this.attacks.filter((a) => a.p !== p)
    this.inputs.set(p.id, still())
    const resetSeq = p.resetSeq + 1
    Object.assign(p, spawn(p.id, profile(p)), spot, { y: floorAt(spot.x, spot.z), grace: 2.5, resetSeq })
  }
  join(id: string, data: Profile, reconcile = true) {
    const p = spawn(id, migrate(data))
    if ([...this.heroes.values()].some((h) => distance(h, p) < 2.5)) Object.assign(p, this.freeSpot(p))
    this.heroes.set(id, p)
    this.inputs.set(id, still())
    reconcileJournal(p)
    if (reconcile) this.reconcile(p)
    return p
  }
  leave(id: string) {
    const h = this.heroes.get(id)
    if (h) this.encounters.leave(h)
    this.attacks = this.attacks.filter((a) => a.p.id !== id)
    this.heroes.delete(id)
    this.inputs.delete(id)
    for (const set of this.assists.values()) set.delete(id)
  }
  message(p: Hero, message: string) {
    this.events.push({ actor: p.id, skill: -1, message })
  }
  private completed(p: Hero, questReward: QuestReward) {
    this.events.push({ actor: p.id, skill: -1, message: questReward.name + ' complete', questReward })
  }
  private unlockChapter(p: Hero) {
    const j = p.journal
    if (!j || j.accepted) return
    const chapter = stories[j.stage]
    if (chapter && p.level >= chapter.level && !claimed(p, storyId(j.stage))) j.accepted = true
  }
  private finishHunts(p: Hero) {
    const j = p.journal
    if (!j || p.downed) return
    const chapter = stories[j.stage]
    if (chapter?.target && j.accepted && j.count >= chapter.total)
      this.act(p.id, 'journal', 'report:' + j.stage)
    // The same claim ticket handles automatic payouts and manual journal actions.
    for (const k of periods) {
      const c = j[k]
      for (const [i, [, event]] of tasks(k, c.level).entries()) {
        if ((event === 'kills' || event === 'elites') && ready(c, k, i))
          this.act(p.id, 'journal', k + ':' + c.key + ':' + i)
      }
    }
  }
  award(p: Hero, xp: number, gold: number) {
    gold = mealGold(p, petGain(p, 'gold', gold))
    xp = mealXP(p, petGain(p, 'xp', xp))
    p.gold += gold
    p.xp += xp
    this.message(p, '+' + xp + ' XP' + (gold ? '   ·   +' + gold + ' gold' : ''))
    while (p.level < 100 && p.xp >= needed(p.level)) {
      const gate = lesson(p)
      p.xp -= needed(p.level++)
      p.hp = RPG.derived(p).hp
      p.mp = RPG.derived(p).mana
      this.message(p, 'Level ' + p.level + ' reached! +5 stat points · Status [C]')
      reconcileLevels(p)
      this.unlockChapter(p)
      if (gate === 'titanLevel' && p.level === 7)
        this.completed(
          p,
          beginReward(p)('prepare-titan', 'Prepare for Titan’s Sanctum', 0, 'Titan’s Sanctum'),
        )
      if (p.level === 3 && !claimed(p, 'bridle'))
        this.message(p, 'First Bridle unlocked · Visit the Stable Master with V')
    }
    return { xp, gold }
  }
  reconcile(p: Hero) {
    reconcileClaims(p, stories.length)
    this.unlockChapter(p)
    if (p.quest === 7) {
      if (patrolComplete(p)) p.progress = 0
      else if (p.progress >= quests[7].count) this.advance(p, 7)
      return this.finishHunts(p)
    }
    if (
      ([1, 3, 5, 6].includes(p.quest) || (p.growth.legacy && p.quest === 2)) &&
      p.progress >= quests[p.quest].count &&
      !lesson(p)
    )
      this.advance(p, p.quest)
    if (p.growth.legacy) return this.finishHunts(p)
    const ranks = p.growth.ranks
    if (!p.quest && p.progress && ranks.slice(0, 5).some(Boolean) && ranks.slice(5).some(Boolean))
      this.advance(p, 0)
    if (p.quest === 2 && p.growth.smithGift) p.progress = 1
    if (p.quest === 2 && p.growth.gear.some((i) => i.plus >= 1)) {
      p.progress = 1
      this.advance(p, 2)
    }
    if (p.quest === 5 && p.potions >= 6) {
      p.progress = 5
      this.advance(p, 5)
    }
    this.finishHunts(p)
  }
  advance(p: Hero, index: number) {
    if (p.quest !== index || patrolComplete(p)) return
    if (!quests[index] || lesson(p)) return
    const id = campaignIds[index]
    if (id && claimed(p, id)) return
    const q = questFor(p)
    if (++p.progress < q.count) return
    const receipt = beginReward(p)
    p.progress = 0
    if (id) completeOnce(p, id)
    if (index === 7) {
      p.patrols = (p.patrols ?? 0) + 1
      p.patrolActive = false
    }
    p.quest = index === 3 ? 5 : Math.min(index + 1, 7)
    if (index || p.growth.legacy) p.potions += [10, 5, 5, 0, 0, 0, 0, 0][index]
    p.greater += [0, 0, 0, 11, 0, 8, 0, 0][index]
    if (index === 1 || index === 3) p.blade = Math.max(p.blade, index === 1 ? 2 : 4)
    if (index === 3) RPG.addGear(p, 0, 5, 2)
    if (index === 1) {
      p.growth.stones += 3
      RPG.addGear(p, 0, 2, 1)
    }
    if (index === 2) {
      p.charm = true
      RPG.addGear(p, 4, 3, 1, true)
    }
    if (index === 5) {
      p.cloak = true
      RPG.addGear(p, 3, 6, 3, true)
      p.seals[1]++
      this.message(p, unlock(p, 5))
    }
    this.award(p, q.xp, index === 0 ? (p.growth.legacy ? 35 : 0) : 15)
    reconcileLevels(p)
    if (!index && !p.growth.legacy) this.message(p, '✦ Awakening complete · Active and Passive unlocked!')
    const reward = receipt(id ?? 'patrol:' + p.patrols, q.name, q.xp)
    // Kael gives these supplies at the first dialogue, before the two skill unlocks.
    if (!index && !p.growth.legacy && claimed(p, 'elder-gift')) {
      reward.stacks.push({ id: -1, qty: 10 })
      reward.gold += 35
    }
    this.completed(p, reward)
    if (index === 1 || index === 3) this.reconcile(p)
  }
  collect(p: Hero, drop?: Drop) {
    const gold = mealGold(p, petGain(p, 'gold', drop?.gold ?? p.lootGold))
    const potions = drop?.potions ?? p.lootPotions
    const armor = drop?.armor ?? p.lootArmor
    const crystals = drop?.crystals ?? p.lootGear
    if (p.growth.pending.length && p.growth.gear.length === p.bagCapacity)
      this.message(p, 'Bag full · Sell gear and collect pending loot')
    if (gold)
      this.message(
        p,
        '+' +
          gold +
          ' gold' +
          (potions ? ' · +' + potions + ' potion' : '') +
          (armor ? ' · Leather armor' : ''),
      )
    RPG.pickup(p, drop)
    if (armor) {
      p.lootArmor = false
      p.armor = true
      RPG.addGear(p, 1, 4, 0, true)
    }
    if (gold) {
      record(p, 'pickup')
      record(p, 'gold', gold)
    }
    p.gold += gold
    p.potions += potions
    if (p.quest === 5) this.reconcile(p)
    p.crystals += crystals
    p.lootGold -= drop?.gold ?? p.lootGold
    p.lootPotions -= potions
    p.lootGear -= crystals
    if (drop && p.groundLoot) {
      p.groundLoot = p.groundLoot.filter((d) => d !== drop)
      if (!p.groundLoot.length && !p.lootGold) delete p.groundLoot
    } else {
      delete p.groundLoot
      p.petRun = undefined
    }
  }
  private attacks: {
    p: Hero
    k: number
    stage: number
    time: number
    origin: Point
    yaw: number
    center?: Point
    victim?: string
    interrupted?: boolean
    shots?: number
    empowered?: boolean
    hits: Set<string>
  }[] = []
  // Each rush can hit a foe once anywhere along the path, including at launch.
  private rushHits = new WeakMap<Hero, Set<string>>()
  // Trusted, short-lived checkpoint for stateless server workers. Rebind references
  // to live actors rather than hydrating a second copy of the same combatant.
  checkpoint() {
    const e = this.encounters
    return {
      heroes: [...this.heroes.values()],
      inputs: [...this.inputs],
      time: this.time,
      foes: this.foes,
      nodes: this.nodes,
      assists: [...this.assists].map(([key, set]) => [key, [...set]] as const),
      rush: [...this.heroes.values()].map((h) => [h.id, [...(this.rushHits.get(h) ?? [])]] as const),
      attacks: this.attacks.map((a) => ({ ...a, p: a.p.id, hits: [...a.hits] })),
      rooms: [...e.rooms.values()].map((r) => ({ ...r, summary: [...r.summary] })),
      raid: e.raid?.id,
      checks: [...e.checks],
      serial: e.serial,
      next: e.next,
      cooldown: e.cooldown,
    }
  }
  restore(s: ReturnType<Realm['checkpoint']>, reconcile = true) {
    this.heroes = new Map(s.heroes.map((h) => [h.id, h]))
    this.inputs = new Map(s.inputs)
    this.time = s.time
    for (const h of this.heroes.values()) {
      RPG.sanitizeEquipment(h)
      restoreAdvancement(h)
      restoreCosmetics(h)
      retireFlight(h)
      if (h.life) h.life = lifeSave(h.life)
      if (h.riding === 6 && !h.mounts.includes(6))
        Object.assign(h, { riding: -1, flying: false, speed: 0, vy: 0 })
      if (h.selectedTalents !== undefined) h.selectedTalents = readTalents(h)
      if (!h.ownedPets) Object.assign(h, petState())
      h.orbs ??= 0
      h.epicPity ??= 0
      h.legendPity ??= 0
      h.entityKind = 'player'
      reconcileJournal(h)
      if (reconcile) this.reconcile(h)
    }
    this.foes = s.foes
    for (const m of this.foes) m.entityKind = 'monster'
    this.nodes = s.nodes
    this.assists = new Map(s.assists.map(([k, v]) => [k, new Set(v)]))
    for (const [id, v] of s.rush) this.rushHits.set(this.heroes.get(id)!, new Set(v))
    this.attacks = s.attacks.map((a) => ({ ...a, p: this.heroes.get(a.p)!, hits: new Set(a.hits) }))
    const e = this.encounters
    e.serial = s.serial
    e.next = s.next
    e.cooldown = s.cooldown
    e.checks = new Set(s.checks)
    for (const r of s.rooms) {
      r.allies = r.allies.map((a) =>
        Object.assign(
          r.scores.find((s) => s.id === a.id)!,
          a,
        ),
      )
      e.rooms.set(r.id, { ...r, summary: new Map(r.summary) })
    }
    e.raid = e.rooms.get(s.raid ?? '')
  }
  private tickMount(p: Hero, dt: number) {
    for (let j = 0; j < 2; j++) p.mountCD[j] = Math.max(0, p.mountCD[j] - dt)
    p.radiance = Math.max(0, p.radiance - dt)
    if (!p.castTime) return
    const id = p.castMount,
      old = p.castTime
    p.castTime = Math.max(0, old - dt)
    if (!p.castTime) p.castMount = -1
    if (id === 9 || id === 11 || !mountSkills[p.riding]?.includes(id)) return
    const channel = id === 5 || id === 7
    const impact = id === 6 ? 1.21 : id === 3 ? 1.73 : id === 8 ? 1.86 : 1.58
    const rush = rushSkill(id)
    const hits = rush ? this.rushHits.get(p) : undefined
    if (rush) {
      if (old <= 1.48) return
    } else if (
      channel ? Math.ceil(old * 4) === Math.ceil(p.castTime * 4) : old <= impact || p.castTime > impact
    )
      return
    for (const m of this.foes) {
      if (!m.hp || hits?.has(m.id) || (m.boss && !canFight(p))) continue
      const d = distance(p, m),
        forward = (m.x - p.x) * Math.sin(p.yaw) - (m.z - p.z) * Math.cos(p.yaw)
      if (
        d > [5, 5, 6, 14, 8, 17, 12, 23, 12, 0, 5, 0, 10, 14, 16][id] ||
        Math.abs(p.y - m.y) > (p.flying ? 13 : 4)
      )
        continue
      if (
        (channel || id === 3) &&
        (forward < 0 || d * d - forward * forward > (id === 7 ? 2.4 : 1 + forward * 0.49) ** 2)
      )
        continue
      hits?.add(m.id)
      this.hit(p, m, 0, 0, channel ? 0.36 : id === 6 ? 3.5 : 1.75)
      if (!m.boss && m.hp) {
        if (id === 10) m.stun = 1
        if (id === 0 || id === 13) m.slow = 4
        if (id === 1 || id === 2) m.stun = id === 1 ? 0.7 : 1.15
        if (id === 3) {
          moveFoe(m, Math.sin(p.yaw) * 3, -(Math.cos(p.yaw) * 3))
          constrainFoe(m)
        }
      }
    }
  }
  private shorten(p: Hero, seconds: number, except = -1) {
    for (const k of RPG.active) if (k !== except) p.cds[k] = Math.max(0, p.cds[k] - seconds)
  }
  private heal(p: Hero, amount: number, max: number) {
    const healed = Math.min(max - p.hp, amount)
    if (healed <= 0) return
    p.hp += healed
    this.events.push({
      actor: p.id,
      skill: 5,
      target: p.id,
      amount: Math.ceil(healed),
      heal: true,
      siphon: true,
      damageOnly: true,
    })
  }
  private onSkill(p: Hero, k: number) {
    if (k === 4 && has(p, 'aegis')) {
      p.ward = Math.round(RPG.derived(p).hp * 0.15)
      ;(p.talentRun ??= {}).shield = 5
    }
    if ((k === 2 || k === 3) && has(p, 'tailwind')) {
      this.shorten(p, 1.5, k)
      ;(p.talentRun ??= {}).evasion = 4
    }
    if (k === 1 && has(p, 'ambush')) (p.talentRun ??= {}).ambush = 3
    if (has(p, 'flow')) {
      const { hp, mana } = RPG.derived(p)
      this.heal(p, hp * 0.04, hp)
      p.mp = Math.min(mana, p.mp + mana * 0.06)
    }
  }

  // Both field and instance AI consume the same slowed movement/attack clock.
  // Wounds pay the rounded total exactly, even when a tick spans multiple seconds.
  tickAfflictions(m: Foe, dt: number) {
    let elapsed = dt
    if (m.chill) {
      const owner = this.heroes.get(m.chill.actor)
      if (owner && has(owner, 'chill') && owner.room === (m.room ?? '')) {
        elapsed -= 0.3 * Math.min(dt, m.chill.left)
        m.chill.left -= dt
        if (m.chill.left < 1e-8) delete m.chill
      } else delete m.chill
    }
    if (!m.wounds) return elapsed
    const wounds = m.wounds
    for (let i = wounds.length - 1; i >= 0 && m.hp; i--) {
      const w = wounds[i],
        owner = this.heroes.get(w.actor)
      if (
        !owner ||
        owner.downed ||
        !has(owner, w.kind) ||
        owner.room !== (m.room ?? '') ||
        m.evading ||
        (m.boss && !canFight(owner))
      ) {
        wounds.splice(i, 1)
        continue
      }
      w.age += dt
      while (m.hp && w.ticks < 3 && w.age + 1e-8 >= w.ticks + 1) {
        const paid = Math.round((w.total * w.ticks) / 3)
        const amount = Math.round((w.total * ++w.ticks) / 3) - paid
        if (amount) this.deal(owner, m, amount, RPG.derived(owner), 0, 0, false, w.kind)
      }
      if (w.ticks === 3) wounds.splice(i, 1)
    }
    if (!wounds.length) delete m.wounds
    return elapsed
  }

  hit(p: Hero, m: Foe, skill: number, stage = 0, scale = 1, splitEligible = true) {
    if ((m.room ?? '') !== p.room || p.downed || !m.hp || m.evading || (m.boss && !canFight(p))) return
    const martial = p.role === 'Warrior' || p.flying
    const stats = RPG.derived(p),
      art = p.growth.ranks[8]
    const nova = !martial && p.role === 'Mage' && skill === 0 && stage === 3
    const offensive = RPG.active.includes(skill) && skill !== 4
    const ambush = !p.flying && skill !== 1 && !!p.talentRun?.ambush
    if (ambush) p.talentRun!.ambush = 0
    const edge = offensive && has(p, 'rend')
    const crit =
      !nova &&
      (ambush ||
        combatRoll(p) <
          (stats.crit + (edge ? 20 : 0) + (p.role === 'Assassin' && m.hp < m.max * 0.3 ? 2 * art : 0)) /
            100 ||
        (stage === 3 && (skill === 0 || skill === 7)) ||
        ((p.role === 'Archer' || p.role === 'Assassin') && p.roar > 0 && combatRoll(p) < 0.25) ||
        (p.role === 'Mage' && skill === 7))
    const bonus = stats.atk - 24 + (m.boss ? (p.level - 1) * 2 + (p.blade - 1) * 3 : 0)
    const defense = m.boss ? 1 : 1 / (1 + 0.035 * (m.level - 1))
    const opening =
      !p.flying && (skill === 3 || (!skill && stage === 3)) && m.hp > m.max / 2 && has(p, 'opening')
    const quake = skill === 3 && has(p, 'quake')
    const amount = Math.round(
      scale *
        (opening ? 1.3 : 1) *
        (quake ? 1.25 : 1) *
        (offensive ? skillDamage(p) : 1) *
        (m.special === 'ignis' && (this.encounters.room(p)?.breakTime ?? 0) > 0 ? 1.5 : 1) *
        (p.radiance > 0 ? 1.25 : 1) *
        ((martial ? skills : kits[p.role])[skill].power + bonus + (p.flying && !skill ? 5 : 0)) *
        defense *
        (nova ? 1.4 : crit ? stats.damage / 100 : 1) *
        RPG.skillMultiplier(RPG.abilityRank(p, skill)) *
        (skill && p.role === 'Mage' ? 1 + art * 0.02 + p.growth.stats[2] * 0.005 : 1) *
        (p.roar > 0 ? (martial ? 1.25 : p.role === 'Mage' ? 1.2 : 1) : 1),
    )
    const immovable = m.boss || (!!m.room && !!m.special && m.special !== 'archer')
    if (!m.warning && distance(p, m) > 0.001) m.yaw = Math.atan2(p.x - m.x, m.z - p.z)
    if (!martial && skill === (p.role === 'Assassin' ? 3 : 2) && !immovable) m.slow = 3
    if (!martial && p.role === 'Mage' && skill === 2 && !immovable) {
      const angle = distance(p, m) < 0.01 ? p.yaw : Math.atan2(m.x - p.x, p.z - m.z)
      moveFoe(m, Math.sin(angle) * 2.5, -(Math.cos(angle) * 2.5))
      constrainFoe(m)
    }
    if (martial && (crit || skill === 3)) m.stagger = skill === 3 ? 0.52 : 0.2
    const interrupts = martial && !immovable && !m.poise && (skill === 2 || skill === 3)
    if (interrupts) {
      m.poise = 4
      m.danger = undefined
      m.warning = 0
      m.cd = 0
      m.stun = skill === 2 ? 0.9 : 0.52
    }
    if (skill === 2 && interrupts) {
      moveFoe(m, Math.sin(p.yaw) * 1.75, -(Math.cos(p.yaw) * 1.75))
      constrainFoe(m)
    }
    const spell = !p.flying && p.role === 'Mage' && (offensive || skill === 0)
    const chill = spell && has(p, 'chill')
    const blast = spell && crit && has(p, 'blast')
    const dealt = this.deal(
      p,
      m,
      amount,
      stats,
      skill,
      stage,
      crit,
      blast ? 'blast' : chill ? 'chill' : edge ? 'rend' : quake ? 'quake' : undefined,
    )
    if (!dealt || p.flying) return
    if (blast) {
      for (const other of this.enemies(p)) {
        if (
          other === m ||
          other.evading ||
          !other.hp ||
          (other.boss && !canFight(p)) ||
          Math.abs(other.y - m.y) > 4 ||
          distance(m, other) > 3 * radiusFactor(p)
        )
          continue
        this.deal(p, other, Math.round(amount * 0.3), stats, 0, 0, false, 'blast')
      }
    }
    if (!m.hp) return
    if (chill) m.chill = { actor: p.id, left: 3 }
    const finisher = (stage === 3 && (skill === 0 || skill === 7)) || (skill === 2 && stage === 4)
    const kind = spell && has(p, 'scorch') ? 'scorch' : finisher && has(p, 'bleed') ? 'bleed' : undefined
    if (kind) {
      ;(m.wounds ??= []).push({
        actor: p.id,
        kind,
        total: Math.round(dealt * (kind === 'scorch' ? 0.2 : 0.25)),
        age: 0,
        ticks: 0,
      })
    }
    if (crit && has(p, 'echo')) this.deal(p, m, Math.round(dealt * 0.25), stats, 0, 0, false, 'echo')
    if (
      splitEligible &&
      (skill === 0 || skill === 1 || skill === 7) &&
      has(p, 'split') &&
      combatRoll(p) < 0.3
    )
      this.deal(p, m, Math.round(dealt * 0.5), stats, 0, 0, false, 'split')
  }

  // Secondary hits share damage, contribution, death and loot handling but
  // never re-roll crits, crowd control, or another talent.
  private deal(
    p: Hero,
    m: Foe,
    amount: number,
    stats: ReturnType<typeof RPG.derived>,
    skill: number,
    stage: number,
    crit: boolean,
    talent?: Talent,
  ) {
    const previous = m.hp
    if (!m.aggroTargetId) {
      m.aggroTargetId = p.id
      m.alert = 0.85
    }
    if (m.room) this.encounters.damage(m, p.id, amount)
    else m.hp = Math.max(0, m.hp - amount)
    const dealt = previous - m.hp
    if (dealt <= 0) return 0
    this.events.push({ actor: p.id, skill, target: m.id, amount, crit, stage, damageOnly: true, talent })
    if (stats.lifesteal && p.hp < stats.hp)
      this.heal(p, Math.max(1, Math.round((dealt * stats.lifesteal) / 100)), stats.hp)
    if (!m.hp) {
      delete m.chill
      delete m.wounds
    }
    if (m.room) return dealt
    const team = this.assists.get(m.id) ?? new Set<string>()
    team.add(p.id)
    this.assists.set(m.id, team)
    if (!m.hp) {
      m.danger = undefined
      m.warning = m.strike = 0
      m.wait = m.boss ? 55 : 18
      for (const id of team) {
        const ally = this.heroes.get(id)
        if (!ally || distance(ally, m) > 48) continue
        const wild = species[m.level]
        record(ally, 'kills')
        monsterDefeated(ally)
        if ((wild?.elite || m.boss) && Math.random() < 0.2) {
          ally.orbs++
          this.message(ally, '+1 Astral Mount Orb')
        }
        if (wild?.elite || m.boss) record(ally, 'elites')
        if (wild && m.level === 30) record(ally, 'archon')
        if (wild) creditStory(ally, m.level)
        if (
          ally.trialKills !== undefined &&
          ally.trialKills < trial.total &&
          !ally.advancedJobId &&
          trial.matches(m)
        ) {
          if (++ally.trialKills === trial.total)
            this.message(ally, 'Trial of Mastery complete · Choose your Expert Job')
        }
        this.award(ally, wild ? m.level * (wild.elite ? 16 : 5) : m.boss ? 170 : 24, 0)
        const unlocked = m.boss
          ? unlockPet(ally, 'golem')
          : wild?.elite
            ? unlockPet(ally, 'kitsune')
            : undefined
        if (unlocked) this.message(ally, unlocked)
        if (wild?.elite && (m.level === 24 || m.level === 30)) {
          const special = unlockPet(ally, m.level === 24 ? 'wolf' : 'drake')
          if (special) this.message(ally, special)
        }
        const before = ally.activePetId || !ally.collect ? lootTotals(ally) : undefined
        RPG.spoils(ally, m.boss ? 7 : m.level)
        const bridle = ally.bridle === 1 && !claimed(ally, 'bridle') ? beginReward(ally) : undefined
        mountLoot(ally, m.level, (text) => this.message(ally, text))
        if (bridle && claimed(ally, 'bridle')) this.completed(ally, bridle('bridle', 'First Bridle', 0))
        ally.lootGold += wild ? m.level * (wild.elite ? 4 : 1) : m.boss ? 80 : 7
        if (Math.random() < 0.28) ally.lootPotions++
        if (!wild && !ally.armor && m.level >= 4 && Math.random() < 0.1) ally.lootArmor = true
        if (m.boss) ally.lootGear += 3
        if (before) locateDrop(ally, m, before)
        else this.collect(ally)
        if (
          matchesQuest(ally.quest, m) &&
          (ally.quest !== 2 || (ally.growth.legacy && !ally.flying)) &&
          (!m.boss || canFight(ally))
        )
          this.advance(ally, ally.quest)
        this.finishHunts(ally)
      }
      // Nearby party members share the objective. Damage-based loot stays
      // with contributors, even when the server validates a solo journal.
      if (m.boss) {
        const party = this.encounters.party(p.name)
        for (const ally of this.heroes.values())
          if (
            !team.has(ally.id) &&
            party.includes(ally.name) &&
            ally.quest === 6 &&
            !ally.downed &&
            !ally.room &&
            canFight(ally) &&
            distance(ally, m) <= 48
          )
            this.advance(ally, 6)
      }
      this.assists.delete(m.id)
    }
    return dealt
  }
  private lifeProgress(p: Hero, event: Parameters<LifeEvent>[0], stack: number) {
    if (event !== 'use') record(p, event)
    const extra =
      event === 'fish' && p.life!.fishing >= 2
        ? 'otter'
        : event === 'cook'
          ? stack === 20
            ? 'moth'
            : stack === 21
              ? 'griffin'
              : undefined
          : undefined
    if (extra) {
      const notice = unlockPet(p, extra)
      if (notice) this.message(p, notice)
    }
    const q = lifeQuests.find((q) => !claimed(p, q.id))
    if (!q || q.event !== event || (event === 'cook' && stack !== broth && stack !== 18)) return
    if (!completeOnce(p, q.id)) return
    const receipt = beginReward(p)
    unlockPet(p, q.pet)
    this.completed(p, receipt(q.id, q.name, 0, pets[q.pet].name))
  }
  act(id: string, k: Action, lock = '') {
    const p = this.heroes.get(id)
    if (!p) return
    if (k === 'wardrobe') {
      customize(p, lock)
      return
    }
    // Use the existing timed gather input journal, including on cloud replay.
    if (k === 'gather' && lock?.startsWith('life:')) {
      if (lock === 'life:use:' + broth || lock === 'life:use:' + elixir) {
        if (!p.activity) this.act(id, 5, lock.endsWith(String(broth)) ? 'broth' : 'elixir')
        return
      }
      const prior = p.meal
      const message = lifeAction(p, lock.slice(5), this.inputs.get(id), (event, i) =>
        this.lifeProgress(p, event, i),
      )
      if (prior && p.meal !== prior) p.hp = Math.min(p.hp, RPG.derived(p).hp)
      if (message) this.message(p, message)
      return
    }
    if (
      p.activity &&
      (typeof k === 'number' ||
        k === 'summon' ||
        k === 'encounter' ||
        k === 'unstuck' ||
        k === 'return' ||
        k === 'waystone')
    )
      delete p.activity
    if (k === 'buyBatch') {
      const result = buyBatch(p, lock)
      if (!result.error && result.potions) {
        for (let n = 0; n < Math.min(result.potions, quests[5].count) && p.quest === 5; n++)
          this.advance(p, 5)
        this.reconcile(p)
      }
      this.events.push({
        actor: id,
        skill: -1,
        purchase: { order: lock, ok: !result.error },
        message: result.error ?? 'Purchased items for ' + result.total + ' Gold!',
      })
      return
    }
    if (k === 'encounter') return this.encounters.command(p, lock)
    if (p.downed || (typeof k === 'number' && this.encounters.paused(p))) return
    if (p.room && (k === 6 || k === 'mountSkill' || k === 'return' || k === 'unstuck')) {
      if (k !== 6 && k !== 'mountSkill') return this.encounters.command(p, 'leave')
      return this.message(p, 'Mounts are unavailable in battle')
    }
    if (typeof k === 'string' && RPG.actions.some((a) => a === k)) {
      const priorSet = activeSet(p.role, p.growth.gear)
      const before = RPG.derived(p),
        result = RPG.progress(p, k as RPG.ProgressAction, lock),
        after = RPG.derived(p)
      refreshCosmetics(p)
      if (before.hp !== after.hp) p.hp = Math.min(after.hp, (p.hp * after.hp) / before.hp)
      if (before.mana !== after.mana) p.mp = Math.min(after.mana, (p.mp * after.mana) / before.mana)
      const active = activeSet(p.role, p.growth.gear)
      if (active && (active.set !== priorSet?.set || active.count > priorSet.count))
        this.message(p, 'Set Bonus Activated: ' + active.set.name + ' (' + active.count + '/3)')
      else if (result) this.message(p, result)
      this.reconcile(p)
      return
    }
    if (k === 'mountSkill') {
      if (lock !== '0' && lock !== '1') return
      const slot = +lock,
        id = mountSkills[p.riding]?.[slot]
      if (id === undefined || p.mountCD[slot] > 0 || p.castTime > 0 || !p.mounts.includes(p.riding)) return
      if (rushSkill(id)) {
        const prior = this.rushHits.get(p)
        if (prior) prior.clear()
        else this.rushHits.set(p, new Set())
      }
      p.mountCD[slot] = signatures[id].cd
      p.castMount = id
      p.travelCombat = 5
      p.castTime = 2
      if (id === 9 || id === 14) p.radiance = id === 9 ? 3 : 6
      if (id === 12) p.dash = 0.24
      if (id === 8) p.radiance = 8
      this.message(p, signatures[id].name)
      return
    }
    if (typeof k === 'string' && stableActions.some((a) => a === k)) {
      if (k === 'summon' && p.cds[6] > 0) return this.message(p, 'Mount cooldown · Try again in a moment')
      if (k === 'craftMount' && Number(lock.split(',')[0]) >= 8 && !/^[89],confirm$/.test(lock))
        return this.message(p, 'Confirm dragon crafting')
      if (k === 'craftMount') lock = lock.split(',')[0]
      const bridle = k === 'stable' && !claimed(p, 'bridle') ? beginReward(p) : undefined
      const result = stableAction(p, k as StableAction, Number(lock))
      if (bridle && claimed(p, 'bridle')) this.completed(p, bridle('bridle', 'First Bridle', 0))
      const reveal = mounts.findIndex(
        (m) => result === 'Unlocked · ' + m.name || result.startsWith(m.name + ' duplicate'),
      )
      this.events.push({
        actor: id,
        skill: -1,
        message: result,
        pull: k === 'orb' || k === 'seal' || k === 'openBox' ? { action: k, lock } : undefined,
        reveal: reveal < 0 ? undefined : reveal,
      })
      if (reveal >= 0 && (k === 'orb' || k === 'seal' || k === 'openBox')) {
        const unlocked = unlockPet(p, 'owl')
        if (unlocked) this.message(p, unlocked)
      }
      if (k === 'summon' && result.startsWith('Equipped')) this.act(id, 6, 'equipped')
      return
    }
    if (k === 'mentor') {
      const mentor = lock === companion.id ? mentors[0] : lock === ascension.id ? mentors[1] : undefined
      if (!mentor || p.room || p.downed || p.flying || distance(p, mentor) > 5.6 || claimed(p, lock)) return
      if (lock === companion.id && p.level >= 4 && !p.metCaretaker) {
        p.metCaretaker = true
        unlockPet(p, 'owl')
        this.message(p, 'Frostveil Owl · Open Pets [Y] to summon your companion')
      } else if (lock === ascension.id && p.level >= 30 && !p.advancedJobId && p.trialKills === undefined) {
        p.trialKills = 0
        this.message(p, 'Trial of Mastery · Defeat 5 foes on Astral Spire Plateau')
      }
      return
    }
    if (k === 'advanceJob') {
      const job = jobFor(p.role, lock)
      if (
        !job ||
        p.downed ||
        p.room ||
        p.level < 30 ||
        p.advancedJobId ||
        p.trialKills !== trial.total ||
        !completeOnce(p, ascension.id)
      )
        return
      const receipt = beginReward(p)
      p.advancedJobId = job.id
      refreshCosmetics(p)
      p.activeTitleId = job.id
      this.completed(p, receipt(ascension.id, ascension.name, 0, job.name))
      return
    }
    if (k === 'pet') {
      const before = p.activePetId
      managePet(p, lock)
      if (
        p.level >= 4 &&
        p.metCaretaker &&
        p.activePetId &&
        before !== p.activePetId &&
        completeOnce(p, companion.id)
      ) {
        const receipt = beginReward(p)
        const { xp } = this.award(p, 80, 35)
        this.completed(p, receipt(companion.id, companion.name, xp, 'Companion summoned · 1/1'))
      }
      return
    }
    if (k === 'collect') {
      if (inPickupRange(p)) this.collect(p)
      return
    }
    if (k === 'manualLoot' || k === 'autoLoot') {
      p.collect = k === 'autoLoot'
      if (p.collect && !p.activePetId) this.collect(p)
      return
    }
    if (k === 'journal') {
      const receipt = beginReward(p),
        stage = p.journal?.stage ?? 0
      const chapter = report(p, lock),
        reward = chapter ?? claim(p, lock)
      if (reward) {
        if (chapter && species[chapter.target]?.elite)
          RPG.addGear(p, 0, chapter.level, chapter.level === 30 ? 4 : chapter.level === 24 ? 3 : 2)
        const orbs = chapter ? 1 : lock.startsWith('Monthly') ? 3 : lock.startsWith('Weekly') ? 2 : 1
        p.orbs += orbs
        this.award(p, reward.xp, reward.gold)
        const [period, , index] = lock.split(':')
        const k = period as (typeof periods)[number]
        const name = chapter?.name ?? tasks(k, p.journal![k].level)[Number(index)][0]
        this.completed(p, receipt(chapter ? storyId(stage) : lock, name, reward.xp))
        this.unlockChapter(p)
      }
      return
    }
    if (k === 'acceptPatrol') {
      if (!patrolComplete(p) || p.flying || distance(p, town[0]) > 5.6) return
      p.progress = 0
      p.patrolActive = true
      return this.message(p, 'Frontier Patrol accepted')
    }
    if (k === 'elder' || k === 'merchant' || k === 'buy' || k === 'gear') {
      const npc = k === 'elder' ? 0 : 1
      if (p.flying || distance(p, town[npc]) > 5.6) return this.message(p, 'Approach ' + town[npc].name)
      if (k === 'elder' || k === 'merchant') {
        if (!p.growth.legacy && !p.quest && !npc) {
          if (!p.progress && completeOnce(p, 'elder-gift')) {
            p.progress = 1
            p.gold += 35
            p.potions += 10
          }
          this.reconcile(p)
          if (p.quest) return
          return this.message(p, 'Open Skills [K] · Learn skill 1 and first passive')
        }
        if (p.growth.legacy && p.quest === 0 && p.progress === npc) this.advance(p, 0)
        return this.message(
          p,
          k === 'elder' ? 'Kael · Prepare well before heading east.' : 'Quartermaster · Supplies ready.',
        )
      }
      const cost = k === 'gear' ? 25 : 5
      if (k === 'gear' && p.growth.gear.length >= p.bagCapacity) return this.message(p, 'Bag full')
      if (p.gold < cost || (k === 'gear' && !!RPG.worn(p, 1)))
        return this.message(p, p.armor && k === 'gear' ? 'Already equipped' : 'Not enough gold')
      p.gold -= cost
      if (k === 'gear') {
        p.armor = true
        RPG.addGear(p, 1, 2, 0, true)
      } else {
        p.potions++
        this.advance(p, 5)
        this.reconcile(p)
      }
      return this.message(p, k === 'gear' ? 'Leather armor equipped' : '+1 Health potion')
    }
    if (k === 'waystone') {
      const s = stones.find((v) => v.id === lock)
      if (!s) return
      const error = denied(p, s)
      if (error) return this.message(p, error)
      this.attacks = this.attacks.filter((a) => a.p !== p)
      this.inputs.set(id, still())
      p.gold -= s.fee
      p.growth.travelWait = 10
      Object.assign(p, s.pad, {
        vx: 0,
        vy: 0,
        vz: 0,
        speed: 0,
        flying: false,
        riding: -1,
        boosting: false,
        dash: 0,
        leap: 0,
        charge: 0,
        crouch: 0,
        jumpGrace: 0,
        facingLock: 0,
        queued: false,
        locked: '',
        grace: 2,
        resetSeq: p.resetSeq + 1,
      })
      return this.message(p, 'Arrived at ' + s.name)
    }
    if (k === 'unstuck') {
      const { x, z } = arrival
      this.attacks = this.attacks.filter((a) => a.p !== p)
      this.inputs.set(id, still())
      Object.assign(p, {
        x,
        z,
        y: floorAt(x, z),
        vx: 0,
        vy: 0,
        vz: 0,
        speed: 0,
        riding: -1,
        flying: false,
        dash: 0,
        leap: 0,
        charge: 0,
        queued: false,
        crouch: 0,
        jumpGrace: 0,
        facingLock: 0,
      })
      return this.message(p, 'Safe in Sanctuary Haven')
    }
    if (k === 'return') {
      if (p.recovery > 0) return this.message(p, 'Leave combat to recall')
      this.attacks = this.attacks.filter((a) => a.p !== p)
      Object.assign(p, spawn(p.id, profile(p)))
      return this.message(p, 'Returned to Windreach')
    }
    if (k === 'forge' || k === 'brew') {
      const price = k === 'forge' ? p.blade * 20 : 5,
        qty = k === 'forge' ? 2 : 1
      if (p.crystals < qty || p.gold < price) return this.message(p, 'Gather more crystals and gold')
      p.gold -= price
      p.crystals -= qty
      if (k === 'forge') {
        p.blade++
        this.message(p, 'Weapon upgraded to rank ' + p.blade)
      } else {
        p.potions++
        this.reconcile(p)
        this.message(p, 'Health potion brewed')
      }
      return
    }
    if (k === 'gather') {
      const node = this.nodes.find(
        (a) => !a.wait && distance(p, a) < 4 && Math.abs(p.y - floorAt(a.x, a.z)) < 5,
      )
      if (!node) return this.message(p, 'Move closer to a crystal')
      record(p, 'gather')
      node.wait = 30
      p.crystals++
      this.message(p, '+1 Aether crystal')
      this.award(p, 10, 5)

      return
    }
    if (typeof k !== 'number') return
    const rank = RPG.abilityRank(p, k)
    if (RPG.active.includes(k) && !rank) return this.message(p, 'Unlock in Skills [K]')
    if (k === 6 && p.riding < 0 && !p.flying && rideChoice(p) < 0)
      return this.message(
        p,
        p.level < 3
          ? 'Unlock your first mount at Level 3 (Quest: First Bridle)'
          : 'Visit the Stable Master · V',
      )
    if (p.riding >= 0 && !p.flying && ![5, 6].includes(k)) p.riding = -1
    const skill = kits[p.role][k]
    if (!skill) return
    if (k === 0 && p.cds[0] > 0) {
      if (p.cds[0] <= comboTimes(p.role)[p.combo - 1] * 0.35) {
        p.queued = true
        p.locked = lock
      }
      return
    }
    if (p.cds[k] > 0) return this.message(p, skill.name + ' · ' + p.cds[k].toFixed(1) + 's cooldown')
    if (k !== 5 && k !== 0) p.queued = false
    if (p.mp < RPG.fee(p, k, skill.cost)) return this.message(p, 'Not enough mana')
    if (k === 5) {
      if (lock !== 'potion1' && lock !== 'potion2' && lock !== 'broth' && lock !== 'elixir') {
        if (available(p, broth)) lock = 'broth'
        else if (!p.potions && !p.greater && available(p, elixir)) lock = 'elixir'
        else if (!p.potions && !p.greater) return this.message(p, 'Brew a potion in your bag')
      }
      if (
        (lock === 'broth' && !available(p, broth)) ||
        (lock === 'elixir' && !available(p, elixir)) ||
        (lock === 'potion1' && !p.potions) ||
        (lock === 'potion2' && !p.greater)
      )
        return this.message(p, 'Potion unavailable')
      const limits = RPG.derived(p)
      if (p.hp >= limits.hp && (lock !== 'elixir' || p.mp >= limits.mana))
        return this.message(p, 'Health is full')
    }
    if (p.flying && [1, 2, 3, 4, 7].includes(k)) return this.message(p, 'Dismount to use class skills')
    // A new action ends scripted Eclipse movement without resetting the damage cooldown.
    if (p.role === 'Assassin' && k !== 5)
      for (const a of this.attacks) if (a.p === p && a.k === 7) a.interrupted = true
    if (k !== 5 && k !== 6) p.travelCombat = 5
    p.cds[k] = RPG.active.includes(k) ? skillCooldown(p, skill.cd, rank) : skill.cd
    p.mp -= RPG.fee(p, k, skill.cost)
    if (p.selectedTalents?.length && RPG.active.includes(k)) this.onSkill(p, k)
    if (p.role !== 'Warrior' && !p.flying && k !== 5 && k !== 6) {
      if (k === 4) {
        p.roar = 8 + Math.max(0, rank - 1) * 0.5
        if (p.role === 'Mage') {
          p.ward = 30
          p.roar = 8
        }
        this.events.push({ actor: id, skill: k })
        return
      }
      if (k === 0) {
        p.locked = lock
        p.combo = p.window > 0 ? (p.combo % 3) + 1 : 1
        p.window = 0.85
        p.cds[0] =
          (comboTimes(p.role)[p.combo - 1] * 100) /
          RPG.derived(p).speed /
          (p.role === 'Archer' && p.roar ? 1.25 : 1)
      }
      const foes = this.enemies(p).filter(
        (f) =>
          f.hp &&
          (!f.boss || canFight(p)) &&
          distance(p, f) <=
            (p.role === 'Assassin'
              ? skill.range
              : 20 + (p.role === 'Archer' ? p.growth.ranks[8] * 0.5 : 0)) &&
          Math.abs(f.y - p.y) < 8,
      )
      const target =
        foes.find((f) => f.id === lock) ??
        (p.role === 'Mage' && k === 0 ? undefined : foes.sort((a, b) => distance(p, a) - distance(p, b))[0])
      if (target && distance(p, target) > 0.001) p.yaw = Math.atan2(target.x - p.x, p.z - target.z)
      p.facingLock = p.role === 'Archer' ? Math.max(0.21, bowLoose(k, p.combo) + 0.04) : 0.21
      if (k === 2 && p.role === 'Archer') {
        p.dash = 0.19
        p.jumpGrace = 0.4
        p.vy = 5.5
      }
      if (p.role === 'Assassin') {
        const origin = { x: p.x, z: p.z }
        const center = target
          ? { x: target.x, z: target.z }
          : { x: p.x + Math.sin(p.yaw) * 2.6, z: p.z - Math.cos(p.yaw) * 2.6 }
        if (k === 1 || k === 7) {
          const travel = target ? Math.max(0, distance(p, target) - 2.65) : k === 1 ? 5 : 0
          slide(p, Math.sin(p.yaw) * travel, -Math.cos(p.yaw) * travel)
          if (p.room.startsWith(spirePrefix)) boundSpire(p, arenaX)
          p.speed = 0
          if (!target) {
            center.x = p.x + Math.sin(p.yaw) * 2
            center.z = p.z - Math.cos(p.yaw) * 2
          }
        }
        this.attacks.push({
          p,
          k,
          stage: k === 0 ? p.combo : 1,
          time: 0,
          origin,
          yaw: p.yaw,
          hits: new Set(),
          center,
          shots: 0,
          victim: target?.id,
        })
        this.events.push({ actor: id, skill: k, stage: k === 0 ? p.combo : 1, endpoint: center, origin })
        return
      }
      let empowered = false
      if (!k && has(p, 'deadeye')) {
        const run = (p.talentRun ??= {})
        run.arrows = ((run.arrows ?? 0) + 1) % 3
        empowered = run.arrows === 0
      }
      const forwardRange = p.role === 'Mage' ? 20 : 16
      let aimed = target
      if (!aimed && p.role === 'Mage' && k === 0) {
        let nearest = Infinity
        for (const f of foes) {
          const dx = f.x - p.x,
            dz = f.z - p.z,
            along = dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw)
          if (
            along >= 0 &&
            along < nearest &&
            Math.abs(dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw)) < 1.35
          ) {
            aimed = f
            nearest = along
          }
        }
      }
      const center =
        k === 2 && p.role === 'Mage'
          ? { x: p.x, z: p.z }
          : aimed
            ? { x: aimed.x, z: aimed.z }
            : { x: p.x + Math.sin(p.yaw) * forwardRange, z: p.z - Math.cos(p.yaw) * forwardRange }
      this.attacks.push({
        p,
        k,
        stage: empowered ? 3 : k === 0 ? p.combo : 1,
        empowered,
        time: 0,
        origin: { x: p.x, z: p.z },
        yaw: p.yaw,
        hits: new Set(),
        center,
        victim: aimed?.id,
        shots: 0,
      })
      this.events.push({
        actor: id,
        skill: k,
        stage: empowered ? 3 : k === 0 ? p.combo : 1,
        talent: empowered ? 'deadeye' : undefined,
        endpoint: center,
        target: aimed?.id,
      })
      return
    }
    if (k !== 5 && k !== 6) {
      const target = this.enemies(p).find(
        (m) =>
          m.id === lock &&
          m.hp > 0 &&
          distance(p, m) <= (p.flying ? 22 : k === 0 ? 8 : Math.max(8, skill.range)),
      )
      if (target && distance(p, target) > 0.001) p.yaw = Math.atan2(target.x - p.x, p.z - target.z)
      p.facingLock = k === 0 ? 0.22 : k === 3 ? 0.65 : k === 7 ? 0.47 : k === 1 ? 0.46 : 0.325
    }
    if (k === 6) {
      this.attacks = this.attacks.filter((a) => a.p !== p)
      p.facingLock = 0
      p.boosting = false
      p.combo = p.window = 0
      p.riding = p.riding >= 0 || p.flying ? -1 : lock === 'equipped' ? p.equipped : rideChoice(p)
      p.castMount = -1
      p.castTime = p.radiance = 0
      p.flying = p.riding >= 6
      if (p.flying) refreshCosmetics(p)
      p.jumpGrace = p.leap = p.charge = p.dash = 0
      p.queued = false
      p.speed = p.vx = p.vz = p.energy = 0
      p.vy = p.flying ? 0 : Math.max(-6, p.vy * 0.4)
      if (p.flying) {
        p.speed = 0
        p.y = Math.max(p.y + 1.9, floorAt(p.x, p.z) + 2)
      }
    } else if (k === 5) {
      const before = p.hp,
        limits = RPG.derived(p)
      if (lock === 'broth' || lock === 'elixir') {
        const i = lock === 'broth' ? broth : elixir
        p.life!.stacks[i]--
        p.life!.serial++
        p.hp = Math.min(limits.hp, p.hp + limits.hp * (i === broth ? 0.45 : 0.7))
        if (i === broth) p.brothRegen = 10
        else p.mp = Math.min(limits.mana, p.mp + limits.mana * 0.6)
        this.lifeProgress(p, 'use', i)
      } else {
        const greater =
          p.greater > 0 &&
          (lock === 'potion2' || !p.potions || (lock !== 'potion1' && limits.hp - p.hp > 60))
        if (greater) p.greater--
        else p.potions--
        p.hp = Math.min(limits.hp, p.hp + (greater ? 130 : 60))
      }
      this.events.push({ actor: id, skill: k, target: id, amount: Math.ceil(p.hp - before), heal: true })
      return
    } else if (k === 4) p.roar = 8 + Math.max(0, rank - 1) * 0.5
    else {
      if (k === 0) {
        p.locked = lock
        p.combo = p.flying ? 1 : p.window > 0 ? (p.combo % 3) + 1 : 1
        p.window = 0.85
        p.cds[0] = (comboTimes(p.role)[p.combo - 1] * 100) / RPG.derived(p).speed
        const foe = this.enemies(p).find((m) => m.id === lock && m.hp > 0 && distance(p, m) <= 8)
        if (foe && !p.flying) {
          if (distance(p, foe) > 3.6) p.dash = (distance(p, foe) - 2.9) / 28
        }
        if (p.combo === 3 && !p.dash) p.dash = 0.025
      }
      if (k === 2) p.charge = p.dash = 0.325
      if (k === 3) {
        p.leap = 0.65
        p.jumpGrace = 0.48
        p.vy = 8.1
        p.speed = 9
        p.vx = 9 * Math.sin(p.yaw)
        p.vz = -9 * Math.cos(p.yaw)
      }
      this.attacks.push({
        p,
        k,
        stage: k === 0 ? p.combo : 1,
        time: 0,
        origin: { x: p.x, z: p.z },
        yaw: p.yaw,
        hits: new Set(),
      })
    }
    this.events.push({
      actor: id,
      skill: k,
      stage: k === 0 ? p.combo : 1,
      talent: k !== 0 && k !== 4 && has(p, 'rend') ? 'rend' : undefined,
    })
  }
  private resolve(dt: number, actor?: string) {
    for (let i = this.attacks.length - 1; i >= 0; i--) {
      const a = this.attacks[i],
        { p, k, yaw } = a
      if (actor && p.id !== actor) continue
      a.time += dt
      if (a.time > 2 || this.encounters.paused(p)) {
        this.attacks.splice(i, 1)
        continue
      }
      if (a.center && p.role === 'Assassin') {
        const shot = a.shots ?? 0,
          count = k === 2 ? 4 : k === 7 ? 6 : 1
        if (a.time < (k === 3 ? 0.22 : 0.09) + shot * (k === 7 ? 0.115 : 0.095)) continue
        const last = shot === count - 1
        if (k === 7) {
          const input = this.inputs.get(p.id)
          if (input?.manual || input?.lift || input?.x || input?.z) a.interrupted = true
          if (!a.interrupted && distance(p, a.center) < 5) {
            const angle = yaw + shot * 2.4
            slide(p, a.center.x + Math.sin(angle) * 2.5 - p.x, a.center.z - Math.cos(angle) * 2.5 - p.z)
            p.yaw = angle + Math.PI
          }
        }
        const source = k === 7 ? a.center : k === 3 ? a.origin : p
        const targets = this.enemies(p)
          .filter((m) => {
            if (!m.hp || Math.abs(m.y - p.y) > 4 || (m.boss && !canFight(p))) return false
            const d = distance(source, m),
              along = (m.x - source.x) * Math.sin(yaw) - (m.z - source.z) * Math.cos(yaw)
            if (k === 7) return d < (last ? 5.4 : 3.8) && distance(p, source) < 9
            if (k === 3) return d <= 11 && along >= d * 0.64
            return d <= (k === 2 ? 4.4 : 3.9) && (along >= -0.35 || a.stage === 2 || m.id === a.victim)
          })
          .sort((x, y) => Number(y.id === a.victim) - Number(x.id === a.victim))
        for (const m of targets) {
          this.hit(
            p,
            m,
            k,
            k === 7 && last ? 3 : k === 2 && last && has(p, 'bleed') ? 4 : a.stage,
            k === 2 ? 0.82 : k === 7 && !last ? 0.64 : 1,
          )
          if (k === 0 && a.stage !== 2) break
        }
        if (last) this.attacks.splice(i, 1)
        else a.shots = shot + 1
        continue
      }
      if (a.center) {
        const archer = p.role === 'Archer',
          spot = a.center
        const count = k === 0 && a.stage === 2 ? 2 : archer && k === 1 ? 3 : archer && k === 7 ? 5 : 1
        const shot = a.shots ?? 0
        const delay = rangedImpact(k, a.stage, archer)
        if (a.time < delay + shot * 0.12) continue
        const alive = this.enemies(p).filter(
          (m) => m.hp && (!m.boss || canFight(p)) && Math.abs(p.y - m.y) < 9,
        )
        const direct = alive.find((m) => m.id === a.victim && distance(m, spot) < 6)
        const final = shot === count - 1
        const line = archer && (k === 3 || (k === 0 && a.stage === 3))
        const chain = !archer && k === 3
        const radius =
          k === 1
            ? 5
            : !archer && k === 2
              ? 7
              : k === 7 && final
                ? archer
                  ? 4
                  : 8
                : !archer && k === 0 && a.stage === 3
                  ? 4
                  : 0
        let targets = alive.filter((m) => {
          const x = m.x - a.origin.x,
            z = m.z - a.origin.z
          const forward = x * Math.sin(yaw) - z * Math.cos(yaw)
          return line
            ? forward > 0 && forward < 23 && Math.abs(x * Math.cos(yaw) + z * Math.sin(yaw)) < 1.75
            : radius
              ? distance(m, spot) <= radius * radiusFactor(p)
              : m === direct
        })
        if (chain && direct) {
          targets = [direct]
          while (targets.length < 4) {
            const prev = targets.at(-1)!
            const next = alive
              .filter((m) => !targets.includes(m) && distance(m, prev) < 18)
              .sort((a, b) => distance(a, prev) - distance(b, prev))[0]
            if (!next) break
            targets.push(next)
          }
          this.events.push({ actor: p.id, skill: k, chain: targets.map((m) => ({ x: m.x, z: m.z })) })
        }
        // Roll once per arrow or volley pulse, even when the shot hits a crowd.
        const primary = archer && direct && targets.includes(direct) ? direct : targets[0]
        for (const m of targets)
          this.hit(
            p,
            m,
            k,
            k === 7 && final ? 3 : a.stage,
            a.empowered && has(p, 'deadeye')
              ? 1.25
              : k === 0 && count === 2
                ? 0.68
                : !archer && k === 0 && a.stage === 3 && m !== direct
                  ? 0.35
                  : 1,
            m === primary,
          )
        if (final) this.attacks.splice(i, 1)
        else a.shots = shot + 1
        continue
      }
      const at =
        k === 0
          ? [0.18, 0.15, 0.28][a.stage - 1]
          : k === 1
            ? 0.1 + 0.18 * (a.stage - 1)
            : k === 3
              ? 0.65
              : k === 7
                ? [0.14, 0.29, 0.47][a.stage - 1]
                : 0
      if (a.time + 1e-6 < at || (k === 3 && p.y > floorAt(p.x, p.z) + 0.05)) continue
      if (k === 3)
        this.events.push({
          actor: p.id,
          skill: k,
          landing: true,
          talent: has(p, 'quake') ? 'quake' : has(p, 'rend') ? 'rend' : undefined,
        })
      const wave = k === 7 && a.stage === 3
      const center = wave ? a.origin : p
      const candidates = this.enemies(p)
        .filter((m) => {
          const d = distance(center, m),
            dx = m.x - center.x,
            dz = m.z - center.z
          const along = dx * Math.sin(yaw) - dz * Math.cos(yaw)
          if (!m.hp || a.hits.has(m.id) || Math.abs(m.y - p.y) > (p.flying ? 23 : 4)) return false
          if (wave)
            return (
              along >= 0 &&
              along <= Math.min(17, (a.time - at) * 39 + 2) &&
              Math.abs(dx * Math.cos(yaw) + dz * Math.sin(yaw)) < 2.4
            )
          if (k === 0) return d <= (p.flying ? 22 : 4) && (along >= -0.5 || m.id === p.locked)
          return d <= (k === 2 ? 2.1 : k === 7 ? 5 : k === 3 && has(p, 'quake') ? 8 : skills[k].range)
        })
        .sort(
          (x, y) =>
            Number(y.id === p.locked) - Number(x.id === p.locked) || distance(x, p) - distance(y, p),
        )
      for (const m of candidates) {
        a.hits.add(m.id)
        this.hit(p, m, k, a.stage)
        if (k === 0) break
      }
      if ((k === 2 && a.time < 0.325) || (wave && a.time < 0.9)) continue
      if ((k === 1 || k === 7) && a.stage < 3) {
        a.stage++
        a.hits.clear()
        continue
      }
      this.attacks.splice(i, 1)
    }
  }
  step(dt: number, actor?: string, advanceRoom = true) {
    if (!Number.isFinite(dt) || dt <= 0) return
    this.time += dt
    for (const p of this.heroes.values()) {
      if (actor && p.id !== actor) continue
      if (p.meal || p.depleted) {
        const hadMeal = !!p.meal
        tickLifeTimers(p, dt)
        if (hadMeal && !p.meal) p.hp = Math.min(p.hp, RPG.derived(p).hp)
      }
      if (p.downed || this.encounters.paused(p)) {
        p.petRun = undefined
        continue
      }
      if (Math.floor(this.time) !== Math.floor(this.time - dt)) reconcileJournal(p)
      if (p.journal?.accepted) creditStory(p, 0)
      p.grace = Math.max(0, p.grace - dt)
      const direct = this.inputs.get(p.id)!
      move(
        p,
        direct.manual || direct.lift > 0
          ? direct
          : p.leap > 0
            ? { ...direct, yaw: p.yaw, x: 0, z: 1, fast: true, lift: 0 }
            : p.dash > 0
              ? { ...direct, yaw: p.yaw }
              : direct,
        dt,
      )
      if (p.talentRun) tickTalents(p, dt)
      this.tickMount(p, dt)
      if (p.activePetId) {
        const pickup = petPickup(p, dt, inPickupRange(p))
        if (pickup) {
          const run = p.petRun
          this.collect(p, pickup.drop)
          p.petRun = run
          this.events.push({ actor: p.id, skill: -1, petPickup: true })
        }
      }
      p.window = Math.max(0, p.window - dt)
      if (!p.window) p.combo = 0
      const limits = RPG.derived(p)
      if (p.roar) p.hp = Math.min(limits.hp, p.hp + (p.recovery ? 1.5 : 5) * Math.min(dt, p.roar))
      if (p.role === 'Mage') p.ward = p.roar > dt ? Math.min(40, p.ward + dt * 4) : 0
      if ((p.role === 'Archer' || p.role === 'Mage') && p.roar) p.mp = Math.min(limits.mana, p.mp + dt * 3)
      p.roar = Math.max(0, p.roar - dt)
      p.charge = Math.max(0, p.charge - dt)
      p.leap = Math.max(0, p.leap - dt)
      for (let i = 0; i < p.cds.length; i++) p.cds[i] = Math.max(0, p.cds[i] - dt)
      if (p.queued && p.cds[0] < 0.0001) {
        p.queued = false
        p.cds[0] = 0
        this.act(p.id, 0, p.locked)
      }
      const regen = p.activePetId ? pets[p.activePetId].regen : 0
      p.mp = Math.min(limits.mana, p.mp + 4 * dt * (1 + regen / 100))
      if (p.brothRegen) {
        p.hp = Math.min(limits.hp, p.hp + limits.hp * 0.01 * Math.min(dt, p.brothRegen))
        if ((p.brothRegen -= dt) <= 1e-8) delete p.brothRegen
      }
      if (p.travelCombat) p.travelCombat = Math.max(0, p.travelCombat - dt)
      if (p.growth.travelWait) {
        p.growth.travelWait -= dt
        if (p.growth.travelWait < 1e-8) delete p.growth.travelWait
      }
      const attuned = discover(p)
      if (attuned) this.message(p, 'Waystone Attuned: ' + attuned.name)
      p.recovery = Math.max(0, p.recovery - dt)
      if (!p.recovery) p.hp = Math.min(limits.hp, p.hp + (3 + p.growth.stats[3] * 0.15) * dt)
      if (!p.room && lesson(p) === 'ride' && p.riding >= 0) {
        p.trail ??= 0
        if (distance(p, trail[p.trail]) <= 5.75) {
          // Only the replaying authority can confirm the final marker. A rejected
          // prediction must never display a payout or advance the tracker.
          if (this.predicting && p.trail === trail.length - 1) p.awaitingTrail = true
          else p.trail++
          if (p.trail === trail.length && completeOnce(p, 'saddle-up')) {
            const receipt = beginReward(p)
            reconcileLevels(p)
            p.seals[0]++
            this.award(p, 60, 40)
            this.completed(p, receipt('saddle-up', 'Saddle Up · Ground Mount Mastery', 60))
          }
        }
      }
    }
    this.resolve(dt, actor)
    if (advanceRoom) this.encounters.step(dt)
    for (const a of this.nodes) a.wait = Math.max(0, a.wait - dt)
    for (const m of this.foes) {
      if (m.wait > 0) {
        m.wait = Math.max(0, m.wait - dt)
        if (!m.wait)
          Object.assign(m, m.home, {
            hp: m.max,
            aggroTargetId: undefined,
            alert: 0,
            evading: false,
            warning: 0,
            danger: undefined,
            pattern: undefined,
            poise: 0,
            ready: false,
            stun: 0,
            strike: 0,
            stagger: 0,
            cd: 0,
            y: floorAt(m.home.x, m.home.z),
          })
        continue
      }
      // Sleeping packs do not participate in distant separation scans.
      if (
        !m.boss &&
        !m.aggroTargetId &&
        !m.evading &&
        m.hp === m.max &&
        !m.warning &&
        !m.strike &&
        distance(m, m.home) < 0.15
      ) {
        let nearby = false
        for (const h of this.heroes.values())
          if ((m.x - h.x) ** 2 + (m.z - h.z) ** 2 < 60 * 60) {
            nearby = true
            break
          }
        if (!nearby) continue
      }
      if (!m.boss && excluded(m)) Object.assign(m, m.home, { y: floorAt(m.home.x, m.home.z) })
      if (m.boss && !Array.from(this.heroes.values()).some(canFight)) {
        delete m.wounds
        delete m.chill
        Object.assign(m, m.home, {
          hp: m.max,
          aggroTargetId: undefined,
          alert: 0,
          cd: 0,
          warning: 0,
          danger: undefined,
          pattern: undefined,
          strike: 0,
          stagger: 0,
          stun: 0,
        })
        this.assists.delete(m.id)
        continue
      }
      m.alert = Math.max(0, (m.alert ?? 0) - dt)
      const provoked = m.aggroTargetId ? this.heroes.get(m.aggroTargetId) : undefined
      if (
        !m.boss &&
        m.aggroTargetId &&
        (!provoked ||
          (provoked.flying && Math.abs(provoked.y - m.y) > 14 && !m.stun) ||
          provoked.grace ||
          distance(provoked, m.home) > 40 ||
          (!species[m.level] &&
            huntingGround(m.home) &&
            (provoked.x < 29 || provoked.x > 188 || Math.abs(provoked.z) > 36)))
      ) {
        delete m.wounds
        delete m.chill
        m.evading = true
        m.aggroTargetId = undefined
        m.danger = undefined
        m.warning = m.strike = m.stun = m.cd = m.alert = 0
        this.assists.delete(m.id)
      }
      if (m.evading) {
        const d = distance(m, m.home)
        m.hp = Math.min(m.max, m.hp + m.max * dt)
        if (d <= dt * 9) Object.assign(m, m.home, { hp: m.max, evading: false, ready: false, slow: 0 })
        else {
          m.yaw = Math.atan2(m.home.x - m.x, m.z - m.home.z)
          moveFoe(m, Math.sin(m.yaw) * dt * 9, -(Math.cos(m.yaw) * dt * 9))
        }
        m.y = floorAt(m.x, m.z)
        continue
      }
      const pace = m.chill || m.wounds ? this.tickAfflictions(m, dt) : dt
      if (!m.hp) continue
      m.slow = Math.max(0, (m.slow ?? 0) - dt)
      m.poise = Math.max(0, (m.poise ?? 0) - dt)
      m.stun = Math.max(0, (m.stun ?? 0) - dt)
      m.stagger = Math.max(0, (m.stagger ?? 0) - dt)
      m.cd = Math.max(0, m.cd - pace)
      m.strike = Math.max(0, (m.strike ?? 0) - dt)
      // Yield space even during passive, wind-up, stun and recovery. Never overwrite player velocity.
      for (const h of this.heroes.values()) {
        if (h.flying || Math.abs(m.y - h.y) > 3) continue
        const gap = distance(h, m),
          radius = m.boss ? 2.65 : 1.95
        if (gap >= radius) continue
        const yaw = gap < 0.001 ? h.yaw : Math.atan2(m.x - h.x, h.z - m.z)
        const push = Math.min(radius - gap, dt * 8)
        moveFoe(m, Math.sin(yaw) * push, -(Math.cos(yaw) * push))
        if (m.boss) m.y = floorAt(m.x, m.z)
        else constrainFoe(m)
      }
      if (!m.boss) {
        for (const other of this.foes) {
          if (other === m || !other.hp || other.boss) continue
          const dx = m.x - other.x,
            dz = m.z - other.z
          if (Math.abs(dx) >= 1.8 || Math.abs(dz) >= 1.8) continue
          const d = Math.hypot(dx, dz)
          if (d >= 1.8) continue
          const push = Math.min((1.8 - d) * 0.5, dt * 3)
          moveFoe(m, push * (d ? dx / d : m.id < other.id ? -1 : 1), push * (d ? dz / d : 0))
        }
        constrainFoe(m)
      }
      if (m.stun || (m.passive && m.hp === m.max)) continue
      if (m.warning && m.blast) {
        m.warning = Math.max(0, m.warning - dt)
        if (m.danger) m.danger.left = m.warning
        if (!m.warning) {
          if (m.danger) this.events.push({ actor: m.id, skill: -1, burst: m.danger })
          m.strike = 0.46
          for (const h of this.heroes.values()) {
            if (m.danger) {
              if (
                (m.boss ? canFight(h) : !h.room && !h.flying && !excluded(h) && Math.abs(h.y - m.y) < 4) &&
                hitsZone(m.danger, h)
              )
                this.hurt(h, m, m.boss ? 64 : (7 + m.level * 1.6) * (m.level === 6 ? 1 : 1.55))
            } else if (m.boss) {
              if (canFight(h) && distance(h, m.blast) < 6) this.hurt(h, m, 64)
            } else if (
              h.id === m.victim &&
              !h.flying &&
              !excluded(h) &&
              Math.abs(h.y - m.y) < 4 &&
              distance(h, m.blast) < (m.level >= 6 ? 3 : 2.1)
            )
              this.hurt(h, m, (7 + m.level * 1.6) * (species[m.level]?.elite ? 1.55 : 1))
          }
          m.danger = undefined
        }
        continue
      }
      if (m.strike) continue
      let target: Hero | undefined,
        nearest = m.boss ? 85 : m.hp < m.max ? 19 : 8
      for (const h of this.heroes.values()) {
        if (h.grace) continue
        if (h === provoked && (!m.boss || canFight(h))) {
          target = h
          break
        }
        if (!m.boss && huntingGround(m.home) && !huntingGround(h)) continue
        if ((m.boss && !canFight(h)) || (!m.boss && (excluded(h) || h.flying))) continue
        const d = distance(h, m)
        if (
          d < nearest &&
          Math.abs(h.y - m.y) < (m.boss ? 24 : 9) &&
          distance(h, m.home) < (m.boss ? 41 : 19)
        ) {
          target = h
          nearest = d
        }
      }
      if (!target) m.ready = false
      const aim = target ?? m.home
      const gap = distance(m, aim)
      const range = m.boss ? 5 : target?.role === 'Assassin' ? 2.65 : 2.3
      if (gap > 0.01) m.yaw = Math.atan2(aim.x - m.x, m.z - aim.z)
      if (gap > (target ? range : 0.15)) {
        const travel = pace * (m.slow ? 1.3 : provoked && !m.boss && gap > 6 ? 6 : 3)
        moveFoe(m, Math.sin(m.yaw) * travel, -(Math.cos(m.yaw) * travel))
        if (m.boss) m.y = floorAt(m.x, m.z)
        else constrainFoe(m)
      } else if (target && !m.cd) {
        if (!m.boss && !m.ready) {
          m.ready = true
          m.cd = 0.45
          continue
        }
        m.cd = m.boss ? 3.6 : 2.05
        m.warning = m.level >= 6 ? 0.45 : 0.38
        m.victim = target.id
        m.blast = { x: target.x, z: target.z }
        if (m.boss || m.level === 6 || species[m.level]?.elite) {
          const pattern = m.pattern ?? (m.level === 24 ? 1 : m.level === 30 ? 2 : 0)
          m.pattern = m.level === 6 ? 0 : (pattern + 1) % 3
          const duration = (m.warning = m.windup = [1.25, 1.35, 1.65][pattern])
          const origin = pattern ? m : m.blast
          m.danger = {
            owner: m.id,
            kind: ['Ground Slam', 'Cleave Sweep', 'Piercing Beam'][pattern],
            x: origin.x,
            z: origin.z,
            r: pattern === 0 ? (m.boss ? 6 : m.level === 6 ? 3 : 4) : pattern === 1 ? 9 : 14,
            angle: pattern === 1 ? 2.1 : 0,
            halfWidth: pattern === 2 ? 1.8 : undefined,
            yaw: m.yaw,
            ring: false,
            left: duration,
            duration,
          }
        }
      }
    }
    // Resolve the final gathering frame after monster hits so damage wins ties.
    for (const p of this.heroes.values()) {
      if (!p.activity || (actor && actor !== p.id)) continue
      const result = tickLife(p, dt, this.inputs.get(p.id))
      if (result) this.message(p, result)
    }
  }
  hurt(target: Hero, m: Foe, base: number) {
    if (target.grace > 0) return
    const combat = RPG.derived(target)
    if (combatRoll(target) * 100 < combat.evade) {
      if (has(target, 'riposte')) {
        this.heal(target, combat.hp * 0.05, combat.hp)
        ;(target.talentRun ??= {}).counter = 4
      }
      this.events.push({
        actor: m.id,
        target: target.id,
        skill: 7,
        amount: 0,
        miss: true,
        damageOnly: true,
      })
      return
    }
    const amount = Math.round(
      (base * (target.roar && target.role === 'Warrior' ? 0.75 : 1) * 100) / (100 + combat.def),
    )
    if (amount > 0 && has(target, 'quake') && !target.talentRun?.guard) {
      this.shorten(target, 0.5)
      ;(target.talentRun ??= {}).guard = 1
    }
    const blocked = Math.min(target.ward, amount)
    target.ward -= blocked
    target.hp -= amount - blocked
    target.recovery = 6
    this.events.push({ actor: m.id, skill: 7, target: target.id, amount: amount - blocked })
    if (target.hp <= 0) {
      clearTalentEffects(target)
      if (target.room) {
        target.downed = true
        target.hp = 0
        target.revive = 5
        this.attacks = this.attacks.filter((a) => a.p !== target)
        this.inputs.set(target.id, still())
        return
      }
      this.resetHero(target)
      this.message(target, 'You fell in battle. Revived in Sanctuary Haven.')
    }
  }
  forPlayer(frame: Snapshot, p: Hero): Snapshot {
    const heroes = frame.heroes.filter((h) => h.room === p.room)
    const foes = this.enemies(p)
    return {
      heroes,
      foes,
      nodes: p.room ? [] : frame.nodes,
      encounters: this.encounters.overview(p),
      events: frame.events.filter(
        (e) => heroes.some((h) => h.id === e.actor) || foes.some((m) => m.id === e.actor),
      ),
    }
  }
  snapshot(): Snapshot {
    const events = this.events
    this.events = []
    return { heroes: [...this.heroes.values()], nodes: this.nodes, foes: this.foes, events }
  }
}
export const inPickupRange = (p: Hero) => Math.abs(p.y - floorAt(p.x, p.z)) < 5
export const crystalsAt = (n: Point) => Math.max(0, terrain(n.x, n.z))

export function questRegistry() {
  return [
    ...Object.keys(quests)
      .map(Number)
      .map((index) => ({
        id: index === 7 ? 'patrol' : campaignIds[index]!,
        name: questFor(starter(), index).name,
        index,
        cadence: index === 7 ? ('repeatable_manual' as const) : ('one_time' as const),
        kind: 'campaign' as const,
      })),
    ...[companion, ascension].map((q) => ({
      ...q,
      kind: 'levelCampaign' as const,
      cadence: 'one_time' as const,
    })),
    ...lifeQuests.map((q, index) => ({ ...q, index, kind: 'life' as const, cadence: 'one_time' as const })),
    ...milestones.map((m) => ({ ...m, kind: 'milestone' as const, cadence: 'one_time' as const })),
    ...stories.map((s, index) => ({
      id: storyId(index),
      name: s.name,
      index,
      kind: 'zone' as const,
      cadence: 'one_time' as const,
    })),
    ...periods.flatMap((period) =>
      tasks(period, 1).map(([name], index) => ({
        id: period + ':' + index,
        name,
        index,
        period,
        kind: 'cycle' as const,
        cadence: ({ Daily: 'daily', Weekly: 'weekly', Monthly: 'monthly' } as const)[period],
      })),
    ),
  ]
}
