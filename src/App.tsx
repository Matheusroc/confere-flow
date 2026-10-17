import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlertCircle, ArrowLeft, ArrowRight, ArrowUpRight, Barcode,
  Bell, Check, CheckCheck, CheckCircle2, ChevronDown, ChevronRight, CircleHelp,
  ClipboardCheck, ClipboardList, Clock3, FileText, FileUp, LayoutDashboard, Menu,
  Minus, Package, PackageCheck, Plus, RotateCcw, Search, ShieldCheck,
  SlidersHorizontal, Sparkles, X, Settings, Camera, Upload, History, Trash2, Save,
} from 'lucide-react'
import { initialReceipts } from './data'
import { findReceiptByAccessKey, initializeLocalData, requestPersistentStorage, resetLocalData, savePolicy, saveReceipt, stampReceipt, storageTabId } from './storage'
import type { Product, Receipt, ReceiptPolicy, ReceiptStatus, ReceiptEvent } from './types'
import { getReceiptPolicy, hasDivergence } from './types'
import { NfeParseError, parseNfeXml, receiptFromNfe, validateAccessKey } from './nfe'

type Page = 'dashboard' | 'receipts' | 'detail' | 'new' | 'settings'
type Filter = 'all' | ReceiptStatus

function eventFor(type: ReceiptEvent['type'], label: string, detail?: string, counts?: Record<string, number | null>): ReceiptEvent {
  return { id: crypto.randomUUID(), type, label, detail, counts, date: new Date().toISOString() }
}

