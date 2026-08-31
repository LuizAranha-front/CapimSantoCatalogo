import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAdminProductCreate } from '../../hooks/useAdminProductCreate'
import {
  POSTGRES_INTEGER_MAX,
  validateAndMapAdminProductCreateInput,
} from '../../domain/adminProductCreateInput'
import { createSlug } from '../../utils/createSlug'
import { formatCurrencyInput } from '../../utils/formatCurrencyInput'
import { parseCurrencyDigitsToCents } from '../../utils/parseCurrencyDigitsToCents'
import { blurNumberInputOnWheel } from '../../utils/blurNumberInputOnWheel'
import AdminToast from '../../components/AdminToast'
import AdminFormActionBar from '../../components/AdminFormActionBar'
import AdminEditorialFields from '../../components/AdminEditorialFields'
const initialForm = {
  name: '', slug: '', categoryId: '', saleType: 'bulk', priceCents: 0,
  isAvailable: true, isFeatured: false, sortOrder: '', imagePrimary: '',
  shortDescription: '', description: '', usageSuggestion: '', properties: '',
  cautions: '', ingredients: '', glutenStatement: '',
}

function CloudProductCreatePage() {
  const navigate = useNavigate()
  const { categories, isLoading, loadError, isSubmitting, submitError,
    confirmationPending, reload, submit } = useAdminProductCreate({ navigate })
  const [form, setForm] = useState(initialForm)
  const [errors, setErrors] = useState({})
  const [slugManual, setSlugManual] = useState(false)
  const [toast, setToast] = useState(null)
  const closeToast = useCallback(() => setToast(null), [])
  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined, form: undefined }))
  }
  const handleSubmit = async (event) => {
    event.preventDefault()
    const validation = validateAndMapAdminProductCreateInput(form, categories)
    if (validation.input === null) {
      setErrors(validation.errors)
      setToast({ type: 'info', message: 'Revise os campos destacados.' })
      return
    }
    await submit(validation.input)
  }
  useEffect(() => {
    if (submitError) setToast({ type: 'error', message: 'Não foi possível criar o produto.' })
  }, [submitError])
  if (isLoading) return <main className="admin-products-page"><section className="empty-state" role="status"><h1>Carregando criação de produto...</h1></section></main>
  if (loadError) return <main className="admin-products-page"><section className="empty-state" role="alert"><h1>Não foi possível carregar os dados Cloud.</h1><button className="admin-primary-button" onClick={reload}>Atualizar</button></section></main>
  return <main className="admin-products-page">
    <AdminToast toast={toast} onClose={closeToast} />
    <header className="admin-form-header"><div><p className="admin-eyebrow">Administração Cloud</p><h1>Novo produto</h1><p className="admin-local-notice">O produto será criado como rascunho. O estoque iniciará como não controlado.</p></div></header>
    <form className="admin-product-form" onSubmit={handleSubmit} noValidate>
      {confirmationPending && <p className="admin-form-error" role="alert">O produto pode ter sido criado, mas a confirmação da listagem falhou. Volte para a lista e atualize antes de tentar novamente.</p>}
      {submitError && <p className="admin-form-error" role="alert">{submitError.code === 'CATEGORY_NOT_FOUND' ? 'Selecione uma categoria válida.' : 'Não foi possível criar o produto. Revise os dados.'}</p>}
      <fieldset className="admin-form-section" disabled={isSubmitting || confirmationPending}><legend>Produto</legend><div className="admin-form-grid">
        <label className="admin-form-field admin-form-field-wide"><span>Nome</span><input value={form.name} onChange={(e) => { const name=e.target.value; setForm((c)=>({...c,name,slug:slugManual?c.slug:createSlug(name)})) }} />{errors.name && <span className="admin-field-error">{errors.name}</span>}</label>
        <div className="admin-form-field"><span>ID / SKU</span><span>Gerados pelo backend</span></div>
        <label className="admin-form-field"><span>Slug</span><input value={form.slug} onChange={(e)=>{setSlugManual(true);update('slug',e.target.value)}} /><span className="admin-field-helper">{slugManual ? 'Slug definido manualmente.' : 'Gerado automaticamente a partir do nome. Você pode editar este valor.'}</span>{errors.slug && <span className="admin-field-error">{errors.slug}</span>}</label>
        <label className="admin-form-field"><span>Categoria</span><select value={form.categoryId} onChange={(e)=>update('categoryId',e.target.value)}><option value="">Selecione</option>{categories.map((c)=><option key={c.id} value={c.id}>{c.name}</option>)}</select>{errors.categoryId && <span className="admin-field-error">{errors.categoryId}</span>}</label>
        <label className="admin-form-field"><span>Venda</span><select value={form.saleType} onChange={(e)=>update('saleType',e.target.value)}><option value="bulk">A granel</option><option value="unit">Unidade</option></select></label>
        <label className="admin-form-field">
          <span>Preço (R$)</span>
          <input
            inputMode="numeric"
            value={formatCurrencyInput(form.priceCents)}
            onChange={(event) => {
              try {
                const value = parseCurrencyDigitsToCents(event.target.value)
                if (value !== null) update('priceCents', value)
              } catch {
                setErrors((current) => ({ ...current, price: 'Valor muito alto.' }))
              }
            }}
          />
          {errors.price && <span className="admin-field-error">{errors.price}</span>}
        </label>
        <label className="admin-form-field"><span>Ordem</span><input type="number" min="0" max={POSTGRES_INTEGER_MAX} value={form.sortOrder} onChange={(e)=>update('sortOrder',e.target.value)} onWheel={blurNumberInputOnWheel} /><span className="admin-field-helper">Define a posição relativa do produto no catálogo. Números menores aparecem primeiro. Ex.: 10, 20, 30...</span>{errors.sortOrder && <span className="admin-field-error">{errors.sortOrder}</span>}</label>
        <label className="admin-form-field"><span><input type="checkbox" checked={form.isAvailable} onChange={(e)=>update('isAvailable',e.target.checked)} /> Disponível</span></label>
        <label className="admin-form-field"><span><input type="checkbox" checked={form.isFeatured} onChange={(e)=>update('isFeatured',e.target.checked)} /> Destaque</span></label>
      </div></fieldset>
      <fieldset className="admin-form-section" disabled={isSubmitting || confirmationPending}><legend>Conteúdo</legend><div className="admin-form-grid">
        <AdminEditorialFields form={form} idPrefix="admin-create" onChange={update} />
      </div></fieldset>
      <p role="note">Estoque: não controlado. Configuração disponível em etapa posterior.</p>
      <AdminFormActionBar message={isSubmitting ? 'Criando produto...' : Object.keys(errors).some((field) => errors[field]) ? 'Revise os campos destacados.' : ''}>
        <Link className="admin-secondary-button" to="/admin/products">Voltar</Link>
        <button className="admin-primary-button" type="submit" disabled={isSubmitting || confirmationPending}>{isSubmitting ? 'Criando...' : 'Criar produto'}</button>
      </AdminFormActionBar>
    </form>
  </main>
}
export default CloudProductCreatePage
