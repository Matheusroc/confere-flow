const required = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']
const missing = required.filter((name) => !process.env[name]?.trim())

if (missing.length) {
  console.error(`Configuração de autenticação ausente: ${missing.join(', ')}`)
  process.exit(1)
}

try {
  const url = new URL(process.env.VITE_SUPABASE_URL)
  if (url.protocol !== 'https:') throw new Error('A URL precisa usar HTTPS.')
} catch {
  console.error('VITE_SUPABASE_URL precisa ser uma URL HTTPS válida.')
  process.exit(1)
}

console.log('Configuração pública de autenticação presente.')
