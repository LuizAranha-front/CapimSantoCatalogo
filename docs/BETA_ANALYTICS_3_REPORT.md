# BETA-ANALYTICS-3 — ADMIN AGGREGATES + DASHBOARD

Resultado: **PASS IMPLEMENTATION**, 2026-10-19. Implementação e regressões automatizadas aprovadas; não declara Beta readiness nem uso real/visual executado. BETA-ANALYTICS-4 não iniciado. PRE-PROD-5.7 pausado. Supabase ACTIVE LEGACY.

## Implementação e arquivos

Novos:

- `backend/db/migrations/170_admin_analytics.sql`
- `backend/db/tests/013_admin_analytics.sql`
- `backend/api/src/adminAnalyticsService.js`
- `backend/api/test/unit/adminAnalytics.test.js`
- `backend/api/test/integration/adminAnalytics.integration.test.js`
- `src/domain/adminAnalytics.js`
- `src/repositories/httpAdminAnalyticsRepository.js`
- `src/composition/createAdminAnalyticsComposition.js`
- `src/services/adminAnalyticsController.js`
- `src/pages/admin/AdminAnalyticsPage.jsx`
- `src/pages/admin/AdminAnalyticsPage.css`
- `tests/analytics/adminAnalytics.test.js`
- `docs/BETA_ANALYTICS_3_REPORT.md`

Modificados:

- `backend/api/src/app.js`
- `backend/db/migrate.sql`
- `backend/db/tests/002_restore_check.sql`
- `backend/scripts/localdb.ps1`
- `backend/scripts/localdb.sh`
- `backend/README.md`
- `src/App.jsx`
- `src/components/AdminNavigation.jsx`
- `src/domain/adminNavigation.js`
- `src/domain/adminAuthFlow.js`
- `docs/BETA_ANALYTICS_DESIGN.md`
- `docs/CATALOG_BETA_ROADMAP.md`
- `docs/PRIVACY_TECHNICAL_REVIEW.md`

Sem dependências novas ou alteração de manifests/lockfiles. Sem alteração de pedidos, pricing, inventory, idempotência, checkoutAttemptId, coleta pública ou adapters/migrations Supabase. PDF preexistente permanece untracked e intocado. Sem commit/push.

## Contratos SQL / API / UI

Migration 170: `api.admin_analytics_summary(uuid)` revalida o actor ativo pelo helper existente e chama `private.admin_analytics_snapshot(timestamptz)` com `statement_timestamp()`. A API obtém o actor da sessão, nunca da entrada do cliente. O helper permite testes determinísticos com relógio fixo, mas não tem EXECUTE para runtime/public/catalog_test. Owner catalog_owner, SECURITY DEFINER somente no entry point, search_path vazio, tabelas privadas sem CRUD runtime. Nenhum vínculo com orders e nenhuma consulta de PII.

GET autenticado `/api/admin/analytics`: `{ timezone, generatedAt, periods: { today, last7Days, last30Days } }`. Cada período: `{ from, to, traffic: { visits, uniqueVisitors }, checkout: { started, inProgress, abandoned, completed, terminalConversionRate, terminalAbandonmentRate } }`. Resposta limitada a três janelas; sem linhas individuais/hashes/IDs ou timestamps individuais. Metadados temporais são somente os limites das janelas e o instante da consulta. Query params não controlam actor, timezone, janela ou relógio.

Serviço valida/projeta DTO explícito e a rota tem schema de resposta. Contagens são inteiros seguros não negativos, visitantes não excedem visitas, estados somam started e taxas correspondem aos terminais. Dependência/DTO inválido retorna 503 seguro; actor inativo retorna 403. Headers no-store/nosniff/DENY e demais padrões admin preservados. GET segue autenticação de leitura existente; CSRF/Origin das escritas não foram alterados. O endpoint pode ler histórico mesmo com coleta desabilitada. Não há endpoint público de agregados.

Frontend: composição por driver → repository HTTP credentialed/no-store/timeout → mapper → controller → página protegida no AdminRouteGuard. Navegação oferece Métricas e login preserva retorno `/admin/analytics`. Não importa banco/Supabase na página. Em Supabase/default, indisponibilidade explícita sem HTTP escondido ou zeros simulados. Loading, retry, empty, unavailable e acesso recusado têm estados distintos. Atualização manual; respostas obsoletas são descartadas por geração; refresh/falha limpa snapshot anterior. Sem persistência de resultados, polling ou nova dependência.

## Semântica

