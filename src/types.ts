export type ReceiptStatus = 'pending' | 'counting' | 'discrepancy' | 'ready' | 'approved'

export type Product = {
  sku: string
  barcode: string
  name: string
  detail: string
  unit: string
  ordered: number
  invoiced: number
}

export type Receipt = {
  id: string
  invoice: string
  supplier: string
  supplierInitials: string
  supplierColor: string
  order: string
  branch: string
  date: string
  status: ReceiptStatus
  products: Product[]
  counts: Record<string, number | null>
  recounts: number
}

export type Difference = 'ok' | 'short' | 'excess' | 'document'

export function getDifference(product: Product, counted: number | null): Difference {
  if (product.ordered !== product.invoiced) return 'document'
  if (counted === null) return 'short'
  if (counted < product.invoiced) return 'short'
  if (counted > product.invoiced) return 'excess'
  return 'ok'
}

export function hasDivergence(receipt: Receipt): boolean {
  return receipt.products.some((product) => getDifference(product, receipt.counts[product.sku] ?? null) !== 'ok')
}
