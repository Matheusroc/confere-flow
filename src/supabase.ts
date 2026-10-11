import { GoTrueClient } from '@supabase/auth-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const isAuthConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const authClient = isAuthConfigured
  ? new GoTrueClient({
      url: `${supabaseUrl!}/auth/v1`,
      headers: { apikey: supabaseAnonKey! },
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'confereflow-auth',
    })
  : null
