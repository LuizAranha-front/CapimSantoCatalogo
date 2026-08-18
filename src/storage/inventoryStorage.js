import {
  createUntrackedInventoryRecord,
  reconcileInventoryRecords,
  validateInventoryRecords,
} from '../domain/inventory.js'

export const INVENTORY_STORAGE_KEY = 'capimSantoInventory'
export const INVENTORY_SCHEMA_VERSION = 1

export class InventoryStorageError extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.name = 'InventoryStorageError'
    this.code = code
    this.details = details
  }
}

function cloneRecords(records) {
  return JSON.parse(JSON.stringify(records))
}

function getStorage() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null
  }

  return window.localStorage
}

function createEnvelope(records) {
  return {
    schemaVersion: INVENTORY_SCHEMA_VERSION,
    records: cloneRecords(records),
  }
}

function persistEnvelope(storage, envelope) {
  try {
    storage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(envelope))
  } catch (error) {
    throw new InventoryStorageError(
      'INVENTORY_WRITE_FAILED',
      'Não foi possível salvar o estoque local.',
      [error],
    )
  }
}

function createDefaultRecords(products) {
  return products.map(createUntrackedInventoryRecord)
}

export function loadInventory(products) {
  const storage = getStorage()

  if (!storage) {
    return createDefaultRecords(products)
  }

  const storedValue = storage.getItem(INVENTORY_STORAGE_KEY)

  if (storedValue === null) {
    const records = createDefaultRecords(products)
    persistEnvelope(storage, createEnvelope(records))
    return cloneRecords(records)
  }

  let envelope

  try {
    envelope = JSON.parse(storedValue)
  } catch (error) {
    throw new InventoryStorageError(
      'INVALID_INVENTORY_JSON',
      'O estoque local não contém JSON válido.',
      [error],
    )
  }

  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new InventoryStorageError(
      'INVALID_INVENTORY_ENVELOPE',
      'O formato do estoque local é inválido.',
    )
  }

  if (envelope.schemaVersion !== INVENTORY_SCHEMA_VERSION) {
    throw new InventoryStorageError(
      'UNSUPPORTED_INVENTORY_SCHEMA',
      `A versão ${String(envelope.schemaVersion)} do estoque local não é suportada.`,
    )
  }

  if (!Array.isArray(envelope.records)) {
    throw new InventoryStorageError(
      'INVALID_INVENTORY_RECORDS',
      'A lista de registros de estoque é inválida.',
    )
  }

  const reconciliation = reconcileInventoryRecords(envelope.records, products)

  if (reconciliation.errors.length > 0) {
    throw new InventoryStorageError(
      'INVALID_INVENTORY',
      'O estoque armazenado possui dados inválidos.',
      reconciliation.errors,
    )
  }

  if (reconciliation.changed) {
    persistEnvelope(storage, createEnvelope(reconciliation.records))
  }

  return cloneRecords(reconciliation.records)
}

export function saveInventory(records, products) {
  const validation = validateInventoryRecords(records, products)

  if (!validation.isValid) {
    throw new InventoryStorageError(
      'INVALID_INVENTORY',
      'O estoque informado possui dados inválidos.',
      validation.errors,
    )
  }

  const storedRecords = cloneRecords(records)
  const storage = getStorage()

  if (storage) {
    persistEnvelope(storage, createEnvelope(storedRecords))
  }

  return cloneRecords(storedRecords)
}

export function resetInventory(products) {
  return saveInventory(createDefaultRecords(products), products)
}
