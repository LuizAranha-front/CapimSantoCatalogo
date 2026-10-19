import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AdminNavigation from '../../components/AdminNavigation.jsx'
import { createAdminAnalyticsController } from '../../services/adminAnalyticsController.js'
import { ANALYTICS_PERIODS, getAnalyticsRows } from '../../domain/adminAnalytics.js'
import './AdminAnalyticsPage.css'

export default function AdminAnalyticsPage() {
  const [controller] = useState(() => createAdminAnalyticsController())
  const [state, setState] = useState(controller.getState)
  useEffect(() => {
    const unsubscribe = controller.subscribe(setState)
    void controller.load()
    return () => { unsubscribe(); controller.cancelPending() }
  }, [controller])
  return (
    <main className="admin-page admin-analytics-page">
      <AdminNavigation />
      <header className="admin-page-header">
        <h1>Métricas do catálogo</h1>
        <p>Visitas e funil de checkout. Dispositivos/navegadores são aproximados, não pessoas identificadas.</p>
        <button className="admin-secondary-button" disabled={state.status === 'loading'} onClick={() => void controller.load()}>Atualizar</button>
      </header>
      {state.status === 'loading' && <section className="empty-state" role="status">Carregando métricas...</section>}
      {state.status === 'unavailable' && <section className="empty-state" role="status">Métricas indisponíveis neste ambiente.</section>}
      {state.status === 'error' && <section className="empty-state" role="alert">
        <p>{state.error?.code === 'AUTH_REQUIRED' ? 'Sessão expirada ou acesso negado. Entre novamente.' : 'Não foi possível carregar as métricas.'}</p>
        {state.error?.code === 'AUTH_REQUIRED' ? <Link to="/admin/login" state={{ adminReturnTo: '/admin/analytics' }}>Entrar</Link>
          : <button className="admin-primary-button" onClick={() => void controller.load()}>Tentar novamente</button>}
      </section>}
      {state.data && <>
        <p>Fuso: America/Fortaleza. Períodos incluem hoje e os 6 ou 29 dias anteriores, até a consulta no servidor.</p>
        <p>Consulta: {new Date(state.data.generatedAt).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })}.</p>
        {state.status === 'empty' && <p role="status">Nenhuma atividade registrada nos períodos consultados.</p>}
        <div className="admin-analytics-periods">
          {ANALYTICS_PERIODS.map(({ key, label }) => <section className="admin-analytics-period" key={key} aria-label={label}>
            <h2>{label}</h2>
            <dl>{getAnalyticsRows(state.data.periods[key]).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
          </section>)}
        </div>
        <section className="admin-analytics-notes">
          <h2>Como interpretar</h2>
          <p>Checkout concluído / pedido enviado significa pedido aceito pelo servidor. Não significa pagamento, entrega ou conclusão comercial do pedido, nem envio confirmado no WhatsApp.</p>
          <p>Conversão terminal = concluídos ÷ (concluídos + abandonados). Abandono terminal = abandonados ÷ (concluídos + abandonados). Tentativas em andamento ficam fora dessas taxas. Sem tentativas terminais, mostramos “Sem base”.</p>
          <p>Sem conclusão após 24 horas, a tentativa é abandonada. Uma conclusão posterior prevalece e pode mudar métricas anteriores. As tentativas são agrupadas pela data de início.</p>
          <p>Contagens aproximadas e de melhor esforço: limpar armazenamento, trocar navegador e falhas de registro podem alterar os números. Ausência de registros não comprova ausência de uso.</p>
        </section>
      </>}
    </main>
  )
}
