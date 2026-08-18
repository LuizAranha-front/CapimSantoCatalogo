import {
  loadCatalog,
  resetCatalog as resetCatalogStorage,
  saveCatalog as saveCatalogStorage,
} from '../storage/catalogStorage.js'

export function getCatalog() {
  return loadCatalog()
}

export function saveCatalog(catalog) {
  return saveCatalogStorage(catalog)
}

export function resetCatalog() {
  return resetCatalogStorage()
}
