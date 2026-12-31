export const roles = ['Warrior', 'Archer', 'Mage', 'Assassin'] as const
export type Role = (typeof roles)[number]
export const validName = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9]{3,16}$/.test(value)
export const isRanged = (role: Role) => role === 'Archer' || role === 'Mage'
export const classInfo = {
  Assassin: {
    title: 'Shadow Duelist',
    text: 'Close the gap with Shadow Step, then chain twin daggers and vanish behind a phantom veil.',
    stats: [96, 48, 39],
    color: '#de8eff',
  },
  Warrior: {
    title: 'Melee Vanguard',
    text: 'Close the gap and break defenses with a three-hit greatsword combo.',
    stats: [85, 95, 24],
    color: '#ffbc62',
  },
  Archer: {
    title: 'Ranged Marksman',
    text: 'Draw a longbow, vault away from danger and pierce lines of enemies.',
    stats: [88, 52, 94],
    color: '#64edbd',
  },
  Mage: {
    title: 'Elemental Arcanist',
    text: 'Chain lightning, raise a ward and call down a celestial meteor.',
    stats: [98, 45, 85],
    color: '#c2a0ff',
  },
}
export const techniques = {
  Assassin: [
    ['Twin Cross-Cut', 'Twin Cross-Cut → Spinning Reverse Slash → Shadow Fang Finisher'],
    ['Shadow Step', 'Blink to your foe and slash through the shadows.'],
    ['Twin Fang Flurry', 'Four rapid crossing strikes in front of you.'],
    ['Fan of Daggers', 'Throw five blades in a cone and slow targets for 3s.'],
    ['Phantom Veil', '8s · +30% speed, +25% crit, 20% dodge and healing.'],
    ['Crimson Eclipse', 'Chain shadow strikes around your target and detonate a dark moon.'],
  ],
  Archer: [
    ['Quick Arrow', 'Quick Arrow → Rapid Twin-Arrow Shot → Charged Piercing Wind Arrow'],
    ['Arrow Rain', 'A shower of arrows hits a marked area three times.'],
    ['Gale Vault', 'Vault backward and fire a slowing wind arrow.'],
    ['Piercing Gale', 'Fire a piercing arrow through a line of foes.'],
    ['Hawk’s Focus', '+25% attack speed and crit chance. Regenerate stamina and health.'],
    ['Tempest Barrage', 'Rapid golden volley with an explosive final arrow.'],
  ],
  Mage: [
    ['Arcane Bolt', 'Arcane Bolt → Dual Spark Bolts → Astral Nova Orb'],
    ['Ember Meteorite', 'Launch a blazing fireball with a flame shockwave.'],
    ['Frost Nova', 'Repel and chill enemies within 7 blocks for 3s.'],
    ['Stormcall Chain', 'Lightning arcs to up to four nearby enemies.'],
    ['Arcane Ward', 'Shield, +20% magic attack and HP/MP recovery for 8s.'],
    ['Celestial Cataclysm', 'Drop a meteor on a large rune for heavy area damage.'],
  ],
}
export const rangedRange = 16
export const getDesiredCombatRange = (role: Role) =>
  isRanged(role) ? rangedRange : role === 'Assassin' ? 3.2 : 3.4

// Recovery is part of the cycle. Flight starts on the loose, before the damage tick.
export function bowCycle(skill: number, stage: number) {
  if (skill === 0) return stage === 3 ? 0.45 : stage === 2 ? 0.248 : 0.272
  return skill === 1 ? 0.4 : skill === 2 ? 0.088 : skill === 7 ? 0.16 : 0.255
}
export const bowLoose = (skill: number, stage: number) => bowCycle(skill, stage) * 0.62

// Shared seconds from cast to first impact for the simulation and projectile trails.
export function rangedImpact(skill: number, stage: number, archer: boolean) {
  if (skill === 0) return stage === 3 ? 0.36 : 0.24
  if (skill === 7) return archer ? 0.16 : 0.74
  if (skill === 1) return 0.38
  if (skill === 2) return 0.09
  return 0.23
}
