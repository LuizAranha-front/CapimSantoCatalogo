import { parseLines } from '../utils/parseLines.js'

export const POSTGRES_INTEGER_MAX = 2147483647
const nullableText = (value) => value.trim() || null

export function validateAndMapAdminProductCreateInput(form, categories) {
  const errors = {}
  const name = form.name.trim()
  const slug = form.slug.trim()
  const sortOrder = form.sortOrder.trim() === '' ? undefined : Number(form.sortOrder)
  if (!name) errors.name = 'Nome é obrigatório.'
  if (!slug) errors.slug = 'Slug é obrigatório.'
  if (!categories.some(({ id }) => id === form.categoryId)) errors.categoryId = 'Selecione uma categoria válida.'
  if (!['bulk', 'unit'].includes(form.saleType)) errors.saleType = 'Selecione um tipo de venda válido.'
  if (!Number.isSafeInteger(form.priceCents) || form.priceCents <= 0 || form.priceCents > POSTGRES_INTEGER_MAX) errors.price = 'Informe um preço válido.'
  if (sortOrder !== undefined && (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > POSTGRES_INTEGER_MAX)) errors.sortOrder = 'Informe uma ordem válida.'
  if (Object.keys(errors).length) return { errors, input: null }
  const cautions = parseLines(form.cautions)
  const ingredients = parseLines(form.ingredients)
  return {
    errors: {},
    input: {
      name, slug, categoryId: form.categoryId, saleType: form.saleType,
      pricePolicy: { priceCents: form.priceCents },
      isAvailable: form.isAvailable, isFeatured: form.isFeatured, sortOrder,
      imagePrimary: nullableText(form.imagePrimary),
      shortDescription: nullableText(form.shortDescription),
      description: nullableText(form.description),
      usageSuggestion: nullableText(form.usageSuggestion),
      properties: parseLines(form.properties),
      cautions: cautions.length ? cautions : null,
      ingredients: ingredients.length ? ingredients : null,
      glutenStatement: nullableText(form.glutenStatement),
    },
  }
}
