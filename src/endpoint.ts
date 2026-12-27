export function realmURL(origin: Pick<Location, 'protocol' | 'host'>) {
  return (origin.protocol === 'https:' ? 'wss://' : 'ws://') + origin.host + '/realm'
}
