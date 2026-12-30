import { meadowStrider } from './meadowStrider.ts'
import { tuskboar } from './tuskboar.ts'
import { scarab } from './scarab.ts'
import { direwolf } from './direwolf.ts'
import { salamander } from './salamander.ts'
import { warbear } from './warbear.ts'
import { griffin } from './griffin.ts'
import { phoenix } from './phoenix.ts'
import { grimoire } from './grimoire.ts'
import { wyvern } from './wyvern.ts'
import { celestialDragon } from './celestialDragon.ts'
import type { MountRig } from './rig.ts'

export const builders: Readonly<Partial<Record<number, () => MountRig>>> = {
  0: meadowStrider,
  1: tuskboar,
  2: scarab,
  3: direwolf,
  4: salamander,
  5: warbear,
  6: griffin,
  7: phoenix,
  10: grimoire,
  11: wyvern,
  12: celestialDragon,
}
export function buildMount(id: number) {
  const build = builders[id]
  if (!build) throw new RangeError('Unknown banner mount ' + id)
  return build()
}
