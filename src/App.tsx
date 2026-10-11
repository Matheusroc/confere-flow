import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AlertCircle, ArrowLeft, ArrowRight, ArrowUpRight, Barcode,
  Bell, Check, CheckCheck, CheckCircle2, ChevronDown, ChevronRight, CircleHelp,
  ClipboardCheck, ClipboardList, Clock3, FileText, LayoutDashboard, Menu,
  Minus, Package, PackageCheck, Plus, RotateCcw, Search, ShieldCheck,
  SlidersHorizontal, Sparkles, X,
} from 'lucide-react'
import { loadReceipts, resetReceipts, saveReceipts } from './data'
import type { Product, Receipt, ReceiptStatus } from './types'
import { hasDivergence } from './types'

type Page = 'dashboard' | 'receipts' | 'detail'
type Filter = 'all' | ReceiptStatus

const statusMeta: Record<ReceiptStatus, { label: string; className: string; dot: string }> = {
  pending: { label: 'Pendente', className: 'status-pending', dot: 'bg-amber-500' },
  counting: { label: 'Em conferência', className: 'status-counting', dot: 'bg-blue-500' },
  discrepancy: { label: 'Divergência', className: 'status-discrepancy', dot: 'bg-rose-500' },
  ready: { label: 'Pronto para aprovar', className: 'status-ready', dot: 'bg-teal-500' },
  approved: { label: 'Aprovado', className: 'status-approved', dot: 'bg-emerald-500' },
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
  const [receipts, setReceipts] = useState<Receipt[]>(loadReceipts)
  const [page, setPage] = useState<Page>('dashboard')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' | 'info' } | null>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const toastTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => { saveReceipts(receipts) }, [receipts])
  useEffect(() => () => { if (toastTimeout.current) clearTimeout(toastTimeout.current) }, [])

  const notify = (message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, tone })
    if (toastTimeout.current) clearTimeout(toastTimeout.current)
    toastTimeout.current = setTimeout(() => setToast(null), 4200)
  }

  const selected = receipts.find((receipt) => receipt.id === selectedId) ?? null

  const updateReceipt = (id: string, change: (receipt: Receipt) => Receipt) => {
    setReceipts((current) => current.map((receipt) => receipt.id === id ? change(receipt) : receipt))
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
    updateReceipt(receipt.id, (current) => ({ ...current, status: 'counting' }))
    notify('Conferência cega iniciada. As quantidades esperadas estão ocultas.')
  }

  const changeCount = (receipt: Receipt, sku: string, value: number | null) => {
    updateReceipt(receipt.id, (current) => ({ ...current, counts: { ...current.counts, [sku]: value } }))
  }

  const finishCount = (receipt: Receipt) => {
    if (receipt.products.some((product) => receipt.counts[product.sku] === null || receipt.counts[product.sku] === undefined)) {
      notify('Registre a quantidade de todos os produtos, inclusive zero quando necessário.', 'error')
      return
    }
    const nextStatus = hasDivergence(receipt) ? 'discrepancy' : 'ready'
    updateReceipt(receipt.id, (current) => ({ ...current, status: nextStatus }))
    notify(nextStatus === 'ready' ? 'Conferência concluída sem divergências.' : 'Divergências encontradas. Revise o comparativo.', nextStatus === 'ready' ? 'success' : 'info')
  }

  const recount = (receipt: Receipt) => {
    updateReceipt(receipt.id, (current) => ({
      ...current,
      status: 'counting',
      recounts: current.recounts + 1,
      counts: Object.fromEntries(current.products.map((product) => [product.sku, null])),
    }))
    notify('Recontagem iniciada. As quantidades esperadas foram ocultadas novamente.')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const approve = (receipt: Receipt) => {
    if (receipt.status !== 'ready' || hasDivergence(receipt)) {
      notify('A aprovação está bloqueada enquanto houver divergências.', 'error')
      return
    }
    updateReceipt(receipt.id, (current) => ({ ...current, status: 'approved' }))
    notify(`${receipt.invoice} aprovada com sucesso.`, 'success')
  }

  const resetDemo = () => {
    if (!window.confirm('Restaurar todos os recebimentos fictícios? As conferências desta demonstração serão apagadas.')) return
    setReceipts(resetReceipts())
    setSelectedId(null)
    setPage('dashboard')
    setQuery('')
    setFilter('all')
    notify('Dados da demonstração restaurados.', 'success')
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
          <div className="sidebar-section-label mt-10">ACESSO RÁPIDO</div>
          <div className="sidebar-quick-card"><div className="quick-icon"><Sparkles size={17} /></div><div className="font-semibold text-white">Tudo sob controle</div><p>Conferência de ponta a ponta, com menos erros e mais clareza.</p><button onClick={() => openReceipt(receipts.find((r) => r.status === 'pending')?.id ?? receipts[0].id)}>Iniciar recebimento <ArrowRight size={14} /></button></div>
          <div className="sidebar-spacer" />
          <button className="sidebar-help" onClick={resetDemo}><RotateCcw size={17} /> Restaurar demonstração</button>
          <div className="sidebar-profile"><div className="profile-avatar">CF</div><div className="min-w-0"><div className="font-semibold text-white text-sm">Equipe ConfereFlow</div><div className="text-xs text-slate-400">Ambiente de demonstração</div></div><ChevronDown size={16} className="ml-auto text-slate-400" /></div>
        </div>
      </aside>

      {mobileMenuOpen && <button className="mobile-overlay" aria-label="Fechar menu" onClick={() => setMobileMenuOpen(false)} />}

      <div className="main-column">
        <header className="topbar">
          <div className="flex items-center gap-3"><button className="mobile-menu-button" aria-label="Abrir menu" onClick={() => setMobileMenuOpen(true)}><Menu size={22} /></button><span className="topbar-path">Workspace</span><ChevronRight size={15} className="text-slate-300" /><span className="topbar-current">{page === 'dashboard' ? 'Visão geral' : page === 'receipts' ? 'Recebimentos' : selected?.invoice ?? 'Recebimento'}</span></div>
          <div className="topbar-actions"><span className="demo-pill"><span className="demo-pulse" /> Ambiente de demonstração</span><span className="topbar-divider" /><button className="topbar-icon" title="Os dados são fictícios e ficam salvos neste navegador" onClick={() => notify('Os dados desta demonstração ficam salvos apenas neste navegador.')}><CircleHelp size={19} /></button><button className="topbar-icon" title="Nenhuma nova notificação" onClick={() => notify('Você está em dia. Nenhuma nova notificação.')}><Bell size={19} /></button><span className="topbar-avatar">CF</span></div>
        </header>

        <main className="content-area">
          {page === 'dashboard' && <Dashboard receipts={receipts} onOpen={openReceipt} onNavigate={navigate} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} />}
          {page === 'receipts' && <ReceiptsPage receipts={receipts} onOpen={openReceipt} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} />}
          {page === 'detail' && selected && <ReceiptDetail receipt={selected} onBack={() => navigate('receipts')} onBegin={() => beginCount(selected)} onChangeCount={(sku, value) => changeCount(selected, sku, value)} onFinish={() => finishCount(selected)} onRecount={() => recount(selected)} onApprove={() => approve(selected)} notify={notify} />}
          {page === 'detail' && !selected && <div className="empty-state">Recebimento não encontrado. <button className="text-teal-700 underline" onClick={() => navigate('receipts')}>Voltar à lista</button></div>}
        </main>
      </div>

      {toast && <div role="status" className={`toast toast-${toast.tone}`}>{toast.tone === 'error' ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}<span>{toast.message}</span><button aria-label="Fechar aviso" onClick={() => setToast(null)}><X size={17} /></button></div>}
    </div>
  )
}

