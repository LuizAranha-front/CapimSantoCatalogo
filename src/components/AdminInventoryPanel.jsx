import { blurNumberInputOnWheel } from '../utils/blurNumberInputOnWheel'

function getInventoryErrorMessage(error) {
  const messages = {
    INVALID_INVENTORY_QUANTITY: 'Informe uma quantidade inteira entre 0 e 2147483647.',
    INVALID_TRACKING_MODE: 'Selecione um modo de controle de estoque válido.',
    STALE_INVENTORY_VERSION: 'O estoque foi alterado desde que você abriu esta tela. Atualize os dados antes de tentar novamente.',
    PRODUCT_NOT_FOUND: 'O produto informado não foi encontrado.',
    INVALID_INVENTORY_DATA: 'Revise o modo de controle e a quantidade do estoque.',
    ACTIVE_ADMIN_REQUIRED: 'Seu acesso administrativo foi recusado.',
  }
  return messages[error?.code] ?? 'Não foi possível atualizar o estoque.'
}

function AdminInventoryPanel({
  entry,
  quantity,
  isUpdating,
  error,
  stale,
  confirmationPending,
  onQuantityChange,
  onSaveTracked,
  onDisableTracking,
  onReload,
  onClose,
}) {
  if (!entry) return null
  const { product, inventory } = entry
  const unitLabel = product.saleType === 'bulk' ? 'gramas' : 'unidades'
  const isBlocked = isUpdating || stale || confirmationPending
  const remoteQuantity = inventory.trackingMode === 'tracked'
    ? String(inventory.availableQuantity)
    : ''
  const isDirty = quantity !== remoteQuantity

  return (
    <section className="admin-inventory-panel" aria-labelledby="inventory-panel-title">
      <div className="admin-inventory-heading">
        <div>
          <p className="admin-eyebrow">Inventory Cloud</p>
          <h2 id="inventory-panel-title">Estoque de {product.name}</h2>
          <p>SKU: <strong>{product.sku}</strong></p>
        </div>
        <button className="admin-secondary-button" type="button" disabled={isBlocked} onClick={onClose}>
          Fechar
        </button>
      </div>

      <p>
        Estado atual: <strong>{inventory.trackingMode === 'tracked' ? 'Controlado' : 'Não controlado'}</strong>
        {inventory.trackingMode === 'tracked' && (
          <> — {inventory.availableQuantity.toLocaleString('pt-BR')} {unitLabel}</>
        )}
      </p>

      <label htmlFor="admin-inventory-quantity">
        {inventory.trackingMode === 'tracked' ? 'Nova quantidade' : 'Quantidade inicial'} ({unitLabel})
      </label>
      <input
        id="admin-inventory-quantity"
        type="number"
        inputMode="numeric"
        min="0"
        max="2147483647"
        step="1"
        value={quantity}
        disabled={isBlocked}
        onChange={(event) => onQuantityChange(event.target.value)}
        onWheel={blurNumberInputOnWheel}
      />

      {stale && (
        <div className="admin-form-error" role="alert">
          <p>O estoque foi alterado desde que você abriu esta tela.</p>
          <button
            className="admin-secondary-button"
            type="button"
            onClick={() => {
              if (isDirty && !window.confirm('Recarregar o estoque descartará a quantidade digitada. Deseja continuar?')) return
              onReload()
            }}
          >
            Recarregar estoque
          </button>
        </div>
      )}
      {error && !stale && <p className="admin-form-error" role="alert">{getInventoryErrorMessage(error)}</p>}
      {confirmationPending && (
        <p className="admin-form-error" role="alert">
          A alteração pode ter sido salva, mas não foi confirmada. Atualize os dados.
        </p>
      )}

      <div className="admin-form-actions">
        {inventory.trackingMode === 'tracked' && (
          <button
            className="admin-secondary-button"
            type="button"
            disabled={isBlocked}
            onClick={() => {
              if (!window.confirm('Desativar o controle de estoque? A quantidade atual deixará de ser persistida.')) return
              onDisableTracking()
            }}
          >
            Desativar controle de estoque
          </button>
        )}
        <button className="admin-primary-button" type="button" disabled={isBlocked} onClick={onSaveTracked}>
          {isUpdating
            ? 'Atualizando estoque...'
            : inventory.trackingMode === 'tracked'
              ? 'Salvar quantidade'
              : 'Habilitar controle de estoque'}
        </button>
      </div>
    </section>
  )
}

export default AdminInventoryPanel
