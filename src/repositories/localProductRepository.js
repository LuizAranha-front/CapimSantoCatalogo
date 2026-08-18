import {
  loadCatalog,
  resetCatalog,
  saveCatalog,
} from '../storage/catalogStorage.js'

export function getProducts() {
  return loadCatalog()
}

export function saveProducts(products) {
  return saveCatalog(products)
}

export function resetProducts() {
  return resetCatalog()
}