function Dashboard({ receipts, onOpen, onNavigate, query, setQuery, filter, setFilter }: {
  receipts: Receipt[]; onOpen: (id: string) => void; onNavigate: (page: Page) => void; query: string; setQuery: (value: string) => void; filter: Filter; setFilter: (value: Filter) => void
}) {
  const pending = receipts.filter((receipt) => ['pending', 'counting', 'ready'].includes(receipt.status)).length
  const approved = receipts.filter((receipt) => receipt.status === 'approved').length
  const discrepancy = receipts.filter((receipt) => receipt.status === 'discrepancy').length
  const next = receipts.find((receipt) => receipt.status === 'pending')
  return <>
    <div className="page-heading"><div><div className="eyebrow">PAINEL DE CONTROLE <span className="eyebrow-line" /></div><h1>Visão geral</h1><p>Acompanhe seus recebimentos e mantenha cada entrega no caminho certo.</p></div><button className="primary-button heading-action" onClick={() => next ? onOpen(next.id) : onNavigate('receipts')}><Plus size={18} /> Iniciar recebimento</button></div>

    <div className="metrics-grid">
      <Metric label="Total de notas fiscais" value={receipts.length} icon={<FileText size={20} />} tone="slate" foot="Documentos registrados" />
      <Metric label="Recebimentos pendentes" value={pending} icon={<Clock3 size={20} />} tone="amber" foot="Aguardando conclusão" />
      <Metric label="Concluídos" value={approved} icon={<CheckCheck size={20} />} tone="teal" foot="Aprovados com sucesso" />
      <Metric label="Com divergência" value={discrepancy} icon={<AlertCircle size={20} />} tone="rose" foot="Precisam de atenção" />
    </div>

    <div className="spotlight-card"><div className="spotlight-grid" /><div className="spotlight-content"><span className="spotlight-tag"><span /> PROCESSO INTELIGENTE</span><h2>Receba com confiança.<br /><span>Confira com precisão.</span></h2><p>Da chegada da nota à aprovação final, cada etapa fica registrada e as diferenças aparecem na hora certa.</p><button onClick={() => next ? onOpen(next.id) : onNavigate('receipts')}>Começar uma conferência <ArrowRight size={17} /></button></div><div className="spotlight-illustration" aria-hidden="true"><div className="illustration-orbit orbit-one" /><div className="illustration-orbit orbit-two" /><div className="illustration-card"><div className="illustration-card-head"><span className="illustration-mini-icon"><Package size={21} /></span><span className="illustration-lines"><i /><i /></span><span className="illustration-check"><Check size={16} /></span></div><div className="illustration-divider" /><div className="illustration-row"><span className="illustration-dot" /><span className="illustration-bar long" /><span className="illustration-tick"><Check size={12} /></span></div><div className="illustration-row"><span className="illustration-dot" /><span className="illustration-bar" /><span className="illustration-tick"><Check size={12} /></span></div><div className="illustration-row"><span className="illustration-dot" /><span className="illustration-bar medium" /><span className="illustration-tick"><Check size={12} /></span></div></div><div className="floating-scan"><Barcode size={25} /></div><div className="floating-approved"><CheckCircle2 size={17} /> Conferido</div></div></div>

    <ReceiptTable receipts={receipts} onOpen={onOpen} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} compact onAll={() => onNavigate('receipts')} />
  </>
}

