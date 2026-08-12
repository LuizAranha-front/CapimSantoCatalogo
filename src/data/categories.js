export const CATEGORY_DEFS = [
  {
    id: 'ervas-e-infusoes',
    name: 'Ervas e Infusões',
  },
  {
    id: 'graos-e-sementes',
    name: 'Grãos e Sementes',
  },
  {
    id: 'especiarias',
    name: 'Especiarias',
  },
]

const categoryById = new Map(
  CATEGORY_DEFS.map((category) => [category.id, category.name]),
)

export function getCategoryNameById(categoryId) {
  return categoryById.get(categoryId) ?? ''
}
