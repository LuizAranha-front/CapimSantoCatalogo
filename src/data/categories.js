export const CATEGORY_DEFS = [
  {
    id: 'chas-e-ervas',
    name: 'Chás e Ervas',
  },
  {
    id: 'temperos-e-especiarias',
    name: 'Temperos e Especiarias',
  },
  {
    id: 'farinhas-e-pos',
    name: 'Farinhas e Pós',
  },
  {
    id: 'graos',
    name: 'Grãos',
  },
  {
    id: 'sementes',
    name: 'Sementes',
  },
  {
    id: 'castanhas-e-oleaginosas',
    name: 'Castanhas e Oleaginosas',
  },
  {
    id: 'frutas-secas',
    name: 'Frutas Secas',
  },
  {
    id: 'petiscos-e-snacks',
    name: 'Petiscos e Snacks',
  },
  {
    id: 'mixes',
    name: 'Mixes',
  },
  {
    id: 'granolas-e-cereais',
    name: 'Granolas e Cereais',
  },
  {
    id: 'mel-e-derivados',
    name: 'Mel e Derivados',
  },
  {
    id: 'geleias-e-pastas',
    name: 'Geleias e Pastas',
  },
  {
    id: 'oleos-e-azeites',
    name: 'Óleos e Azeites',
  },
  {
    id: 'vitaminas-e-suplementos',
    name: 'Vitaminas e Suplementos',
  },
  {
    id: 'oleos-essenciais',
    name: 'Óleos Essenciais',
  },
  {
    id: 'cuidados-pessoais',
    name: 'Cuidados Pessoais',
  },
  {
    id: 'casa-e-cozinha',
    name: 'Casa e Cozinha',
  },
]

const categoryById = new Map(
  CATEGORY_DEFS.map((category) => [category.id, category.name]),
)

export function getCategoryNameById(categoryId) {
  return categoryById.get(categoryId) ?? ''
}