function newReceiptId(): string {
  return `RCB-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

const statusMeta: Record<ReceiptStatus, { label: string; className: string; dot: string }> = {
  pending: { label: 'Pendente', className: 'status-pending', dot: 'bg-amber-500' },
  counting: { label: 'Em conferência', className: 'status-counting', dot: 'bg-blue-500' },
  discrepancy: { label: 'Divergência', className: 'status-discrepancy', dot: 'bg-rose-500' },
  ready: { label: 'Pronto para aprovar', className: 'status-ready', dot: 'bg-teal-500' },
  approved: { label: 'Aprovado', className: 'status-approved', dot: 'bg-emerald-500' },
  'awaiting-approval': { label: 'Aguardando análise', className: 'status-ready', dot: 'bg-amber-500' },
  refused: { label: 'Recusado', className: 'status-discrepancy', dot: 'bg-rose-500' },
  provisional: { label: 'Pendente de conciliação', className: 'status-ready', dot: 'bg-amber-500' },
}

function StatusBadge({ status }: { status: ReceiptStatus }) {
  const meta = statusMeta[status]
  return <span className={`status-badge ${meta.className}`}><span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />{meta.label}</span>
}

function SupplierAvatar({ receipt }: { receipt: Receipt }) {
  return <span className={`supplier-avatar supplier-${receipt.supplierColor}`}>{receipt.supplierInitials}</span>
}

function IconBox({ children, tone = 'teal' }: { children: ReactNode; tone?: string }) {
  return <div className={`icon-box icon-${tone}`}>{children}</div>
}

function App() {
  const [receipts, setReceipts] = useState<Receipt[]>(initialReceipts)
  const [policy, setPolicy] = useState<ReceiptPolicy>(getReceiptPolicy())
  const [storageMode, setStorageMode] = useState<'loading' | 'indexeddb' | 'failed'>('loading')
  const [saveStatus, setSaveStatus] = useState<'loading' | 'saving' | 'saved' | 'error'>('loading')
  const [storageUsage, setStorageUsage] = useState<{ usage?: number; quota?: number }>({})
  const [page, setPage] = useState<Page>('dashboard')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' | 'info' } | null>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const toastTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)
  const receiptsRef = useRef(receipts)
  const pendingWrites = useRef(0)
  const remoteUpdatePending = useRef(false)
  const hasSaveError = useRef(false)

  useEffect(() => {
    let active = true
    void initializeLocalData().then((local) => {
      if (!active) return
      setReceipts(local.receipts)
      receiptsRef.current = local.receipts
      setPolicy(local.policy)
      setStorageMode(local.storageMode)
      setSaveStatus(local.storageMode === 'failed' ? 'error' : 'saved')
      setStorageUsage({ usage: local.storageUsage, quota: local.storageQuota })
      if (local.storageMode === 'failed') notify('Não foi possível ler ou gravar os dados locais. Nenhum dado foi redefinido. Verifique o armazenamento do navegador.', 'error')
      else void requestPersistentStorage()
      if (local.incompatibleRecords) {
        notify(`${local.incompatibleRecords} registro(s) local(is) não puderam ser aberto(s) por esta versão e foram preservados neste dispositivo. Não redefina os dados se precisar recuperá-los.`, 'error')
      } else if (local.legacyBackupAvailable) {
        notify('A cópia antiga de segurança foi preservada, mas não foi importada para evitar sobrescrever dados mais recentes.', 'info')
      }
    })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('confereflow-storage')
    channel.onmessage = (event) => {
      if (event.data === storageTabId) return
      if (pendingWrites.current) { remoteUpdatePending.current = true; return }
      void initializeLocalData().then((local) => {
        if (local.storageMode !== 'indexeddb' || pendingWrites.current) return
        receiptsRef.current = local.receipts
        setReceipts(local.receipts)
        setPolicy(local.policy)
      })
    }
    return () => channel.close()
  }, [])
  useEffect(() => () => { if (toastTimeout.current) clearTimeout(toastTimeout.current) }, [])
  useEffect(() => { receiptsRef.current = receipts }, [receipts])

  const notify = (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, tone })
    if (toastTimeout.current) clearTimeout(toastTimeout.current)
    toastTimeout.current = setTimeout(() => setToast(null), 4200)
  }

  const trackSave = (promise: Promise<'indexeddb' | 'failed' | 'conflict'>) => {
    pendingWrites.current++
    setSaveStatus('saving')
    void promise.then((result) => {
      pendingWrites.current--
      if (result === 'conflict') {
        hasSaveError.current = true
        setSaveStatus('error')
        notify('Outra aba alterou este recebimento. A alteração desta aba foi preservada como cópia local, sem substituir a versão salva.', 'error')
        void initializeLocalData().then((local) => {
          if (local.storageMode !== 'indexeddb') return
          receiptsRef.current = local.receipts
          setReceipts(local.receipts)
        })
      } else if (result === 'failed') {
        hasSaveError.current = true
        setSaveStatus('error')
        notify('Não foi possível salvar. Evite fechar esta aba até corrigir o armazenamento.', 'error')
      } else if (!pendingWrites.current && !hasSaveError.current) setSaveStatus('saved')
      if (!pendingWrites.current && remoteUpdatePending.current) {
        remoteUpdatePending.current = false
        void initializeLocalData().then((local) => {
          if (local.storageMode !== 'indexeddb') return
          receiptsRef.current = local.receipts
          setReceipts(local.receipts)
          setPolicy(local.policy)
        })
      }
    })
  }

  const selected = receipts.find((receipt) => receipt.id === selectedId) ?? null
  const countInProgress = receipts.some((receipt) => receipt.status === 'counting')

  const updateReceipt = (id: string, change: (receipt: Receipt) => Receipt) => {
    let expectedRevision = 0
    const next = receiptsRef.current.map((receipt) => {
      if (receipt.id !== id) return receipt
      expectedRevision = receipt.localRevision ?? 0
      return stampReceipt(change(receipt))
    })
    receiptsRef.current = next
    setReceipts(next)
    const changed = next.find((receipt) => receipt.id === id)
    if (changed) trackSave(saveReceipt(changed, expectedRevision))
  }

  const openReceipt = (id: string) => {
    setSelectedId(id)
    setPage('detail')
    setMobileMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const navigate = (next: Page) => {
    setPage(next)
    setMobileMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const beginCount = (receipt: Receipt) => {
    updateReceipt(receipt.id, (current) => ({ ...current, status: 'counting', events: [...(current.events ?? []), eventFor('count-started', `Conferência ${policy.mode === 'blind' ? 'cega' : 'aberta'} iniciada`)] }))
    notify(policy.mode === 'blind' ? 'Conferência cega iniciada. As quantidades esperadas estão ocultas.' : 'Conferência aberta iniciada. As quantidades esperadas estão visíveis.')
  }

  const changeCount = (receipt: Receipt, sku: string, value: number | null) => {
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > 99999999)) {
      notify('Informe uma quantidade entre zero e 99.999.999.', 'error')
      return
    }
    updateReceipt(receipt.id, (current) => ({ ...current, counts: { ...current.counts, [sku]: value } }))
  }

  const finishCount = (receipt: Receipt) => {
    if (receipt.products.some((product) => receipt.counts[product.sku] === null || receipt.counts[product.sku] === undefined)) {
      notify('Registre a quantidade de todos os produtos, inclusive zero quando necessário.', 'error')
      return
    }
    const nextStatus = receipt.provisional ? 'provisional' : hasDivergence(receipt) ? 'discrepancy' : (policy.approvalRequired ? 'ready' : 'approved')
    updateReceipt(receipt.id, (current) => ({ ...current, status: nextStatus, events: [...(current.events ?? []), eventFor('count-finished', hasDivergence(receipt) ? 'Conferência finalizada com divergências' : 'Conferência finalizada sem divergências', undefined, current.counts)] }))
    notify(nextStatus === 'provisional' ? 'Contagem salva. O recebimento provisório precisa de conciliação; não foi aprovado.' : nextStatus === 'discrepancy' ? 'Divergências encontradas. Revise o comparativo.' : 'Conferência concluída sem divergências.', nextStatus === 'discrepancy' || nextStatus === 'provisional' ? 'info' : 'success')
  }

  const recount = (receipt: Receipt) => {
    updateReceipt(receipt.id, (current) => ({
      ...current,
      status: 'counting',
      recounts: current.recounts + 1,
      events: [...(current.events ?? []), eventFor('recount-started', `Recontagem ${current.recounts + 1} iniciada`, 'Contagens anteriores preservadas no histórico.', current.counts)],
      counts: Object.fromEntries(current.products.map((product) => [product.sku, null])),
    }))
    notify(policy.mode === 'blind' ? 'Recontagem iniciada. As quantidades esperadas foram ocultadas novamente.' : 'Recontagem iniciada conforme a política de conferência aberta.')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const approve = (receipt: Receipt) => {
    if (receipt.status !== 'ready' || hasDivergence(receipt)) {
      notify('A aprovação está bloqueada enquanto houver divergências.', 'error')
      return
    }
    updateReceipt(receipt.id, (current) => ({ ...current, status: 'approved', events: [...(current.events ?? []), eventFor('approved', 'Recebimento aprovado')] }))
    notify(`${receipt.invoice} aprovada com sucesso.`, 'success')
  }

  const resetDemo = () => {
    if (!window.confirm('Restaurar todos os recebimentos fictícios? As conferências desta demonstração serão apagadas.')) return
    setSaveStatus('saving')
    void resetLocalData().then((restored) => {
      receiptsRef.current = restored
      setReceipts(restored)
      setPolicy(getReceiptPolicy())
      hasSaveError.current = false
      setSaveStatus('saved')
      notify('Dados da demonstração restaurados.', 'success')
    }).catch(() => { setSaveStatus('error'); notify('Não foi possível restaurar os dados locais. Nada foi apagado.', 'error') })
    setSelectedId(null)
    setPage('dashboard')
    setQuery('')
    setFilter('all')
  }

  const createReceipt = (receipt: Receipt) => {
    const stamped = stampReceipt(receipt)
    receiptsRef.current = [stamped, ...receiptsRef.current]
    setReceipts(receiptsRef.current)
    trackSave(saveReceipt(stamped, 0))
    setSelectedId(receipt.id)
    setPage('detail')
    notify('Recebimento criado. Você já pode iniciar a conferência.', 'success')
  }

  const recordDecision = (receipt: Receipt, type: NonNullable<Receipt['decision']>['type'], reason: string) => {
    updateReceipt(receipt.id, (current) => ({
      ...current,
      status: type === 'refused' ? 'refused' : 'awaiting-approval',
      decision: { type, reason, date: new Date().toISOString() },
      events: [...(current.events ?? []), eventFor('decision', `Decisão registrada: ${type === 'refused' ? 'recusar recebimento' : type === 'analysis' ? 'encaminhar para análise' : 'solicitar recebimento parcial'}`, reason)],
    }))
    notify('Decisão e motivo registrados no histórico. A divergência segue sem aprovação.', 'success')
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-inner">
          <div className="brand"><div className="brand-mark"><PackageCheck size={22} strokeWidth={2.2} /></div><div><div className="brand-name">confere<span>flow</span></div><div className="brand-caption">GESTÃO DE RECEBIMENTOS</div></div></div>
          <div className="sidebar-section-label">WORKSPACE</div>
          <nav className="space-y-1" aria-label="Navegação principal">
            <button className={`nav-item ${page === 'dashboard' ? 'nav-active' : ''}`} onClick={() => navigate('dashboard')}><LayoutDashboard size={19} /> Visão geral</button>
            <button className={`nav-item ${page === 'receipts' || page === 'detail' ? 'nav-active' : ''}`} onClick={() => navigate('receipts')}><ClipboardList size={19} /> Recebimentos <span className="nav-count">{receipts.length}</span></button>
          </nav>
          <button className={`nav-item ${page === 'settings' ? 'nav-active' : ''}`} onClick={() => navigate('settings')}><Settings size={19} /> Políticas</button>
          <div className="sidebar-section-label mt-10">ACESSO RÁPIDO</div>
          <div className="sidebar-quick-card"><div className="quick-icon"><Sparkles size={17} /></div><div className="font-semibold text-white">Tudo sob controle</div><p>Conferência de ponta a ponta, com menos erros e mais clareza.</p><button onClick={() => navigate('new')}>Novo recebimento <ArrowRight size={14} /></button></div>
          <div className="sidebar-spacer" />
          <button className="sidebar-help" onClick={resetDemo}><RotateCcw size={17} /> Restaurar demonstração</button>
          <div className="sidebar-profile"><div className="profile-avatar">CF</div><div className="min-w-0"><div className="font-semibold text-white text-sm">Equipe ConfereFlow</div><div className="text-xs text-slate-400">Ambiente de demonstração</div></div><ChevronDown size={16} className="ml-auto text-slate-400" /></div>
        </div>
      </aside>

      {mobileMenuOpen && <button className="mobile-overlay" aria-label="Fechar menu" onClick={() => setMobileMenuOpen(false)} />}

      <div className="main-column">
        <header className="topbar">
          <div className="flex items-center gap-3"><button className="mobile-menu-button" aria-label="Abrir menu" onClick={() => setMobileMenuOpen(true)}><Menu size={22} /></button><span className="topbar-path">Workspace</span><ChevronRight size={15} className="text-slate-300" /><span className="topbar-current">{page === 'dashboard' ? 'Visão geral' : page === 'receipts' ? 'Recebimentos' : page === 'new' ? 'Novo recebimento' : page === 'settings' ? 'Políticas' : selected?.invoice ?? 'Recebimento'}</span></div>
          <div className="topbar-actions"><span role="status" aria-live="polite" className={`local-save-pill local-save-${saveStatus}`} title={storageUsage.usage === undefined ? 'Sem conexão com servidor; os dados são locais.' : `Uso local aproximado: ${formatBytes(storageUsage.usage)}${storageUsage.quota ? ` de ${formatBytes(storageUsage.quota)}` : ''}`}><span />{saveStatus === 'loading' ? 'Carregando dados' : saveStatus === 'saving' ? 'Salvando...' : saveStatus === 'error' ? 'Erro ao salvar' : 'Salvo neste dispositivo'}</span><span className="demo-pill"><span className="demo-pulse" /> Demonstração</span><span className="topbar-divider" /><button className="topbar-icon" title="Sem servidor nesta versão. Os dados não sincronizam entre dispositivos." onClick={() => notify('Conferências e notas ficam somente neste dispositivo. Não há servidor nem sincronização nesta versão.') }><CircleHelp size={19} /></button><button className="topbar-icon" title="Nenhuma nova notificação" onClick={() => notify('Você está em dia. Nenhuma nova notificação.')}><Bell size={19} /></button><span className="topbar-avatar">CF</span></div>
        </header>

        <main className="content-area">
          {storageMode === 'loading' ? <div className="empty-state" role="status">Carregando dados salvos neste dispositivo...</div> : storageMode === 'failed' ? <div className="empty-state" role="alert"><h1>Armazenamento indisponível</h1><p>Os dados existentes não foram substituídos. Verifique as permissões do navegador e recarregue a página.</p></div> : <>
          {page === 'dashboard' && <Dashboard receipts={receipts} onOpen={openReceipt} onNavigate={navigate} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} />}
          {page === 'receipts' && <ReceiptsPage receipts={receipts} onOpen={openReceipt} onNew={() => navigate('new')} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} />}
          {page === 'new' && <NewReceipt onCancel={() => navigate('receipts')} onCreate={createReceipt} onOpenExisting={openReceipt} allowProvisional={policy.allowProvisional} notify={notify} />}
          {page === 'settings' && <PolicySettings policy={policy} onSave={(value) => { setPolicy(value); trackSave(savePolicy(value)); notify('Políticas atualizadas para os próximos recebimentos.', 'success') }} locked={countInProgress} onBack={() => navigate('dashboard')} />}
          {page === 'detail' && selected && <ReceiptDetail receipt={selected} policy={policy} onBack={() => navigate('receipts')} onBegin={() => beginCount(selected)} onChangeCount={(sku, value) => changeCount(selected, sku, value)} onFinish={() => finishCount(selected)} onRecount={() => recount(selected)} onApprove={() => approve(selected)} onDecision={(type, reason) => recordDecision(selected, type, reason)} notify={notify} />}
          {page === 'detail' && !selected && <div className="empty-state">Recebimento não encontrado. <button className="text-teal-700 underline" onClick={() => navigate('receipts')}>Voltar à lista</button></div>}
          </>}
        </main>
      </div>

      {toast && <div role="status" className={`toast toast-${toast.tone}`}>{toast.tone === 'error' ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}<span>{toast.message}</span><button aria-label="Fechar aviso" onClick={() => setToast(null)}><X size={17} /></button></div>}
    </div>
  )
}

function Dashboard({ receipts, onOpen, onNavigate, query, setQuery, filter, setFilter }: {
  receipts: Receipt[]; onOpen: (id: string) => void; onNavigate: (page: Page) => void; query: string; setQuery: (value: string) => void; filter: Filter; setFilter: (value: Filter) => void
}) {
  const pending = receipts.filter((receipt) => ['pending', 'counting', 'ready', 'awaiting-approval', 'provisional'].includes(receipt.status)).length
  const approved = receipts.filter((receipt) => receipt.status === 'approved').length
  const discrepancy = receipts.filter((receipt) => receipt.status === 'discrepancy').length
  return <>
    <div className="page-heading"><div><div className="eyebrow">PAINEL DE CONTROLE <span className="eyebrow-line" /></div><h1>Visão geral</h1><p>Acompanhe seus recebimentos e mantenha cada entrega no caminho certo.</p></div><button className="primary-button heading-action" onClick={() => onNavigate('new')}><Plus size={18} /> Novo recebimento</button></div>

    <div className="metrics-grid">
      <Metric label="Total de notas fiscais" value={receipts.length} icon={<FileText size={20} />} tone="slate" foot="Documentos registrados" />
      <Metric label="Recebimentos pendentes" value={pending} icon={<Clock3 size={20} />} tone="amber" foot="Aguardando conclusão" />
      <Metric label="Concluídos" value={approved} icon={<CheckCheck size={20} />} tone="teal" foot="Aprovados com sucesso" />
      <Metric label="Com divergência" value={discrepancy} icon={<AlertCircle size={20} />} tone="rose" foot="Precisam de atenção" />
    </div>

    <div className="spotlight-card"><div className="spotlight-grid" /><div className="spotlight-content"><span className="spotlight-tag"><span /> PROCESSO INTELIGENTE</span><h2>Receba com confiança.<br /><span>Confira com precisão.</span></h2><p>Da chegada da nota à aprovação final, cada etapa fica registrada e as diferenças aparecem na hora certa.</p><button onClick={() => onNavigate('new')}>Começar um recebimento <ArrowRight size={17} /></button></div><div className="spotlight-illustration" aria-hidden="true"><div className="illustration-orbit orbit-one" /><div className="illustration-orbit orbit-two" /><div className="illustration-card"><div className="illustration-card-head"><span className="illustration-mini-icon"><Package size={21} /></span><span className="illustration-lines"><i /><i /></span><span className="illustration-check"><Check size={16} /></span></div><div className="illustration-divider" /><div className="illustration-row"><span className="illustration-dot" /><span className="illustration-bar long" /><span className="illustration-tick"><Check size={12} /></span></div><div className="illustration-row"><span className="illustration-dot" /><span className="illustration-bar" /><span className="illustration-tick"><Check size={12} /></span></div><div className="illustration-row"><span className="illustration-dot" /><span className="illustration-bar medium" /><span className="illustration-tick"><Check size={12} /></span></div></div><div className="floating-scan"><Barcode size={25} /></div><div className="floating-approved"><CheckCircle2 size={17} /> Conferido</div></div></div>

    <ReceiptTable receipts={receipts} onOpen={onOpen} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} compact onAll={() => onNavigate('receipts')} />
  </>
}

function Metric({ label, value, icon, tone, foot }: { label: string; value: number; icon: ReactNode; tone: string; foot: string }) {
  return <div className="metric-card"><div className="metric-top"><IconBox tone={tone}>{icon}</IconBox><ArrowUpRight size={17} className="text-slate-300" /></div><div className="metric-value">{String(value).padStart(2, '0')}</div><div className="metric-label">{label}</div><div className="metric-foot">{foot}</div></div>
}

function ReceiptsPage({ receipts, onOpen, onNew, query, setQuery, filter, setFilter }: {
  receipts: Receipt[]; onOpen: (id: string) => void; onNew: () => void; query: string; setQuery: (value: string) => void; filter: Filter; setFilter: (value: Filter) => void
}) {
  return <><div className="page-heading"><div><div className="eyebrow">OPERAÇÃO <span className="eyebrow-line" /></div><h1>Recebimentos</h1><p>Consulte documentos, acompanhe conferências e resolva pendências.</p></div><button className="primary-button heading-action" onClick={onNew}><Plus size={17} /> Novo recebimento</button></div><ReceiptTable receipts={receipts} onOpen={onOpen} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} /></>
}

function ReceiptTable({ receipts, onOpen, query, setQuery, filter, setFilter, compact = false, onAll }: {
  receipts: Receipt[]; onOpen: (id: string) => void; query: string; setQuery: (value: string) => void; filter: Filter; setFilter: (value: Filter) => void; compact?: boolean; onAll?: () => void
}) {
  const visible = useMemo(() => receipts.filter((receipt) => {
    const matchesFilter = filter === 'all' || receipt.status === filter
    const text = `${receipt.invoice} ${receipt.id} ${receipt.supplier} ${receipt.order} ${receipt.branch}`.toLocaleLowerCase('pt-BR')
    return matchesFilter && text.includes(query.toLocaleLowerCase('pt-BR').trim())
  }), [receipts, filter, query])
  return <section className="table-card"><div className="table-card-top"><div><div className="section-title">{compact ? 'Recebimentos recentes' : 'Todos os recebimentos'}</div><p>{compact ? 'Acompanhe o andamento das últimas entregas.' : 'Selecione um documento para abrir o recebimento.'}</p></div>{onAll && <button className="text-link" onClick={onAll}>Ver todos <ArrowRight size={16} /></button>}</div>
    <div className="table-toolbar"><label className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar nota, fornecedor ou pedido..." aria-label="Buscar documentos" />{query && <button aria-label="Limpar busca" onClick={() => setQuery('')}><X size={15} /></button>}</label><div className="filter-wrap"><SlidersHorizontal size={17} /><select aria-label="Filtrar por status" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}><option value="all">Todos os status</option><option value="pending">Pendente</option><option value="counting">Em conferência</option><option value="discrepancy">Divergência</option><option value="ready">Pronto para aprovar</option><option value="awaiting-approval">Aguardando análise</option><option value="provisional">Pendente de conciliação</option><option value="refused">Recusado</option><option value="approved">Aprovado</option></select><ChevronDown size={15} /></div></div>
    <div className="mobile-receipts">{visible.map((receipt) => <button className="mobile-receipt" key={receipt.id} onClick={() => onOpen(receipt.id)}><div className="mobile-receipt-top"><div><strong>{receipt.invoice}</strong><small>{receipt.id}</small></div><StatusBadge status={receipt.status} /></div><div className="mobile-receipt-bottom"><SupplierAvatar receipt={receipt} /><div><strong>{receipt.supplier}</strong><span>{receipt.branch} · {receipt.date}</span></div><ChevronRight size={17} /></div></button>)}</div>
    <div className="table-scroll"><table className="receipt-table"><thead><tr><th>DOCUMENTO</th><th>FORNECEDOR</th><th>UNIDADE</th><th>DATA</th><th>STATUS</th><th aria-label="Abrir" /></tr></thead><tbody>{visible.map((receipt) => <tr key={receipt.id} onClick={() => onOpen(receipt.id)} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(receipt.id) } }} aria-label={`Abrir ${receipt.invoice}`}><td><span className="document-primary">{receipt.invoice}</span><span className="document-secondary">{receipt.id}</span></td><td><div className="supplier-cell"><SupplierAvatar receipt={receipt} /><div><span className="cell-primary">{receipt.supplier}</span><span className="document-secondary">{receipt.order}</span></div></div></td><td className="cell-secondary">{receipt.branch}</td><td className="cell-secondary whitespace-nowrap">{receipt.date}</td><td><StatusBadge status={receipt.status} /></td><td><ChevronRight size={18} className="text-slate-400" /></td></tr>)}</tbody></table></div>
    {visible.length === 0 && <div className="empty-state"><Search size={30} className="mx-auto mb-3 text-slate-300" /><strong>Nenhum recebimento encontrado</strong><p>Tente outro termo ou ajuste o filtro de status.</p><button onClick={() => { setQuery(''); setFilter('all') }}>Limpar filtros</button></div>}
    <div className="table-footer">Exibindo <strong>{visible.length}</strong> de <strong>{receipts.length}</strong> recebimentos <span>Dados fictícios para demonstração</span></div>
  </section>
}

function ReceiptDetail({ receipt, policy, onBack, onBegin, onChangeCount, onFinish, onRecount, onApprove, onDecision, notify }: {
  receipt: Receipt; policy: ReceiptPolicy; onBack: () => void; onBegin: () => void; onChangeCount: (sku: string, value: number | null) => void; onFinish: () => void; onRecount: () => void; onApprove: () => void; onDecision: (type: NonNullable<Receipt['decision']>['type'], reason: string) => void; notify: (message: string, tone?: 'success' | 'error' | 'info') => void
}) {
  const [scan, setScan] = useState('')
  const [productQuery, setProductQuery] = useState('')
  const [onlyUncounted, setOnlyUncounted] = useState(false)
  const [decisionReason, setDecisionReason] = useState('')
  const scanRef = useRef<HTMLInputElement>(null)
  useEffect(() => { setScan(''); setDecisionReason('') }, [receipt.id])
  const completedCount = receipt.products.filter((product) => receipt.counts[product.sku] !== null && receipt.counts[product.sku] !== undefined).length
  const visibleProducts = useMemo(() => receipt.products.flatMap((product, index) => {
    const counted = receipt.counts[product.sku] !== null && receipt.counts[product.sku] !== undefined
    const text = `${product.sku} ${product.name} ${product.detail} ${product.barcode}`.toLocaleLowerCase('pt-BR')
    if (onlyUncounted && counted) return []
    if (!text.includes(productQuery.trim().toLocaleLowerCase('pt-BR'))) return []
    return [{ product, index }]
  }), [receipt.products, receipt.counts, productQuery, onlyUncounted])
  const showResult = ['discrepancy', 'ready', 'approved', 'awaiting-approval', 'refused', 'provisional'].includes(receipt.status)
  const issues = receipt.products.filter((product) => issuesFor(product, receipt.counts[product.sku] ?? null).length > 0)
  const purchaseOrderCompared = receipt.products.every((product) => product.ordered !== null)
  const canRecordDecision = !policy.recountRequired || receipt.recounts > 0

  const submitScan = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const code = scan.trim().toLowerCase()
    if (!code) { notify('Digite ou leia um código para registrar o produto.', 'error'); return }
    const product = receipt.products.find((item) => item.barcode.toLowerCase() === code || item.sku.toLowerCase() === code)
    if (!product) { notify('Produto não encontrado neste recebimento. Confira o código e tente novamente.', 'error'); return }
    if ((receipt.counts[product.sku] ?? 0) >= 99999999) { notify('A quantidade máxima deste campo foi atingida.', 'error'); return }
    onChangeCount(product.sku, (receipt.counts[product.sku] ?? 0) + 1)
    setScan('')
    notify(`1 unidade de ${product.name} registrada.`, 'success')
    scanRef.current?.focus()
  }

  return <div className="detail-page"><button className="back-link" onClick={onBack}><ArrowLeft size={17} /> Voltar para recebimentos</button><div className="detail-heading"><div><div className="eyebrow">RECEBIMENTO <span className="eyebrow-line" /></div><div className="flex flex-wrap items-center gap-3"><h1>{receipt.invoice}</h1><StatusBadge status={receipt.status} /></div><p>Identificação {receipt.id} <span className="px-1.5 text-slate-300">•</span> {receipt.date}</p></div></div>

    <div className="detail-info-grid"><InfoCard label="FORNECEDOR" value={receipt.supplier} extra="Origem da mercadoria" icon={<Package size={19} />} tone="violet" /><InfoCard label="PEDIDO DE COMPRA" value={receipt.order} extra={receipt.source === 'xml' ? 'Não veio vinculado no XML' : 'Documento relacionado'} icon={<ClipboardList size={19} />} tone="sky" /><InfoCard label="LOCAL DE ENTREGA" value={receipt.branch} extra="Destino do recebimento" icon={<PackageCheck size={19} />} tone="teal" /></div>
    {(receipt.series || receipt.accessKey || receipt.recipient) && <div className="nfe-meta">{receipt.series && <div><span>SÉRIE</span><strong>{receipt.series}</strong></div>}{receipt.recipient && <div><span>DESTINATÁRIO</span><strong>{receipt.recipient}</strong></div>}{receipt.accessKey && <div className="nfe-key"><span>CHAVE DE ACESSO</span><strong>{receipt.accessKey}</strong></div>}</div>}

    <div className="process-strip"><div className="process-label">ETAPAS DO PROCESSO</div><div className="process-steps"><Step number="01" label="Recebimento" active done /><span className="step-line" /><Step number="02" label={`Conferência ${policy.mode === 'blind' ? 'cega' : 'aberta'}`} active={receipt.status === 'counting'} done={showResult} /><span className="step-line" /><Step number="03" label="Resultado e decisão" active={showResult} done={receipt.status === 'approved'} /></div></div>

    {receipt.status === 'pending' && <section className="workflow-card"><div className="workflow-head"><IconBox><ClipboardCheck size={22} /></IconBox><div><div className="section-title">Pronto para receber</div><p>Confira a identificação do documento e inicie a conferência dos produtos.</p></div></div><div className="blind-note"><ShieldCheck size={20} /><div><strong>Conferência {policy.mode === 'blind' ? 'cega' : 'aberta'}</strong><p>{policy.mode === 'blind' ? 'As quantidades do pedido e da nota fiscal ficam ocultas durante a contagem para evitar influência na conferência.' : 'As quantidades do pedido e da nota fiscal ficarão visíveis durante a contagem.'}</p></div></div><ProductList products={receipt.products} /><div className="workflow-footer"><span><Package size={16} /> {receipt.products.length} produtos neste recebimento</span><button className="primary-button" onClick={onBegin}>Iniciar conferência <ArrowRight size={18} /></button></div></section>}

    {receipt.status === 'counting' && <section className="workflow-card"><div className="workflow-head"><IconBox tone="sky"><Barcode size={22} /></IconBox><div><div className="section-title">Conferência {policy.mode === 'blind' ? 'cega' : 'aberta'} {receipt.recounts > 0 && <span className="recount-label">{receipt.recounts}ª recontagem</span>}</div><p>{policy.mode === 'blind' ? 'Registre somente o que chegou fisicamente. As quantidades esperadas aparecerão após concluir.' : 'As quantidades esperadas estão visíveis para apoiar a conferência.'}</p></div></div><div className="count-progress"><div className="flex items-center justify-between"><span>Progresso da conferência</span><strong>{completedCount} de {receipt.products.length} produtos</strong></div><div className="progress-track"><div style={{ width: `${(completedCount / receipt.products.length) * 100}%` }} /></div></div><form className="scan-form" onSubmit={submitScan}><label htmlFor="barcode-input">Leitura por código de barras ou SKU</label><div className="scan-input-row"><div className="scan-input"><Barcode size={21} /><input ref={scanRef} id="barcode-input" value={scan} onChange={(event) => setScan(event.target.value)} placeholder="Digite ou escaneie um código e pressione Enter" autoComplete="off" /></div><button type="submit" className="secondary-button">Registrar unidade <ArrowRight size={16} /></button></div><p>Cada leitura soma 1 unidade. Você também pode informar a quantidade manualmente abaixo.</p></form><div className="count-tools"><label className="search-field"><Search size={17} /><input value={productQuery} onChange={(event) => setProductQuery(event.target.value)} placeholder="Buscar produto ou código..." aria-label="Buscar produtos na conferência" /></label><label className="count-filter"><input type="checkbox" checked={onlyUncounted} onChange={(event) => setOnlyUncounted(event.target.checked)} /> Somente não conferidos</label></div><div className="count-list"><div className="count-list-head"><span>PRODUTO</span><span>QUANTIDADE RECEBIDA</span></div>{visibleProducts.map(({ product, index }) => <CountRow key={`${product.sku}-${index}`} product={product} index={index} value={receipt.counts[product.sku] ?? null} expected={policy.mode === 'open' ? `${product.ordered ?? '—'} / ${product.invoiced} ${product.unit}` : undefined} onChange={(value) => onChangeCount(product.sku, value)} />)}{visibleProducts.length === 0 && <p className="count-empty">Nenhum produto corresponde a este filtro.</p>}</div><div className="workflow-footer"><span><ShieldCheck size={17} /> {policy.mode === 'blind' ? 'Quantidades esperadas ocultas até a conclusão' : 'Conferência aberta conforme a política da empresa'}</span><button className="primary-button" onClick={onFinish} disabled={completedCount < receipt.products.length}>Concluir conferência <ArrowRight size={18} /></button></div></section>}

    {showResult && <section className="workflow-card result-card"><div className="workflow-head"><IconBox tone={receipt.status === 'discrepancy' || receipt.status === 'refused' ? 'rose' : 'teal'}>{receipt.status === 'discrepancy' || receipt.status === 'refused' ? <AlertCircle size={22} /> : <CheckCircle2 size={22} />}</IconBox><div><div className="section-title">{receipt.status === 'approved' ? 'Recebimento aprovado' : receipt.status === 'refused' ? 'Recebimento recusado' : receipt.status === 'awaiting-approval' ? 'Aguardando análise' : receipt.status === 'provisional' ? 'Pendente de conciliação' : 'Resultado da conferência'}</div><p>Comparativo entre pedido, nota fiscal e quantidade recebida.</p></div></div>
      {receipt.status === 'discrepancy' ? <div className="result-alert alert-error"><AlertCircle size={23} /><div><strong>{issues.length} {issues.length === 1 ? 'produto precisa' : 'produtos precisam'} de atenção</strong><p>Há diferença entre os documentos ou na contagem física. Registre uma recontagem ou decisão conforme a política da empresa.</p></div></div> : receipt.status === 'refused' ? <div className="result-alert alert-error"><AlertCircle size={23} /><div><strong>Recusa operacional registrada</strong><p>{receipt.decision?.reason} A recusa do recebimento não cancela a NF-e.</p></div></div> : receipt.status === 'awaiting-approval' ? <div className="result-alert alert-pending"><Clock3 size={23} /><div><strong>{receipt.decision?.type === 'partial' ? 'Solicitação parcial aguardando autorização' : 'Divergência encaminhada para análise'}</strong><p>{receipt.decision?.reason} A mercadoria não está aprovada automaticamente.</p></div></div> : receipt.status === 'provisional' ? <div className="result-alert alert-pending"><Clock3 size={23} /><div><strong>Contagem salva neste dispositivo; falta conciliar a nota</strong><p>Os dados foram informados manualmente porque a nota não estava na biblioteca local. Este recebimento não é considerado conforme nem foi aprovado.</p></div></div> : <div className="result-alert alert-success"><CheckCircle2 size={23} /><div><strong>{receipt.status === 'approved' ? 'Tudo certo. Recebimento aprovado!' : 'Conferência sem divergências'}</strong><p>{receipt.status === 'approved' ? 'As quantidades conferidas foram validadas e este recebimento foi concluído.' : purchaseOrderCompared ? 'Pedido, nota fiscal e contagem física estão alinhados. Você já pode aprovar o recebimento.' : 'A contagem física coincide com a NF-e. O pedido de compra não está vinculado para comparação.'}</p></div></div>}
      <div className="mobile-scroll-hint">Deslize a tabela para comparar todas as quantidades <ArrowRight size={14} /></div><div className="table-scroll"><table className="result-table"><thead><tr><th>PRODUTO</th><th>PEDIDO</th><th>NOTA FISCAL</th><th>RECEBIDO</th><th>RESULTADO</th></tr></thead><tbody>{receipt.products.map((product) => { const found = issuesFor(product, receipt.counts[product.sku] ?? null); return <tr key={product.sku}><td><span className="document-primary">{product.name}</span><span className="document-secondary">{product.detail} · {product.sku}</span></td><td>{product.ordered ?? '—'} <span className="text-slate-400">{product.ordered === null ? '' : product.unit}</span></td><td>{product.invoiced} <span className="text-slate-400">{product.unit}</span></td><td className={found.length ? 'font-semibold text-rose-600' : 'font-semibold text-slate-800'}>{receipt.counts[product.sku] ?? '—'} <span className="font-normal text-slate-400">{product.unit}</span></td><td><div className="issue-list">{found.length ? found.map((issue, index) => <span className="issue-badge" key={`${issue}-${index}`}>{issue}</span>) : <span className="ok-badge"><Check size={13} /> Correto</span>}</div></td></tr> })}</tbody></table></div>
      {receipt.status === 'discrepancy' && <div className="document-note"><AlertCircle size={16} /><span>Divergências entre pedido e nota fiscal exigem correção dos documentos na origem; a recontagem corrige apenas a quantidade física.</span></div>}
      {receipt.status === 'discrepancy' && <section className="decision-panel"><div className="section-title">Registrar decisão da empresa</div><p>Uma decisão não aprova a divergência. Informe o motivo para manter o histórico operacional.</p>{!canRecordDecision && <div className="decision-gate"><RotateCcw size={16} /> A política exige uma recontagem concluída antes de registrar a decisão.</div>}{receipt.decision && <div className="decision-record"><strong>Última decisão: {receipt.decision.type === 'refused' ? 'Recebimento recusado' : receipt.decision.type === 'analysis' ? 'Encaminhado para análise' : 'Recebimento parcial solicitado'}</strong><span>{receipt.decision.reason}</span></div>}<label className="form-field">Motivo<textarea value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} placeholder="Descreva a decisão e o motivo" rows={3} /></label><div className="decision-actions"><button className="secondary-button" disabled={!canRecordDecision || !decisionReason.trim()} onClick={() => onDecision('refused', decisionReason.trim())}>Recusar recebimento</button><button className="secondary-button" disabled={!canRecordDecision || !decisionReason.trim()} onClick={() => onDecision('analysis', decisionReason.trim())}>Encaminhar para análise</button>{policy.allowPartial && <button className="primary-button" disabled={!canRecordDecision || !decisionReason.trim()} onClick={() => onDecision('partial', decisionReason.trim())}>Solicitar recebimento parcial</button>}</div></section>}
      <div className="workflow-footer result-footer"><span>{receipt.recounts > 0 ? `${receipt.recounts} ${receipt.recounts === 1 ? 'recontagem realizada' : 'recontagens realizadas'}` : `${receipt.products.length} produtos conferidos`}</span><div className="flex flex-wrap gap-2.5">{['discrepancy', 'provisional'].includes(receipt.status) && <button className="secondary-button" onClick={onRecount}><RotateCcw size={17} /> Recontar produtos</button>}{receipt.status === 'discrepancy' && <button className="primary-button" disabled title="Resolva todas as divergências antes de aprovar"><Check size={17} /> Aprovação bloqueada</button>}{receipt.status === 'ready' && <button className="primary-button" onClick={onApprove}><Check size={17} /> Aprovar recebimento</button>}{receipt.status === 'approved' && <span className="approved-seal"><CheckCircle2 size={17} /> Aprovado</span>}</div></div>
    </section>}
    <section className="workflow-card history-card"><div className="workflow-head"><IconBox tone="sky"><History size={21} /></IconBox><div><div className="section-title">Histórico do recebimento</div><p>Registro local das etapas, recontagens e decisões.</p></div></div>{receipt.events?.length ? <ol className="history-list">{[...receipt.events].reverse().map((item) => <li key={item.id}><span className="history-dot" /><div><strong>{item.label}</strong>{item.detail && <p>{item.detail}</p>}<time>{new Date(item.date).toLocaleString('pt-BR')}</time>{item.counts && <details><summary>Ver quantidades registradas</summary><ul>{receipt.products.map((product) => <li key={product.sku}>{product.name}: {item.counts?.[product.sku] ?? 'não informado'} {product.unit}</li>)}</ul></details>}</div></li>)}</ol> : <p className="history-empty">Nenhuma ação registrada antes desta versão. As próximas etapas serão salvas aqui.</p>}</section>
  </div>
}

type DraftProduct = { sku: string; barcode: string; name: string; unit: string; ordered: string; invoiced: string }

function NewReceipt({ onCancel, onCreate, onOpenExisting, allowProvisional, notify }: { onCancel: () => void; onCreate: (receipt: Receipt) => void; onOpenExisting: (id: string) => void; allowProvisional: boolean; notify: (message: string, tone?: 'success' | 'error' | 'info') => void }) {
  const [method, setMethod] = useState<'xml' | 'key' | 'manual'>('xml')
  const [key, setKey] = useState('')
  const [cameraMessage, setCameraMessage] = useState('')
  const [cameraActive, setCameraActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [lookupMessage, setLookupMessage] = useState('')
  const [provisional, setProvisional] = useState(false)
  const [supplier, setSupplier] = useState('')
  const [invoice, setInvoice] = useState('')
  const [order, setOrder] = useState('')
  const [branch, setBranch] = useState('')
  const [products, setProducts] = useState<DraftProduct[]>([{ sku: '', barcode: '', name: '', unit: 'un', ordered: '', invoiced: '' }])
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraRef = useRef<MediaStream | null>(null)
  const scanTimer = useRef<number | null>(null)

  useEffect(() => () => {
    if (scanTimer.current !== null) window.clearInterval(scanTimer.current)
    cameraRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  const handleFile = async (file?: File) => {
    if (!file) return
    if (!/\.xml$/i.test(file.name) && file.type !== 'text/xml' && file.type !== 'application/xml') {
      notify('Selecione um arquivo XML de NF-e.', 'error')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      notify('O XML excede o limite de 10 MB deste protótipo. Divida ou reduza o arquivo e tente novamente.', 'error')
      return
    }
    setBusy(true)
    const started = performance.now()
    try {
      const text = await file.text()
      const parsed = parseNfeXml(text)
      const receipt = receiptFromNfe(parsed, newReceiptId())
      onCreate(receipt)
      notify(`XML lido localmente em ${(performance.now() - started).toFixed(0)} ms. Nenhum dado foi enviado a um servidor.`, 'success')
    } catch (error) {
      notify(error instanceof NfeParseError ? error.message : 'Não foi possível abrir o XML selecionado.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const confirmKey = async () => {
    const result = validateAccessKey(key)
    if (!result.valid) { notify(result.message ?? 'Chave inválida.', 'error'); return }
    setBusy(true)
    setLookupMessage('Pesquisando esta chave na biblioteca local…')
    try {
      const localReceipt = await findReceiptByAccessKey(key)
      if (localReceipt) {
        setLookupMessage('Nota encontrada na biblioteca deste dispositivo. Abrindo os produtos.')
        notify('Nota encontrada no armazenamento local.', 'success')
        onOpenExisting(localReceipt.id)
        return
      }
      const message = 'Nota não encontrada na biblioteca local. Esta demonstração não consulta fontes externas; a chave sozinha não contém os produtos.'
      setLookupMessage(allowProvisional ? `${message} A política demonstrativa permite continuar com cadastro manual provisório.` : `${message} A política atual não permite cadastro provisório.`)
      if (allowProvisional) {
        setProvisional(true)
        setMethod('manual')
        notify('Chave válida, mas sem dados de produtos locais. Continue com cadastro manual; não há consulta externa nesta versão.', 'info')
      } else {
        notify('Nota não encontrada localmente. Importe o XML ou peça liberação da política para cadastro provisório.', 'info')
      }
    } finally { setBusy(false) }
  }

  const startCamera = async () => {
    const BarcodeDetectorCtor = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector
    if (!BarcodeDetectorCtor || !navigator.mediaDevices?.getUserMedia) {
      setCameraMessage('A leitura por câmera não é compatível com este navegador. Digite a chave ou use um leitor que funcione como teclado.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
      cameraRef.current = stream
      setCameraActive(true)
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play() }
      const detector = new BarcodeDetectorCtor({ formats: ['code_128'] })
      setCameraMessage('Aponte para o código CODE-128 da DANFE.')
      scanTimer.current = window.setInterval(async () => {
        if (!videoRef.current) return
        try {
          const result = await detector.detect(videoRef.current)
          if (result[0]?.rawValue) {
            setKey(result[0].rawValue.replace(/\D/g, ''))
            setCameraMessage('Código lido. Valide a chave para continuar.')
            setCameraActive(false)
            if (scanTimer.current !== null) window.clearInterval(scanTimer.current)
            cameraRef.current?.getTracks().forEach((track) => track.stop())
          }
        } catch { setCameraMessage('Não foi possível ler o código. Tente aproximar a câmera ou digite a chave.') }
      }, 400)
    } catch {
      cameraRef.current?.getTracks().forEach((track) => track.stop())
      cameraRef.current = null
      setCameraActive(false)
      setCameraMessage('Não foi possível acessar a câmera. Verifique a permissão do navegador e tente novamente.')
    }
  }

  const stopCamera = () => {
    if (scanTimer.current !== null) window.clearInterval(scanTimer.current)
    scanTimer.current = null
    cameraRef.current?.getTracks().forEach((track) => track.stop())
    cameraRef.current = null
    setCameraActive(false)
  }

  const updateProduct = (index: number, field: keyof DraftProduct, value: string) => setProducts((current) => current.map((product, row) => row === index ? { ...product, [field]: value } : product))
  const saveManual = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const cleanSupplier = supplier.trim()
    const cleanInvoice = invoice.trim()
    if (!cleanSupplier || !cleanInvoice) { notify('Informe o fornecedor e o número da nota.', 'error'); return }
    if (key && !validateAccessKey(key).valid) { notify('A chave informada ainda não é válida. Corrija-a antes de vincular ao recebimento.', 'error'); return }
    const prepared: Product[] = []
    for (const [index, product] of products.entries()) {
      const ordered = Number(product.ordered.replace(',', '.'))
      const invoiced = Number(product.invoiced.replace(',', '.'))
      if (!product.sku.trim() || !product.name.trim() || !product.unit.trim() || product.ordered === '' || product.invoiced === '' || !Number.isFinite(ordered) || !Number.isFinite(invoiced) || ordered < 0 || invoiced < 0 || ordered > 99999999 || invoiced > 99999999) {
        notify(`Complete código, descrição, unidade e quantidades válidas no item ${index + 1}.`, 'error')
        return
      }
      if (prepared.some((item) => item.sku === product.sku.trim())) { notify('Cada produto precisa ter um código único neste recebimento.', 'error'); return }
      prepared.push({ sku: product.sku.trim(), barcode: product.barcode.trim(), name: product.name.trim(), detail: 'Cadastro manual', unit: product.unit.trim(), ordered, invoiced })
    }
    const timestamp = new Date()
    const initials = cleanSupplier.split(/\s+/).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
    const receipt: Receipt = {
      id: newReceiptId(),
      invoice: `NF-e ${cleanInvoice}`, supplier: cleanSupplier, supplierInitials: initials, supplierColor: 'teal', order: order.trim() || 'Sem pedido vinculado', branch: branch.trim() || 'Unidade não informada',
      date: timestamp.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), status: 'pending', source: 'manual', products: prepared,
      counts: Object.fromEntries(prepared.map((product) => [product.sku, null])), recounts: 0,
      accessKey: key.trim() || undefined, provisional: provisional || undefined,
      events: [eventFor('created', provisional ? 'Recebimento provisório cadastrado; aguardando conciliação' : 'Recebimento cadastrado manualmente')],
    }
    onCreate(receipt)
  }

  return <div className="new-receipt-page">
    <button className="back-link" onClick={onCancel}><ArrowLeft size={17} /> Voltar</button>
    <div className="page-heading"><div><div className="eyebrow">RECEBIMENTO <span className="eyebrow-line" /></div><h1>Novo recebimento</h1><p>Escolha como identificar a nota. Os dados ficam apenas neste navegador.</p></div></div>
    <section className="workflow-card"><div className="method-tabs" role="tablist" aria-label="Forma de identificar a nota">
      <button role="tab" aria-selected={method === 'xml'} className={method === 'xml' ? 'method-tab method-tab-active' : 'method-tab'} onClick={() => { stopCamera(); setMethod('xml') }}><FileUp size={18} /> Importar XML</button>
      <button role="tab" aria-selected={method === 'key'} className={method === 'key' ? 'method-tab method-tab-active' : 'method-tab'} onClick={() => setMethod('key')}><Barcode size={18} /> Chave de acesso</button>
      <button role="tab" aria-selected={method === 'manual'} className={method === 'manual' ? 'method-tab method-tab-active' : 'method-tab'} onClick={() => { stopCamera(); setMethod('manual') }}><ClipboardList size={18} /> Cadastro manual</button>
    </div>
    {method === 'xml' && <div className="intake-panel"><div className="blind-note"><ShieldCheck size={20} /><div><strong>Processamento local</strong><p>O XML é lido neste navegador. Não enviamos documentos fiscais a serviços externos.</p></div></div><label className="upload-zone"><Upload size={27} /><strong>{busy ? 'Lendo documento…' : 'Escolha o XML da NF-e modelo 55'}</strong><span>Somente XML · até 10 MB · nenhum upload externo</span><input type="file" accept=".xml,text/xml,application/xml" disabled={busy} onChange={(event) => { void handleFile(event.target.files?.[0]); event.currentTarget.value = '' }} /></label></div>}
    {method === 'key' && <div className="intake-panel"><p className="form-note">A chave identifica a NF-e, mas não contém a descrição nem as quantidades dos produtos. Primeiro pesquisamos somente a biblioteca deste dispositivo; esta versão não consulta serviços externos.</p><label className="form-field">Chave de acesso (44 dígitos)<input value={key} onChange={(event) => { setKey(event.target.value.replace(/\D/g, '').slice(0, 44)); setLookupMessage('') }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void confirmKey() } }} inputMode="numeric" maxLength={44} placeholder="Digite ou leia o código CODE-128 da DANFE" /></label><div className="camera-actions"><button className="secondary-button" onClick={() => void startCamera()}><Camera size={17} /> Ler com câmera</button><button className="primary-button" disabled={busy} onClick={() => void confirmKey()}>{busy ? 'Pesquisando…' : 'Validar e pesquisar localmente'} <ArrowRight size={16} /></button></div>{lookupMessage && <p className="form-note key-lookup-message" role="status">{lookupMessage}</p>}{cameraMessage && <p className="form-note" role="status">{cameraMessage}</p>}<video ref={videoRef} hidden={!cameraActive} className="camera-preview" playsInline muted aria-label="Prévia da câmera" /></div>}
    {method === 'manual' && <form className="manual-form" onSubmit={saveManual}>
      <div className="form-grid"><label className="form-field">Fornecedor<input required value={supplier} onChange={(event) => setSupplier(event.target.value)} placeholder="Razão social ou nome" /></label><label className="form-field">Número da nota<input required value={invoice} onChange={(event) => setInvoice(event.target.value)} placeholder="Ex.: 005123" /></label><label className="form-field">Pedido de compra (opcional)<input value={order} onChange={(event) => setOrder(event.target.value)} placeholder="PC-2026-0001" /></label><label className="form-field">Unidade de destino<input value={branch} onChange={(event) => setBranch(event.target.value)} placeholder="Ex.: Unidade Centro" /></label></div>
      <div className="manual-products-heading"><div><strong>Produtos</strong><span>Informe a quantidade do pedido e da NF para comparar após a contagem.</span></div><button type="button" className="secondary-button" onClick={() => setProducts((current) => [...current, { sku: '', barcode: '', name: '', unit: 'un', ordered: '', invoiced: '' }])}><Plus size={16} /> Adicionar item</button></div>
      {products.map((product, index) => <div className="manual-product-row" key={index}><div className="form-grid"><label className="form-field">Código<input required value={product.sku} onChange={(event) => updateProduct(index, 'sku', event.target.value)} /></label><label className="form-field">Descrição<input required value={product.name} onChange={(event) => updateProduct(index, 'name', event.target.value)} /></label><label className="form-field">Unidade<input required value={product.unit} onChange={(event) => updateProduct(index, 'unit', event.target.value)} /></label><label className="form-field">Código de barras<input value={product.barcode} onChange={(event) => updateProduct(index, 'barcode', event.target.value)} /></label><label className="form-field">Qtd. pedido<input required type="text" inputMode="decimal" value={product.ordered} onChange={(event) => updateProduct(index, 'ordered', event.target.value)} /></label><label className="form-field">Qtd. NF<input required type="text" inputMode="decimal" value={product.invoiced} onChange={(event) => updateProduct(index, 'invoiced', event.target.value)} /></label></div>{products.length > 1 && <button type="button" className="remove-item" aria-label={`Remover item ${index + 1}`} onClick={() => setProducts((current) => current.filter((_, row) => row !== index))}><Trash2 size={16} /> Remover item</button>}</div>)}
      {key && <p className="form-note">Chave validada: {key}. Os produtos ainda precisam ser importados ou cadastrados manualmente.</p>}
      <div className="workflow-footer"><span>Os dados serão salvos localmente neste aparelho.</span><button type="submit" className="primary-button"><Save size={16} /> Criar recebimento</button></div>
    </form>}
    </section>
  </div>
}

function PolicySettings({ policy, onSave, locked, onBack }: { policy: ReceiptPolicy; onSave: (policy: ReceiptPolicy) => void; locked: boolean; onBack: () => void }) {
  const [draft, setDraft] = useState(policy)
  useEffect(() => setDraft(policy), [policy])
  return <div className="settings-page"><button className="back-link" onClick={onBack}><ArrowLeft size={17} /> Voltar</button><div className="page-heading"><div><div className="eyebrow">CONFIGURAÇÕES <span className="eyebrow-line" /></div><h1>Políticas operacionais</h1><p>Defina como a equipe deve conferir e tratar diferenças entre documentos.</p></div></div>
    <section className="workflow-card policy-card"><div className="workflow-head"><IconBox><SlidersHorizontal size={21} /></IconBox><div><div className="section-title">Regras desta demonstração</div><p>As preferências são salvas somente neste navegador.</p></div></div>
      <fieldset disabled={locked} className="policy-options"><legend>Modo de conferência</legend><label className="policy-option"><input type="radio" name="mode" checked={draft.mode === 'blind'} onChange={() => setDraft((current) => ({ ...current, mode: 'blind' }))} /><span><strong>Conferência cega</strong><small>Oculta as quantidades do pedido e da NF até finalizar a contagem.</small></span></label><label className="policy-option"><input type="radio" name="mode" checked={draft.mode === 'open'} onChange={() => setDraft((current) => ({ ...current, mode: 'open' }))} /><span><strong>Conferência aberta</strong><small>Mostra as quantidades esperadas durante a conferência.</small></span></label>
      <legend>Tratamento de divergências</legend><label className="policy-option"><input type="checkbox" checked={draft.recountRequired} onChange={(event) => setDraft((current) => ({ ...current, recountRequired: event.target.checked }))} /><span><strong>Exigir ao menos uma recontagem</strong><small>Bloqueia decisões até registrar e concluir uma recontagem.</small></span></label><label className="policy-option"><input type="checkbox" checked={draft.approvalRequired} onChange={(event) => setDraft((current) => ({ ...current, approvalRequired: event.target.checked }))} /><span><strong>Exigir aprovação manual para recebimentos sem divergência</strong><small>Quando desativada, itens sem divergência são concluídos ao finalizar. Divergências sempre exigem decisão e nunca são aprovadas automaticamente.</small></span></label><label className="policy-option"><input type="checkbox" checked={draft.allowPartial} onChange={(event) => setDraft((current) => ({ ...current, allowPartial: event.target.checked }))} /><span><strong>Permitir solicitar recebimento parcial</strong><small>Disponibiliza essa decisão quando uma divergência for encontrada.</small></span></label><label className="policy-option"><input type="checkbox" checked={draft.allowProvisional} onChange={(event) => setDraft((current) => ({ ...current, allowProvisional: event.target.checked }))} /><span><strong>Permitir cadastro provisório quando a nota não estiver na biblioteca local</strong><small>Ativa o caminho de cadastro manual após a chave não ser encontrada. Sem fonte autorizada, o sistema não busca a nota na internet.</small></span></label></fieldset>
      {locked && <div className="document-note"><AlertCircle size={17} /> Uma conferência está em andamento. Finalize-a antes de alterar as políticas.</div>}
      <div className="workflow-footer"><span>Esta política será aplicada aos próximos recebimentos.</span><button className="primary-button" disabled={locked} onClick={() => onSave(draft)}><Save size={16} /> Salvar políticas</button></div>
    </section><p className="local-data-note">Os dados e as configurações ficam no armazenamento deste navegador. Eles não são sincronizados entre dispositivos nem enviados para uma empresa.</p>
  </div>
}

function InfoCard({ label, value, extra, icon, tone }: { label: string; value: string; extra: string; icon: ReactNode; tone: string }) {
  return <div className="info-card"><IconBox tone={tone}>{icon}</IconBox><div><div className="info-label">{label}</div><div className="info-value">{value}</div><div className="info-extra">{extra}</div></div></div>
}

function Step({ number, label, active, done }: { number: string; label: string; active: boolean; done: boolean }) {
  return <div className={`process-step ${active || done ? 'step-active' : ''}`}><span className="step-number">{done ? <Check size={15} /> : number}</span><span>{label}</span></div>
}

function ProductList({ products }: { products: Product[] }) {
  return <div className="product-list"><div className="product-list-head"><span>PRODUTOS DO DOCUMENTO</span><span>CÓDIGO</span></div>{products.map((product, index) => <div className="product-list-row" key={product.sku}><span className="product-index">{String(index + 1).padStart(2, '0')}</span><div className="min-w-0 flex-1"><strong>{product.name}</strong><span>{product.detail}</span></div><code>{product.sku}</code></div>)}</div>
}

function CountRow({ product, index, value, expected, onChange }: { product: Product; index: number; value: number | null; expected?: string; onChange: (value: number | null) => void }) {
  const counted = value !== null
  return <div className={`count-row ${counted ? 'count-row-done' : ''}`}><div className="count-product"><span className="product-index">{String(index + 1).padStart(2, '0')}</span><div><strong>{product.name}</strong><span>{product.detail} · {product.sku}</span><small>{product.barcode ? `EAN ${product.barcode}` : 'Sem código de barras'} · {product.unit}</small>{expected && <small className="expected-quantity">Pedido / NF: {expected}</small>}<span className={`item-count-state ${counted ? 'item-counted' : ''}`}>{counted ? <><Check size={12} /> Conferido</> : 'A conferir'}</span></div></div><div className="quantity-control"><button type="button" aria-label={`Diminuir ${product.name}`} onClick={() => onChange(Math.max(0, (value ?? 0) - 1))}><Minus size={16} /></button><input type="number" inputMode="decimal" step="any" min="0" max="99999999" value={value ?? ''} aria-label={`Quantidade recebida de ${product.name}`} placeholder="—" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); const card = event.currentTarget.closest('.workflow-card'); const inputs = Array.from(card?.querySelectorAll<HTMLInputElement>('.count-list input[type="number"]') ?? []); const next = inputs[inputs.indexOf(event.currentTarget) + 1]; (next ?? card?.querySelector<HTMLButtonElement>('.workflow-footer .primary-button:not(:disabled)'))?.focus() } }} onChange={(event) => { const raw = event.target.value; const next = raw === '' ? null : Number(raw); onChange(next === null ? null : Number.isFinite(next) ? Math.min(99999999, Math.max(0, next)) : null) }} /><button type="button" aria-label={`Aumentar ${product.name}`} onClick={() => onChange(Math.min(99999999, (value ?? 0) + 1))}><Plus size={16} /></button><span>{product.unit}</span></div></div>
}

function issuesFor(product: Product, counted: number | null): string[] {
  const issues: string[] = []
  if (product.ordered !== null && Math.abs(product.ordered - product.invoiced) > 1e-9) issues.push('Pedido ≠ NF')
  if (counted === null) return [...issues, 'Contagem incompleta']
  if (counted === 0 && product.invoiced > 0) issues.push('Item não recebido')
  else if (counted < product.invoiced - 1e-9) issues.push(`Faltam ${product.invoiced - counted}`)
  else if (counted > product.invoiced + 1e-9) issues.push(`Sobram ${counted - product.invoiced}`)
  return issues
}

export default App

