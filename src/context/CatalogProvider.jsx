import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createCategoryCandidate } from '../domain/category'
import {
  PRODUCT_LIFECYCLE_ACTIONS,
  transitionProductLifecycle,
} from '../domain/productLifecycle'
import { getProductPublicationProblems } from '../domain/productPublication'
import { getPriceModeForSaleType } from '../domain/productSaleType'
import { formatProductSku, getNextProductId } from '../domain/productSku'
import { validateCatalogData } from '../domain/productValidation'
import { CatalogContext } from './CatalogContext'

export function CatalogProvider({ children, repository }) {
  const [{ products, categories, error, isLoading, isReady }, setCatalogState] =
    useState({
      products: [],
      categories: [],
      error: null,
      isLoading: true,
      isReady: false,
    })
  const requestIdRef = useRef(0)
  const mountedRef = useRef(false)

  const reloadCatalog = useCallback(async () => {
    const requestId = ++requestIdRef.current

    setCatalogState((currentState) => ({
      ...currentState,
      error: null,
      isLoading: true,
    }))

    try {
      const loadedCatalog = await repository.getCatalog()

      if (!mountedRef.current || requestId !== requestIdRef.current) return

      setCatalogState({
        ...loadedCatalog,
        error: null,
        isLoading: false,
        isReady: true,
      })
    } catch (loadError) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return

      setCatalogState((currentState) => ({
        ...currentState,
        error: loadError,
        isLoading: false,
      }))
    }
  }, [repository])

  useEffect(() => {
    mountedRef.current = true
    reloadCatalog()

    return () => {
      mountedRef.current = false
      requestIdRef.current += 1
    }
  }, [reloadCatalog])

  const canMutateCatalog = isReady && !isLoading && !error

  const getProductById = useCallback(
    (productId) => products.find((product) => product.id === productId),
    [products],
  )

  const getProductBySlug = useCallback(
    (slug) => products.find((product) => product.slug === slug),
    [products],
  )

  const getCategoryById = useCallback(
    (categoryId) =>
      categories.find((category) => category.id === categoryId),
    [categories],
  )

  const getCategoryNameById = useCallback(
    (categoryId) => getCategoryById(categoryId)?.name ?? '',
    [getCategoryById],
  )

  const persistCatalogSnapshot = useCallback((catalog) => {
    if (!canMutateCatalog) {
      throw new Error('Catalog is not ready for persistence.')
    }

    return repository.saveCatalog(catalog)
  }, [canMutateCatalog, repository])

  const applyPersistedCatalogSnapshot = useCallback((catalog) => {
    setCatalogState((currentState) => ({
      ...currentState,
      ...catalog,
      error: null,
    }))
  }, [])

  const createCategory = useCallback(
    (name) => {
      if (!canMutateCatalog) {
        return { ok: false, type: 'not_ready', message: 'Catálogo indisponível.' }
      }

      const candidate = createCategoryCandidate(name, categories)

      if (!candidate.ok) {
        return candidate
      }

      const candidateCategories = [...categories, candidate.category]
      const validation = validateCatalogData({
        products,
        categories: candidateCategories,
      })

      if (!validation.isValid) {
        return {
          ok: false,
          type: 'validation',
          message: 'Não foi possível validar a nova categoria.',
        }
      }

      try {
        const persistedCatalog = repository.saveCatalog({
          products,
          categories: candidateCategories,
        })
        setCatalogState((currentState) => ({
          ...currentState,
          ...persistedCatalog,
          error: null,
        }))

        return { ok: true, category: candidate.category }
      } catch {
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar a categoria. Tente novamente.',
        }
      }
    },
    [canMutateCatalog, categories, products, repository],
  )

  const createProduct = useCallback(
    (input) => {
      if (!canMutateCatalog) {
        return { ok: false, type: 'not_ready', message: 'Catálogo indisponível.' }
      }

      if (Object.hasOwn(input, 'sku')) {
        return {
          ok: false,
          type: 'validation',
          errors: [
            {
              code: 'MANUAL_PRODUCT_SKU_NOT_ALLOWED',
              path: 'input.sku',
              message: 'O SKU de novos produtos deve ser gerado pelo sistema.',
            },
          ],
        }
      }

      let priceMode

      try {
        priceMode = getPriceModeForSaleType(input.saleType)
      } catch {
        return {
          ok: false,
          type: 'validation',
          errors: [
            {
              code: 'INVALID_PRODUCT_SALE_TYPE',
              path: 'input.saleType',
              message: `Tipo de venda inválido: ${String(input.saleType)}`,
            },
          ],
        }
      }

      let id
      let sku

      try {
        id = getNextProductId(products)
        sku = formatProductSku(id)
      } catch (error) {
        return {
          ok: false,
          type: 'validation',
          errors: [
            {
              code: 'INVALID_GENERATED_PRODUCT_ID',
              path: 'products',
              message: error.message,
            },
          ],
        }
      }

      const normalizedSku = sku.trim().toLocaleLowerCase('pt-BR')
      const hasSkuCollision = products.some(
        (product) =>
          typeof product.sku === 'string' &&
          product.sku.trim().toLocaleLowerCase('pt-BR') === normalizedSku,
      )

      if (hasSkuCollision) {
        return {
          ok: false,
          type: 'validation',
          errors: [
            {
              code: 'DUPLICATE_PRODUCT_SKU',
              path: 'products',
              message: 'Não foi possível gerar um SKU único para o produto.',
            },
          ],
        }
      }

      const newProduct = {
        id,
        sku,
        slug: input.slug,
        name: input.name,
        categoryId: input.categoryId,
        status: 'draft',
        isAvailable: input.isAvailable,
        isFeatured: input.isFeatured,
        saleType: input.saleType,
        pricePolicy: {
          mode: priceMode,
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
        categories,
      })

      if (!validation.isValid) {
        return {
          ok: false,
          type: 'validation',
          errors: validation.errors,
        }
      }

      try {
        const persistedCatalog = repository.saveCatalog({
          products: candidateProducts,
          categories,
        })
        setCatalogState((currentState) => ({
          ...currentState,
          ...persistedCatalog,
          error: null,
        }))

        return { ok: true, product: newProduct }
      } catch {
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar o produto. Tente novamente.',
        }
      }
    },
    [canMutateCatalog, categories, products, repository],
  )

  const updateProduct = useCallback(
    (productId, changes) => {
      if (!canMutateCatalog) {
        return { ok: false, type: 'not_ready', message: 'Catálogo indisponível.' }
      }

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

      if (
        Object.hasOwn(changes, 'sku') &&
        changes.sku !== existingProduct.sku
      ) {
        return {
          ok: false,
          type: 'validation',
          errors: [
            {
              code: 'PRODUCT_SKU_CHANGE_NOT_ALLOWED',
              path: 'changes.sku',
              message: 'O SKU do produto não pode ser alterado.',
            },
          ],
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
        categories,
      })

      if (!validation.isValid) {
        return {
          ok: false,
          type: 'validation',
          errors: validation.errors,
        }
      }

      try {
        const persistedCatalog = repository.saveCatalog({
          products: candidateProducts,
          categories,
        })
        setCatalogState((currentState) => ({
          ...currentState,
          ...persistedCatalog,
          error: null,
        }))

        return { ok: true, product: updatedProduct }
      } catch {
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar as alterações. Tente novamente.',
        }
      }
    },
    [canMutateCatalog, categories, products, repository],
  )

  const changeProductLifecycle = useCallback(
    (productId, action) => {
      if (!canMutateCatalog) {
        return { ok: false, type: 'not_ready', message: 'Catálogo indisponível.' }
      }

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

      const transition = transitionProductLifecycle(existingProduct, action)

      if (!transition.ok) {
        return {
          ok: false,
          type: 'transition',
          message: transition.message,
        }
      }

      if (action === PRODUCT_LIFECYCLE_ACTIONS.PUBLISH) {
        const publicationProblems = getProductPublicationProblems(existingProduct)

        if (publicationProblems.length > 0) {
          return {
            ok: false,
            type: 'publication',
            problems: publicationProblems,
            message: publicationProblems[0].message,
          }
        }
      }

      const candidateProducts = products.map((product) =>
        product.id === productId ? transition.product : product,
      )
      const validation = validateCatalogData({
        products: candidateProducts,
        categories,
      })

      if (!validation.isValid) {
        return {
          ok: false,
          type: 'validation',
          errors: validation.errors,
          message: 'Não foi possível validar a alteração de status.',
        }
      }

      try {
        const persistedCatalog = repository.saveCatalog({
          products: candidateProducts,
          categories,
        })
        setCatalogState((currentState) => ({
          ...currentState,
          ...persistedCatalog,
          error: null,
        }))

        return { ok: true, product: transition.product }
      } catch {
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível alterar o status do produto.',
        }
      }
    },
    [canMutateCatalog, categories, products, repository],
  )

  const publishProduct = useCallback(
    (productId) =>
      changeProductLifecycle(productId, PRODUCT_LIFECYCLE_ACTIONS.PUBLISH),
    [changeProductLifecycle],
  )

  const deactivateProduct = useCallback(
    (productId) =>
      changeProductLifecycle(productId, PRODUCT_LIFECYCLE_ACTIONS.DEACTIVATE),
    [changeProductLifecycle],
  )

  const reactivateProduct = useCallback(
    (productId) =>
      changeProductLifecycle(productId, PRODUCT_LIFECYCLE_ACTIONS.REACTIVATE),
    [changeProductLifecycle],
  )

  const archiveProduct = useCallback(
    (productId) =>
      changeProductLifecycle(productId, PRODUCT_LIFECYCLE_ACTIONS.ARCHIVE),
    [changeProductLifecycle],
  )

  const restoreDefaultCatalog = useCallback(() => {
    if (!canMutateCatalog) {
      return { ok: false, type: 'not_ready', message: 'Catálogo indisponível.' }
    }

    try {
      const restoredCatalog = repository.resetCatalog()
      setCatalogState((currentState) => ({
        ...currentState,
        ...restoredCatalog,
        error: null,
      }))

      return { ok: true, ...restoredCatalog }
    } catch {
      return {
        ok: false,
        type: 'persistence',
        message: 'Não foi possível restaurar o catálogo padrão.',
      }
    }
  }, [canMutateCatalog, repository])

  const value = useMemo(
    () => ({
      products,
      categories,
      error,
      isLoading,
      isReady,
      canMutateCatalog,
      reloadCatalog,
      getProductById,
      getProductBySlug,
      getCategoryById,
      getCategoryNameById,
      persistCatalogSnapshot,
      applyPersistedCatalogSnapshot,
      createCategory,
      createProduct,
      updateProduct,
      publishProduct,
      deactivateProduct,
      reactivateProduct,
      archiveProduct,
      restoreDefaultCatalog,
    }),
    [
      products,
      categories,
      error,
      isLoading,
      isReady,
      canMutateCatalog,
      reloadCatalog,
      getProductById,
      getProductBySlug,
      getCategoryById,
      getCategoryNameById,
      persistCatalogSnapshot,
      applyPersistedCatalogSnapshot,
      createCategory,
      createProduct,
      updateProduct,
      publishProduct,
      deactivateProduct,
      reactivateProduct,
      archiveProduct,
      restoreDefaultCatalog,
    ],
  )

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  )
}
