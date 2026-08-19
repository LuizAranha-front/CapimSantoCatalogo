import { createSlug } from '../utils/createSlug.js'

const INVALID_CATEGORY_NAME_MESSAGE =
  'Informe um nome válido para a categoria.'
const DUPLICATE_CATEGORY_MESSAGE = 'Essa categoria já existe.'

export function createCategoryCandidate(name, existingCategories) {
  if (typeof name !== 'string') {
    return {
      ok: false,
      type: 'validation',
      message: INVALID_CATEGORY_NAME_MESSAGE,
    }
  }

  const normalizedName = name.trim()
  const id = createSlug(normalizedName)

  if (!id) {
    return {
      ok: false,
      type: 'validation',
      message: INVALID_CATEGORY_NAME_MESSAGE,
    }
  }

  const isDuplicate = existingCategories.some(
    (category) =>
      category.id === id || createSlug(category.name) === id,
  )

  if (isDuplicate) {
    return {
      ok: false,
      type: 'validation',
      message: DUPLICATE_CATEGORY_MESSAGE,
    }
  }

  return {
    ok: true,
    category: {
      id,
      name: normalizedName,
    },
  }
}