function Metric({ label, value, icon, tone, foot }: { label: string; value: number; icon: ReactNode; tone: string; foot: string }) {
  return <div className="metric-card"><div className="metric-top"><IconBox tone={tone}>{icon}</IconBox><ArrowUpRight size={17} className="text-slate-300" /></div><div className="metric-value">{String(value).padStart(2, '0')}</div><div className="metric-label">{label}</div><div className="metric-foot">{foot}</div></div>
}

function ReceiptsPage({ receipts, onOpen, query, setQuery, filter, setFilter }: {
  receipts: Receipt[]; onOpen: (id: string) => void; query: string; setQuery: (value: string) => void; filter: Filter; setFilter: (value: Filter) => void
}) {
  return <><div className="page-heading"><div><div className="eyebrow">OPERAÇÃO <span className="eyebrow-line" /></div><h1>Recebimentos</h1><p>Consulte documentos, acompanhe conferências e resolva pendências.</p></div><span className="heading-count">{receipts.length} documentos</span></div><ReceiptTable receipts={receipts} onOpen={onOpen} query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} /></>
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
    <div className="table-toolbar"><label className="search-field"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar nota, fornecedor ou pedido..." aria-label="Buscar documentos" />{query && <button aria-label="Limpar busca" onClick={() => setQuery('')}><X size={15} /></button>}</label><div className="filter-wrap"><SlidersHorizontal size={17} /><select aria-label="Filtrar por status" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}><option value="all">Todos os status</option><option value="pending">Pendente</option><option value="counting">Em conferência</option><option value="discrepancy">Divergência</option><option value="ready">Pronto para aprovar</option><option value="approved">Aprovado</option></select><ChevronDown size={15} /></div></div>
    <div className="mobile-receipts">{visible.map((receipt) => <button className="mobile-receipt" key={receipt.id} onClick={() => onOpen(receipt.id)}><div className="mobile-receipt-top"><div><strong>{receipt.invoice}</strong><small>{receipt.id}</small></div><StatusBadge status={receipt.status} /></div><div className="mobile-receipt-bottom"><SupplierAvatar receipt={receipt} /><div><strong>{receipt.supplier}</strong><span>{receipt.branch} · {receipt.date}</span></div><ChevronRight size={17} /></div></button>)}</div>
    <div className="table-scroll"><table className="receipt-table"><thead><tr><th>DOCUMENTO</th><th>FORNECEDOR</th><th>UNIDADE</th><th>DATA</th><th>STATUS</th><th aria-label="Abrir" /></tr></thead><tbody>{visible.map((receipt) => <tr key={receipt.id} onClick={() => onOpen(receipt.id)} tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(receipt.id) } }} aria-label={`Abrir ${receipt.invoice}`}><td><span className="document-primary">{receipt.invoice}</span><span className="document-secondary">{receipt.id}</span></td><td><div className="supplier-cell"><SupplierAvatar receipt={receipt} /><div><span className="cell-primary">{receipt.supplier}</span><span className="document-secondary">{receipt.order}</span></div></div></td><td className="cell-secondary">{receipt.branch}</td><td className="cell-secondary whitespace-nowrap">{receipt.date}</td><td><StatusBadge status={receipt.status} /></td><td><ChevronRight size={18} className="text-slate-400" /></td></tr>)}</tbody></table></div>
    {visible.length === 0 && <div className="empty-state"><Search size={30} className="mx-auto mb-3 text-slate-300" /><strong>Nenhum recebimento encontrado</strong><p>Tente outro termo ou ajuste o filtro de status.</p><button onClick={() => { setQuery(''); setFilter('all') }}>Limpar filtros</button></div>}
    <div className="table-footer">Exibindo <strong>{visible.length}</strong> de <strong>{receipts.length}</strong> recebimentos <span>Dados fictícios para demonstração</span></div>
  </section>
}

