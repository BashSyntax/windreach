// The eastern ridge is shared by the terrain, encounter simulation and atlas.
// Keep level keys stable. Saved encounters and the renderer use them to resolve species.
export const regions = [
  {
    name: 'Frostveil Highlands',
    range: '10–16',
    x: 238,
    z: 0,
    levels: [11, 13, 15, 16],
    rock: 0x5777a2,
    glow: 0x62eeff,
    map: [166, 209, 237],
  },
  {
    name: 'Embercrag Wastes',
    range: '17–24',
    x: 238,
    z: 108,
    levels: [18, 20, 22, 24],
    rock: 0x382839,
    glow: 0xff7225,
    map: [134, 57, 39],
  },
  {
    name: 'Astral Spire Plateau',
    range: '25–30',
    x: 238,
    z: 216,
    levels: [26, 28, 30],
    rock: 0x343268,
    glow: 0x83ffed,
    map: [91, 85, 175],
  },
]
export const regionAt = (x: number, z: number) =>
  x >= 192 && x <= 300 && z >= -60 && z <= 276
    ? (regions[Math.max(0, Math.round(z / 108))] ?? regions[2])
    : undefined
export const ridgeRoad = (x: number, z: number) =>
  (x > 154 && x < 241 && Math.abs(z) < 2.55) || (Math.abs(x - 238) < 2.55 && z >= 0 && z < 238)
type Species = { name: string; hp: number; coat: number; heavy?: boolean; elite?: boolean }
export const species: Record<number, Species | undefined> = {
  11: { name: 'Frost Stalker', hp: 1080, coat: 0x45618a },
  13: { name: 'Rime Horned Stag', hp: 1240, coat: 0xd5e8ec },
  15: { name: 'Glacial Golem', hp: 1580, coat: 0x578bc0, heavy: true },
  16: { name: 'Frostveil Matriarch', hp: 3400, coat: 0x94dcf6, elite: true },
  18: { name: 'Ash Stalker', hp: 1700, coat: 0x813038 },
  20: { name: 'Obsidian Hound', hp: 1910, coat: 0x252336 },
  22: { name: 'Magma Behemoth', hp: 2270, coat: 0x763528, heavy: true },
  24: { name: 'Pyroclast Warden', hp: 4800, coat: 0x422331, heavy: true, elite: true },
  26: { name: 'Astral Sentinel', hp: 2500, coat: 0x56409e, heavy: true },
  28: { name: 'Voidscale Drake', hp: 2980, coat: 0x302867 },
  30: { name: 'Starforged Archon', hp: 6500, coat: 0x292553, heavy: true, elite: true },
}
export const element = (level: number) => regions[level >= 25 ? 2 : level >= 17 ? 1 : 0]
export function frontierPacks() {
  const packs = []
  for (const { x, z, levels } of regions) {
    for (const dx of [-19, -9, 9, 19])
      for (const dz of [-19, -9, 9, 19]) {
        const index = (Math.abs(dx) + Math.abs(dz)) / 10 + (dx > 0 ? 1 : 0) + (dz > 0 ? 1 : 0)
        packs.push({ x: x + dx, z: z + dz, level: levels[Math.floor(index) % (levels.length - 1)] })
      }
    packs.push({ x: x + 25, z, level: levels.at(-1)! })
  }
  return packs
}
