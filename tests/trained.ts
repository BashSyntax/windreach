import { starter } from '../src/game.ts'
import { initialGrowth } from '../src/progression.ts'
// Pre-training saves retain their original kit and quest chain.
export const trained = (name?: string) => ({ ...starter(name), growth: initialGrowth(true) })