function ReceiptDetail({ receipt, onBack, onBegin, onChangeCount, onFinish, onRecount, onApprove, notify }: {
  receipt: Receipt; onBack: () => void; onBegin: () => void; onChangeCount: (sku: string, value: number | null) => void; onFinish: () => void; onRecount: () => void; onApprove: () => void; notify: (message: string, tone?: 'success' | 'error' | 'info') => void
}) {
  const [scan, setScan] = useState('')
  const scanRef = useRef<HTMLInputElement>(null)
  const completedCount = receipt.products.filter((product) => receipt.counts[product.sku] !== null && receipt.counts[product.sku] !== undefined).length
  const showResult = ['discrepancy', 'ready', 'approved'].includes(receipt.status)
  const issues = receipt.products.filter((product) => issuesFor(product, receipt.counts[product.sku] ?? null).length > 0)

  const submitScan = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const code = scan.trim().toLowerCase()
    if (!code) { notify('Digite ou leia um código para registrar o produto.', 'error'); return }
    const product = receipt.products.find((item) => item.barcode.toLowerCase() === code || item.sku.toLowerCase() === code)
    if (!product) { notify('Produto não encontrado neste recebimento. Confira o código e tente novamente.', 'error'); return }
    onChangeCount(product.sku, (receipt.counts[product.sku] ?? 0) + 1)
    setScan('')
    notify(`1 unidade de ${product.name} registrada.`, 'success')
    scanRef.current?.focus()
  }

  return <div className="detail-page"><button className="back-link" onClick={onBack}><ArrowLeft size={17} /> Voltar para recebimentos</button><div className="detail-heading"><div><div className="eyebrow">RECEBIMENTO <span className="eyebrow-line" /></div><div className="flex flex-wrap items-center gap-3"><h1>{receipt.invoice}</h1><StatusBadge status={receipt.status} /></div><p>Identificação {receipt.id} <span className="px-1.5 text-slate-300">•</span> {receipt.date}</p></div></div>

    <div className="detail-info-grid"><InfoCard label="FORNECEDOR" value={receipt.supplier} extra="Origem da mercadoria" icon={<Package size={19} />} tone="violet" /><InfoCard label="PEDIDO DE COMPRA" value={receipt.order} extra="Documento relacionado" icon={<ClipboardList size={19} />} tone="sky" /><InfoCard label="LOCAL DE ENTREGA" value={receipt.branch} extra="Destino do recebimento" icon={<PackageCheck size={19} />} tone="teal" /></div>

    <div className="process-strip"><div className="process-label">ETAPAS DO PROCESSO</div><div className="process-steps"><Step number="01" label="Recebimento" active done /><span className="step-line" /><Step number="02" label="Conferência cega" active={receipt.status === 'counting'} done={showResult} /><span className="step-line" /><Step number="03" label="Resultado e aprovação" active={showResult} done={receipt.status === 'approved'} /></div></div>

    {receipt.status === 'pending' && <section className="workflow-card"><div className="workflow-head"><IconBox><ClipboardCheck size={22} /></IconBox><div><div className="section-title">Pronto para receber</div><p>Confira a identificação do documento e inicie a conferência dos produtos.</p></div></div><div className="blind-note"><ShieldCheck size={20} /><div><strong>Conferência cega</strong><p>As quantidades do pedido e da nota fiscal ficam ocultas durante a contagem para evitar influência na conferência.</p></div></div><ProductList products={receipt.products} /><div className="workflow-footer"><span><Package size={16} /> {receipt.products.length} produtos neste recebimento</span><button className="primary-button" onClick={onBegin}>Iniciar conferência <ArrowRight size={18} /></button></div></section>}

    {receipt.status === 'counting' && <section className="workflow-card"><div className="workflow-head"><IconBox tone="sky"><Barcode size={22} /></IconBox><div><div className="section-title">Conferência cega {receipt.recounts > 0 && <span className="recount-label">{receipt.recounts}ª recontagem</span>}</div><p>Registre somente o que chegou fisicamente. As quantidades esperadas aparecerão após concluir.</p></div></div><div className="count-progress"><div className="flex items-center justify-between"><span>Progresso da conferência</span><strong>{completedCount} de {receipt.products.length} produtos</strong></div><div className="progress-track"><div style={{ width: `${(completedCount / receipt.products.length) * 100}%` }} /></div></div><form className="scan-form" onSubmit={submitScan}><label htmlFor="barcode-input">Leitura por código de barras ou SKU</label><div className="scan-input-row"><div className="scan-input"><Barcode size={21} /><input ref={scanRef} id="barcode-input" value={scan} onChange={(event) => setScan(event.target.value)} placeholder="Digite ou escaneie um código e pressione Enter" autoComplete="off" /></div><button type="submit" className="secondary-button">Registrar unidade <ArrowRight size={16} /></button></div><p>Cada leitura soma 1 unidade. Você também pode informar a quantidade manualmente abaixo.</p></form><div className="count-list"><div className="count-list-head"><span>PRODUTO</span><span>QUANTIDADE RECEBIDA</span></div>{receipt.products.map((product, index) => <CountRow key={product.sku} product={product} index={index} value={receipt.counts[product.sku] ?? null} onChange={(value) => onChangeCount(product.sku, value)} />)}</div><div className="workflow-footer"><span><ShieldCheck size={17} /> Quantidades esperadas ocultas até a conclusão</span><button className="primary-button" onClick={onFinish} disabled={completedCount < receipt.products.length}>Concluir conferência <ArrowRight size={18} /></button></div></section>}

    {showResult && <section className="workflow-card result-card"><div className="workflow-head"><IconBox tone={receipt.status === 'discrepancy' ? 'rose' : 'teal'}>{receipt.status === 'discrepancy' ? <AlertCircle size={22} /> : <CheckCircle2 size={22} />}</IconBox><div><div className="section-title">{receipt.status === 'approved' ? 'Recebimento aprovado' : 'Resultado da conferência'}</div><p>Comparativo entre pedido, nota fiscal e quantidade recebida.</p></div></div>
      {receipt.status === 'discrepancy' ? <div className="result-alert alert-error"><AlertCircle size={23} /><div><strong>{issues.length} {issues.length === 1 ? 'produto precisa' : 'produtos precisam'} de atenção</strong><p>Há diferença entre os documentos ou na contagem física. Faça uma recontagem antes de aprovar.</p></div></div> : <div className="result-alert alert-success"><CheckCircle2 size={23} /><div><strong>{receipt.status === 'approved' ? 'Tudo certo. Recebimento aprovado!' : 'Conferência sem divergências'}</strong><p>{receipt.status === 'approved' ? 'As quantidades conferidas foram validadas e este recebimento foi concluído.' : 'Pedido, nota fiscal e contagem física estão alinhados. Você já pode aprovar o recebimento.'}</p></div></div>}
      <div className="mobile-scroll-hint">Deslize a tabela para comparar todas as quantidades <ArrowRight size={14} /></div><div className="table-scroll"><table className="result-table"><thead><tr><th>PRODUTO</th><th>PEDIDO</th><th>NOTA FISCAL</th><th>RECEBIDO</th><th>RESULTADO</th></tr></thead><tbody>{receipt.products.map((product) => { const found = issuesFor(product, receipt.counts[product.sku] ?? null); return <tr key={product.sku}><td><span className="document-primary">{product.name}</span><span className="document-secondary">{product.detail} · {product.sku}</span></td><td>{product.ordered} <span className="text-slate-400">{product.unit}</span></td><td>{product.invoiced} <span className="text-slate-400">{product.unit}</span></td><td className={found.length ? 'font-semibold text-rose-600' : 'font-semibold text-slate-800'}>{receipt.counts[product.sku] ?? '—'} <span className="font-normal text-slate-400">{product.unit}</span></td><td><div className="issue-list">{found.length ? found.map((issue) => <span className="issue-badge" key={issue}>{issue}</span>) : <span className="ok-badge"><Check size={13} /> Correto</span>}</div></td></tr> })}</tbody></table></div>
      {receipt.status === 'discrepancy' && <div className="document-note"><AlertCircle size={16} /><span>Divergências entre pedido e nota fiscal exigem correção dos documentos na origem; a recontagem corrige apenas a quantidade física.</span></div>}
      <div className="workflow-footer result-footer"><span>{receipt.recounts > 0 ? `${receipt.recounts} ${receipt.recounts === 1 ? 'recontagem realizada' : 'recontagens realizadas'}` : `${receipt.products.length} produtos conferidos`}</span><div className="flex flex-wrap gap-2.5">{receipt.status !== 'approved' && <button className="secondary-button" onClick={onRecount}><RotateCcw size={17} /> Recontar produtos</button>}{receipt.status === 'discrepancy' && <button className="primary-button" disabled title="Resolva todas as divergências antes de aprovar"><Check size={17} /> Aprovação bloqueada</button>}{receipt.status === 'ready' && <button className="primary-button" onClick={onApprove}><Check size={17} /> Aprovar recebimento</button>}{receipt.status === 'approved' && <span className="approved-seal"><CheckCircle2 size={17} /> Aprovado</span>}</div></div>
    </section>}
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

