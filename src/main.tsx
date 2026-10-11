import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { resetReceipts } from './data'
import './styles.css'

class AppErrorBoundary extends React.Component<React.PropsWithChildren, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error: Error) {
    console.error('Falha ao renderizar o ConfereFlow:', error)
  }

  render() {
    if (this.state.hasError) {
      return <main className="recovery-screen"><div><h1>Não foi possível abrir o ConfereFlow</h1><p>Os dados desta demonstração podem estar incompatíveis com a versão atual. Restaure os dados locais e tente novamente.</p><button onClick={() => { resetReceipts(); window.location.reload() }}>Restaurar demonstração</button></div></main>
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary><App /></AppErrorBoundary>
  </React.StrictMode>,
)
