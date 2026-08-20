import { validateInventoryRecords } from '../domain/inventory.js'
import { validateCatalogData } from '../domain/productValidation.js'

export const BACKUP_VERSION = 1
export const MAX_BACKUP_FILE_SIZE_BYTES = 5 * 1024 * 1024

export class AdministrativeBackupError extends Error {
  constructor(code) {
    super(code)
    this.name = 'AdministrativeBackupError'
    this.code = code
  }
}

function cloneJsonValue(value) {
  return JSON.parse(JSON.stringify(value))
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isValidExportedAt(value) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      value,
    ) &&
    !Number.isNaN(Date.parse(value))
  )
}

function validateBackupStructure(backup) {
  if (!isObject(backup)) {
    throw new AdministrativeBackupError('INVALID_BACKUP')
  }

  if (backup.backupVersion !== BACKUP_VERSION) {
    const code = Number.isInteger(backup.backupVersion)
      ? 'UNSUPPORTED_BACKUP_VERSION'
      : 'INVALID_BACKUP'

    throw new AdministrativeBackupError(code)
  }

  if (
    !isObject(backup.catalog) ||
    !Array.isArray(backup.catalog.products) ||
    !Array.isArray(backup.catalog.categories) ||
    !isObject(backup.inventory) ||
    !Array.isArray(backup.inventory.records)
  ) {
    throw new AdministrativeBackupError('INVALID_BACKUP')
  }
}

function validateCompleteInventory(records, products) {
  if (records.length !== products.length) {
    throw new AdministrativeBackupError('INVALID_BACKUP')
  }

  const recordProductIds = new Set(records.map((record) => record.productId))

  if (!products.every((product) => recordProductIds.has(product.id))) {
    throw new AdministrativeBackupError('INVALID_BACKUP')
  }
}

export function createBackupData({
  products,
  categories,
  inventoryRecords,
  exportedAt = new Date().toISOString(),
}) {
  return cloneJsonValue({
    backupVersion: BACKUP_VERSION,
    exportedAt,
    catalog: {
      products,
      categories,
    },
    inventory: {
      records: inventoryRecords,
    },
  })
}

export function serializeBackup(backup) {
  return JSON.stringify(backup, null, 2)
}

export function parseAndValidateBackup(serializedBackup) {
  let backup

  try {
    backup = JSON.parse(serializedBackup)
  } catch {
    throw new AdministrativeBackupError('INVALID_BACKUP')
  }

  validateBackupStructure(backup)

  const catalogValidation = validateCatalogData({
    products: backup.catalog.products,
    categories: backup.catalog.categories,
  })

  if (!catalogValidation.isValid) {
    throw new AdministrativeBackupError('INVALID_BACKUP')
  }

  const inventoryValidation = validateInventoryRecords(
    backup.inventory.records,
    backup.catalog.products,
  )

  if (!inventoryValidation.isValid) {
    throw new AdministrativeBackupError('INVALID_BACKUP')
  }

  validateCompleteInventory(
    backup.inventory.records,
    backup.catalog.products,
  )

  return cloneJsonValue(backup)
}

export function createBackupSummary(backup) {
  return {
    productCount: backup.catalog.products.length,
    categoryCount: backup.catalog.categories.length,
    trackedInventoryCount: backup.inventory.records.filter(
      (record) => record.trackingMode === 'tracked',
    ).length,
    untrackedInventoryCount: backup.inventory.records.filter(
      (record) => record.trackingMode === 'untracked',
    ).length,
    exportedAt: backup.exportedAt,
    exportedAtValid: isValidExportedAt(backup.exportedAt),
  }
}

export async function restoreAdministrativeBackup({
  backup,
  currentCatalog,
  currentInventoryRecords,
  persistCatalogSnapshot,
  persistInventorySnapshot,
  applyPersistedCatalogSnapshot,
  applyPersistedInventorySnapshot,
}) {
  let importedCatalog
  let importedInventoryRecords
  let previousCatalog
  let previousInventoryRecords

  try {
    importedCatalog = cloneJsonValue(backup.catalog)
    importedInventoryRecords = cloneJsonValue(backup.inventory.records)
    previousCatalog = cloneJsonValue(currentCatalog)
    previousInventoryRecords = cloneJsonValue(currentInventoryRecords)
  } catch {
    return { ok: false, type: 'persistence' }
  }

  let persistedCatalog

  try {
    persistedCatalog = await persistCatalogSnapshot(importedCatalog)
  } catch {
    return { ok: false, type: 'persistence' }
  }

  let persistedInventoryRecords

  try {
    persistedInventoryRecords = await persistInventorySnapshot(
      importedInventoryRecords,
      importedCatalog.products,
    )
  } catch {
    let rollbackFailed = false

    try {
      await persistCatalogSnapshot(previousCatalog)
    } catch {
      rollbackFailed = true
    }

    try {
      await persistInventorySnapshot(
        previousInventoryRecords,
        previousCatalog.products,
      )
    } catch {
      rollbackFailed = true
    }

    return {
      ok: false,
      type: rollbackFailed ? 'rollback' : 'persistence',
    }
  }

  applyPersistedCatalogSnapshot(persistedCatalog)
  applyPersistedInventorySnapshot(persistedInventoryRecords)

  return {
    ok: true,
    catalog: persistedCatalog,
    inventoryRecords: persistedInventoryRecords,
  }
}

export function createBackupFilename(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RangeError('A data do nome do backup é inválida.')
  }

  const pad = (value) => String(value).padStart(2, '0')
  const year = date.getFullYear()
  const month = pad(date.getMonth() + 1)
  const day = pad(date.getDate())
  const hours = pad(date.getHours())
  const minutes = pad(date.getMinutes())

  return `capim-santo-backup-${year}-${month}-${day}-${hours}${minutes}.json`
}
