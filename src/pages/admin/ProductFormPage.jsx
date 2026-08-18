import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCatalog } from '../../context/CatalogContext'
import { CATEGORY_DEFS } from '../../data/categories'
import { createSlug } from '../../utils/createSlug'
import { parseCurrencyInput } from '../../utils/parseCurrencyInput'
import { parseLines } from '../../utils/parseLines'

function getNextSortOrder(products) {
  const currentMaximum = products.reduce((maximum, product) => {
    return Number.isFinite(product.sortOrder)
      ? Math.max(maximum, product.sortOrder)
      : maximum
  }, 0)

  return (Math.floor(currentMaximum / 10) + 1) * 10
}

function normalizeComparableText(value) {
  return value.trim().toLocaleLowerCase('pt-BR')
}

function mapDomainErrors(errors) {
  const fieldErrors = {}

  errors.forEach(({ code }) => {
    const errorByCode = {
      INVALID_PRODUCT_NAME: ['name', 'Nome é obrigatório.'],
      INVALID_PRODUCT_SKU: ['sku', 'SKU é obrigatório.'],
      DUPLICATE_PRODUCT_SKU: ['sku', 'Este SKU já está em uso.'],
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
  const { products, createProduct } = useCatalog()
  const navigate = useNavigate()
  const suggestedSortOrder = useMemo(() => getNextSortOrder(products), [products])
  const [form, setForm] = useState({
    name: '',
    sku: '',
    slug: '',
    categoryId: '',
    price: '',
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
  })
  const [isSlugManual, setIsSlugManual] = useState(false)
  const [errors, setErrors] = useState({})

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

  const validateInput = () => {
    const inputErrors = {}
    const name = form.name.trim()
    const sku = form.sku.trim()
    const slug = form.slug.trim()
    const priceCents = parseCurrencyInput(form.price)
    const categoryExists = CATEGORY_DEFS.some(
      (category) => category.id === form.categoryId,
    )
    const normalizedSku = normalizeComparableText(sku)
    const normalizedSlug = normalizeComparableText(slug)

    if (!name) inputErrors.name = 'Nome é obrigatório.'
    if (!sku) inputErrors.sku = 'SKU é obrigatório.'
    if (!slug) inputErrors.slug = 'Slug é obrigatório.'
    if (!categoryExists) inputErrors.categoryId = 'Selecione uma categoria.'
    if (priceCents === null || priceCents <= 0) {
      inputErrors.price = 'Informe um preço válido maior que zero.'
    }
    if (
      sku &&
      products.some(
        (product) => normalizeComparableText(product.sku) === normalizedSku,
      )
    ) {
      inputErrors.sku = 'Este SKU já está em uso.'
    }
    if (
      slug &&
      products.some(
        (product) => normalizeComparableText(product.slug) === normalizedSlug,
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
      values: { name, sku, slug, priceCents, sortOrder },
    }
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const inputValidation = validateInput()

    if (Object.keys(inputValidation.errors).length > 0) {
      setErrors(inputValidation.errors)
      return
    }

    const glutenStatement = form.glutenStatement.trim()
    const result = createProduct({
      name: inputValidation.values.name,
      sku: inputValidation.values.sku,
      slug: inputValidation.values.slug,
      categoryId: form.categoryId,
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
    })

    if (!result.ok) {
      setErrors(
        result.type === 'validation'
          ? mapDomainErrors(result.errors)
          : { form: result.message },
      )
      return
    }

    navigate('/admin/products')
  }

  return (
    <main className="admin-products-page">
      <header className="admin-form-header">
        <div>
          <p className="admin-eyebrow">Administração local</p>
          <h1>Novo produto</h1>
          <p className="admin-local-notice">
            O produto será salvo como rascunho e não aparecerá no catálogo
            público.
          </p>
        </div>
      </header>

      <form className="admin-product-form" onSubmit={handleSubmit} noValidate>
        {errors.form && (
          <p className="admin-form-error" role="alert">
            {errors.form}
          </p>
        )}

        <fieldset className="admin-form-section">
          <legend>Identidade</legend>
          <div className="admin-form-grid">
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
            <label className="admin-form-field">
              <span>SKU</span>
              <input
                type="text"
                value={form.sku}
                onChange={(event) => updateField('sku', event.target.value)}
                aria-invalid={Boolean(errors.sku)}
              />
              <FieldError message={errors.sku} />
            </label>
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
              />
              <FieldError message={errors.slug} />
            </label>
          </div>
        </fieldset>

        <fieldset className="admin-form-section">
          <legend>Classificação</legend>
          <label className="admin-form-field">
            <span>Categoria</span>
            <select
              value={form.categoryId}
              onChange={(event) => updateField('categoryId', event.target.value)}
              aria-invalid={Boolean(errors.categoryId)}
            >
              <option value="">Selecione uma categoria</option>
              {CATEGORY_DEFS.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <FieldError message={errors.categoryId} />
          </label>
        </fieldset>

        <fieldset className="admin-form-section">
          <legend>Venda</legend>
          <div className="admin-form-grid">
            <label className="admin-form-field">
              <span>Tipo de venda</span>
              <input type="text" value="A granel" readOnly />
            </label>
            <label className="admin-form-field">
              <span>Preço por kg</span>
              <input
                type="text"
                inputMode="decimal"
                placeholder="Ex.: 140,00"
                value={form.price}
                onChange={(event) => updateField('price', event.target.value)}
                aria-invalid={Boolean(errors.price)}
              />
              <FieldError message={errors.price} />
            </label>
          </div>
        </fieldset>

        <fieldset className="admin-form-section">
          <legend>Publicação</legend>
          <div className="admin-form-grid">
            <label className="admin-form-field">
              <span>Status</span>
              <input type="text" value="Rascunho" readOnly />
            </label>
            <label className="admin-form-field">
              <span>Ordem</span>
              <input
                type="number"
                value={form.sortOrder}
                onChange={(event) => updateField('sortOrder', event.target.value)}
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

        <fieldset className="admin-form-section">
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

        <fieldset className="admin-form-section">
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

        <fieldset className="admin-form-section">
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
          <Link className="admin-secondary-button" to="/admin/products">
            Cancelar
          </Link>
          <button className="admin-primary-button" type="submit">
            Salvar rascunho
          </button>
        </div>
      </form>
    </main>
  )
}

export default ProductFormPage
