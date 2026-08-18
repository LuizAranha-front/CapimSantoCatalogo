export const INVENTORY_TRACKING_MODES = Object.freeze(['tracked', 'untracked'])
export const INVENTORY_STOCK_UNITS = Object.freeze(['gram', 'unit'])

export function getStockUnitForProduct(product) {
  if (!product || typeof product !== 'object') {
    throw new TypeError('product must be an object')
  }

  if (product.saleType === 'bulk') {
    return 'gram'
  }

  if (product.saleType === 'unit') {
    return 'unit'
  }

  throw new RangeError('product.saleType must be bulk or unit')
}

export function createUntrackedInventoryRecord(product) {
  return {
    productId: product.id,
    trackingMode: 'untracked',
    stockUnit: getStockUnitForProduct(product),
  }
}

export function validateInventoryRecord(record, product) {
  const errors = []

  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return [{ code: 'INVALID_INVENTORY_RECORD', message: 'Inventory record must be an object.' }]
  }

  if (!product) {
    errors.push({
      code: 'UNKNOWN_INVENTORY_PRODUCT',
      productId: record.productId,
      message: `Product not found for inventory record: ${String(record.productId)}`,
    })
    return errors
  }

  if (!INVENTORY_TRACKING_MODES.includes(record.trackingMode)) {
    errors.push({
      code: 'INVALID_INVENTORY_TRACKING_MODE',
      productId: record.productId,
      message: `Invalid inventory tracking mode: ${String(record.trackingMode)}`,
    })
  }

  if (!INVENTORY_STOCK_UNITS.includes(record.stockUnit)) {
    errors.push({
      code: 'INVALID_INVENTORY_STOCK_UNIT',
      productId: record.productId,
      message: `Invalid inventory stock unit: ${String(record.stockUnit)}`,
    })
  } else {
    let expectedStockUnit

    try {
      expectedStockUnit = getStockUnitForProduct(product)
    } catch (error) {
      errors.push({
        code: 'INVALID_PRODUCT_SALE_TYPE',
        productId: record.productId,
        message: error.message,
      })
    }

    if (expectedStockUnit && record.stockUnit !== expectedStockUnit) {
      errors.push({
        code: 'INCOMPATIBLE_INVENTORY_STOCK_UNIT',
        productId: record.productId,
        message: `Product ${String(record.productId)} requires stock unit ${expectedStockUnit}.`,
      })
    }
  }

  const hasQuantity = Object.hasOwn(record, 'availableQuantity')

  if (record.trackingMode === 'tracked') {
    if (
      !hasQuantity ||
      !Number.isSafeInteger(record.availableQuantity) ||
      record.availableQuantity < 0
    ) {
      errors.push({
        code: 'INVALID_INVENTORY_QUANTITY',
        productId: record.productId,
        message: 'Tracked inventory requires a non-negative safe integer quantity.',
      })
    }
  }

  if (record.trackingMode === 'untracked' && hasQuantity) {
    errors.push({
      code: 'UNTRACKED_INVENTORY_HAS_QUANTITY',
      productId: record.productId,
      message: 'Untracked inventory must omit availableQuantity.',
    })
  }

  return errors
}

export function validateInventoryRecords(records, products) {
  const errors = []

  if (!Array.isArray(records)) {
    return {
      isValid: false,
      errors: [{ code: 'INVALID_INVENTORY_RECORDS', message: 'Inventory records must be an array.' }],
    }
  }

  if (!Array.isArray(products)) {
    return {
      isValid: false,
      errors: [{ code: 'INVALID_INVENTORY_PRODUCTS', message: 'Products must be an array.' }],
    }
  }

  const productsById = new Map(products.map((product) => [product.id, product]))
  const seenProductIds = new Set()

  records.forEach((record) => {
    if (record && typeof record === 'object' && seenProductIds.has(record.productId)) {
      errors.push({
        code: 'DUPLICATE_INVENTORY_PRODUCT_ID',
        productId: record.productId,
        message: `Duplicate inventory record: ${String(record.productId)}`,
      })
      return
    }

    if (record && typeof record === 'object') {
      seenProductIds.add(record.productId)
    }

    errors.push(...validateInventoryRecord(record, productsById.get(record?.productId)))
  })

  return { isValid: errors.length === 0, errors }
}

function recordsAreEqual(left, right) {
  return (
    left.productId === right.productId &&
    left.trackingMode === right.trackingMode &&
    left.stockUnit === right.stockUnit &&
    left.availableQuantity === right.availableQuantity &&
    Object.hasOwn(left, 'availableQuantity') ===
      Object.hasOwn(right, 'availableQuantity')
  )
}

export function reconcileInventoryRecords(records, products) {
  if (!Array.isArray(records) || !Array.isArray(products)) {
    return {
      records: [],
      changed: false,
      errors: [{ code: 'INVALID_INVENTORY_RECONCILIATION_INPUT' }],
    }
  }

  const recordsByProductId = new Map()
  const duplicateIds = new Set()
  const malformedRecords = []

  records.forEach((record) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      malformedRecords.push({ code: 'INVALID_INVENTORY_RECORD' })
      return
    }

    if (recordsByProductId.has(record.productId)) {
      duplicateIds.add(record.productId)
    } else {
      recordsByProductId.set(record.productId, record)
    }
  })

  if (malformedRecords.length > 0) {
    return { records: [], changed: false, errors: malformedRecords }
  }

  if (duplicateIds.size > 0) {
    return {
      records: [],
      changed: false,
      errors: [...duplicateIds].map((productId) => ({
        code: 'DUPLICATE_INVENTORY_PRODUCT_ID',
        productId,
      })),
    }
  }

  const errors = []
  const reconciledRecords = products.map((product) => {
    const existingRecord = recordsByProductId.get(product.id)

    if (!existingRecord) {
      return createUntrackedInventoryRecord(product)
    }

    errors.push(...validateInventoryRecord(existingRecord, product))
    return { ...existingRecord }
  })

  if (errors.length > 0) {
    return { records: [], changed: false, errors }
  }

  const changed =
    reconciledRecords.length !== records.length ||
    reconciledRecords.some((record, index) => !recordsAreEqual(record, records[index]))

  return { records: reconciledRecords, changed, errors: [] }
}
