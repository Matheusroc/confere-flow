import { createContext, useContext, useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Session, User } from '@supabase/auth-js'
import { LockKeyhole, PackageCheck, ShieldCheck } from 'lucide-react'
import { authClient, isAuthConfigured } from './supabase'

type AuthContextValue = {
  user: User
  signOut: () => Promise<string | null>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function authErrorMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'E-mail ou senha incorretos.'
  if (/email not confirmed/i.test(message)) return 'Confirme seu e-mail antes de entrar.'
  if (/failed to fetch|network/i.test(message)) return 'Não foi possível conectar ao serviço de autenticação. Verifique sua internet.'
  if (/rate limit|too many requests/i.test(message)) return 'Muitas tentativas. Aguarde um momento e tente novamente.'
  return 'Não foi possível entrar. Tente novamente.'
}

function LoginScreen({ onAuthenticated }: { onAuthenticated: (session: Session) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [online, setOnline] = useState(navigator.onLine)

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!authClient || submitting) return
    setSubmitting(true)
    setError('')
    const { data, error: authError } = await authClient.signInWithPassword({ email: email.trim(), password })
    setSubmitting(false)
    if (authError || !data.session) {
      setError(authErrorMessage(authError?.message ?? 'Sessão não criada'))
      return
    }
    onAuthenticated(data.session)
  }

  return <main className="auth-screen">
    <section className="auth-card" aria-labelledby="login-title">
      <div className="auth-brand"><span><PackageCheck size={24} /></span><div><strong>confere<em>flow</em></strong><small>GESTÃO DE RECEBIMENTOS</small></div></div>
      <div className="auth-heading"><span><LockKeyhole size={19} /></span><div><h1 id="login-title">Acesse o ConfereFlow</h1><p>Entre com sua conta autorizada para continuar.</p></div></div>
      {!online && <div className="auth-notice" role="status">Você está sem internet. Um novo login exige conexão; sessões já abertas continuam disponíveis offline.</div>}
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label>E-mail<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" placeholder="nome@empresa.com.br" /></label>
        <label>Senha<input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button type="submit" disabled={submitting || !online}>{submitting ? 'Entrando…' : 'Entrar'}</button>
      </form>
      <div className="auth-security"><ShieldCheck size={17} /><span>A autenticação é processada pelo Supabase. Sua senha não é armazenada pelo ConfereFlow.</span></div>
    </section>
  </main>
}

function ConfigurationScreen() {
  return <main className="recovery-screen"><div><h1>Autenticação não configurada</h1><p>Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no ambiente de teste antes de iniciar o ConfereFlow.</p></div></main>
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(isAuthConfigured)

  useEffect(() => {
    if (!authClient) return
    let active = true
    void authClient.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })
    const { data } = authClient.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession)
        setLoading(false)
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  if (!isAuthConfigured || !authClient) return <ConfigurationScreen />
  if (loading) return <main className="auth-screen"><div className="auth-loading" role="status">Verificando acesso…</div></main>
  if (!session) return <LoginScreen onAuthenticated={setSession} />

  const signOut = async () => {
    if (!authClient) return 'O serviço de autenticação não está configurado.'
    const { error } = await authClient.signOut({ scope: 'local' })
    if (error) return authErrorMessage(error.message)
    setSession(null)
    return null
  }

  return <AuthContext.Provider value={{ user: session.user, signOut }}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth precisa ser usado dentro de AuthGate.')
  return value
}
