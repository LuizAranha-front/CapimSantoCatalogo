import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useCatalog } from '../../context/CatalogContext'
import { useInventory } from '../../context/InventoryContext'
import { createSlug } from '../../utils/createSlug'
import { formatCurrencyInput } from '../../utils/formatCurrencyInput'
import { parseCurrencyDigitsToCents } from '../../utils/parseCurrencyDigitsToCents'
import { parseLines } from '../../utils/parseLines'
import { parseStockDigits } from '../../utils/parseStockDigits'
import { blurNumberInputOnWheel } from '../../utils/blurNumberInputOnWheel'

function getNextSortOrder(products) {
  const currentMaximum = products.reduce((maximum, product) => {
    return Number.isFinite(product.sortOrder)
      ? Math.max(maximum, product.sortOrder)
      : maximum
  }, 0)

  return (Math.floor(currentMaximum / 10) + 1) * 10
}

const STATUS_LABELS = {
  draft: 'Rascunho',
  active: 'Ativo',
  inactive: 'Inativo',
  archived: 'Arquivado',
}

function createInitialForm(product, suggestedSortOrder, inventoryRecord) {
  if (!product) {
    return {
      name: '',
      slug: '',
      categoryId: '',
      saleType: 'bulk',
      priceCents: 0,
      stockTrackingEnabled: true,
      stockQuantity: 0,
      isAvailable: true,
      isFeatured: false,
      sortOrder: String(suggestedSortOrder),
      shortDescription: '',
      description: '',
      usageSuggestion: '',
      properties: '',
      cautions: '',
      ingredients: '',
      glutenStatement: '',
      imagePrimary: '',
    }
  }

  return {
    name: product.name,
    sku: product.sku,
    slug: product.slug,
    categoryId: product.categoryId,
    saleType: product.saleType,
    priceCents: product.pricePolicy.priceCents,
    stockTrackingEnabled: inventoryRecord?.trackingMode === 'tracked',
    stockQuantity:
      inventoryRecord?.trackingMode === 'tracked'
        ? inventoryRecord.availableQuantity
        : 0,
    isAvailable: product.isAvailable,
    isFeatured: product.isFeatured,
    sortOrder: product.sortOrder == null ? '' : String(product.sortOrder),
    shortDescription: product.shortDescription ?? '',
    description: product.description ?? '',
    usageSuggestion: product.usageSuggestion ?? '',
    properties: product.properties.join('\n'),
    cautions: (product.cautions ?? []).join('\n'),
    ingredients: (product.ingredients ?? []).join('\n'),
    glutenStatement: product.glutenStatement ?? '',
    imagePrimary: product.imagePrimary ?? '',
  }
}

function normalizeComparableText(value) {
  return value.trim().toLocaleLowerCase('pt-BR')
}

function mapDomainErrors(errors) {
  const fieldErrors = {}

  errors.forEach(({ code }) => {
    const errorByCode = {
      INVALID_PRODUCT_NAME: ['name', 'Nome é obrigatório.'],
      INVALID_PRODUCT_SKU: [
        'form',
        'Não foi possível gerar um SKU válido para o produto.',
      ],
      DUPLICATE_PRODUCT_SKU: [
        'form',
        'Não foi possível gerar um SKU único para o produto.',
      ],
      MANUAL_PRODUCT_SKU_NOT_ALLOWED: [
        'form',
        'O SKU de novos produtos deve ser gerado pelo sistema.',
      ],
      PRODUCT_SKU_CHANGE_NOT_ALLOWED: [
        'form',
        'O SKU do produto não pode ser alterado.',
      ],
      INVALID_PRODUCT_SLUG: ['slug', 'Slug é obrigatório.'],
      DUPLICATE_PRODUCT_SLUG: ['slug', 'Este slug já está em uso.'],
      INVALID_PRODUCT_CATEGORY_ID: [
        'categoryId',
        'Selecione uma categoria.',
      ],
      UNKNOWN_PRODUCT_CATEGORY: [
        'categoryId',
        'Selecione uma categoria válida.',
      ],
      INVALID_PRODUCT_SALE_TYPE: [
        'saleType',
        'Selecione um tipo de venda válido.',
      ],
      INVALID_PRICE_CENTS: ['price', 'Informe um preço válido.'],
      INVALID_SORT_ORDER: ['sortOrder', 'Informe uma ordem válida.'],
    }
    const mappedError = errorByCode[code]

    if (mappedError) {
      fieldErrors[mappedError[0]] ??= mappedError[1]
    } else {
      fieldErrors.form ??=
        'Não foi possível validar o produto. Revise os dados informados.'
    }
  })

  return fieldErrors
}

