import { POSTGRES_INTEGER_MAX } from './adminProductCreateInput.js'
import { parseLines } from '../utils/parseLines.js'

const nullableText = (value) => value.trim() || null
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

export function createAdminProductEditForm(product) {
  return {
    name: product.name, slug: product.slug, categoryId: product.categoryId,
    saleType: product.saleType, priceCents: product.pricePolicy.priceCents,
    isAvailable: product.isAvailable, isFeatured: product.isFeatured,
    sortOrder: product.sortOrder === null ? '' : String(product.sortOrder),
    imagePrimary: product.imagePrimary ?? '', shortDescription: product.shortDescription ?? '',
    description: product.description ?? '', usageSuggestion: product.usageSuggestion ?? '',
    properties: product.properties.join('\n'), cautions: (product.cautions ?? []).join('\n'),
    ingredients: (product.ingredients ?? []).join('\n'), glutenStatement: product.glutenStatement ?? '',
  }
}

export function buildAdminProductPatch(product, initialForm, form, categories) {
  const errors = {}
  const values = {
    name: form.name.trim(), slug: form.slug.trim(), categoryId: form.categoryId,
    saleType: form.saleType, priceCents: form.priceCents,
    isAvailable: form.isAvailable, isFeatured: form.isFeatured,
    sortOrder: form.sortOrder.trim() === '' ? null : Number(form.sortOrder),
    imagePrimary: nullableText(form.imagePrimary), shortDescription: nullableText(form.shortDescription),
    description: nullableText(form.description), usageSuggestion: nullableText(form.usageSuggestion),
    properties: parseLines(form.properties), cautions: parseLines(form.cautions),
    ingredients: parseLines(form.ingredients), glutenStatement: nullableText(form.glutenStatement),
  }
  if (!values.name) errors.name = 'Nome é obrigatório.'
  if (!values.slug) errors.slug = 'Slug é obrigatório.'
  if (!categories.some(({ id }) => id === values.categoryId)) errors.categoryId = 'Selecione uma categoria válida.'
  if (!['bulk', 'unit'].includes(values.saleType)) errors.saleType = 'Selecione um tipo de venda válido.'
  if (!Number.isSafeInteger(values.priceCents) || values.priceCents < 0 || values.priceCents > POSTGRES_INTEGER_MAX) errors.price = 'Informe um preço válido.'
  if (values.sortOrder !== null && (!Number.isInteger(values.sortOrder) || values.sortOrder < 0 || values.sortOrder > POSTGRES_INTEGER_MAX)) errors.sortOrder = 'Informe uma ordem válida.'
  if (Object.keys(errors).length) return { errors, patch: null }
  const original = {
    name: product.name, slug: product.slug, categoryId: product.categoryId,
    saleType: product.saleType, priceCents: product.pricePolicy.priceCents,
    isAvailable: product.isAvailable, isFeatured: product.isFeatured,
    sortOrder: product.sortOrder, imagePrimary: product.imagePrimary,
    shortDescription: product.shortDescription, description: product.description,
    usageSuggestion: product.usageSuggestion, properties: product.properties,
    cautions: product.cautions, ingredients: product.ingredients,
    glutenStatement: product.glutenStatement,
  }
  const patch = {}
  for (const [field, value] of Object.entries(values)) {
    if (form[field] === initialForm[field] || same(value, original[field])) continue
    patch[field] = ['cautions', 'ingredients'].includes(field) && value.length === 0 ? null : value
  }
  return { errors: {}, patch }
}
