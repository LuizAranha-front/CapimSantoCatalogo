// Catálogo mock de produtos da Capim Santo Produtos Naturais.
// Estrutura inicial para dados de desenvolvimento.

export const BULK_SALE_CONFIG = {
  minWeightGrams: 50,
  stepGrams: 50,
  quickWeightsGrams: [50, 100, 250, 500, 1000],
}

export const CATEGORIES = ['Ervas e Infusões', 'Grãos e Sementes', 'Especiarias']

export const PRODUCTS = [
  {
    id: 1,
    slug: 'hibisco',
    name: 'Hibisco',
    category: 'Ervas e Infusões',
    saleType: 'bulk',
    pricePerKg: 58,
    unitPrice: null,
    image: '/images/products/hibisco.jpg',
    shortDescription: 'Produto mock de desenvolvimento para infusão.',
    description: 'Hibisco mock para catálogo de desenvolvimento da Capim Santo.',
    usageSuggestion: 'Preparar em infusão com água quente.',
    properties: ['Conteúdo de teste — validar posteriormente'],
    cautions: ['Conteúdo de teste — validar posteriormente'],
    available: true,
    featured: true,
  },
  {
    id: 2,
    slug: 'chia',
    name: 'Chia',
    category: 'Grãos e Sementes',
    saleType: 'bulk',
    pricePerKg: 35,
    unitPrice: null,
    image: '/images/products/chia.jpg',
    shortDescription: 'Produto mock de desenvolvimento para granel.',
    description: 'Chia mock para catálogo de desenvolvimento da Capim Santo.',
    usageSuggestion: 'Ideal para receitas e preparações diversas.',
    properties: ['Conteúdo de teste — validar posteriormente'],
    cautions: ['Conteúdo de teste — validar posteriormente'],
    available: true,
    featured: false,
  },
  {
    id: 3,
    slug: 'curcuma',
    name: 'Cúrcuma',
    category: 'Especiarias',
    saleType: 'bulk',
    pricePerKg: 42,
    unitPrice: null,
    image: '/images/products/curcuma.jpg',
    shortDescription: 'Produto mock de desenvolvimento para catálogo de especiarias.',
    description: 'Cúrcuma mock para catálogo de desenvolvimento da Capim Santo.',
    usageSuggestion: 'Utilizar em receitas e preparações culinárias.',
    properties: ['Conteúdo de teste — validar posteriormente'],
    cautions: ['Conteúdo de teste — validar posteriormente'],
    available: true,
    featured: true,
  },
]

export function getProductBySlug(slug) {
  return PRODUCTS.find((product) => product.slug === slug)
}

export function getProductsByCategory(category) {
  if (!category || category === 'Todos') return PRODUCTS
  return PRODUCTS.filter((product) => product.category === category)
}
