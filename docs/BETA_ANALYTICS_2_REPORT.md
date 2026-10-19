# BETA-ANALYTICS-2 REPORT — CHECKOUT FUNNEL FOUNDATION

Classificação: **COMPLETE / PASS IMPLEMENTATION** — fechamento em 2026-10-19 após smoke real informado pelo usuário e revalidação automatizada.

## 1. Arquivos criados/modificados nesta fase

Novos:

- `src/services/checkoutAnalyticsSession.js`
- `src/composition/createCheckoutAnalyticsComposition.js`
- `tests/analytics/checkoutAnalytics.test.js`
- `backend/api/test/unit/checkoutAnalytics.test.js`
- `backend/api/test/integration/checkoutAnalytics.integration.test.js`
- `backend/db/migrations/160_checkout_analytics.sql`
- `backend/db/tests/011_checkout_analytics.sql`
- `backend/db/tests/012_checkout_analytics_restore.sql`
- `docs/BETA_ANALYTICS_2_REPORT.md`

Modificados (incluindo arquivos da fase 1 ainda untracked no início):

- `src/pages/CheckoutPage.jsx`
- `src/services/publicCheckout.js`
- `src/repositories/httpOrderRepository.js`
- `src/repositories/httpAnalyticsRepository.js`
- `backend/api/src/analyticsService.js`
- `backend/api/src/publicOrderService.js`
- `backend/api/src/app.js`
- `backend/db/migrate.sql`
- `backend/db/tests/002_restore_check.sql`
- `backend/scripts/localdb.ps1`
- `backend/scripts/localdb.sh`
- `backend/README.md`
- `docs/BETA_ANALYTICS_DESIGN.md`
- `docs/PRIVACY_TECHNICAL_REVIEW.md`
- `docs/CATALOG_BETA_ROADMAP.md`

Nenhum manifest, lockfile, adapter/migration Supabase, SQL comercial ou PDF foi alterado nesta fase. Nenhuma dependência nova.

## 2–18. Arquitetura e contratos

| Item | Implementação e decisões |
|---|---|
| 2. Arquitetura | CheckoutPage aciona módulo isolado → composition HTTP → analytics repository → Fastify → SQL privado EXECUTE-only. Conclusão fica no serviço servidor de orders, após sucesso comercial. |
| 3. Start | Entrada efetiva em checkout com canSubmit: dados Cloud válidos, carrinho hidratado/não vazio, itens compráveis e inventory consistente. Catálogo/adicionar item/vazio não iniciam. |
| 4. Storage | sessionStorage capimSantoCheckoutAnalytics: apenas attemptId UUID v4 aleatório e createdAt local. F5/review/edit/navegação preservam. Nova aba independente pode gerar novo; aba duplicada/opener pode copiar storage. Nova entrada após >24h gira ID; fluxo já aberto permanece estável para conclusão tardia. Sucesso limpa tentativa; falha preserva. |
| 5. Schema | private.analytics_checkout_attempts: id, attempt_hash UNIQUE, visitor_hash, visit_hash, started_at, completed_at nullable, created_at. Índices em início e conclusão parcial. Sem order_id/order_code/cart/preço/PII. |
| 6. HMAC/privacy | Mesmo ANALYTICS_HMAC_SECRET e domínios visitor:/visit:/checkout:. Apenas digests de 32 bytes e timestamps no banco. Nenhum fingerprint/IP tracking. |
| 7. Start endpoint | POST /api/analytics/checkout/start, três UUID v4, 256 bytes, extras rejeitados, 204 vazio e erros seguros 400/413/503. START duplicado é no-op SQL. |
| 8. Autoridade de conclusão | Nenhuma rota pública complete. Servidor tenta completar somente após sucesso SQL de uma criação nova. Função SQL só atualiza tentativa existente ainda não concluída. |
| 9. Integração orders | Metadata opcional checkoutAttemptId ao lado de order/challengeToken; completion em query separada após commit comercial. Não cria START ausente. |
| 10. Idempotência | Somente order chega a local5_create_order; canonical material/hash/snapshots/preço/inventory intactos. IDs analytics diferentes no replay não causam conflito, nova quota ou novo pedido. |
| 11. Fail-soft | Start/network/storage/crypto falhos não bloqueiam checkout. Completion DB falha não faz rollback, false failure, recriação ou novo inventory effect. Sem outbox/framework/retry infinito. Metadata inválida em orders é ignorada. |
| 12. Classificação | private.analytics_checkout_state define completed se completed_at existe; caso contrário abandoned em idade >=24h, senão in_progress. Sem aggregate endpoint. |
| 13. Abandono 24h | Derivado em consulta por tempo server-side, inclusive limite exato. Sem job ou flag irreversível. |
| 14. Conclusão tardia | Abandoned pode passar a completed após pedido novo efetivo; histórico pode ser reclassificado retroativamente. |
| 15. Fórmulas futuras | Coorte pelo started_at, boundaries America/Fortaleza; terminal eligible=completed+abandoned. Conversion=completed/terminal; abandonment=abandoned/terminal; in_progress excluído; denominador zero=null/sem base. completed/all started exige rótulo distinto. |
| 16. Abuso | Public START pode inflar números; corpo/IDs/timeouts/UNIQUE limitam operação, não provam humano. Limiter global analytics ainda pendente da fase 4; não compartilha quotas de orders/auth. Sem CAPTCHA para start. |
| 17. Logging/privacy | Somente eventos analytics_checkout_started/start_failed/completed/completion_failed, sem identificadores, hashes, payload/PII. Retenção raw e review legal continuam decisões antes do Beta; nenhuma conclusão jurídica nova. |
| 18. Driver | HTTP usa composição explícita. Supabase/default é no-op, sem storage analytics ou HTTP escondido; checkout comercial legacy intacto. |

