const EDITORIAL_FIELDS = [
  {
    field: 'imagePrimary',
    label: 'Imagem principal',
    helper: 'Caminho ou URL da imagem principal do produto.',
  },
  { field: 'shortDescription', label: 'Descrição curta' },
  { field: 'description', label: 'Descrição' },
  { field: 'usageSuggestion', label: 'Sugestão de uso' },
  {
    field: 'properties',
    label: 'Propriedades',
    helper: 'Digite um item por linha.',
  },
  {
    field: 'cautions',
    label: 'Cuidados e advertências',
    helper: 'Digite um item por linha.',
  },
  {
    field: 'ingredients',
    label: 'Ingredientes',
    helper: 'Digite um item por linha.',
  },
  {
    field: 'glutenStatement',
    label: 'Declaração sobre glúten',
    helper: 'Ex.: Contém glúten, Não contém glúten ou Pode conter glúten.',
  },
]

function AdminEditorialFields({ form, idPrefix, onChange }) {
  return EDITORIAL_FIELDS.map(({ field, label, helper }) => {
    const inputId = `${idPrefix}-${field}`
    const helperId = helper ? `${inputId}-helper` : undefined
    return (
      <div className="admin-form-field admin-form-field-wide" key={field}>
        <label className="admin-field-label" htmlFor={inputId}>{label}</label>
        <textarea
          id={inputId}
          value={form[field]}
          aria-describedby={helperId}
          onChange={(event) => onChange(field, event.target.value)}
        />
        {helper && <p className="admin-field-helper" id={helperId}>{helper}</p>}
      </div>
    )
  })
}

export default AdminEditorialFields
