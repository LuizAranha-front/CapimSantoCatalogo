import { useCallback, useMemo, useState } from 'react'
import { CATEGORY_DEFS } from '../data/categories'
import { validateCatalogData } from '../domain/productValidation'
import {
  getProducts,
  saveProducts,
} from '../repositories/localProductRepository'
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
  const [{ products, error }, setCatalogState] = useState(initializeCatalog)

  const getProductById = useCallback(
    (productId) => products.find((product) => product.id === productId),
    [products],
  )

  const getProductBySlug = useCallback(
    (slug) => products.find((product) => product.slug === slug),
    [products],
  )

  const createProduct = useCallback(
    (input) => {
      const numericIds = products
        .map((product) => product.id)
        .filter(Number.isSafeInteger)
      const id = numericIds.length > 0 ? Math.max(...numericIds) + 1 : 1

      const newProduct = {
        id,
        sku: input.sku,
        slug: input.slug,
        name: input.name,
        categoryId: input.categoryId,
        status: 'draft',
        isAvailable: input.isAvailable,
        isFeatured: input.isFeatured,
        saleType: 'bulk',
        pricePolicy: {
          mode: 'per_kg',
          priceCents: input.priceCents,
          currency: 'BRL',
        },
        bulkConfig: null,
        unitConfig: null,
        imagePrimary: input.imagePrimary,
        shortDescription: input.shortDescription,
        description: input.description,
        usageSuggestion: input.usageSuggestion,
        properties: input.properties,
        cautions: input.cautions,
        sortOrder: input.sortOrder,
        ...(input.ingredients.length > 0
          ? { ingredients: input.ingredients }
          : {}),
        ...(input.glutenStatement
          ? { glutenStatement: input.glutenStatement }
          : {}),
      }
      const candidateProducts = [...products, newProduct]
      const validation = validateCatalogData({
        products: candidateProducts,
        categories: CATEGORY_DEFS,
      })

      if (!validation.isValid) {
        return {
          ok: false,
          type: 'validation',
          errors: validation.errors,
        }
      }

      try {
        const persistedProducts = saveProducts(candidateProducts)
        setCatalogState({ products: persistedProducts, error: null })

        return { ok: true, product: newProduct }
      } catch {
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar o produto. Tente novamente.',
        }
      }
    },
    [products],
  )

  const value = useMemo(
    () => ({ products, getProductById, getProductBySlug, createProduct }),
    [products, getProductById, getProductBySlug, createProduct],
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
