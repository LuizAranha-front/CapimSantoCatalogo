export const BACKUP_VERSION = 1

function cloneJsonValue(value) {
  return JSON.parse(JSON.stringify(value))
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
