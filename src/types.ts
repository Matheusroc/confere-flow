export type ReceiptStatus = 'pending' | 'counting' | 'discrepancy' | 'ready' | 'approved' | 'awaiting-approval' | 'refused' | 'provisional'

export type ReceiptDecision = {
  type: 'refused' | 'analysis' | 'partial'
  reason: string
  date: string
}

export type ReceiptEvent = {
  id: string
  type: 'created' | 'count-started' | 'count-finished' | 'recount-started' | 'decision' | 'approved'
  label: string
  detail?: string
  date: string
  counts?: Record<string, number | null>
}

export type ReceiptPolicy = {
  mode: 'blind' | 'open'
  recountRequired: boolean
  approvalRequired: boolean
  allowPartial: boolean
  allowProvisional: boolean
}

export type Product = {
  sku: string
  barcode: string
  name: string
  detail: string
  unit: string
  ordered: number | null
  invoiced: number
}

export type Receipt = {
  id: string
  localRevision?: number
  invoice: string
  supplier: string
  supplierInitials: string
  supplierColor: string
  order: string
  branch: string
  date: string
  series?: string
  accessKey?: string
  recipient?: string
  status: ReceiptStatus
  source?: 'demo' | 'xml' | 'manual'
  provisional?: boolean
  products: Product[]
  counts: Record<string, number | null>
  recounts: number
  events?: ReceiptEvent[]
  decision?: ReceiptDecision
}

export type Difference = 'ok' | 'short' | 'excess' | 'not-received' | 'document'

export function getDifference(product: Product, counted: number | null): Difference {
  if (counted === null) return 'short'
  if (counted === 0 && product.invoiced > 0) return 'not-received'
  if (product.ordered !== null && Math.abs(product.ordered - product.invoiced) > 1e-9) return 'document'
  if (counted < product.invoiced - 1e-9) return 'short'
  if (counted > product.invoiced + 1e-9) return 'excess'
  return 'ok'
}

export function getReceiptPolicy(): ReceiptPolicy {
  return { mode: 'blind', recountRequired: true, approvalRequired: true, allowPartial: true, allowProvisional: false }
}

export function hasDivergence(receipt: Receipt): boolean {
  return receipt.products.some((product) => getDifference(product, receipt.counts[product.sku] ?? null) !== 'ok')
}

