import type { Product, Receipt, ReceiptPolicy, ReceiptStatus } from './types'
import { getReceiptPolicy } from './types'

export const initialReceipts: Receipt[] = [
  {
    id: 'RCB-2026-0842', invoice: 'NF-e 004.827', supplier: 'Distribuidora Nova Era', supplierInitials: 'NE', supplierColor: 'violet', order: 'PC-2026-0198', branch: 'Unidade Centro', date: '10 out, 09:42', status: 'pending', recounts: 0,
    products: [
      { sku: 'PRD-00182', barcode: '7891000100103', name: 'Café torrado premium', detail: 'Pacote 500 g', unit: 'un', ordered: 24, invoiced: 24 },
      { sku: 'PRD-00241', barcode: '7894900011517', name: 'Açúcar refinado', detail: 'Pacote 1 kg', unit: 'un', ordered: 36, invoiced: 36 },
      { sku: 'PRD-00317', barcode: '7896004400910', name: 'Leite integral UHT', detail: 'Caixa 1 L', unit: 'un', ordered: 48, invoiced: 48 },
    ], counts: { 'PRD-00182': null, 'PRD-00241': null, 'PRD-00317': null },
  },
  {
    id: 'RCB-2026-0841', invoice: 'NF-e 004.826', supplier: 'Alimentos Bom Sabor', supplierInitials: 'BS', supplierColor: 'amber', order: 'PC-2026-0194', branch: 'Unidade Norte', date: '10 out, 08:15', status: 'discrepancy', recounts: 0,
    products: [
      { sku: 'PRD-00401', barcode: '7891000315507', name: 'Arroz branco tipo 1', detail: 'Pacote 5 kg', unit: 'un', ordered: 30, invoiced: 30 },
      { sku: 'PRD-00402', barcode: '7891000315514', name: 'Feijão carioca', detail: 'Pacote 1 kg', unit: 'un', ordered: 20, invoiced: 22 },
    ], counts: { 'PRD-00401': 28, 'PRD-00402': 22 },
  },
  {
    id: 'RCB-2026-0840', invoice: 'NF-e 004.825', supplier: 'Higiene & Cia', supplierInitials: 'HC', supplierColor: 'sky', order: 'PC-2026-0192', branch: 'Unidade Centro', date: '09 out, 16:30', status: 'approved', recounts: 0,
    products: [
      { sku: 'PRD-00511', barcode: '7891022851103', name: 'Detergente neutro', detail: 'Frasco 500 ml', unit: 'un', ordered: 40, invoiced: 40 },
      { sku: 'PRD-00512', barcode: '7891022851110', name: 'Papel toalha', detail: 'Pacote 2 rolos', unit: 'un', ordered: 30, invoiced: 30 },
    ], counts: { 'PRD-00511': 40, 'PRD-00512': 30 },
  },
  {
    id: 'RCB-2026-0839', invoice: 'NF-e 004.824', supplier: 'Comercial Atlântico', supplierInitials: 'CA', supplierColor: 'mint', order: 'PC-2026-0189', branch: 'Unidade Sul', date: '09 out, 14:22', status: 'pending', recounts: 0,
    products: [
      { sku: 'PRD-00601', barcode: '7891150018808', name: 'Água mineral sem gás', detail: 'Garrafa 500 ml', unit: 'un', ordered: 60, invoiced: 60 },
      { sku: 'PRD-00602', barcode: '7891150018815', name: 'Suco de uva integral', detail: 'Garrafa 1 L', unit: 'un', ordered: 18, invoiced: 18 },
    ], counts: { 'PRD-00601': null, 'PRD-00602': null },
  },
  {
    id: 'RCB-2026-0838', invoice: 'NF-e 004.823', supplier: 'Distribuidora Nova Era', supplierInitials: 'NE', supplierColor: 'violet', order: 'PC-2026-0186', branch: 'Unidade Norte', date: '08 out, 11:05', status: 'approved', recounts: 0,
    products: [
      { sku: 'PRD-00182', barcode: '7891000100103', name: 'Café torrado premium', detail: 'Pacote 500 g', unit: 'un', ordered: 12, invoiced: 12 },
    ], counts: { 'PRD-00182': 12 },
  },
]

