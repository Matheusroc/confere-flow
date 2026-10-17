import { initialReceipts, isReceipt, isRecord } from './data'
import type { Receipt, ReceiptPolicy } from './types'
import { getReceiptPolicy } from './types'

const databaseName = 'confereflow-local'
const databaseVersion = 2
const legacyKey = 'confereflow-data-v2'
const olderLegacyKey = 'confereflow-receipts-v1'
const migrationMarkerKey = 'confereflow-idb-initialized'
const pendingPrefix = 'confereflow-pending-receipt:'
const pendingPolicyKey = 'confereflow-pending-policy'
let lastRevision = 0
let writeQueue: Promise<unknown> = Promise.resolve()
export const storageTabId = crypto.randomUUID()

function revision(): number {
  lastRevision = Math.max(Date.now() * 1000, lastRevision + 1)
  return lastRevision
}

function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(work, work)
  writeQueue = next.catch(() => undefined)
  return next
}

function safelyRead(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}

function removeIfSame(key: string, value: string): void {
  try { if (localStorage.getItem(key) === value) localStorage.removeItem(key) } catch { /* IndexedDB is authoritative. */ }
}

function announceSave(): void {
  try {
    const channel = new BroadcastChannel('confereflow-storage')
    channel.postMessage(storageTabId)
    channel.close()
  } catch { /* Other tabs can still refresh. */ }
}

type VersionedReceipt = Receipt & { localRevision?: number }
type PendingPolicy = { value: ReceiptPolicy; revision: number }

export function stampReceipt(receipt: Receipt): Receipt {
  return { ...receipt, localRevision: revision() }
}

