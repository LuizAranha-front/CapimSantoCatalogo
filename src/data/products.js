// Catálogo mock de produtos da Capim Santo Produtos Naturais.
// Futuramente estes dados podem vir de uma API/CMS.

export const CATEGORIES = [
  'Óleos Essenciais',
  'Cosméticos Naturais',
  'Chás e Infusões',
  'Sabonetes Artesanais',
  'Incensos e Aromatizantes',
]

export const PRODUCTS = [
  {
    id: 1,
    slug: 'oleo-essencial-capim-santo',
    name: 'Óleo Essencial de Capim Santo',
    category: 'Óleos Essenciais',
    price: 39.9,
    unit: '10ml',
    icon: '🌿',
    color: '#e7f2e2',
    description:
      'Extraído das folhas frescas de capim-santo (Cymbopogon citratus), possui aroma cítrico e relaxante. Ideal para difusores de ambiente, massagens (diluído) e momentos de relaxamento.',
    inStock: true,
    highlight: true,
  },
  {
    id: 2,
    slug: 'oleo-essencial-lavanda',
    name: 'Óleo Essencial de Lavanda',
    category: 'Óleos Essenciais',
    price: 42.5,
    unit: '10ml',
    icon: '💜',
    color: '#efe7f5',
    description:
      'Aroma floral e suave, tradicionalmente utilizado para auxiliar no relaxamento e na qualidade do sono. 100% puro e natural.',
    inStock: true,
    highlight: false,
  },
  {
    id: 3,
    slug: 'oleo-essencial-eucalipto',
    name: 'Óleo Essencial de Eucalipto',
    category: 'Óleos Essenciais',
    price: 35.0,
    unit: '10ml',
    icon: '🍃',
    color: '#e2f0ee',
    description:
      'Aroma refrescante e revigorante, muito usado em inalações e para purificar o ar dos ambientes.',
    inStock: true,
    highlight: false,
  },
  {
    id: 4,
    slug: 'creme-hidratante-babosa',
    name: 'Creme Hidratante de Babosa',
    category: 'Cosméticos Naturais',
    price: 28.9,
    unit: '150g',
    icon: '🧴',
    color: '#e7f2e2',
    description:
      'Hidratação profunda para peles secas e sensíveis, com extrato natural de babosa (Aloe vera) e sem parabenos.',
    inStock: true,
    highlight: true,
  },
  {
    id: 5,
    slug: 'oleo-corporal-copaiba',
    name: 'Óleo Corporal de Copaíba',
    category: 'Cosméticos Naturais',
    price: 45.0,
    unit: '100ml',
    icon: '✨',
    color: '#f5efe0',
    description:
      'Óleo corporal nutritivo com propriedades calmantes para a pele, de absorção rápida e toque seco.',
    inStock: true,
    highlight: false,
  },
  {
    id: 6,
    slug: 'cha-capim-santo-camomila',
    name: 'Chá de Capim-Santo com Camomila',
    category: 'Chás e Infusões',
    price: 18.5,
    unit: '50g',
    icon: '🍵',
    color: '#f5efe0',
    description:
      'Blend artesanal de folhas de capim-santo e flores de camomila, perfeito para relaxar após um dia longo.',
    inStock: true,
    highlight: true,
  },
  {
    id: 7,
    slug: 'cha-hortelа-erva-cidreira',
    name: 'Chá de Hortelã com Erva-Cidreira',
    category: 'Chás e Infusões',
    price: 16.9,
    unit: '50g',
    icon: '🌱',
    color: '#e2f0ee',
    description:
      'Combinação refrescante para o dia a dia, auxilia na digestão e traz uma sensação de bem-estar.',
    inStock: true,
    highlight: false,
  },
  {
    id: 8,
    slug: 'sabonete-artesanal-capim-santo',
    name: 'Sabonete Artesanal de Capim-Santo',
    category: 'Sabonetes Artesanais',
    price: 14.9,
    unit: '90g',
    icon: '🧼',
    color: '#e7f2e2',
    description:
      'Sabonete saponificado a frio, com óleo essencial de capim-santo, glicerina vegetal e ação suavemente esfoliante.',
    inStock: true,
    highlight: true,
  },
  {
    id: 9,
    slug: 'sabonete-artesanal-carvao-ativado',
    name: 'Sabonete Artesanal de Carvão Ativado',
    category: 'Sabonetes Artesanais',
    price: 15.9,
    unit: '90g',
    icon: '⚫',
    color: '#e9e9ec',
    description:
      'Auxilia na limpeza profunda da pele, com carvão ativado vegetal e óleos naturais.',
    inStock: false,
    highlight: false,
  },
  {
    id: 10,
    slug: 'incenso-capim-santo',
    name: 'Incenso Artesanal de Capim-Santo',
    category: 'Incensos e Aromatizantes',
    price: 12.5,
    unit: '8 varetas',
    icon: '🕯️',
    color: '#f5efe0',
    description:
      'Incenso artesanal aromatizado com essência natural de capim-santo, ideal para momentos de meditação e relaxamento.',
    inStock: true,
    highlight: false,
  },
  {
    id: 11,
    slug: 'difusor-varetas-capim-santo',
    name: 'Difusor de Varetas Capim-Santo',
    category: 'Incensos e Aromatizantes',
    price: 49.9,
    unit: '250ml',
    icon: '🎋',
    color: '#e7f2e2',
    description:
      'Perfuma o ambiente continuamente com o aroma refrescante do capim-santo, sem precisar de fogo ou eletricidade.',
    inStock: true,
    highlight: true,
  },
  {
    id: 12,
    slug: 'oleo-essencial-alecrim',
    name: 'Óleo Essencial de Alecrim',
    category: 'Óleos Essenciais',
    price: 37.9,
    unit: '10ml',
    icon: '🌾',
    color: '#e2f0ee',
    description:
      'Aroma herbáceo e energizante, muito utilizado para estimular a concentração e o foco durante o estudo ou trabalho.',
    inStock: true,
    highlight: false,
  },
]

export function getProductBySlug(slug) {
  return PRODUCTS.find((product) => product.slug === slug)
}

export function getProductsByCategory(category) {
  if (!category || category === 'Todos') return PRODUCTS
  return PRODUCTS.filter((product) => product.category === category)
}