const storageKey = 'confereflow-data-v2'
const legacyStorageKey = 'confereflow-receipts-v1'
const validStatuses: ReceiptStatus[] = ['pending', 'counting', 'discrepancy', 'ready', 'approved']

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isProduct(value: unknown): value is Product {
  if (!isRecord(value)) return false
  return ['sku', 'barcode', 'name', 'detail', 'unit'].every((key) => typeof value[key] === 'string')
    && (value.ordered === null || (typeof value.ordered === 'number' && Number.isFinite(value.ordered) && value.ordered >= 0))
    && typeof value.invoiced === 'number' && Number.isFinite(value.invoiced) && value.invoiced >= 0
}

function isReceiptEvent(value: unknown): boolean {
  if (!isRecord(value)) return false
  if (!['id', 'label', 'date'].every((key) => typeof value[key] === 'string')) return false
  if (!['created', 'count-started', 'count-finished', 'recount-started', 'decision', 'approved'].includes(String(value.type))) return false
  if (value.detail !== undefined && typeof value.detail !== 'string') return false
  if (value.counts === undefined) return true
  if (!isRecord(value.counts)) return false
  return Object.values(value.counts).every((count) => count === null || (typeof count === 'number' && Number.isFinite(count) && count >= 0))
}

function isDecision(value: unknown): boolean {
  return isRecord(value)
    && ['refused', 'analysis', 'partial'].includes(String(value.type))
    && typeof value.reason === 'string'
    && typeof value.date === 'string'
}

function isReceipt(value: unknown): value is Receipt {
  if (!isRecord(value)) return false
  if (!['id', 'invoice', 'supplier', 'supplierInitials', 'supplierColor', 'order', 'branch', 'date'].every((key) => typeof value[key] === 'string')) return false
  if (!validStatuses.includes(value.status as ReceiptStatus) || !Number.isSafeInteger(value.recounts) || (value.recounts as number) < 0) return false
  if (value.source !== undefined && !['demo', 'xml', 'manual'].includes(String(value.source))) return false
  if (['series', 'accessKey', 'recipient'].some((key) => value[key] !== undefined && typeof value[key] !== 'string')) return false
  if (value.events !== undefined && (!Array.isArray(value.events) || !value.events.every(isReceiptEvent))) return false
  if (value.decision !== undefined && !isDecision(value.decision)) return false
  if (!Array.isArray(value.products) || value.products.length === 0 || !value.products.every(isProduct) || !isRecord(value.counts)) return false
  return value.products.every((product: Product) => {
    const count = (value.counts as Record<string, unknown>)[product.sku]
    return count === null || (typeof count === 'number' && Number.isFinite(count) && count >= 0 && count <= 99999999)
  })
}

export function isPolicy(value: unknown): value is ReceiptPolicy {
  return isRecord(value)
    && (value.mode === 'blind' || value.mode === 'open')
    && typeof value.recountRequired === 'boolean'
    && typeof value.approvalRequired === 'boolean'
    && typeof value.allowPartial === 'boolean'
}

export function loadAppData(): { receipts: Receipt[]; policy: ReceiptPolicy; storageAvailable: boolean } {
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored) {
      const parsed: unknown = JSON.parse(stored)
      if (isRecord(parsed) && Array.isArray(parsed.receipts) && parsed.receipts.every(isReceipt)) {
        return {
          receipts: parsed.receipts.map((receipt: Receipt) => ({ ...receipt, source: receipt.source ?? 'demo', events: receipt.events ?? [] })),
          policy: isPolicy(parsed.policy) ? parsed.policy : getReceiptPolicy(),
          storageAvailable: true,
        }
      }
    }
    const legacy = localStorage.getItem(legacyStorageKey)
    if (legacy) {
      const parsed: unknown = JSON.parse(legacy)
      if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(isReceipt)) {
        return { receipts: parsed.map((receipt: Receipt) => ({ ...receipt, source: 'demo', events: [] })), policy: getReceiptPolicy(), storageAvailable: true }
      }
    }
    return { receipts: initialReceipts, policy: getReceiptPolicy(), storageAvailable: true }
  } catch {
    return { receipts: initialReceipts, policy: getReceiptPolicy(), storageAvailable: false }
  }
}

export function saveAppData(receipts: Receipt[], policy: ReceiptPolicy): boolean {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ receipts, policy }))
    return true
  } catch {
    return false
  }
}

export function loadReceipts(): Receipt[] {
  return loadAppData().receipts
}

export function saveReceipts(receipts: Receipt[]): void {
  const current = loadAppData()
  saveAppData(receipts, current.policy)
}

export function resetReceipts(): Receipt[] {
  try { localStorage.removeItem(storageKey); localStorage.removeItem(legacyStorageKey) } catch { /* Local storage is optional. */ }
  return initialReceipts
}
