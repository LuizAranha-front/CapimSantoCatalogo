// Catálogo mock de produtos da Capim Santo Produtos Naturais.
// Estrutura inicial para dados de desenvolvimento.

export const BULK_SALE_CONFIG = {
  minWeightGrams: 50,
  stepGrams: 50,
  quickWeightsGrams: [50, 100, 250, 500, 1000],
}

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

export const CATEGORIES = CATEGORY_DEFS.map((category) => category.name)

const categoryById = new Map(CATEGORY_DEFS.map((category) => [category.id, category.name]))

export function getCategoryNameById(categoryId) {
  return categoryById.get(categoryId) ?? ''
}

const productDefinitions = [
  {
    id: 1,
    sku: 'HIB-001',
    slug: 'hibisco',
    name: 'Hibisco',
    categoryId: 'ervas-e-infusoes',
    status: 'active',
    isAvailable: true,
    isFeatured: true,
    saleType: 'bulk',
    pricePolicy: {
      mode: 'per_kg',
      priceCents: 5800,
      currency: 'BRL',
    },
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: '/images/products/hibisco.jpg',
    shortDescription: 'Produto mock de desenvolvimento para infusão.',
    description: 'Hibisco mock para catálogo de desenvolvimento da Capim Santo.',
    usageSuggestion: 'Preparar em infusão com água quente.',
    properties: ['Conteúdo de teste — validar posteriormente'],
    cautions: ['Conteúdo de teste — validar posteriormente'],
    sortOrder: 1,
  },
  {
    id: 2,
    sku: 'CHIA-001',
    slug: 'chia',
    name: 'Chia',
    categoryId: 'graos-e-sementes',
    status: 'active',
    isAvailable: true,
    isFeatured: false,
    saleType: 'bulk',
    pricePolicy: {
      mode: 'per_kg',
      priceCents: 3500,
      currency: 'BRL',
    },
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: '/images/products/chia.jpg',
    shortDescription: 'Produto mock de desenvolvimento para granel.',
    description: 'Chia mock para catálogo de desenvolvimento da Capim Santo.',
    usageSuggestion: 'Ideal para receitas e preparações diversas.',
    properties: ['Conteúdo de teste — validar posteriormente'],
    cautions: ['Conteúdo de teste — validar posteriormente'],
    sortOrder: 2,
  },
  {
    id: 3,
    sku: 'CUR-001',
    slug: 'curcuma',
    name: 'Cúrcuma',
    categoryId: 'especiarias',
    status: 'active',
    isAvailable: true,
    isFeatured: true,
    saleType: 'bulk',
    pricePolicy: {
      mode: 'per_kg',
      priceCents: 4200,
      currency: 'BRL',
    },
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: '/images/products/curcuma.jpg',
    shortDescription: 'Produto mock de desenvolvimento para catálogo de especiarias.',
    description: 'Cúrcuma mock para catálogo de desenvolvimento da Capim Santo.',
    usageSuggestion: 'Utilizar em receitas e preparações culinárias.',
    properties: ['Conteúdo de teste — validar posteriormente'],
    cautions: ['Conteúdo de teste — validar posteriormente'],
    sortOrder: 3,
  },
]

export const PRODUCTS = productDefinitions.map((product) => {
  const pricePerKg = product.pricePolicy.priceCents / 100

  return {
    ...product,
    category: getCategoryNameById(product.categoryId),
    pricePerKg,
    unitPrice: null,
    image: product.imagePrimary,
    available: product.isAvailable,
    featured: product.isFeatured,
  }
})

export function getProductBySlug(slug) {
  return PRODUCTS.find((product) => product.slug === slug)
}

export function getProductsByCategory(category) {
  if (!category || category === 'Todos') return PRODUCTS
  return PRODUCTS.filter((product) => product.category === category)
}
