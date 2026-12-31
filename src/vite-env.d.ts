/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_BACKEND_MODE?: 'auto' | 'local' | 'supabase'
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_TURNSTILE_SITE_KEY?: string
  readonly VITE_REALM_NAME?: string
}
