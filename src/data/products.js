// Catálogo local de produtos da Capim Santo Produtos Naturais.

export const BULK_SALE_CONFIG = {
  minWeightGrams: 50,
  stepGrams: 50,
  quickWeightsGrams: [50, 100, 250, 500, 1000],
}

const productDefinitions = [
  {
    id: 1,
    sku: 'HIB-001',
    slug: 'hibisco',
    name: 'Hibisco',
    categoryId: 'chas-e-ervas',
    status: 'active',
    isAvailable: true,
    isFeatured: false,
    saleType: 'bulk',
    pricePolicy: {
      mode: 'per_kg',
      priceCents: 14000,
      currency: 'BRL',
    },
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: '/images/products/hibisco-01.webp',
    shortDescription:
      'Flores desidratadas de hibisco utilizadas principalmente no preparo de infusões.',
    description:
      'Flores desidratadas de hibisco, de sabor levemente ácido e coloração avermelhada. Muito utilizadas no preparo de chás e bebidas quentes ou geladas, podendo também ser combinadas com outras ervas, especiarias e frutas.',
    usageSuggestion:
      'Prepare em infusão com água quente, coe e consuma quente ou gelado. Pode ser combinado com hortelã, capim-santo, gengibre, canela, limão ou laranja. Também pode ser utilizado em geleias, caldas e outras preparações culinárias.',
    properties: [
      'Possui antocianinas e outros polifenóis, compostos naturais com ação antioxidante.',
    ],
    cautions: ['Consumir com moderação.'],
    sortOrder: 10,
  },
  {
    id: 2,
    sku: 'CHIA-001',
    slug: 'chia',
    name: 'Semente de Chia',
    categoryId: 'sementes',
    status: 'active',
    isAvailable: true,
    isFeatured: false,
    saleType: 'bulk',
    pricePolicy: {
      mode: 'per_kg',
      priceCents: 13000,
      currency: 'BRL',
    },
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: '/images/products/chia-01.webp',
    shortDescription:
      'Sementes de chia para uso alimentar, podendo ser consumidas inteiras ou hidratadas.',
    description:
      'Sementes de chia para uso alimentar, podendo ser consumidas inteiras ou hidratadas em diferentes preparações.',
    usageSuggestion:
      'Adicione a iogurtes, frutas, vitaminas, sucos e mingaus. A chia também pode ser hidratada em água ou outro líquido antes do consumo e utilizada no preparo de pães, bolos, panquecas e outras receitas.',
    properties: [
      'Rica em fibras.',
      'Fonte de ômega-3 de origem vegetal.',
      'As fibras auxiliam no funcionamento do intestino.',
    ],
    cautions: [
      'Consuma acompanhada de boa ingestão de líquidos.',
      'Evite consumir grande quantidade de sementes secas de uma só vez, especialmente em caso de dificuldade para engolir.',
    ],
    sortOrder: 20,
  },
  {
    id: 3,
    sku: 'CUR-001',
    slug: 'curcuma',
    name: 'Cúrcuma (Açafrão-da-terra)',
    categoryId: 'temperos-e-especiarias',
    status: 'active',
    isAvailable: true,
    isFeatured: false,
    saleType: 'bulk',
    pricePolicy: {
      mode: 'per_kg',
      priceCents: 11000,
      currency: 'BRL',
    },
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: '/images/products/curcuma-01.webp',
    shortDescription:
      'Cúrcuma em pó, também conhecida como açafrão-da-terra.',
    description:
      'Cúrcuma moída, também conhecida como açafrão-da-terra. É um tempero de coloração amarelo-alaranjada intensa e sabor característico.',
    usageSuggestion:
      'Use em arroz, carnes, peixes, legumes, sopas, molhos e caldos. Também pode ser adicionada, em pequenas quantidades, a chás e outras bebidas. Pode ser combinada com pimenta-do-reino em preparações salgadas. Comece com pouco, pois seu sabor e sua coloração são marcantes.',
    properties: [
      'Possui curcumina, composto natural da cúrcuma com atividade antioxidante.',
    ],
    cautions: [
      'Consumir com moderação.',
      'O uso culinário é diferente do consumo de extratos ou suplementos concentrados.',
    ],
    sortOrder: 30,
  },
  {
    id: 4,
    sku: 'MIL-001',
    slug: 'milho-torrado-com-mostarda-e-mel',
    name: 'Milho Torrado Sabor Mostarda e Mel',
    categoryId: 'petiscos-e-snacks',
    status: 'active',
    isAvailable: true,
    isFeatured: false,
    saleType: 'bulk',
    pricePolicy: {
      mode: 'per_kg',
      priceCents: 12000,
      currency: 'BRL',
    },
    bulkConfig: null,
    unitConfig: null,
    imagePrimary:
      '/images/products/milho-torrado-com-mostarda-e-mel-01.webp',
    shortDescription:
      'Milho torrado e crocante, sabor mostarda e mel.',
    description:
      'Milho torrado e crocante, sabor mostarda e mel, ideal para consumir como petisco ou aperitivo.',
    usageSuggestion:
      'Consumir puro como petisco ou servir como aperitivo. Também pode ser utilizado em mixes de petiscos ou para acrescentar crocância a saladas e outras preparações.',
    ingredients: ['Milho', 'Óleo vegetal', 'Açúcar', 'Mostarda', 'Mel'],
    glutenStatement: 'Pode conter glúten.',
    properties: [],
    cautions: ['Consumir com moderação.'],
    sortOrder: 40,
  },
]

export const PRODUCTS = productDefinitions.map((product) => {
  return {
    ...product,
  }
})

export function getProductBySlug(slug) {
  return PRODUCTS.find((product) => product.slug === slug)
}

export function getProductsByCategory(categoryId) {
  return PRODUCTS.filter((product) => product.categoryId === categoryId)
}
