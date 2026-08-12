import { CATEGORY_DEFS } from '../src/data/categories.js'
import { PRODUCTS } from '../src/data/products.js'
import { validateCatalogData } from '../src/domain/productValidation.js'

const result = validateCatalogData({
  products: PRODUCTS,
  categories: CATEGORY_DEFS,
})

result.errors.forEach((problem) => {
  console.error(`[ERROR] ${problem.code} (${problem.path}): ${problem.message}`)
})

result.warnings.forEach((problem) => {
  console.warn(`[WARNING] ${problem.code} (${problem.path}): ${problem.message}`)
})

console.log(
  `Validação do catálogo: ${result.errors.length} erro(s), ${result.warnings.length} warning(s).`,
)

if (!result.isValid) {
  process.exitCode = 1
}
