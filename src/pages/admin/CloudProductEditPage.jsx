import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { buildAdminProductPatch, createAdminProductEditForm } from '../../domain/adminProductEditInput'
import { useAdminProductEdit } from '../../hooks/useAdminProductEdit'
import { formatCurrencyInput } from '../../utils/formatCurrencyInput'
import { parseCurrencyDigitsToCents } from '../../utils/parseCurrencyDigitsToCents'
import { blurNumberInputOnWheel } from '../../utils/blurNumberInputOnWheel'
import AdminToast from '../../components/AdminToast'
import AdminFormActionBar from '../../components/AdminFormActionBar'
import AdminEditorialFields from '../../components/AdminEditorialFields'

const STATUS_LABELS = { draft: 'Rascunho', active: 'Ativo', inactive: 'Inativo', archived: 'Arquivado' }

function CloudProductEditPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const state = useAdminProductEdit({ productId: id, navigate })
  const [form, setForm] = useState(null)
  const [initialForm, setInitialForm] = useState(null)
  const [loadedVersion, setLoadedVersion] = useState(null)
  const [errors, setErrors] = useState({})
  const [toast, setToast] = useState(null)
  const closeToast = useCallback(() => setToast(null), [])
  const isDirty = form !== null && initialForm !== null &&
    JSON.stringify(form) !== JSON.stringify(initialForm)
  useEffect(() => {
    if (!state.entry || loadedVersion === state.entry.product.version) return
    const initial = createAdminProductEditForm(state.entry.product)
    setForm(initial)
    setInitialForm(initial)
    setLoadedVersion(state.entry.product.version)
  }, [state.entry, loadedVersion])
  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }
  const handleSubmit = async (event) => {
    event.preventDefault()
    const result = buildAdminProductPatch(state.entry.product, initialForm, form, state.categories)
    if (result.patch === null) {
      setErrors(result.errors)
      setToast({ type: 'info', message: 'Revise os campos destacados.' })
      return
    }
    if (Object.keys(result.patch).length === 0) {
      await state.submit(result.patch)
      setToast({ type: 'info', message: 'Nenhuma alteração para salvar.' })
      return
    }
    await state.submit(result.patch)
  }
  const handleReloadStale = () => {
    if (isDirty && !window.confirm('Recarregar os dados descartará as alterações não salvas. Deseja continuar?')) return
    void state.reload()
  }
  useEffect(() => {
    if (!state.submitError) return
    setToast({
      type: 'error',
      message: state.stale
        ? 'Dados desatualizados; recarregue antes de salvar novamente.'
        : 'Não foi possível salvar as alterações.',
    })
  }, [state.stale, state.submitError])
  if (state.isLoading) return <main className="admin-products-page"><section className="empty-state" role="status"><h1>Carregando produto Cloud...</h1></section></main>
  if (state.loadError) return <main className="admin-products-page"><section className="empty-state" role="alert"><h1>{state.confirmationPending ? 'A alteração pode ter sido salva, mas o estado remoto não foi revalidado.' : state.loadError.code === 'PRODUCT_NOT_FOUND' ? 'Produto não encontrado.' : 'Não foi possível carregar o produto.'}</h1><p>{state.confirmationPending ? 'Volte para a lista e atualize os dados antes de tentar novamente.' : ''}</p><button className="admin-primary-button" onClick={state.reload}>Recarregar dados</button></section></main>
  if (!form) return null
  const { product, inventory } = state.entry
  const inventoryLabel = inventory.trackingMode === 'tracked' ? `${inventory.availableQuantity} ${inventory.stockUnit === 'gram' ? 'g' : 'un.'}` : 'Não controlado'
  return <main className="admin-products-page">
    <AdminToast toast={toast} onClose={closeToast} />
    <header className="admin-form-header"><div><p className="admin-eyebrow">Administração Cloud</p><h1>Editar produto</h1><p className="admin-local-notice">Alterações são confirmadas pelo backend antes de voltar à lista.</p></div></header>
    <form className="admin-product-form" onSubmit={handleSubmit} noValidate>
      {state.noChanges && <p role="status">Não existem alterações para salvar.</p>}
      {state.confirmationPending && <p className="admin-form-error" role="alert">A alteração pode ter sido salva, mas a confirmação falhou. Revalide os dados antes de tentar novamente.</p>}
      {state.stale && <p className="admin-form-error" role="alert">Este produto foi alterado desde que você abriu a página.</p>}
      {state.submitError && !state.stale && <p className="admin-form-error" role="alert">Não foi possível salvar a alteração.</p>}
      {state.stale && <button className="admin-secondary-button" type="button" onClick={handleReloadStale}>Recarregar dados</button>}
      <fieldset className="admin-form-section" disabled={state.isSubmitting || state.confirmationPending || state.stale}><legend>Identificação</legend><div className="admin-form-grid">
        <label className="admin-form-field"><span>ID</span><input value={product.id} readOnly /></label>
        <label className="admin-form-field"><span>SKU</span><input value={product.sku} readOnly /></label>
        <label className="admin-form-field"><span>Status</span><input value={STATUS_LABELS[product.status]} readOnly /></label>
        <label className="admin-form-field"><span>Estoque</span><input value={inventoryLabel} readOnly /></label>
        <label className="admin-form-field"><span>Nome</span><input value={form.name} onChange={(e)=>update('name',e.target.value)} />{errors.name && <span className="admin-field-error">{errors.name}</span>}</label>
        <label className="admin-form-field"><span>Slug</span><input value={form.slug} readOnly={product.status !== 'draft'} onChange={(e)=>update('slug',e.target.value)} /><span className="admin-field-helper">O slug só pode ser alterado enquanto o produto está em rascunho.</span>{errors.slug && <span className="admin-field-error">{errors.slug}</span>}</label>
        <label className="admin-form-field"><span>Categoria</span><select value={form.categoryId} onChange={(e)=>update('categoryId',e.target.value)}>{state.categories.map((category)=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
        <label className="admin-form-field"><span>Venda</span><select value={form.saleType} onChange={(e)=>update('saleType',e.target.value)}><option value="bulk">A granel</option><option value="unit">Unidade</option></select></label>
        <label className="admin-form-field"><span>Preço (R$)</span><input inputMode="numeric" value={formatCurrencyInput(form.priceCents)} onChange={(e)=>{try{const value=parseCurrencyDigitsToCents(e.target.value);if(value!==null)update('priceCents',value)}catch{setErrors((current)=>({...current,price:'Valor muito alto.'}))}}} />{errors.price && <span className="admin-field-error">{errors.price}</span>}</label>
        <label className="admin-form-field"><span>Ordem</span><input type="number" min="0" value={form.sortOrder} onChange={(e)=>update('sortOrder',e.target.value)} onWheel={blurNumberInputOnWheel} /><span className="admin-field-helper">Define a posição relativa do produto no catálogo. Números menores aparecem primeiro. Ex.: 10, 20, 30...</span>{errors.sortOrder && <span className="admin-field-error">{errors.sortOrder}</span>}</label>
        <label><input type="checkbox" checked={form.isAvailable} onChange={(e)=>update('isAvailable',e.target.checked)} /> Disponível</label>
        <label><input type="checkbox" checked={form.isFeatured} onChange={(e)=>update('isFeatured',e.target.checked)} /> Destaque</label>
      </div></fieldset>
      <fieldset className="admin-form-section" disabled={state.isSubmitting || state.confirmationPending || state.stale}><legend>Conteúdo</legend><div className="admin-form-grid">
        <AdminEditorialFields form={form} idPrefix="admin-edit" onChange={update} />
      </div></fieldset>
      <AdminFormActionBar message={state.isSubmitting ? 'Salvando alterações...' : state.stale ? 'Dados desatualizados; recarregue antes de salvar novamente.' : Object.keys(errors).some((field) => errors[field]) ? 'Revise os campos destacados.' : ''}>
        <Link className="admin-secondary-button" to="/admin/products">Cancelar</Link>
        <button className="admin-primary-button" type="submit" disabled={state.isSubmitting || state.confirmationPending || state.stale}>{state.isSubmitting ? 'Salvando...' : 'Salvar alterações'}</button>
      </AdminFormActionBar>
    </form>
  </main>
}

export default CloudProductEditPage