### Decisão explícita de replay e aproximação

Completion comercial em replay é **no-op de analytics**, usando o flag `replay` já retornado pela função comercial. Reexecutar completion pelo novo attemptId recebido em replay permitiria contar dois checkouts pelo mesmo pedido sem uma associação persistida. A escolha mantém uma conversão quando a primeira completion funciona, sem introduzir order linkage. Se a primeira completion falhar, replay não a recupera e pode haver subcontagem. Também pode subcontar quando START ainda não persistiu/fracassou, ou quando IDs/storage estão indisponíveis. Não se promete exactly-once. Qualquer recuperação futura por replay exige decisão específica sobre deduplicação/associação.

## 19–22. Testes específicos e regressão comercial

| Item | Evidência |
|---|---|
| 19. Cliente | **20/20 analytics**, sendo 10 novos: entrada válida/vazia, F5/StrictMode/remount/review-edit, tabs independentes, expiração 24h e fluxo aberto, limpeza em sucesso, falhas de storage/repository, composição HTTP/legacy, isolamento material/key no retry e wiring do componente. |
| 20. API | **49/49 unitários**, sendo 5 novos para start/hash/duplicação/validação/tamanho/logs, DB start failure, completion/missing/failure, replay com outro ID e falhas comerciais/Turnstile/quota/inventory/material. |
| 21. SQL | **8 suítes PASS**: 001/003/004/005/006/007/008/011. A nova 011 contém 17 assertivas: starts repetidos, visitantes, completions/unknown, timestamps, schema hash-only, CRUD negado, A/B/C/D, limite exato 24h e conclusão tardia. |
| 22. Orders | **8/8 integrações reais**, incluindo a nova start→order→completion, 3 starts concorrentes por tentativa, mesmo pedido com metadata diferente sem quota extra/conflito comercial, conflito verdadeiro quando material muda e pedido persistido apesar de falha de completion. Logs sem IDs/digests. |

Sem alteração de Turnstile, limiter, pricing, inventory, canonical hash, status comercial, auth ou cookies. As suítes existentes dessas fronteiras passaram. Replay não duplica conversão nem pedido; tentativas com conclusão inexistente/erro permanecem disponíveis para classificação derivada como in_progress/abandoned.

