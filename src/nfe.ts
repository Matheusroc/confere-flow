import type { Product, Receipt } from './types'

export type NfeDocument = Pick<Receipt, 'invoice' | 'supplier' | 'series' | 'accessKey' | 'recipient' | 'products'>

export class NfeParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NfeParseError'
  }
}

export function validateAccessKey(input: string): { valid: boolean; message?: string } {
  const key = input.trim().replace(/[.\s-]/g, '')
  if (!/^\d+$/.test(key)) return { valid: false, message: 'A chave de acesso deve conter somente dígitos.' }
  if (key.length !== 44) return { valid: false, message: 'A chave de acesso deve conter exatamente 44 dígitos.' }
  const model = key.slice(20, 22)
  if (model !== '55') return { valid: false, message: 'A chave informada não é de uma NF-e modelo 55.' }
  let weight = 2
  let sum = 0
  for (let index = 42; index >= 0; index -= 1) {
    sum += Number(key[index]) * weight
    weight = weight === 9 ? 2 : weight + 1
  }
  const remainder = sum % 11
  const digit = remainder < 2 ? 0 : 11 - remainder
  if (digit !== Number(key[43])) return { valid: false, message: 'O dígito verificador da chave não confere.' }
  return { valid: true }
}

function child(parent: Element, name: string): Element | null {
  for (const element of Array.from(parent.children)) {
    if (element.localName === name) return element
  }
  return null
}

function value(parent: Element, name: string): string {
  return child(parent, name)?.textContent?.trim() ?? ''
}

function required(parent: Element, name: string, label: string): string {
  const result = value(parent, name)
  if (!result) throw new NfeParseError(`O XML está sem o campo obrigatório ${label}.`)
  return result
}

function quantity(raw: string, label: string): number {
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 99999999) {
    throw new NfeParseError(`A quantidade de ${label} é inválida.`)
  }
  return parsed
}

export function parseNfeXml(xml: string): NfeDocument {
  if (!xml.trim()) throw new NfeParseError('O arquivo XML está vazio.')
  if (/<!DOCTYPE/i.test(xml)) throw new NfeParseError('O XML contém uma declaração DOCTYPE que não é aceita.')
  const document = new DOMParser().parseFromString(xml, 'application/xml')
  if (document.querySelector('parsererror')) throw new NfeParseError('Não foi possível interpretar o XML. Confira se o arquivo está íntegro.')

  const infNFe = document.getElementsByTagNameNS('*', 'infNFe').item(0)
  if (!infNFe) throw new NfeParseError('Este arquivo não contém os dados de uma NF-e.')
  const ide = child(infNFe, 'ide')
  const emit = child(infNFe, 'emit')
  const dest = child(infNFe, 'dest')
  if (!ide || !emit) throw new NfeParseError('O XML não contém identificação ou fornecedor da NF-e.')
  if (value(ide, 'mod') !== '55') throw new NfeParseError('O documento precisa ser uma NF-e modelo 55.')

  const id = infNFe.getAttribute('Id') ?? ''
  const accessKey = id.startsWith('NFe') ? id.slice(3) : ''
  if (!accessKey || accessKey.length !== 44 || !validateAccessKey(accessKey).valid) {
    throw new NfeParseError('A chave da NF-e dentro do XML é inválida.')
  }

  const number = required(ide, 'nNF', 'número da nota')
  const series = value(ide, 'serie')
  const products: Product[] = []
  const productBySku = new Map<string, Product>()
  for (const detail of Array.from(infNFe.children).filter((element) => element.localName === 'det')) {
    const prod = child(detail, 'prod')
    if (!prod) throw new NfeParseError('Um item da NF-e não contém dados de produto.')
    const sku = required(prod, 'cProd', 'código do produto')
    const name = required(prod, 'xProd', 'descrição do produto')
    const unit = required(prod, 'uCom', 'unidade de medida')
    const barcode = value(prod, 'cEAN') || value(prod, 'cEANTrib')
    const invoiced = quantity(required(prod, 'qCom', `quantidade de ${name}`), name)
    const cleanBarcode = barcode === 'SEM GTIN' ? '' : barcode
    const detailText = value(prod, 'NCM')
    const existing = productBySku.get(sku)
    if (existing) {
      if (existing.name !== name || existing.unit !== unit || existing.barcode !== cleanBarcode || existing.detail !== detailText) {
        throw new NfeParseError(`O código ${sku} aparece em itens incompatíveis. Confira o cadastro manualmente.`)
      }
      if (existing.invoiced + invoiced > 99999999) throw new NfeParseError(`A quantidade total do produto ${name} excede o limite aceito.`)
      existing.invoiced += invoiced
    } else {
      const product = { sku, barcode: cleanBarcode, name, detail: detailText, unit, ordered: null, invoiced }
      products.push(product)
      productBySku.set(sku, product)
    }
  }
  if (!products.length) throw new NfeParseError('A NF-e não contém produtos para conferir.')

  return {
    invoice: `NF-e ${number}`,
    supplier: required(emit, 'xNome', 'nome do fornecedor'),
    series,
    accessKey,
    recipient: dest ? value(dest, 'xNome') : '',
    products,
  }
}

export function receiptFromNfe(document: NfeDocument, id: string, date = new Date()): Receipt {
  const supplierInitials = document.supplier.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'NF'
  return {
    id,
    invoice: document.invoice,
    supplier: document.supplier,
    supplierInitials,
    supplierColor: 'teal',
    order: 'Sem pedido vinculado',
    branch: 'Unidade não informada',
    date: date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
    series: document.series,
    accessKey: document.accessKey,
    recipient: document.recipient,
    status: 'pending',
    source: 'xml',
    products: document.products,
    counts: Object.fromEntries(document.products.map((product) => [product.sku, null])),
    recounts: 0,
    events: [{ id: crypto.randomUUID(), type: 'created', label: 'NF-e importada do XML', date: date.toISOString() }],
  }
}