- **Fuso:** America/Fortaleza, conforme roadmap e contratos administrativos anteriores. Browser/conexão não escolhem o dia civil.
- **Hoje:** meia-noite local até o instante da consulta.
- **7 dias:** meia-noite local de seis datas anteriores até a consulta, incluindo hoje parcial.
- **30 dias:** meia-noite local de 29 datas anteriores até a consulta, incluindo hoje parcial.
- **Limites:** `[from, generatedAt)`, inferior inclusivo e superior exclusivo. São janelas de calendário, não rolling 168/720 horas. Eventos futuros/exatamente no upper bound não entram. Períodos sobrepostos não devem ser somados.
- **Visitas:** registros com started_at dentro da janela. F5 continua regido pela sessão de visitas existente.
- **Dispositivos/navegadores únicos:** distinct visitor_hash por janela. IDs aleatórios aproximam navegadores/perfis, não pessoas identificadas, hardware comprovado ou fingerprint. Não usam IP, User-Agent ou referrer.
- **Funil:** coorte pelo started_at, estado no instante server-side da consulta. completed_at presente prevalece; sem conclusão, idade >=24h = abandoned, <24h = in_progress. Reutiliza exatamente o helper da fase 2. Conclusão tardia reclassifica a coorte original.
- **Conversão terminal:** completed / (completed + abandoned).
- **Abandono terminal:** abandoned / (completed + abandoned).
- **Sem base:** denominador zero retorna null; UI mostra “Sem base”. In-progress não participa do denominador. Zero real é 0%, não null. Taxas trafegam como frações [0,1].
- **Conclusão analytics:** pedido aceito pelo servidor, não pagamento, entrega, envio confirmado no WhatsApp nem status comercial completed. Best-effort pode subcontar; replay comercial não recupera completion perdida, conforme fase 2.

## Evidência automatizada

| Check | Resultado nesta fase |
|---|---|
| Frontend completo, `node --test tests/**/*.test.js` | **454/454**, zero falhas/skips |
| Analytics frontend incluído no full | **30/30**, 10 novos de admin |
| API unit, `npm test --prefix backend/api` | **54/54**, zero falhas/skips; 5 novos |
| Integrações sequenciais reais | **9/9**, zero falhas/skips; 1 nova |
| SQL 001/003/004/005/006/007/008/011/013 | **9 suítes PASS** |
| SQL analytics anterior | Visitas 13 assertivas; checkout 17 |
| SQL 013 | **26 assertivas + 2 testes negativos de actor**, PASS |
| Bootstrap PostgreSQL 17 vazio 000→170 | PASS em ambiente descartável |
| Build | PASS, 2 avisos conhecidos INEFFECTIVE_DYNAMIC_IMPORT |
| Lint | PASS |
| Catálogo | 0 erros / 0 warnings |
| Audit frontend / backend | 0 vulnerabilidades em todas as severidades |
| Diff check | PASS; avisos de normalização LF→CRLF não são erros |

SQL 013 cobre zeros, uniqueVisitors, limites de hoje/7/30 dias (incluindo um microssegundo antes), upper bound e futuro excluídos, timezone de conexão diferente, coorte checkout, limite exato 24h, conclusão tardia, taxas, grants/owner/search_path, CRUD privado negado, clock helper negado e actor ausente/inativo. Fixtures sintéticas, rollback ao final.

API unit cobre autenticação antes da query, actor proveniente da sessão, schema/projeção de saída, logs sem dados, falha de DB, DTO inconsistente e base zero. Integração usa PostgreSQL, Argon2 e cookies reais via Fastify injection: login → aggregate 200 → inativação 403 → logout com Origin/CSRF → 401. Regressões anteriores de criação/replay/fail-soft de pedidos continuam aprovadas.

Frontend cobre repository/composição, projeção/validação, classificação de erros, null versus 0%, rótulos, períodos, estados do controller, cancelamento/race de cargas e guard/retorno de login. Verificação de wiring JSX é estática; não substitui interação visual.

Banco de teste exclusivo: container `capim-analytics-three-final-20261019`, loopback 55436, tmpfs 512 MiB/0,5 CPU, encerrado ao final. Não usado o runtime persistente 55432. Audits somente registry.npmjs.org, sem install/update/audit fix. Nenhum recurso Cloud/Supabase/DNS/PROD alterado. Restore completo e benchmark de capacidade não foram repetidos nesta fase; verifier geral 002 foi estendido para reconhecer o novo entry point.

## Limitações e próximos gates

Nenhuma ferramenta de navegador disponível nesta sessão: smoke visual/real-use não executado. BETA-ANALYTICS-4 continua exigindo validação posterior de uso real antes do freeze. Migration 170 ainda precisa ser aplicada ao ambiente persistente pretendido antes do uso manual; este trabalho a aplicou somente em testes descartáveis.

Consultas usam índices de started_at existentes e janelas fixas, mas custo cresce com volume de eventos dos últimos 30 dias; não há promessa de tempo constante nem benchmark com volume produtivo. Retenção raw, legal/consent/DNT, metric pollution/abuse, capacidade e rotação HMAC continuam decisões antes do Beta. Não iniciado nenhum trabalho da fase 4. Beta público bloqueado, PRE-PROD-5.7 pausado, Supabase ACTIVE LEGACY.
