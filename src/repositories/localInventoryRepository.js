import {
  loadInventory,
  resetInventory as resetInventoryStorage,
  saveInventory as saveInventoryStorage,
} from '../storage/inventoryStorage.js'

export function getInventory(products) {
  return loadInventory(products)
}

export function saveInventory(records, products) {
  return saveInventoryStorage(records, products)
}

export function resetInventory(products) {
  return resetInventoryStorage(products)
}