export type LocalData = {
  receipts: Receipt[]
  policy: ReceiptPolicy
  storageMode: 'indexeddb' | 'failed'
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
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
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
  let db: IDBDatabase | undefined
  try {
    db = await openDatabase()
    const tx = db.transaction(['receipts', 'settings'], 'readonly')
    const receiptsPromise = getAll<Receipt>(tx.objectStore('receipts'))
    const policyRequest = tx.objectStore('settings').get('policy')
    const receipts = await receiptsPromise
    const policyValue = await new Promise<unknown>((resolve, reject) => {
      policyRequest.onsuccess = () => resolve(policyRequest.result?.value)
      policyRequest.onerror = () => reject(policyRequest.error)
    })
    const alreadyInitialized = safelyRead(migrationMarkerKey) === 'true'
    const legacy = receipts.length || alreadyInitialized ? null : readLegacy()
    const usableReceipts = receipts.length ? receipts.filter(isReceipt) : legacy?.receipts ?? (alreadyInitialized ? [] : initialReceipts)
    const incompatibleRecords = receipts.length ? receipts.length - usableReceipts.length : 0
    let policy = legacy?.policy ?? normalizePolicy(policyValue)
    if (!receipts.length && !alreadyInitialized) {
      await writeWorkspace(db, usableReceipts, policy)
      try { localStorage.setItem(migrationMarkerKey, 'true') } catch { /* IndexedDB remains the primary store. */ }
    }
    // The journal is written synchronously before each IndexedDB transaction.
    // It recovers an edit when the tab closes before the transaction commits.
    const byId = new Map(usableReceipts.map((receipt) => [receipt.id, receipt]))
    const replay: Receipt[] = []
    let replayPolicy = false
    try {
      const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      for (const key of keys) {
        if (!key?.startsWith(pendingPrefix)) continue
        try {
          const raw = localStorage.getItem(key)
          if (!raw) continue
          const pending: unknown = JSON.parse(raw)
          if (!isReceipt(pending)) continue
          const incoming = pending as VersionedReceipt
          const saved = byId.get(incoming.id) as VersionedReceipt | undefined
          if ((incoming.localRevision ?? 0) > (saved?.localRevision ?? 0)) {
            byId.set(incoming.id, incoming)
            replay.push(incoming)
          } else removeIfSame(key, raw)
        } catch { /* Keep the unreadable entry instead of deleting it. */ }
      }
      const pendingRaw = localStorage.getItem(pendingPolicyKey)
      if (pendingRaw) {
        const pending: PendingPolicy = JSON.parse(pendingRaw)
        if (isPolicy(pending.value) && pending.revision > (policyRequest.result?.revision ?? 0)) {
          policy = pending.value
          replayPolicy = true
        }
      }
    } catch { /* Invalid journal entries are retained for manual recovery. */ }
    db.close()
    db = undefined
    const recovered = await Promise.all([...replay.map(saveReceipt), ...(replayPolicy ? [savePolicy(policy)] : [])])
    let storageUsage: number | undefined
    let storageQuota: number | undefined
    try {
      const estimate = await navigator.storage?.estimate()
      storageUsage = estimate?.usage
      storageQuota = estimate?.quota
    } catch { /* Quota estimates are optional and browser-specific. */ }
    const legacyBackupAvailable = alreadyInitialized && !receipts.length
      && (safelyRead(legacyKey) !== null || safelyRead(olderLegacyKey) !== null)
    return { receipts: [...byId.values()], policy, storageMode: recovered.includes('failed') ? 'failed' : 'indexeddb', storageUsage, storageQuota, incompatibleRecords, legacyBackupAvailable }
  } catch {
    // A failed read is not an empty database. Never display or save seed data.
    return { receipts: [], policy: getReceiptPolicy(), storageMode: 'failed' }
  } finally {
    db?.close()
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

export function saveReceipt(receipt: Receipt, expectedRevision?: number): Promise<'indexeddb' | 'failed' | 'conflict'> {
  const next: VersionedReceipt = receipt.localRevision ? receipt : stampReceipt(receipt)
  const key = pendingPrefix + receipt.id
  const serialized = JSON.stringify(next)
  try { localStorage.setItem(key, serialized) } catch { /* IndexedDB may still work. */ }
  return enqueue(async () => {
    let db: IDBDatabase | undefined
    try {
      db = await openDatabase()
      const tx = db.transaction('receipts', 'readwrite')
      const store = tx.objectStore('receipts')
      const existing = await new Promise<VersionedReceipt | undefined>((resolve, reject) => {
        const request = store.get(receipt.id)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      if (expectedRevision !== undefined && (existing?.localRevision ?? 0) !== expectedRevision) {
        // A different tab changed this receipt. Preserve our edit as a backup,
        // but never silently replace the more recent committed record.
        try {
          localStorage.setItem(`confereflow-conflict-receipt:${receipt.id}:${next.localRevision}`, serialized)
          removeIfSame(key, serialized)
        } catch { /* The original journal remains available if backup fails. */ }
        return 'conflict'
      }
      if ((existing?.localRevision ?? 0) <= next.localRevision!) store.put(next)
      await transactionDone(tx)
      removeIfSame(key, serialized)
      announceSave()
      return 'indexeddb'
    } catch { return 'failed' }
    finally { db?.close() }
  })
}

export function savePolicy(policy: ReceiptPolicy): Promise<'indexeddb' | 'failed'> {
  const pending: PendingPolicy = { value: policy, revision: revision() }
  const serialized = JSON.stringify(pending)
  try { localStorage.setItem(pendingPolicyKey, serialized) } catch { /* IndexedDB may still work. */ }
  return enqueue(async () => {
    let db: IDBDatabase | undefined
    try {
      db = await openDatabase()
      const tx = db.transaction('settings', 'readwrite')
      const store = tx.objectStore('settings')
      const existing = await new Promise<{ revision?: number } | undefined>((resolve, reject) => {
        const request = store.get('policy')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      if ((existing?.revision ?? 0) <= pending.revision) store.put({ id: 'policy', ...pending })
      await transactionDone(tx)
      removeIfSame(pendingPolicyKey, serialized)
      announceSave()
      return 'indexeddb'
    } catch { return 'failed' }
    finally { db?.close() }
  })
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
  return enqueue(async () => {
    const db = await openDatabase()
    try {
      const tx = db.transaction(['receipts', 'settings'], 'readwrite')
      tx.objectStore('receipts').clear()
      tx.objectStore('settings').clear()
      for (const receipt of initialReceipts) tx.objectStore('receipts').put(receipt)
      tx.objectStore('settings').put({ id: 'policy', value: getReceiptPolicy() })
      await transactionDone(tx)
      try {
        for (let index = localStorage.length - 1; index >= 0; index--) {
          const key = localStorage.key(index)
          if (key?.startsWith(pendingPrefix)) localStorage.removeItem(key)
        }
        localStorage.removeItem(pendingPolicyKey)
        localStorage.removeItem(legacyKey)
        localStorage.removeItem(olderLegacyKey)
        localStorage.setItem(migrationMarkerKey, 'true')
      } catch { /* IndexedDB reset succeeded; old backups are optional. */ }
      announceSave()
      return initialReceipts
    } finally { db.close() }
  })
}

export async function requestPersistentStorage(): Promise<boolean | undefined> {
  try {
    if (!navigator.storage?.persist) return undefined
    return await navigator.storage.persist()
  } catch { return undefined }
}