function CountRow({ product, index, value, onChange }: { product: Product; index: number; value: number | null; onChange: (value: number | null) => void }) {
  return <div className="count-row"><div className="count-product"><span className="product-index">{String(index + 1).padStart(2, '0')}</span><div><strong>{product.name}</strong><span>{product.detail} · {product.sku}</span><small>EAN {product.barcode}</small></div></div><div className="quantity-control"><button aria-label={`Diminuir ${product.name}`} onClick={() => onChange(Math.max(0, (value ?? 0) - 1))}><Minus size={16} /></button><input type="number" min="0" max="99999" value={value ?? ''} aria-label={`Quantidade recebida de ${product.name}`} placeholder="—" onChange={(event) => { const raw = event.target.value; onChange(raw === '' ? null : Math.min(99999, Math.max(0, Math.trunc(Number(raw) || 0)))) }} /><button aria-label={`Aumentar ${product.name}`} onClick={() => onChange(Math.min(99999, (value ?? 0) + 1))}><Plus size={16} /></button><span>{product.unit}</span></div></div>
}

function issuesFor(product: Product, counted: number | null): string[] {
  const issues: string[] = []
  if (product.ordered !== product.invoiced) issues.push('Pedido ≠ NF')
  if (counted !== null && counted < product.invoiced) issues.push(`Faltam ${product.invoiced - counted}`)
  if (counted !== null && counted > product.invoiced) issues.push(`Sobram ${counted - product.invoiced}`)
  return issues
}

export default App
