import { initialReceipts, isReceipt, isRecord } from './data'
import type { Receipt, ReceiptPolicy } from './types'
import { getReceiptPolicy } from './types'

const databaseName = 'confereflow-local'
const databaseVersion = 2
const legacyKey = 'confereflow-data-v2'
const olderLegacyKey = 'confereflow-receipts-v1'
const migrationMarkerKey = 'confereflow-idb-initialized'

export type LocalData = {
  receipts: Receipt[]
  policy: ReceiptPolicy
  storageMode: 'indexeddb' | 'fallback' | 'failed'
  storageUsage?: number
  storageQuota?: number
  incompatibleRecords?: number
  legacyBackupAvailable?: boolean
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB não está disponível neste navegador.'))
    const request = indexedDB.open(databaseName, databaseVersion)
    request.onupgradeneeded = () => {
      const db = request.result
      const receipts = db.objectStoreNames.contains('receipts')
        ? request.transaction!.objectStore('receipts')
        : db.createObjectStore('receipts', { keyPath: 'id' })
      if (!receipts.indexNames.contains('accessKey')) receipts.createIndex('accessKey', 'accessKey', { unique: false })
      if (!receipts.indexNames.contains('branch')) receipts.createIndex('branch', 'branch', { unique: false })
      if (!receipts.indexNames.contains('status')) receipts.createIndex('status', 'status', { unique: false })
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Não foi possível abrir o armazenamento local.'))
    request.onblocked = () => reject(new Error('O armazenamento local está ocupado por outra aba do ConfereFlow.'))
  })
}

function readLegacy(): { receipts: Receipt[]; policy: ReceiptPolicy } | null {
  try {
    const raw = localStorage.getItem(legacyKey)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isRecord(parsed) && Array.isArray(parsed.receipts) && parsed.receipts.every(isReceipt)) {
        const oldPolicy = isRecord(parsed.policy) ? parsed.policy : {}
        const policy: ReceiptPolicy = {
          ...getReceiptPolicy(),
          mode: oldPolicy.mode === 'open' ? 'open' : 'blind',
          recountRequired: typeof oldPolicy.recountRequired === 'boolean' ? oldPolicy.recountRequired : true,
          approvalRequired: typeof oldPolicy.approvalRequired === 'boolean' ? oldPolicy.approvalRequired : true,
          allowPartial: typeof oldPolicy.allowPartial === 'boolean' ? oldPolicy.allowPartial : true,
        }
        return { receipts: parsed.receipts, policy }
      }
    }
    const oldList = localStorage.getItem(olderLegacyKey)
    if (oldList) {
      const parsed: unknown = JSON.parse(oldList)
      if (Array.isArray(parsed) && parsed.length && parsed.every(isReceipt)) return { receipts: parsed, policy: getReceiptPolicy() }
    }
  } catch { /* An invalid or unavailable legacy copy is ignored; the error state is shown if IndexedDB also fails. */ }
  return null
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Falha ao salvar no dispositivo.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('O salvamento local foi interrompido.'))
  })
}

async function writeWorkspace(db: IDBDatabase, receipts: Receipt[], policy: ReceiptPolicy): Promise<void> {
  const tx = db.transaction(['receipts', 'settings'], 'readwrite')
  const receiptStore = tx.objectStore('receipts')
  // Update records individually. Clearing the store here would silently erase
  // records written by a newer or older app version that this build cannot parse.
  for (const receipt of receipts) receiptStore.put(receipt)
  tx.objectStore('settings').put({ id: 'policy', value: policy })
  await transactionDone(tx)
}

function getAll<T>(store: IDBObjectStore): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const request = store.getAll()
    request.onsuccess = () => resolve(request.result as T[])
    request.onerror = () => reject(request.error)
  })
}

