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

  const updateProduct = useCallback(
    (productId, changes) => {
      const existingProduct = products.find(
        (product) => product.id === productId,
      )

      if (!existingProduct) {
        return {
          ok: false,
          type: 'not_found',
          message: 'Produto não encontrado.',
        }
      }

      const updatedProduct = {
        ...existingProduct,
        name: changes.name,
        slug:
          existingProduct.status === 'draft'
            ? changes.slug
            : existingProduct.slug,
        categoryId: changes.categoryId,
        isAvailable: changes.isAvailable,
        isFeatured: changes.isFeatured,
        pricePolicy: {
          ...existingProduct.pricePolicy,
          priceCents: changes.priceCents,
        },
        imagePrimary: changes.imagePrimary,
        shortDescription: changes.shortDescription,
        description: changes.description,
        usageSuggestion: changes.usageSuggestion,
        properties: changes.properties,
        cautions: changes.cautions,
        sortOrder: changes.sortOrder,
      }

      if (changes.ingredients.length > 0) {
        updatedProduct.ingredients = changes.ingredients
      } else {
        delete updatedProduct.ingredients
      }

      if (changes.glutenStatement) {
        updatedProduct.glutenStatement = changes.glutenStatement
      } else {
        delete updatedProduct.glutenStatement
      }

      const candidateProducts = products.map((product) =>
        product.id === productId ? updatedProduct : product,
      )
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

        return { ok: true, product: updatedProduct }
      } catch {
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar as alterações. Tente novamente.',
        }
      }
    },
    [products],
  )

  const value = useMemo(
    () => ({
      products,
      getProductById,
      getProductBySlug,
      createProduct,
      updateProduct,
    }),
    [
      products,
      getProductById,
      getProductBySlug,
      createProduct,
      updateProduct,
    ],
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
