export function getAdminOrderPageState({ offset, limit, totalCount, currentCount }) {
  if (!Number.isSafeInteger(offset) || offset < 0 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isSafeInteger(totalCount) || totalCount < 0 ||
      !Number.isSafeInteger(currentCount) || currentCount < 0 || currentCount > limit) {
    throw new TypeError('Paginação administrativa inválida.')
  }
  const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / limit)
  const page = totalCount === 0 ? 0 : Math.floor(offset / limit) + 1
  return {
    page,
    totalPages,
    hasPrevious: offset > 0,
    hasNext: offset + currentCount < totalCount,
  }
}