export async function initializeLocalData(): Promise<LocalData> {
  try {
    const db = await openDatabase()
    const tx = db.transaction(['receipts', 'settings'], 'readonly')
    const receiptsPromise = getAll<Receipt>(tx.objectStore('receipts'))
    const policyRequest = tx.objectStore('settings').get('policy')
    const receipts = await receiptsPromise
    const policyValue = await new Promise<unknown>((resolve, reject) => {
      policyRequest.onsuccess = () => resolve(policyRequest.result?.value)
      policyRequest.onerror = () => reject(policyRequest.error)
    })
    const alreadyInitialized = localStorage.getItem(migrationMarkerKey) === 'true'
    const legacy = receipts.length || alreadyInitialized ? null : readLegacy()
    const usableReceipts = receipts.length ? receipts.filter(isReceipt) : legacy?.receipts ?? initialReceipts
    const incompatibleRecords = receipts.length ? receipts.length - usableReceipts.length : 0
    const policy = legacy?.policy ?? normalizePolicy(policyValue)
    if (!receipts.length || legacy) {
      await writeWorkspace(db, usableReceipts, policy)
      try { localStorage.setItem(migrationMarkerKey, 'true') } catch { /* IndexedDB remains the primary store. */ }
    }
    db.close()
    let storageUsage: number | undefined
    let storageQuota: number | undefined
    try {
      const estimate = await navigator.storage?.estimate()
      storageUsage = estimate?.usage
      storageQuota = estimate?.quota
    } catch { /* Quota estimates are optional and browser-specific. */ }
    const legacyBackupAvailable = alreadyInitialized && !receipts.length
      && (localStorage.getItem(legacyKey) !== null || localStorage.getItem(olderLegacyKey) !== null)
    return { receipts: usableReceipts, policy, storageMode: 'indexeddb', storageUsage, storageQuota, incompatibleRecords, legacyBackupAvailable }
  } catch {
    const legacy = readLegacy()
    return { receipts: legacy?.receipts ?? initialReceipts, policy: legacy?.policy ?? getReceiptPolicy(), storageMode: 'failed' }
  }
}

export function isPolicy(value: unknown): value is ReceiptPolicy {
  if (!isRecord(value)) return false
  return (value.mode === 'blind' || value.mode === 'open')
    && typeof value.recountRequired === 'boolean'
    && typeof value.approvalRequired === 'boolean'
    && typeof value.allowPartial === 'boolean'
    && typeof value.allowProvisional === 'boolean'
}

function normalizePolicy(value: unknown): ReceiptPolicy {
  if (!isRecord(value)) return getReceiptPolicy()
  const defaults = getReceiptPolicy()
  return {
    mode: value.mode === 'open' ? 'open' : 'blind',
    recountRequired: typeof value.recountRequired === 'boolean' ? value.recountRequired : defaults.recountRequired,
    approvalRequired: typeof value.approvalRequired === 'boolean' ? value.approvalRequired : defaults.approvalRequired,
    allowPartial: typeof value.allowPartial === 'boolean' ? value.allowPartial : defaults.allowPartial,
    allowProvisional: typeof value.allowProvisional === 'boolean' ? value.allowProvisional : defaults.allowProvisional,
  }
}

export async function saveAppData(receipts: Receipt[], policy: ReceiptPolicy): Promise<'indexeddb' | 'fallback' | 'failed'> {
  try {
    const db = await openDatabase()
    await writeWorkspace(db, receipts, policy)
    db.close()
    return 'indexeddb'
  } catch {
    try {
      // Keep an existing migration/backup copy intact when IndexedDB is
      // unavailable; replacing it with the current in-memory list could lose
      // records this app version cannot read.
      if (localStorage.getItem(legacyKey) !== null || localStorage.getItem(olderLegacyKey) !== null) return 'failed'
      localStorage.setItem(legacyKey, JSON.stringify({ receipts, policy }))
      return 'fallback'
    } catch {
      return 'failed'
    }
  }
}

export async function findReceiptByAccessKey(accessKey: string): Promise<Receipt | null> {
  try {
    const db = await openDatabase()
    const tx = db.transaction('receipts', 'readonly')
    const request = tx.objectStore('receipts').index('accessKey').get(accessKey)
    const receipt = await new Promise<Receipt | undefined>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as Receipt | undefined)
      request.onerror = () => reject(request.error)
    })
    db.close()
    return receipt && isReceipt(receipt) ? receipt : null
  } catch { return null }
}

export async function resetLocalData(): Promise<Receipt[]> {
  try {
    const db = await openDatabase()
    const tx = db.transaction(['receipts', 'settings'], 'readwrite')
    tx.objectStore('receipts').clear()
    tx.objectStore('settings').clear()
    await transactionDone(tx)
    db.close()
  } catch { /* The caller shows the persistence failure on the next save. */ }
  try { localStorage.removeItem(legacyKey); localStorage.removeItem(olderLegacyKey) } catch { /* Optional migration fallback. */ }
  try { localStorage.removeItem(migrationMarkerKey) } catch { /* Optional migration marker. */ }
  return initialReceipts
}

