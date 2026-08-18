import { useCallback, useMemo, useState } from 'react'
import { getProducts } from '../repositories/localProductRepository'
import { CatalogContext } from './CatalogContext'

function initializeCatalog() {
  try {
    return {
      products: getProducts(),
      error: null,
    }
  } catch (error) {
    return {
      products: [],
      error,
    }
  }
}

export function CatalogProvider({ children }) {
  const [{ products, error }] = useState(initializeCatalog)

  const getProductById = useCallback(
    (productId) => products.find((product) => product.id === productId),
    [products],
  )

  const getProductBySlug = useCallback(
    (slug) => products.find((product) => product.slug === slug),
    [products],
  )

  const value = useMemo(
    () => ({ products, getProductById, getProductBySlug }),
    [products, getProductById, getProductBySlug],
  )

  if (error) {
    return (
      <main className="catalog-page">
        <section className="empty-state" role="alert">
          <h1>Não foi possível carregar o catálogo</h1>
          <p>
            Os dados locais foram preservados. Limpe ou restaure o catálogo
            local antes de tentar novamente.
          </p>
        </section>
      </main>
    )
  }

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  )
}
