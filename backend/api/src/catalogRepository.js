import { ApiError } from './errors.js'

const CATALOG_QUERY = `
select
  coalesce(
    (select jsonb_agg(to_jsonb(category)) from api.list_public_categories() as category),
    '[]'::jsonb
  ) as categories,
  coalesce(
    (select jsonb_agg(product) from api.list_public_products() as product),
    '[]'::jsonb
  ) as products
`

export function createCatalogRepository(database) {
  return {
    async loadCatalog() {
      let result
      try {
        result = await database.query(CATALOG_QUERY, [])
      } catch {
        throw new ApiError(
          'DATABASE_UNAVAILABLE',
          'transport',
          503,
          'O catálogo público está temporariamente indisponível.',
        )
      }

      const row = result?.rows?.[0]
      if (result?.rowCount !== 1 || !Array.isArray(row?.categories) || !Array.isArray(row?.products)) {
        throw new ApiError(
          'MALFORMED_CATALOG_RESULT',
          'unexpected',
          500,
          'Não foi possível carregar o catálogo público.',
        )
      }

      return { categories: row.categories, products: row.products }
    },
  }
}

export { CATALOG_QUERY }