## 23. Performance

Smoke leve executado pela integração de rotas Fastify (`app.inject`) em container Node 24 com **384 MiB / 0,5 CPU**, ligado ao PostgreSQL 17 descartável com **512 MiB / 0,5 CPU**. Total limitado: **896 MiB / 1 CPU**. Teste end-to-end de backend start/order/completion/replay/failure aprovado em **2397,28 ms** (duração do teste inteiro, não latência por request), processo total **4145,64 ms**, OOM=false em ambos.

Não é benchmark de VM inteira/OS nem prova de browser/socket HTTP externo. Start é um INSERT por índice UNIQUE; completion é UPDATE por attempt_hash UNIQUE com condição completed_at is null. Sem N+1, sem scan por customer/order/cart e sem benchmark PRE-PROD-5.6 repetido.

## 24. Bootstrap e restore

Bootstrap 000→160 em banco PostgreSQL 17 vazio no container novo `capim-analytics-two-verification`, tmpfs e loopback 55435, sem reset de banco preexistente. Oito suítes SQL e oito integrações passaram. Nenhuma conexão/mutação Supabase.

Fixtures de restore: duas tentativas sintéticas, uma completed e uma in_progress. pg_dump -Fc completo → novo banco capim_checkout_restore → pg_restore → teste 012: **PASS** para contagens, timestamps, EXECUTE-only e replay de START/completion. Verifier geral 002 também reconhece os novos objetos. Analytics continua sem autoridade comercial e não pode ser requisito de recuperação dos pedidos.

## 25–26. Audits e regressão completa

| Gate | Resultado |
|---|---|
| Frontend full (Analytics/Auth/Public Catalog/Cart/Orders/Admin Catalog/Admin Orders) | **444/444**, zero skips |
| Analytics cliente (incluído no full) | **20/20** |
| API unit | **49/49**, zero skips |
| API integration sequencial | **8/8**, zero skips |
| SQL | **8 suítes PASS** |
| Restore checkout específico | **PASS** |
| Smoke limitado 896 MiB | **PASS**, sem OOM |
| Frontend audit | **0 vulnerabilidades** |
| Backend audit | **0 vulnerabilidades** |
| validate:catalog | **0 erros / 0 warnings** |
| build | **PASS**, dois avisos existentes INEFFECTIVE_DYNAMIC_IMPORT em backendConfig/repositories index |
| lint | **PASS**, sem warnings |
| git diff --check | **PASS**, avisos Git de normalização LF→CRLF |

Audits exclusivamente no registry.npmjs.org autorizado; sem audit fix, npm update ou novas instalações. Integrações sequenciais preservam o contorno da interferência de fixtures legadas já documentada na fase 1.

## 27. Smoke manual/browser — PASS (2026-10-19)

Evidência fornecida pelo usuário, não observada novamente pelo executor automatizado. Todos os 15 resultados reportados são PASS:

1. Checkout público abriu com sucesso.
2. POST /api/analytics/checkout/start retornou 204.
3. capimSantoCheckoutAnalytics existia em sessionStorage.
4. F5 preservou o mesmo checkoutAttemptId.
5. F5 pôde repetir checkout/start; mesma tentativa idempotente, resposta 204.
6. Review → Edit → Review preservou o mesmo checkoutAttemptId.
7. Com Fastify intencionalmente parado, o envio do pedido falhou normalmente.
8. Nenhum falso sucesso de pedido foi exibido.
9. A tentativa analytics continuou armazenada após a falha comercial.
10. Exatamente a mesma tentativa permaneceu ativa após essa falha.
11. Fastify foi reiniciado no mesmo ambiente e com os mesmos secrets analytics/auth.
12. O envio do pedido após recuperação teve sucesso.
13. Sucesso foi exibido somente após sucesso da requisição comercial real.
14. A tentativa anterior foi limpa somente após criação bem-sucedida do pedido.
15. Um checkout independente subsequente gerou novo checkoutAttemptId.

