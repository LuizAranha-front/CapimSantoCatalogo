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
    status: 'draft',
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
      'Flores desidratadas de hibisco utilizadas principalmente no preparo de infusões. Possuem sabor levemente ácido e coloração avermelhada característica.',
    usageSuggestion:
      'Preparar como chá quente ou gelado. Pode ser combinado com hortelã, capim-santo, gengibre, canela ou frutas cítricas. Também pode ser utilizado em geleias, caldas e outras preparações culinárias.',
    properties: [
      'Rico em antioxidantes.',
      'Pode auxiliar na eliminação de líquidos e na redução da retenção de líquidos.',
      'Pode contribuir para a saúde cardiovascular e para a manutenção de uma pressão arterial saudável.',
      'Pode fazer parte de uma alimentação equilibrada.',
    ],
    cautions: [
      'Pessoas com pressão baixa devem consumir com cautela.',
      'Gestantes, lactantes e pessoas que utilizam medicamentos devem buscar orientação profissional antes do consumo frequente.',
      'Evitar consumo excessivo.',
    ],
    sortOrder: 10,
  },
  {
    id: 2,
    sku: 'CHIA-001',
    slug: 'chia',
    name: 'Semente de Chia',
    categoryId: 'sementes',
    status: 'draft',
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
      'Adicionar a iogurtes, frutas, vitaminas, sucos, mingaus e receitas. Pode ser hidratada em água ou outro líquido antes do consumo. Pode ser utilizada em pães, bolos, panquecas e outras preparações.',
    properties: [
      'Rica em fibras.',
      'Fonte vegetal de ômega-3.',
      'Fonte de proteínas.',
      'Contém minerais como cálcio, magnésio e fósforo.',
      'Pode auxiliar no funcionamento do intestino.',
      'Pode contribuir para maior sensação de saciedade.',
    ],
    cautions: [
      'Consumir com boa ingestão de líquidos.',
      'Evitar consumir grande quantidade de sementes secas de uma só vez.',
      'Pessoas com dificuldade para engolir devem ter atenção especial.',
      'Pessoas que utilizam medicamentos ou possuem condições de saúde específicas devem buscar orientação profissional em caso de consumo frequente.',
    ],
    sortOrder: 20,
  },
  {
    id: 3,
    sku: 'CUR-001',
    slug: 'curcuma',
    name: 'Cúrcuma (Açafrão-da-terra)',
    categoryId: 'temperos-e-especiarias',
    status: 'draft',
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
      'Cúrcuma em pó, também conhecida como açafrão-da-terra. Possui coloração amarelo-alaranjada intensa e sabor característico.',
    usageSuggestion:
      'Usar em arroz, carnes, frango, peixe, legumes, sopas, molhos e caldos. Pode ser adicionada em pequenas quantidades a chás e outras bebidas. Começar com pequenas quantidades por causa do sabor e da coloração marcantes.',
    properties: [
      'Rica em compostos antioxidantes.',
      'Possui curcumina, composto natural bastante estudado.',
      'Possui compostos com atividade anti-inflamatória estudada.',
      'Pode contribuir para uma alimentação rica em compostos antioxidantes.',
    ],
    cautions: [
      'Consumir com moderação.',
      'O uso culinário é diferente do consumo de extratos ou suplementos concentrados.',
      'Pessoas com problemas no fígado, vesícula, úlceras ou que utilizam medicamentos devem buscar orientação profissional antes do consumo frequente ou em grandes quantidades.',
      'Gestantes e lactantes devem buscar orientação profissional para usos acima das quantidades culinárias habituais.',
    ],
    sortOrder: 30,
  },
  {
    id: 4,
    sku: 'MIL-001',
    slug: 'milho-torrado-com-mostarda-e-mel',
    name: 'Milho Torrado com Mostarda e Mel',
    categoryId: 'petiscos-e-snacks',
    status: 'draft',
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
      'Milho torrado crocante com sabor de mostarda e mel.',
    description:
      'Milho torrado crocante com sabor de mostarda e mel. Produto indicado para consumo como petisco ou aperitivo.',
    usageSuggestion:
      'Consumir puro como petisco. Servir como aperitivo. Combinar com castanhas e frutas secas em mixes. Utilizar para acrescentar crocância a saladas e tábuas de petiscos.',
    properties: [],
    cautions: [
      'Por ser um petisco temperado, recomenda-se consumo moderado.',
    ],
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
