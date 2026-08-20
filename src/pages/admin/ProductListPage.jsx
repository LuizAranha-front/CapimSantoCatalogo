import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '../../context/CatalogContext'
import { useInventory } from '../../context/InventoryContext'
import { sortProductsByDisplayOrder } from '../../domain/productCatalog'
import {
  AdministrativeBackupError,
  MAX_BACKUP_FILE_SIZE_BYTES,
  createBackupData,
  createBackupFilename,
  createBackupSummary,
  parseAndValidateBackup,
  restoreAdministrativeBackup,
  serializeBackup,
} from '../../services/administrativeBackup'
import { formatCurrencyFromCents } from '../../utils/currency'
import { downloadJson } from '../../utils/downloadJson'

const SALE_TYPE_LABELS = {
  bulk: 'A granel',
  unit: 'Unidade',
}

const PRICE_UNIT_LABELS = {
  bulk: '/kg',
  unit: '/un.',
}

const STATUS_LABELS = {
  draft: 'Rascunho',
  active: 'Ativo',
  inactive: 'Inativo',
  archived: 'Arquivado',
}

function ProductListPage() {
  const {
    products,
    categories,
    error: catalogError,
    isLoading: isCatalogLoading,
    isReady: isCatalogReady,
    canMutateCatalog,
    reloadCatalog,
    persistCatalogSnapshot,
    applyPersistedCatalogSnapshot,
    getCategoryNameById,
    publishProduct,
    deactivateProduct,
    reactivateProduct,
    archiveProduct,
    restoreDefaultCatalog,
  } = useCatalog()
  const {
    inventoryRecords,
    error: inventoryError,
    isLoading: isInventoryLoading,
    isReady: isInventoryReady,
    canMutateInventory,
    reloadInventory,
    getInventoryRecord,
    persistInventorySnapshot,
    applyPersistedInventorySnapshot,
    restoreDefaultInventory,
  } = useInventory()
  const [actionError, setActionError] = useState('')
  const [actionSuccess, setActionSuccess] = useState('')
  const [importError, setImportError] = useState('')
  const [pendingBackup, setPendingBackup] = useState(null)
  const [isRestoringBackup, setIsRestoringBackup] = useState(false)
  const [activeOperation, setActiveOperation] = useState(null)
  const backupFileInputRef = useRef(null)
  const restoreInProgressRef = useRef(false)
  const adminOperationLockRef = useRef(false)
  const sortedProducts = useMemo(
    () => sortProductsByDisplayOrder(products),
    [products],
  )
  const canMutateAdmin =
    isCatalogReady &&
    !isCatalogLoading &&
    !catalogError &&
    canMutateCatalog &&
    isInventoryReady &&
    !isInventoryLoading &&
    !inventoryError &&
    canMutateInventory &&
    !activeOperation

  const handleLifecycleAction = async (productId, action, confirmationMessage) => {
    if (!canMutateAdmin || adminOperationLockRef.current) return

    if (confirmationMessage && !window.confirm(confirmationMessage)) {
      return
    }

    adminOperationLockRef.current = true
    setActiveOperation(`lifecycle:${productId}`)

    try {
      const result = await action(productId)

      if (!result.ok) {
        setActionSuccess('')
        setActionError(result.message ?? 'Não foi possível alterar o produto.')
        return
      }

      setActionError('')
      setActionSuccess('')
    } finally {
      adminOperationLockRef.current = false
      setActiveOperation(null)
    }
  }

  const handleRestoreDefaultCatalog = async () => {
    if (!canMutateAdmin || adminOperationLockRef.current) return

    const confirmed = window.confirm(
      'Restaurar o catálogo padrão? Todos os produtos criados e todas as alterações locais serão substituídos pelos dados padrão. Esta ação não pode ser desfeita nesta versão.',
    )

    if (!confirmed) {
      return
    }

    adminOperationLockRef.current = true
    setActiveOperation('restore_default')

    try {
      const result = await restoreDefaultCatalog()

      if (!result.ok) {
        setActionSuccess('')
        setActionError(result.message)
        return
      }

      const inventoryResult = await restoreDefaultInventory(result.products)

      if (!inventoryResult.ok) {
        setActionSuccess('')
        setActionError(
          `O catálogo foi restaurado, mas o estoque não foi concluído. ${inventoryResult.message}`,
        )
        return
      }

      setActionError('')
      setActionSuccess('Catálogo padrão restaurado.')
    } finally {
      adminOperationLockRef.current = false
      setActiveOperation(null)
    }
  }

  const handleExportBackup = () => {
    if (!canMutateAdmin) return

    try {
      const exportedAt = new Date()
      const backup = createBackupData({
        products,
        categories,
        inventoryRecords,
        exportedAt: exportedAt.toISOString(),
      })

      downloadJson(
        serializeBackup(backup),
        createBackupFilename(exportedAt),
      )
      setActionError('')
      setActionSuccess('Backup exportado com sucesso.')
    } catch {
      setActionSuccess('')
      setActionError('Não foi possível exportar o backup.')
    }
  }

  const handleImportBackupFile = async (event) => {
    const input = event.currentTarget
    const file = input.files?.[0]

    if (!file) {
      return
    }

    setPendingBackup(null)
    setImportError('')

    try {
      if (file.size > MAX_BACKUP_FILE_SIZE_BYTES) {
        setImportError('Arquivo de backup muito grande.')
        return
      }

      let serializedBackup

      try {
        serializedBackup = await file.text()
      } catch {
        setImportError('Não foi possível ler o arquivo de backup.')
        return
      }

      try {
        const backup = parseAndValidateBackup(serializedBackup)

        setPendingBackup({
          backup,
          summary: createBackupSummary(backup),
        })
      } catch (error) {
        setImportError(
          error instanceof AdministrativeBackupError &&
            error.code === 'UNSUPPORTED_BACKUP_VERSION'
            ? 'Versão de backup não suportada.'
            : 'Backup inválido.',
        )
      }
    } finally {
      input.value = ''
    }
  }

  const cancelBackupPreview = () => {
    setPendingBackup(null)
    setImportError('')
  }

  const handleRestoreBackup = async () => {
    if (
      !canMutateAdmin ||
      !pendingBackup ||
      restoreInProgressRef.current ||
      adminOperationLockRef.current
    ) {
      return
    }

    const confirmed = window.confirm(
      'Restaurar este backup substituirá o catálogo, as categorias e o estoque atuais. Deseja continuar?',
    )

    if (!confirmed) {
      return
    }

    restoreInProgressRef.current = true
    adminOperationLockRef.current = true
    setIsRestoringBackup(true)
    setActiveOperation('restore_backup')
    setImportError('')
    setActionSuccess('')

    try {
      const result = await restoreAdministrativeBackup({
        backup: pendingBackup.backup,
        currentCatalog: { products, categories },
        currentInventoryRecords: inventoryRecords,
        persistCatalogSnapshot,
        persistInventorySnapshot,
        applyPersistedCatalogSnapshot,
        applyPersistedInventorySnapshot,
      })

      if (!result.ok) {
        setImportError(
          result.type === 'rollback'
            ? 'Não foi possível concluir nem reverter totalmente a restauração. Os dados locais podem estar inconsistentes. Não feche a página e tente restaurar um backup válido novamente.'
            : 'Não foi possível restaurar o backup.',
        )
        return
      }

      setPendingBackup(null)
      setImportError('')
      setActionError('')
      setActionSuccess('Backup restaurado com sucesso.')
    } catch {
      setImportError('Não foi possível restaurar o backup.')
    } finally {
      restoreInProgressRef.current = false
      adminOperationLockRef.current = false
      setIsRestoringBackup(false)
      setActiveOperation(null)
    }
  }

  if (!isCatalogReady || !isInventoryReady) {
    const loadError = catalogError || inventoryError

    return (
      <main className="admin-products-page">
        <section className="empty-state" role={loadError ? 'alert' : 'status'}>
          <h1>
            {loadError
              ? 'Não foi possível carregar os dados administrativos.'
              : 'Carregando dados administrativos...'}
          </h1>
          {loadError && (
            <button
              className="admin-primary-button"
              type="button"
              onClick={catalogError ? reloadCatalog : reloadInventory}
            >
              Tentar novamente
            </button>
          )}
        </section>
      </main>
    )
  }

  return (
    <main className="admin-products-page">
      <header className="admin-products-header">
        <div>
          <p className="admin-eyebrow">Administração local</p>
          <h1>Produtos</h1>
          <p className="admin-local-notice">
            Ferramenta administrativa local para desenvolvimento e testes. Ainda
            não possui autenticação.
          </p>
        </div>

        <div className="admin-list-actions">
          <p className="admin-product-count">
            Produtos cadastrados: <strong>{products.length}</strong>
          </p>
          <Link className="admin-primary-button" to="/admin/products/new">
            Novo produto
          </Link>
          <button
            className="admin-secondary-button"
            type="button"
            onClick={handleExportBackup}
            disabled={!canMutateAdmin}
          >
            Exportar backup
          </button>
          <input
            ref={backupFileInputRef}
            className="visually-hidden"
            type="file"
            accept=".json,application/json"
            onChange={handleImportBackupFile}
          />
          <button
            className="admin-secondary-button"
            type="button"
            onClick={() => backupFileInputRef.current?.click()}
          >
            Importar backup
          </button>
          <button
            className="admin-restore-button"
            type="button"
            onClick={handleRestoreDefaultCatalog}
            disabled={!canMutateAdmin}
          >
            {activeOperation === 'restore_default'
              ? 'Restaurando...'
              : 'Restaurar catálogo padrão'}
          </button>
        </div>
      </header>

      {!canMutateAdmin && (
        <p className="admin-form-error admin-action-error" role="status">
          {catalogError || inventoryError
            ? 'Os dados podem estar desatualizados. Tente carregar novamente antes de administrar.'
            : 'Atualizando dados administrativos...'}
          {(catalogError || inventoryError) && (
            <button
              className="admin-secondary-button"
              type="button"
              onClick={catalogError ? reloadCatalog : reloadInventory}
            >
              Tentar novamente
            </button>
          )}
        </p>
      )}

      {actionError && (
        <p className="admin-form-error admin-action-error" role="alert">
          {actionError}
        </p>
      )}
      {actionSuccess && (
        <p className="admin-action-success" role="status">
          {actionSuccess}
        </p>
      )}

      {importError && (
        <p className="admin-form-error admin-action-error" role="alert">
          {importError}
        </p>
      )}

      {pendingBackup && (
        <section className="admin-form-section" aria-labelledby="backup-preview-title">
          <h2 id="backup-preview-title">Backup válido</h2>
          <p>Produtos: {pendingBackup.summary.productCount}</p>
          <p>Categorias: {pendingBackup.summary.categoryCount}</p>
          <p>
            Estoques controlados:{' '}
            {pendingBackup.summary.trackedInventoryCount}
          </p>
          <p>
            Estoques não controlados:{' '}
            {pendingBackup.summary.untrackedInventoryCount}
          </p>
          <p>
            Data do backup:{' '}
            {pendingBackup.summary.exportedAtValid
              ? new Date(pendingBackup.summary.exportedAt).toLocaleString(
                  'pt-BR',
                )
              : 'Não informada ou inválida'}
          </p>
          <p className="admin-form-error" role="note">
            Restaurar este backup substituirá o catálogo, as categorias e o
            estoque atuais.
          </p>
          <div className="admin-form-actions">
            <button
              className="admin-secondary-button"
              type="button"
              onClick={cancelBackupPreview}
            >
              Cancelar
            </button>
            <button
              className="admin-primary-button"
              type="button"
              onClick={handleRestoreBackup}
              disabled={isRestoringBackup || !canMutateAdmin}
            >
              {isRestoringBackup ? 'Restaurando...' : 'Restaurar backup'}
            </button>
          </div>
        </section>
      )}

      <section className="admin-products-panel" aria-labelledby="products-table-title">
        <h2 id="products-table-title" className="visually-hidden">
          Lista de produtos cadastrados
        </h2>

        <div className="admin-table-scroll">
          <table className="admin-products-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Produto</th>
                <th scope="col">SKU</th>
                <th scope="col">Categoria</th>
                <th scope="col">Venda</th>
                <th scope="col">Preço</th>
                <th scope="col">Estoque</th>
                <th scope="col">Status</th>
                <th scope="col">Disponível</th>
                <th scope="col">Destaque</th>
                <th scope="col">Ordem</th>
                <th scope="col">Ação</th>
              </tr>
            </thead>
            <tbody>
              {sortedProducts.map((product) => {
                const inventoryRecord = getInventoryRecord(product.id)
                const inventoryLabel =
                  inventoryRecord?.trackingMode === 'tracked'
                    ? `${inventoryRecord.availableQuantity.toLocaleString('pt-BR')} ${
                        inventoryRecord.stockUnit === 'gram' ? 'g' : 'un.'
                      }`
                    : 'Não controlado'

                return (
                <tr key={product.id}>
                  <td>{product.id}</td>
                  <th scope="row">{product.name}</th>
                  <td>{product.sku}</td>
                  <td>
                    {getCategoryNameById(product.categoryId) ||
                      'Categoria desconhecida'}
                  </td>
                  <td>{inventoryLabel}</td>
                  <td>{SALE_TYPE_LABELS[product.saleType] ?? product.saleType}</td>
                  <td className="admin-price-cell">
                    {formatCurrencyFromCents(
                      product.pricePolicy.priceCents,
                      product.pricePolicy.currency,
                    )}
                    {PRICE_UNIT_LABELS[product.saleType] ?? ''}
                  </td>
                  <td>{STATUS_LABELS[product.status] ?? product.status}</td>
                  <td>{product.isAvailable ? 'Disponível' : 'Indisponível'}</td>
                  <td>{product.isFeatured ? 'Sim' : 'Não'}</td>
                  <td>{product.sortOrder ?? '—'}</td>
                  <td className="admin-row-actions">
                    <Link
                      className="admin-edit-link"
                      to={`/admin/products/${product.id}`}
                    >
                      Editar
                    </Link>
                    {product.status === 'draft' && (
                      <button
                        className="admin-lifecycle-button"
                        type="button"
                        disabled={!canMutateAdmin}
                        onClick={() =>
                          handleLifecycleAction(product.id, publishProduct)
                        }
                      >
                        Publicar
                      </button>
                    )}
                    {product.status === 'active' && (
                      <button
                        className="admin-lifecycle-button"
                        type="button"
                        disabled={!canMutateAdmin}
                        onClick={() =>
                          handleLifecycleAction(
                            product.id,
                            deactivateProduct,
                            'Inativar este produto? Ele deixará de aparecer no catálogo até ser reativado.',
                          )
                        }
                      >
                        Inativar
                      </button>
                    )}
                    {product.status === 'inactive' && (
                      <button
                        className="admin-lifecycle-button"
                        type="button"
                        disabled={!canMutateAdmin}
                        onClick={() =>
                          handleLifecycleAction(product.id, reactivateProduct)
                        }
                      >
                        Reativar
                      </button>
                    )}
                    {product.status !== 'archived' && (
                      <button
                        className="admin-lifecycle-button admin-archive-button"
                        type="button"
                        disabled={!canMutateAdmin}
                        onClick={() =>
                          handleLifecycleAction(
                            product.id,
                            archiveProduct,
                            'Arquivar este produto? Ele deixará de aparecer no catálogo e não poderá ser reativado nesta versão.',
                          )
                        }
                      >
                        Arquivar
                      </button>
                    )}
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}

export default ProductListPage