### Ambiente do smoke

Segundo o usuário, o 404 inicial ocorreu porque ANALYTICS_ENABLED estava desabilitado naquele processo. Após habilitação, a rota retornou 503: o runtime persistente capim_santo_local, PostgreSQL Docker em 127.0.0.1:55432, não havia recebido 150_anonymous_visit_analytics.sql e 160_checkout_analytics.sql. Todos os objetos analytics verificados estavam ausentes antes da aplicação. Depois das migrations, foram confirmados:

- private.analytics_visits;
- api.record_analytics_visit(bytea,bytea);
- private.analytics_checkout_attempts;
- api.start_analytics_checkout(bytea,bytea,bytea);
- api.complete_analytics_checkout(bytea).

O smoke passou após a correção: configuração/schema local desatualizado, não falha de implementação. Este fechamento não reaplicou migrations ao runtime 55432 nem alterou privilégios privados.

### Revalidação automatizada em 2026-10-19

Frontend **444/444** (inclui **20/20 analytics**), API unit **49/49**, integrações sequenciais **8/8**, sem falhas/skips. **8 suítes SQL PASS** (001/003/004/005/006/007/008/011), incluindo visitas **13 assertivas** e checkout **17 assertivas**. Bootstrap e SQL/integrações em PostgreSQL 17 descartável separado, loopback 55436, encerrado ao final. A primeira inicialização encontrou corrida de prontidão no executor temporário; aguardar prontidão TCP resolveu e a execução completa passou, sem mudança no produto.

Build PASS com dois avisos existentes INEFFECTIVE_DYNAMIC_IMPORT; lint PASS; validate:catalog **0 erros/0 warnings**. Audits frontend/backend via registry.npmjs.org: **0 vulnerabilidades em todas as severidades**. Sem install/update/audit fix. Restore e smoke de recursos das seções 23–24 são evidências anteriores, não reexecutadas neste fechamento.

Inspeção dos contratos e regressões confirmam analytics sem PII/conteúdo do carrinho: apenas identificador interno, digests HMAC e timestamps. checkoutAttemptId permanece metadata analytics-only, fora do material canônico/idempotência/preço/inventory. Analytics continua fail-soft e sucesso comercial é autoritativo. completed sobrepõe abandono; sem conclusão, >=24h = abandoned e <24h = in_progress. Limite exato e conclusão tardia foram validados por SQL, não por espera de 24h no browser.

O smoke manual cobre indisponibilidade/recuperação do Fastify; outras falhas/fronteiras são sustentadas pelos testes automatizados. A rodada posterior de uso real da fase 4 continua obrigatória antes do feature freeze.

## 28–30. Roadmap, Git e próxima fase

BETA-ANALYTICS-1 = COMPLETE/PASS IMPLEMENTATION. BETA-ANALYTICS-2 = COMPLETE/PASS IMPLEMENTATION em 2026-10-19. Supabase permanece ACTIVE LEGACY. Fases 3/4 não iniciadas; PRE-PROD-5.7 pausado; Beta público bloqueado. Retenção/legal/consent/DNT/pollution continuam pendentes antes do público.

Git status conferido, alterações preexistentes preservadas e PDF `docs/Envelope 745 - Contrato 715-Original.pdf` intocado. Sem commit/push/reset/rebase. Nenhuma mutação Cloud/PROD/DNS/Supabase. Manifests/lockfiles sem diff nesta fase. Containers descartáveis de teste são encerrados após verificação; nenhuma instância preexistente é parada.

Escopo proposto BETA-ANALYTICS-3, somente sob nova autorização após o gate correspondente: consultas administrativas autenticadas e UI de visitas/funil com coortes, estados e denominadores explícitos em America/Fortaleza. Sem pagamento, exposição pública de counts, PII ou ampliação de autoridade do browser. Nenhuma implementação da fase 3 foi iniciada.