function FieldError({ message }) {
  return message ? <span className="admin-field-error">{message}</span> : null
}

function ProductFormPage() {
  const { id: routeId } = useParams()
  const {
    products,
    categories,
    error: catalogError,
    isLoading: isCatalogLoading,
    isReady: isCatalogReady,
    canMutateCatalog,
    reloadCatalog,
    getProductById,
    createCategory,
    createProduct,
    updateProduct,
  } = useCatalog()
  const {
    error: inventoryError,
    isLoading: isInventoryLoading,
    isReady: isInventoryReady,
    canMutateInventory,
    reloadInventory,
    getInventoryRecord,
    setTrackedInventoryForProduct,
  } = useInventory()
  const navigate = useNavigate()
  const isEditMode = routeId !== undefined
  const productId = Number(routeId)
  const hasValidProductId = Number.isSafeInteger(productId)
  const editingProduct =
    isEditMode && hasValidProductId ? getProductById(productId) : undefined
  const editingInventoryRecord = editingProduct
    ? getInventoryRecord(editingProduct.id)
    : undefined
  const suggestedSortOrder = useMemo(() => getNextSortOrder(products), [products])
  const [form, setForm] = useState(() =>
    createInitialForm(
      editingProduct,
      suggestedSortOrder,
      editingInventoryRecord,
    ),
  )
  const [isSlugManual, setIsSlugManual] = useState(() => {
    return Boolean(
      editingProduct &&
        (editingProduct.status !== 'draft' ||
          editingProduct.slug !== createSlug(editingProduct.name)),
    )
  })
  const [errors, setErrors] = useState({})
  const [priceInputError, setPriceInputError] = useState('')
  const [stockInputError, setStockInputError] = useState('')
  const [isCreatingCategory, setIsCreatingCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [isFormInitialized, setIsFormInitialized] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCreatingCategoryPending, setIsCreatingCategoryPending] =
    useState(false)
  const [pendingInventoryProduct, setPendingInventoryProduct] = useState(null)
  const submitLockRef = useRef(false)
  const categoryLockRef = useRef(false)
  const isInventoryRecovery = pendingInventoryProduct !== null
  const adminDataReady =
    isCatalogReady &&
    !isCatalogLoading &&
    !catalogError &&
    isInventoryReady &&
    !isInventoryLoading &&
    !inventoryError
  const isSlugReadOnly = Boolean(
    isEditMode && editingProduct?.status !== 'draft',
  )

  useEffect(() => {
    if (!adminDataReady || isFormInitialized) return

    setForm(
      createInitialForm(
        editingProduct,
        suggestedSortOrder,
        editingInventoryRecord,
      ),
    )
    setIsSlugManual(
      Boolean(
        editingProduct &&
          (editingProduct.status !== 'draft' ||
            editingProduct.slug !== createSlug(editingProduct.name)),
      ),
    )
    setIsFormInitialized(true)
  }, [
    adminDataReady,
    editingInventoryRecord,
    editingProduct,
    isFormInitialized,
    suggestedSortOrder,
  ])

  const updateField = (field, value) => {
    setForm((currentForm) => ({ ...currentForm, [field]: value }))
    setErrors((currentErrors) => ({ ...currentErrors, [field]: undefined }))
  }

  const handleNameChange = (event) => {
    const name = event.target.value

    setForm((currentForm) => ({
      ...currentForm,
      name,
      slug: isSlugManual ? currentForm.slug : createSlug(name),
    }))
    setErrors((currentErrors) => ({
      ...currentErrors,
      name: undefined,
      ...(isSlugManual ? {} : { slug: undefined }),
    }))
  }

  const handlePriceChange = (event) => {
    try {
      const priceCents = parseCurrencyDigitsToCents(event.target.value)

      if (priceCents === null) {
        return
      }

      setForm((currentForm) => ({ ...currentForm, priceCents }))
      setErrors((currentErrors) => ({
        ...currentErrors,
        price: undefined,
      }))
      setPriceInputError('')
    } catch (error) {
      if (error instanceof RangeError) {
        setPriceInputError('Valor muito alto.')
        return
      }

      throw error
    }
  }

  const handleStockChange = (event) => {
    try {
      const stockQuantity = parseStockDigits(event.target.value)

      if (stockQuantity === null) {
        return
      }

      setForm((currentForm) => ({ ...currentForm, stockQuantity }))
      setErrors((currentErrors) => ({
        ...currentErrors,
        stockQuantity: undefined,
      }))
      setStockInputError('')
    } catch (error) {
      if (error instanceof RangeError) {
        setStockInputError('Valor muito alto.')
        return
      }

      throw error
    }
  }

  const cancelCategoryCreation = () => {
    setIsCreatingCategory(false)
    setNewCategoryName('')
    setCategoryError('')
  }

  const handleCreateCategory = async () => {
    if (
      !adminDataReady ||
      !canMutateCatalog ||
      isInventoryRecovery ||
      categoryLockRef.current
    ) {
      return
    }

    categoryLockRef.current = true
    setIsCreatingCategoryPending(true)

    try {
      const result = await createCategory(newCategoryName)

      if (!result.ok) {
        setCategoryError(result.message)
        return
      }

      updateField('categoryId', result.category.id)
      cancelCategoryCreation()
    } finally {
      categoryLockRef.current = false
      setIsCreatingCategoryPending(false)
    }
  }

  const validateInput = () => {
    const inputErrors = {}
    const name = form.name.trim()
    const slug = form.slug.trim()
    const priceCents = form.priceCents
    const categoryExists = categories.some(
      (category) => category.id === form.categoryId,
    )
    const hasValidSaleType = ['bulk', 'unit'].includes(form.saleType)
    const normalizedSlug = normalizeComparableText(slug)

    if (!name) inputErrors.name = 'Nome é obrigatório.'
    if (!slug) inputErrors.slug = 'Slug é obrigatório.'
    if (!categoryExists) inputErrors.categoryId = 'Selecione uma categoria.'
    if (!hasValidSaleType) {
      inputErrors.saleType = 'Selecione um tipo de venda válido.'
    }
    if (priceCents === null || priceCents <= 0) {
      inputErrors.price = 'Informe um preço válido maior que zero.'
    }
    if (form.stockTrackingEnabled && stockInputError) {
      inputErrors.stockQuantity = stockInputError
    }
    if (
      slug &&
      products.some(
        (product) =>
          product.id !== editingProduct?.id &&
          normalizeComparableText(product.slug) === normalizedSlug,
      )
    ) {
      inputErrors.slug = 'Este slug já está em uso.'
    }

    const sortOrder = form.sortOrder.trim() === '' ? undefined : Number(form.sortOrder)

    if (sortOrder !== undefined && !Number.isFinite(sortOrder)) {
      inputErrors.sortOrder = 'Informe uma ordem válida.'
    }

    return {
      errors: inputErrors,
      values: { name, slug, priceCents, sortOrder },
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (
      !adminDataReady ||
      !isFormInitialized ||
      submitLockRef.current ||
      (isInventoryRecovery ? !canMutateInventory : !canMutateCatalog)
    ) {
      return
    }

    submitLockRef.current = true
    setIsSubmitting(true)

    try {
      if (isInventoryRecovery) {
        const inventoryResult = await setTrackedInventoryForProduct(
          pendingInventoryProduct,
          form.stockQuantity,
        )

        if (!inventoryResult.ok) {
          setErrors({
            form: `O produto já foi salvo, mas o estoque ainda não foi persistido. ${inventoryResult.message}`,
          })
          return
        }

        setPendingInventoryProduct(null)
        navigate('/admin/products')
        return
      }

      const inputValidation = validateInput()

      if (Object.keys(inputValidation.errors).length > 0) {
        setErrors(inputValidation.errors)
        return
      }

      const glutenStatement = form.glutenStatement.trim()
      const normalizedValues = {
        name: inputValidation.values.name,
        slug: inputValidation.values.slug,
        categoryId: form.categoryId,
        saleType: form.saleType,
        priceCents: inputValidation.values.priceCents,
        isAvailable: form.isAvailable,
        isFeatured: form.isFeatured,
        sortOrder: inputValidation.values.sortOrder,
        shortDescription: form.shortDescription.trim(),
        description: form.description.trim(),
        usageSuggestion: form.usageSuggestion.trim(),
        properties: parseLines(form.properties),
        cautions: parseLines(form.cautions),
        ingredients: parseLines(form.ingredients),
        glutenStatement,
        imagePrimary: form.imagePrimary.trim(),
      }
      const result = isEditMode
        ? await updateProduct(productId, normalizedValues)
        : await createProduct(normalizedValues)

      if (!result.ok) {
        setErrors(
          result.type === 'validation'
            ? mapDomainErrors(result.errors)
            : { form: result.message },
        )
        return
      }

      if (form.stockTrackingEnabled) {
        setPendingInventoryProduct(result.product)
        const inventoryResult = await setTrackedInventoryForProduct(
          result.product,
          form.stockQuantity,
        )

        if (!inventoryResult.ok) {
          setErrors({
            form: `O produto já foi salvo, mas o estoque não foi persistido. ${inventoryResult.message}`,
          })
          return
        }

        setPendingInventoryProduct(null)
      }

      navigate('/admin/products')
    } finally {
      submitLockRef.current = false
      setIsSubmitting(false)
    }
  }

  if (!adminDataReady || !isFormInitialized) {
    const loadError = catalogError || inventoryError

    return (
      <main className="admin-products-page">
        <section className="admin-product-not-found" role={loadError ? 'alert' : 'status'}>
          <h1>
            {loadError
              ? 'Não foi possível carregar os dados do produto.'
              : 'Carregando dados do produto...'}
          </h1>
          {loadError && (
            <button
              className="admin-primary-button"
              type="button"
              onClick={catalogError ? reloadCatalog : reloadInventory}
            >
              Tentar novamente
            </button>
          )}
        </section>
      </main>
    )
  }

  if (isEditMode && !editingProduct) {
    return (
      <main className="admin-products-page">
        <section className="admin-product-not-found">
          <h1>Produto não encontrado.</h1>
          <Link className="admin-secondary-button" to="/admin/products">
            Voltar para produtos
          </Link>
        </section>
      </main>
    )
  }

  return (
    <main className="admin-products-page">
      <header className="admin-form-header">
        <div>
          <p className="admin-eyebrow">Administração local</p>
          <h1>{isEditMode ? 'Editar produto' : 'Novo produto'}</h1>
          <p className="admin-local-notice">
            {isEditMode
              ? 'As alterações preservam o status e os identificadores técnicos atuais.'
              : 'O produto será salvo como rascunho e não aparecerá no catálogo público.'}
          </p>
        </div>
      </header>

      <form className="admin-product-form" onSubmit={handleSubmit} noValidate>
        {isInventoryRecovery && (
          <p className="admin-form-error" role="status">
            O produto já foi persistido. Apenas o estoque pode ser ajustado e
            reenviado nesta recuperação.
          </p>
        )}
        {errors.form && (
          <p className="admin-form-error" role="alert">
            {errors.form}
          </p>
        )}

        <fieldset
          className="admin-form-section"
          disabled={isSubmitting || isInventoryRecovery}
        >
          <legend>Identidade</legend>
          <div className="admin-form-grid">
            {isEditMode && (
              <label className="admin-form-field">
                <span>ID</span>
                <input type="text" value={editingProduct.id} readOnly />
              </label>
            )}
            <label className="admin-form-field admin-form-field-wide">
              <span>Nome</span>
              <input
                type="text"
                value={form.name}
                onChange={handleNameChange}
                aria-invalid={Boolean(errors.name)}
              />
              <FieldError message={errors.name} />
            </label>
            {isEditMode ? (
              <label className="admin-form-field">
                <span>SKU</span>
                <input type="text" value={form.sku} readOnly />
              </label>
            ) : (
              <div className="admin-form-field">
                <span>SKU</span>
                <span>Gerado automaticamente</span>
              </div>
            )}
            <label className="admin-form-field">
              <span>Slug</span>
              <input
                type="text"
                value={form.slug}
                onChange={(event) => {
                  setIsSlugManual(true)
                  updateField('slug', event.target.value)
                }}
                aria-invalid={Boolean(errors.slug)}
                readOnly={isSlugReadOnly}
              />
              <FieldError message={errors.slug} />
            </label>
          </div>
        </fieldset>

        <fieldset
          className="admin-form-section"
          disabled={isSubmitting || isInventoryRecovery}
        >
          <legend>Classificação</legend>
          <div className="admin-category-control">
            <label className="admin-form-field">
              <span>Categoria</span>
              <select
                value={form.categoryId}
                onChange={(event) =>
                  updateField('categoryId', event.target.value)
                }
                aria-invalid={Boolean(errors.categoryId)}
              >
                <option value="">Selecione uma categoria</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              <FieldError message={errors.categoryId} />
            </label>
            <button
              className="admin-secondary-button admin-new-category-button"
              type="button"
              onClick={() => {
                setIsCreatingCategory(true)
                setCategoryError('')
              }}
            >
              + Nova categoria
            </button>
          </div>

          {isCreatingCategory && (
            <div className="admin-category-creation">
              <label className="admin-form-field">
                <span>Nome da categoria</span>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(event) => {
                    setNewCategoryName(event.target.value)
                    setCategoryError('')
                  }}
                  aria-invalid={Boolean(categoryError)}
                  autoFocus
                />
                <FieldError message={categoryError} />
              </label>
              <div className="admin-category-actions">
                <button
                  className="admin-secondary-button"
                  type="button"
                  onClick={cancelCategoryCreation}
                >
                  Cancelar
                </button>
                <button
                  className="admin-primary-button"
                  type="button"
                  onClick={handleCreateCategory}
                  disabled={isCreatingCategoryPending}
                >
                  {isCreatingCategoryPending ? 'Criando...' : 'Criar categoria'}
                </button>
              </div>
            </div>
          )}
        </fieldset>

        <fieldset
          className="admin-form-section"
          disabled={isSubmitting || isInventoryRecovery}
        >
          <legend>Venda</legend>
          <div className="admin-form-grid">
            {isEditMode ? (
              <label className="admin-form-field">
                <span>Tipo de venda</span>
                <input
                  type="text"
                  value={form.saleType === 'unit' ? 'Unidade' : 'A granel'}
                  readOnly
                />
              </label>
            ) : (
              <label className="admin-form-field">
                <span>Tipo de venda</span>
                <select
                  value={form.saleType}
                  onChange={(event) =>
                    updateField('saleType', event.target.value)
                  }
                  aria-invalid={Boolean(errors.saleType)}
                >
                  <option value="bulk">A granel</option>
                  <option value="unit">Unidade</option>
                </select>
                <FieldError message={errors.saleType} />
              </label>
            )}
            <label className="admin-form-field">
              <span>
                {form.saleType === 'unit'
                  ? 'Preço por unidade'
                  : 'Preço por kg'}
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Ex.: 140,00"
                value={formatCurrencyInput(form.priceCents)}
                onChange={handlePriceChange}
                aria-invalid={Boolean(errors.price || priceInputError)}
              />
              <FieldError message={priceInputError || errors.price} />
            </label>
          </div>
        </fieldset>

        <fieldset
          className="admin-form-section"
          disabled={isSubmitting || isInventoryRecovery}
        >
          <legend>Publicação</legend>
          <div className="admin-form-grid">
            <label className="admin-form-field">
              <span>Status</span>
              <input
                type="text"
                value={
                  editingProduct
                    ? (STATUS_LABELS[editingProduct.status] ??
                      editingProduct.status)
                    : 'Rascunho'
                }
                readOnly
              />
            </label>
            <label className="admin-form-field">
              <span>Ordem</span>
              <input
                type="number"
                value={form.sortOrder}
                onChange={(event) => updateField('sortOrder', event.target.value)}
                onWheel={blurNumberInputOnWheel}
                aria-invalid={Boolean(errors.sortOrder)}
              />
              <FieldError message={errors.sortOrder} />
            </label>
          </div>
          <div className="admin-checkbox-row">
            <label>
              <input
                type="checkbox"
                checked={form.isAvailable}
                onChange={(event) =>
                  updateField('isAvailable', event.target.checked)
                }
              />
              Disponível
            </label>
            <label>
              <input
                type="checkbox"
                checked={form.isFeatured}
                onChange={(event) =>
                  updateField('isFeatured', event.target.checked)
                }
              />
              Destaque
            </label>
          </div>
        </fieldset>

        <fieldset className="admin-form-section" disabled={isSubmitting}>
          <legend>Estoque</legend>
          {isEditMode && !form.stockTrackingEnabled && (
            <div className="admin-stock-untracked">
              <p>Controle de estoque ainda não ativado.</p>
              <label>
                <input
                  type="checkbox"
                  checked={form.stockTrackingEnabled}
                  onChange={(event) =>
                    updateField('stockTrackingEnabled', event.target.checked)
                  }
                />
                Ativar controle de estoque
              </label>
            </div>
          )}

          {form.stockTrackingEnabled && (
            <label className="admin-form-field">
              <span>
                Estoque disponível ({form.saleType === 'bulk' ? 'g' : 'un.'})
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={String(form.stockQuantity)}
                onChange={handleStockChange}
                aria-invalid={Boolean(
                  errors.stockQuantity || stockInputError,
                )}
              />
              <FieldError
                message={stockInputError || errors.stockQuantity}
              />
            </label>
          )}
        </fieldset>

        <fieldset
          className="admin-form-section"
          disabled={isSubmitting || isInventoryRecovery}
        >
          <legend>Conteúdo</legend>
          <div className="admin-form-grid">
            <label className="admin-form-field admin-form-field-wide">
              <span>Descrição curta</span>
              <input
                type="text"
                value={form.shortDescription}
                onChange={(event) =>
                  updateField('shortDescription', event.target.value)
                }
              />
            </label>
            <label className="admin-form-field admin-form-field-wide">
              <span>Descrição</span>
              <textarea
                value={form.description}
                onChange={(event) => updateField('description', event.target.value)}
              />
            </label>
            <label className="admin-form-field admin-form-field-wide">
              <span>Sugestão de uso</span>
              <textarea
                value={form.usageSuggestion}
                onChange={(event) =>
                  updateField('usageSuggestion', event.target.value)
                }
              />
            </label>
            <label className="admin-form-field">
              <span>Benefícios e propriedades</span>
              <textarea
                placeholder="Uma informação por linha"
                value={form.properties}
                onChange={(event) => updateField('properties', event.target.value)}
              />
            </label>
            <label className="admin-form-field">
              <span>Cuidados</span>
              <textarea
                placeholder="Um cuidado por linha"
                value={form.cautions}
                onChange={(event) => updateField('cautions', event.target.value)}
              />
            </label>
          </div>
        </fieldset>

        <fieldset
          className="admin-form-section"
          disabled={isSubmitting || isInventoryRecovery}
        >
          <legend>Composição</legend>
          <div className="admin-form-grid">
            <label className="admin-form-field">
              <span>Ingredientes</span>
              <textarea
                placeholder="Um ingrediente por linha"
                value={form.ingredients}
                onChange={(event) => updateField('ingredients', event.target.value)}
              />
            </label>
            <label className="admin-form-field">
              <span>Informação sobre glúten</span>
              <textarea
                value={form.glutenStatement}
                onChange={(event) =>
                  updateField('glutenStatement', event.target.value)
                }
              />
            </label>
          </div>
        </fieldset>

        <fieldset
          className="admin-form-section"
          disabled={isSubmitting || isInventoryRecovery}
        >
          <legend>Imagem</legend>
          <label className="admin-form-field">
            <span>Caminho ou URL da imagem principal</span>
            <input
              type="text"
              value={form.imagePrimary}
              onChange={(event) => updateField('imagePrimary', event.target.value)}
            />
          </label>
        </fieldset>

        <div className="admin-form-actions">
          {!isInventoryRecovery && (
            <Link className="admin-secondary-button" to="/admin/products">
              Cancelar
            </Link>
          )}
          <button
            className="admin-primary-button"
            type="submit"
            disabled={isSubmitting || !canMutateInventory || (!isInventoryRecovery && !canMutateCatalog)}
          >
            {isSubmitting
              ? 'Salvando...'
              : isInventoryRecovery
                ? 'Tentar salvar estoque'
                : isEditMode
                  ? 'Salvar alterações'
                  : 'Salvar rascunho'}
          </button>
        </div>
      </form>
    </main>
  )
}

export default ProductFormPage
