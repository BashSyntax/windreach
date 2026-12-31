export type EntityKind = 'player' | 'npc' | 'monster'
export const npc = { entityKind: 'npc', isNpc: true } as const
export const patrolNames = ['Mira', 'Bram']
export const invalidInvite = 'Cannot invite NPCs to a party'
export function playerTarget(h: { entityKind?: EntityKind; isNpc?: boolean }) {
  return h.entityKind === 'player' && !h.isNpc
}
export function presentPlayers(
  rows: Record<
    string,
    { characterId?: string; charId?: string; entityKind?: EntityKind; isNpc?: boolean }[]
  >,
) {
  const ids = new Set<string>()
  for (const metas of Object.values(rows))
    for (const m of metas) {
      const id = m?.characterId ?? m?.charId
      if (characterId(id) && playerTarget(m)) ids.add(id)
    }
  return ids
}
export function characterId(id: unknown): id is string {
  return typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
}
