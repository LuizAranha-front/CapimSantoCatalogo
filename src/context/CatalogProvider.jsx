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
  const [{ isMutating, mutationOperation, mutationError }, setMutationState] =
    useState({
      isMutating: false,
      mutationOperation: null,
      mutationError: null,
    })
  const requestIdRef = useRef(0)
  const mountedRef = useRef(false)
  const mutationLockRef = useRef(false)
  const readLockRef = useRef(false)

  const reloadCatalog = useCallback(async () => {
    if (mutationLockRef.current) return false

    const requestId = ++requestIdRef.current
    readLockRef.current = true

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
      readLockRef.current = false
      return true
    } catch (loadError) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return

      setCatalogState((currentState) => ({
        ...currentState,
        error: loadError,
        isLoading: false,
      }))
      readLockRef.current = false
      return false
    }
  }, [repository])

  useEffect(() => {
    mountedRef.current = true
    reloadCatalog()

    return () => {
      mountedRef.current = false
      readLockRef.current = false
      requestIdRef.current += 1
    }
  }, [reloadCatalog])

  const canMutateCatalog = isReady && !isLoading && !error && !isMutating

  const beginCatalogMutation = useCallback(
    (operation) => {
      if (
        mutationLockRef.current ||
        readLockRef.current ||
        !isReady ||
        isLoading ||
        error
      ) {
        return false
      }

      mutationLockRef.current = true
      setMutationState({
        isMutating: true,
        mutationOperation: operation,
        mutationError: null,
      })
      return true
    },
    [error, isLoading, isReady],
  )

  const finishCatalogMutation = useCallback((operationError = null) => {
    mutationLockRef.current = false

    if (mountedRef.current) {
      setMutationState({
        isMutating: false,
        mutationOperation: null,
        mutationError: operationError,
      })
    }
  }, [])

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

  const persistCatalogSnapshot = useCallback(async (catalog) => {
    if (!beginCatalogMutation('persist_snapshot')) {
      throw new Error('Catalog is not ready for persistence.')
    }

    try {
      const persistedCatalog = await repository.saveCatalog(catalog)
      finishCatalogMutation()
      return persistedCatalog
    } catch (persistenceError) {
      finishCatalogMutation(persistenceError)
      throw persistenceError
    }
  }, [beginCatalogMutation, finishCatalogMutation, repository])

  const applyPersistedCatalogSnapshot = useCallback((catalog) => {
    setCatalogState((currentState) => ({
      ...currentState,
      ...catalog,
      error: null,
    }))
  }, [])

  const createCategory = useCallback(
    async (name) => {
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

      if (!beginCatalogMutation('create_category')) {
        return { ok: false, type: 'busy', message: 'Catálogo ocupado.' }
      }

      try {
        const persistedCatalog = await repository.saveCatalog({
          products,
          categories: candidateCategories,
        })
        if (mountedRef.current) {
          setCatalogState((currentState) => ({
            ...currentState,
            ...persistedCatalog,
            error: null,
          }))
        }
        finishCatalogMutation()

        return {
          ok: true,
          category:
            persistedCatalog.categories.find(
              (category) => category.id === candidate.category.id,
            ) ?? candidate.category,
        }
      } catch (persistenceError) {
        finishCatalogMutation(persistenceError)
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar a categoria. Tente novamente.',
        }
      }
    },
    [beginCatalogMutation, canMutateCatalog, categories, finishCatalogMutation, products, repository],
  )

  const createProduct = useCallback(
    async (input) => {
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

      if (!beginCatalogMutation('create_product')) {
        return { ok: false, type: 'busy', message: 'Catálogo ocupado.' }
      }

      try {
        const persistedCatalog = await repository.saveCatalog({
          products: candidateProducts,
          categories,
        })
        if (mountedRef.current) {
          setCatalogState((currentState) => ({
            ...currentState,
            ...persistedCatalog,
            error: null,
          }))
        }
        finishCatalogMutation()

        return {
          ok: true,
          product:
            persistedCatalog.products.find(
              (product) => product.id === newProduct.id,
            ) ?? newProduct,
        }
      } catch (persistenceError) {
        finishCatalogMutation(persistenceError)
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar o produto. Tente novamente.',
        }
      }
    },
    [beginCatalogMutation, canMutateCatalog, categories, finishCatalogMutation, products, repository],
  )

  const updateProduct = useCallback(
    async (productId, changes) => {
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

      if (!beginCatalogMutation('update_product')) {
        return { ok: false, type: 'busy', message: 'Catálogo ocupado.' }
      }

      try {
        const persistedCatalog = await repository.saveCatalog({
          products: candidateProducts,
          categories,
        })
        if (mountedRef.current) {
          setCatalogState((currentState) => ({
            ...currentState,
            ...persistedCatalog,
            error: null,
          }))
        }
        finishCatalogMutation()

        return {
          ok: true,
          product:
            persistedCatalog.products.find(
              (product) => product.id === updatedProduct.id,
            ) ?? updatedProduct,
        }
      } catch (persistenceError) {
        finishCatalogMutation(persistenceError)
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar as alterações. Tente novamente.',
        }
      }
    },
    [beginCatalogMutation, canMutateCatalog, categories, finishCatalogMutation, products, repository],
  )

  const changeProductLifecycle = useCallback(
    async (productId, action) => {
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

      if (!beginCatalogMutation(`lifecycle:${action}`)) {
        return { ok: false, type: 'busy', message: 'Catálogo ocupado.' }
      }

      try {
        const persistedCatalog = await repository.saveCatalog({
          products: candidateProducts,
          categories,
        })
        if (mountedRef.current) {
          setCatalogState((currentState) => ({
            ...currentState,
            ...persistedCatalog,
            error: null,
          }))
        }
        finishCatalogMutation()

        return {
          ok: true,
          product:
            persistedCatalog.products.find(
              (product) => product.id === transition.product.id,
            ) ?? transition.product,
        }
      } catch (persistenceError) {
        finishCatalogMutation(persistenceError)
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível alterar o status do produto.',
        }
      }
    },
    [beginCatalogMutation, canMutateCatalog, categories, finishCatalogMutation, products, repository],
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

  const restoreDefaultCatalog = useCallback(async () => {
    if (!canMutateCatalog) {
      return { ok: false, type: 'not_ready', message: 'Catálogo indisponível.' }
    }

    if (!beginCatalogMutation('restore_default')) {
      return { ok: false, type: 'busy', message: 'Catálogo ocupado.' }
    }

    try {
      const restoredCatalog = await repository.resetCatalog()
      if (mountedRef.current) {
        setCatalogState((currentState) => ({
          ...currentState,
          ...restoredCatalog,
          error: null,
        }))
      }
      finishCatalogMutation()

      return { ok: true, ...restoredCatalog }
    } catch (persistenceError) {
      finishCatalogMutation(persistenceError)
      return {
        ok: false,
        type: 'persistence',
        message: 'Não foi possível restaurar o catálogo padrão.',
      }
    }
  }, [beginCatalogMutation, canMutateCatalog, finishCatalogMutation, repository])

  const value = useMemo(
    () => ({
      products,
      categories,
      error,
      isLoading,
      isReady,
      canMutateCatalog,
      isMutating,
      mutationOperation,
      mutationError,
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
      isMutating,
      mutationOperation,
      mutationError,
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
