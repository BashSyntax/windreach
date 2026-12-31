import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { roles, type Role } from '../classes.ts'
import { backend, type Current, type Entry, type Saved, type StorageProvider } from './protocol.ts'

export class LocalApiStorageProvider implements StorageProvider {
  readonly mode = 'local'
  private async post(path: string, data: unknown) {
    const response = await fetch('/api/characters' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    return response.json()
  }
  current(token: string): Promise<Current> {
    return this.post('/current', { token })
  }
  async check(name: string) {
    return (await fetch('/api/characters/check-name?name=' + encodeURIComponent(name))).json()
  }
  create(name: string, role: Role, claim?: string) {
    return this.post('', { name, role, claim })
  }
}
export class SupabaseStorageProvider implements StorageProvider {
  readonly mode = 'supabase'
  readonly sdk: SupabaseClient
  readonly name: string
  readonly url: string
  readonly key: string
  guest = false
  user = ''
  selected?: Entry
  version = 0
  auto: Record<string, unknown> = {}
  constructor(config: ReturnType<typeof backend>) {
    this.name = config.name
    this.url = config.url
    this.key = config.key
    this.sdk = createClient(config.url, config.key, { realtime: { params: { eventsPerSecond: 15 } } })
  }
  async rpc<T>(name: string, params: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.sdk.rpc(name, params)
    if (error) throw Error(error.code === '23505' ? 'Nickname already taken' : error.message)
    return data as T
  }
  async resume() {
    const {
      data: { session },
      error,
    } = await this.sdk.auth.getSession()
    if (error) throw error
    if (!session) return false
    this.user = session.user.id
    this.guest = await this.rpc<boolean>('rpc_resume')
    return true
  }
  async login(mode: 'guest' | 'login' | 'register', email: string, password: string, captchaToken: string) {
    if (!captchaToken.trim()) throw Error('Complete the security check before continuing.')
    const auth = this.sdk.auth
    const options = { captchaToken }
    const result =
      mode === 'guest'
        ? await auth.signInAnonymously({ options })
        : mode === 'register'
          ? await auth.signUp({ email, password, options })
          : await auth.signInWithPassword({ email, password, options })
    if (result.error) throw result.error
    return !!result.data.session && (await this.resume())
  }
  async bind(email: string, password: string) {
    const auth = this.sdk.auth
    if (this.guest) {
      const { error } = await auth.updateUser({ email }, { emailRedirectTo: location.origin })
      if (error) throw error
      await this.checkBinding()
      return false
    }
    const { error } = await auth.updateUser({ password })
    if (error) throw error
    await this.resume()
    return true
  }
  async checkBinding() {
    const { error } = await this.sdk.auth.refreshSession()
    if (error) throw error
    if (!(await this.resume())) throw Error('Sign in required')
    return !this.guest
  }
  async roster() {
    const { data, error } = await this.sdk
      .from('characters')
      .select('id,nickname,class_id,level,combat_power,active_mount_id,save_version,auto_config')
      .order('created_at')
    if (error) throw error
    return data.map((row) => ({
      token: String(row.id),
      name: String(row.nickname),
      role: roles.find((r) => r.toLowerCase() === row.class_id)!,
      level: Number(row.level),
      cp: Number(row.combat_power),
      mount: row.active_mount_id == null ? -1 : Number(row.active_mount_id),
      version: Number(row.save_version),
      auto: row.auto_config as Record<string, unknown>,
    }))
  }
  async current(token: string) {
    const entry = (await this.roster()).find((r) => r.token === token)
    if (!entry) throw Error('Character not found')
    this.select(entry)
    return entry
  }
  select(entry: Entry & { version: number; auto: Record<string, unknown> }) {
    this.selected = entry
    this.version = entry.version
    this.auto = entry.auto
    sessionStorage.onlineHero = entry.token
  }
  check(name: string) {
    return this.rpc<{ valid: boolean; available: boolean; reason: string }>('rpc_check_nickname', {
      p_nickname: name,
    })
  }
  async create(name: string, role: Role) {
    const s = await this.rpc<Saved>('rpc_create_character', {
      p_nickname: name,
      p_class_id: role.toLowerCase(),
    })
    const entry = { name, role, token: s.id, level: s.profile.level, version: s.version, auto: s.auto }
    this.select(entry)
    return entry
  }
  async block(name: string, on: boolean) {
    const { data, error } = await this.sdk
      .from('public_character_cards')
      .select('id')
      .eq('nickname', name)
      .single()
    if (error) throw error
    await this.rpc('rpc_social', {
      p_character_id: this.selected!.token,
      p_target: data.id,
      p_action: on ? 'block' : 'unblock',
    })
  }
}
export function storageProvider() {
  const options = backend(import.meta.env)
  return options.mode === 'supabase' ? new SupabaseStorageProvider(options) : new LocalApiStorageProvider()
}
