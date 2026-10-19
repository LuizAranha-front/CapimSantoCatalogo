# BETA-ANALYTICS-1 REPORT — ANONYMOUS VISIT FOUNDATION

Classificação atual: **PASS IMPLEMENTATION** — BETA-ANALYTICS-1-FIX1 removeu os achados confirmados com updates mínimos e regressão completa aprovada. Frontend e backend: zero vulnerabilidades. O histórico da implementação e do audit inicial permanece abaixo; o relatório FIX1 ao final registra versões, arquivos e validações atuais. Beta público continua bloqueado pelos gates futuros; BETA-ANALYTICS-2 não foi iniciado.

## 1. Arquivos alterados

Novos:

- `src/services/analyticsSession.js`
- `src/services/analyticsTracker.js`
- `src/repositories/httpAnalyticsRepository.js`
- `src/composition/createAnalyticsComposition.js`
- `tests/analytics/analytics.test.js`
- `backend/api/src/analyticsService.js`
- `backend/api/test/unit/analytics.test.js`
- `backend/api/test/integration/analytics.integration.test.js`
- `backend/db/migrations/150_anonymous_visit_analytics.sql`
- `backend/db/tests/008_analytics_visits.sql`
- `backend/db/tests/009_analytics_smoke_restore.sql`
- `backend/db/tests/010_analytics_restore_check.sql`
- `docs/BETA_ANALYTICS_DESIGN.md`
- `docs/BETA_ANALYTICS_1_REPORT.md`

Modificados:

- `src/main.jsx`
- `package.json`
- `backend/api/.env.example`
- `backend/api/src/config.js`
- `backend/api/src/app.js`
- `backend/api/test/unit/config.test.js`
- `backend/db/migrate.sql`
- `backend/db/tests/002_restore_check.sql`
- `backend/scripts/localdb.ps1`
- `backend/scripts/localdb.sh`
- `backend/README.md`
- `docs/PRIVACY_TECHNICAL_REVIEW.md`
- `docs/CATALOG_BETA_ROADMAP.md`

Na implementação inicial, nenhuma dependência foi adicionada e nenhum lockfile ou arquivo Supabase foi alterado. FIX1 altera os lockfiles e o pin Fastify conforme relatório ao final. O PDF previamente untracked `docs/Envelope 745 - Contrato 715-Original.pdf` foi preservado.

## 2–18. Arquitetura e contratos

| Item | Entrega / fronteira |
|---|---|
| 2. Arquitetura | Sessão/tracker → repository HTTP → Fastify service → entry point SQL → private state; regras separadas da UI. |
| 3. Visitante | UUID v4 criptograficamente aleatório por browser/profile. Aproximação, não aparelho físico/pessoa. Limpeza, modo privado e profiles podem recontar. |
| 4. Visita | Sessão de navegação, não F5 ou page view. Uma row por visit_hash. |
| 5. Sessionização | Nova visita sem sessão válida ou após >=30 minutos sem atividade; horário client apenas local, servidor autoritativo no banco. |
| 6. Storage | `capimSantoAnalyticsVisitor` e `capimSantoAnalyticsSession`; storage/crypto indisponível desabilita registro silenciosamente. |
| 7. HMAC | SHA256, secret dedicado, domínios visitor:/visit:, UUID lowercase, startup rejeita reuse de secrets críticos/senha DB. |
| 8. Schema | private.analytics_visits, identity ID, hashes bytea 32, UNIQUE visit_hash, índices visitor_hash/started_at, três timestamptz server-side. |
| 9. Privilégios | SECURITY DEFINER/search_path vazio; runtime somente EXECUTE, sem CRUD privado ou sequence. |
| 10. Endpoint | POST /api/analytics/visit, dois UUID v4, corpo 256 bytes, extras rejeitados, 204 vazio, erros mínimos 400/413/503. |
| 11. Fail-soft | Sem UI de erro, retry automático ou dependência comercial; fetch aborta em 3s e omite credentials/referrer. Falha pode subcontar. |
| 12. Abuse/pollution | Validação, corpo/timeouts limitados, índice único. Sem bucket global nesta fundação sem tráfego; avaliar antes do Beta em fase 4. IDs novos maliciosos podem inflar métricas e custo. Nunca autoridade de security/billing/fraud. |
| 13. Privacidade | Sem PII intencional, IP tracking, fingerprint, SDK terceiro, publicidade ou associação customer/admin. Legal/consent/DNT exigem decisão externa. |
| 14. Logging | Eventos fixos recorded/invalid_payload/dependency_failure, sem payload/IDs/hashes/headers/exceções. Completion log genérico omitido na rota. |
| 15. Drivers | HTTP explícito; Supabase/default não toca storage analytics nem envia HTTP. Backend opt-in ANALYTICS_ENABLED, false por default. |
| 16. Checkout futuro | checkoutAttemptId aleatório, associação técnica pseudônima e início server-side; conclusão exclusivamente confirmada pela criação de pedido no servidor. Não implementado. |
| 17. Abandono futuro | Sem pedido e idade <24h: em andamento; >=24h: abandonado. Pedido efetivamente criado: checkout concluído. Derivar por consulta, sem confundir com completed comercial. |
| 18. Retenção | ANALYTICS RAW RETENTION — DECISION REQUIRED BEFORE PUBLIC BETA. 90 dias é candidato técnico, não decisão/obrigação jurídica. |

Limitações documentadas: leitura passiva pode expirar, abas simultâneas podem disputar criação de IDs, falha HTTP não é reenviada automaticamente, rotação de secret quebra continuidade. `last_seen_at` permanece o horário inicial, sem promessa de presença em tempo real. Relatórios futuros usarão America/Fortaleza.

## 19–22. Testes específicos

| Item | Evidência executada |
|---|---|
| 19. Cliente | 10/10: criação/reuso visitor, sessão, F5/navegação, timeout exato 30min, atividade/clock rollback, estado corrompido, StrictMode equivalente start/stop/start e remount, storage/crypto indisponível, fail-soft HTTP, isolamento Supabase/default/HTTP e listeners. |
| 20. API | 5 testes novos de serviço/rota + 1 de configuração, todos aprovados dentro de 43/43 unitários. Integração analytics real aprovada, com 12 chamadas concorrentes do mesmo visitId, normalização/HMAC, payload inválido/extras/tamanho, DB failure, logs sanitizados e endpoint disabled. |
| 21. SQL | Sete suítes locais aprovadas: 001, 003, 004, 005, 006, 007, 008. As cinco suítes históricas numeradas imprimiram 81 PASS; 007 passou seu gate composto. 008 passou 13 assertivas explícitas, além das chamadas EXECUTE como runtime. Não são as antigas suítes SQL Supabase; elas não foram executadas. |
| 22. Unicidade | Visitor A com visitas 1/2 + B com visita 3 = 3 rows e 2 hashes distintos. Repetição, concorrência e visitante conflitante não alteram a associação original. Schema contém somente seis campos, digests de 32 bytes e horários server-side; raw IDs ausentes. |

## 23. Performance

Smoke leve, sem repetir benchmark PRE-PROD-5.6:

- PostgreSQL 17 em container descartável: limite 512 MiB / 0,5 CPU; Fastify em imagem oficial Node 24 bookworm-slim: 384 MiB / 0,5 CPU, old-space 192 MiB. Total dos limites: **896 MiB / 1 CPU**; não é prova de toda a VM/OS de 1 GiB.
- 100 POSTs HTTP = 50 visitas novas + 50 replays, concorrência 5; todos 204. Tempos das chamadas de criação: p50 **3,70 ms**, p95 **87,34 ms**, máximo **88,54 ms**.
- Health, readiness e catálogo permaneceram 200. OOMKilled=false nos dois containers; snapshot final de memória: PostgreSQL 121,4 MiB, API 30,04 MiB (não são picos).
- Smoke SQL separado: 100 visitas/20 visitantes em **2,841 ms**. EXPLAIN ANALYZE do replay: índice `analytics_visits_visit_hash_key`, 0 inserções, 1 conflito, 3 shared hits, **0,041 ms**; nenhuma varredura da tabela. Uma query SQL por POST, sem N+1.

## 24. Clean bootstrap

Migration 000→150 executada com sucesso em PostgreSQL 17 vazio, container novo `capim-analytics-verification`, storage tmpfs e porta loopback 55433. Credenciais descartáveis geradas localmente, não versionadas. Nenhum dado comercial real.

O reset protegido inicialmente solicitado foi **rejeitado pela revisão automática** por apagar o volume existente. Foi usada a alternativa segura de container vazio separado, preservando o banco/volume experimental anterior. Não houve reset, mutação ou query no Supabase. A inicialização do Docker Desktop também iniciou containers locais já configurados para restart automático; nenhum comando de gestão/mutação foi direcionado a eles. Os dois containers de verificação criados nesta tarefa foram parados após os testes; nenhum container preexistente foi parado.

## 25. Restore e backup

pg_dump -Fc do banco descartável completo, createdb de `capim_analytics_restore`, pg_restore e SQL 010 passaram: 100 registros/20 visitantes sintéticos, timestamps, EXECUTE-only e replay sem nova row. Check geral 002 atualizado para incluir objeto e grants analytics; a prova específica executada foi 010. Backups padrão incluem analytics; ausência desses registros não deve impedir recuperação comercial. Não se alterou o design amplo de backup.

## 26. Regressões e validações

| Validação | Resultado real |
|---|---|
| Full JS frontend, incluindo Public Catalog/Cart/Orders/Auth/Admin/Analytics | **434/434**, 0 skipped |
| API unit | Inicial: **43/43**; após FIX1: **44/44**, 0 skipped |
| API integration, sequencial | **7/7**, 0 skipped |
| SQL LOCAL/PRE-PROD/analytics | **7 suítes PASS**, detalhes acima |
| Smoke SQL e restore específico | **PASS** |
| validate:catalog | **0 erros / 0 warnings** |
| build | **PASS**, dois avisos de imports estáticos/dinâmicos ineficazes em repositories/index.js e backendConfig.js, padrão já existente |
| lint | **PASS**, sem warnings finais |
| git diff --check | **PASS**; Git avisa normalização LF→CRLF em arquivos editados |
| frontend audit | Inicial: 1 alta; **FIX1: 0 vulnerabilidades, PASS** |
| backend audit | Inicial: 1 alta e 1 moderada; **FIX1: 0 vulnerabilidades, PASS** |

Histórico dos audits antes da remediação, executados após autorização explícita de rede/metadados, exclusivamente no registry oficial: `npm audit --registry=https://registry.npmjs.org` e `npm audit --prefix backend/api --registry=https://registry.npmjs.org`.

- Frontend: source-map-js — [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q), severidade alta.
- Backend: fast-uri — [GHSA-hrr3-gc8f-f4qj](https://github.com/advisories/GHSA-hrr3-gc8f-f4qj) e [GHSA-jvvf-x445-j334](https://github.com/advisories/GHSA-jvvf-x445-j334), severidade moderada.
- Backend: fastify — [GHSA-4mh8-r7rc-xpvc](https://github.com/advisories/GHSA-4mh8-r7rc-xpvc), [GHSA-667r-xxjv-c9mm](https://github.com/advisories/GHSA-667r-xxjv-c9mm), [GHSA-p68q-wchp-6fh7](https://github.com/advisories/GHSA-p68q-wchp-6fh7), [GHSA-hwr6-493r-vm6h](https://github.com/advisories/GHSA-hwr6-493r-vm6h) e [GHSA-9q9j-q6p8-xq58](https://github.com/advisories/GHSA-9q9j-q6p8-xq58), severidade alta.

Os links são referências fornecidas pelo npm audit, sem navegação adicional. As contagens são as reportadas pelo npm por pacote afetado, não a quantidade de advisories. A etapa inicial de audit não aplicou correções; a autorização posterior FIX1 permitiu a remediação mínima. A sugestão inicial do npm de atualizar Fastify para 5.12.7 não foi aplicada: 5.12.5 já corrige todos os advisories confirmados, conforme audit final.

A primeira execução paralela das integrações terminou 6/7: adminOrders não encontrou audit após transição. Os cleanups legados removem audit por entity_id sem distinguir entidade e compartilham banco/limiter. A reexecução sequencial passou 7/7, incluindo auth/order limiter e analytics concorrente. Essa interferência de fixtures foi registrada; não se expandiu o escopo para refatorar suítes históricas ou fluxos comerciais. Teste humano de browser/uso real continua na fase 4.

## 27. Roadmap

Trilha 1–4 adicionada. PRE-PROD-5.7 pausado até fase 4; Beta continua bloqueado. A fase 1 passou seu gate de implementação após FIX1, incluindo audits zerados. Feature nova exige rodada posterior de uso real antes de feature freeze. Nenhuma fase 2/3/4, PRE-PROD-5.7 ou Cloud foi iniciada.

## 28. Git

Sem commit, push, reset Git, rebase ou exclusão de branches. Working tree contém os arquivos listados e o PDF untracked preexistente intocado. Scripts temporários de execução foram removidos do conjunto de entrega; logs e envs locais descartáveis ficam ignorados. `git diff --check` passou.

Na etapa exclusiva de audit, manifests e lockfiles do frontend/backend permaneceram inalterados. `package.json` da raiz já estava modificado pela implementação anterior, exclusivamente com o script `test:analytics`; essa alteração foi preservada. Os dois lockfiles e backend/api/package.json continuam sem diff contra Git. Somente este relatório e o roadmap receberam atualizações nesta etapa.

## 29. Próximo escopo proposto: BETA-ANALYTICS-2

Somente sob nova autorização: persistência de tentativa anônima, início server-side, associação técnica visitor/visit, confirmação de checkout pelo fluxo de pedido criado com idempotência e derivação de andamento/abandono por 24h. Preservar pricing/inventory, Turnstile, cookies/sessões e separação de PII. Sem antecipar UI de analytics ou pagamento. Os achados dos audits foram resolvidos por FIX1; retenção/legal/abuse continuam gates explícitos antes do público.

# BETA-ANALYTICS-1-FIX1 REPORT — DEPENDENCY SECURITY REMEDIATION

Resultado em 2026-10-14: **PASS IMPLEMENTATION**. Recomenda-se checkpoint BETA-ANALYTICS-1. Nenhum commit/push ou início de BETA-ANALYTICS-2 foi executado.

## 1–4. Advisories, paths e versões

Diagnóstico obtido de `npm audit --json`, `npm explain`, `npm ls` e metadata do registry.npmjs.org. Nenhum outro serviço externo consultado nesta fase.

| Dependência | Path / tipo | Instalada antes | Range afetado confirmado | Versão corrigida aplicada |
|---|---|---|---|---|
| source-map-js | Vite 8.2.1 → PostCSS 8.5.26 → source-map-js; transitiva dev/build | 1.2.1 | >=1.0.0 <1.2.2 | **1.2.2** |
| fastify | backend API → fastify; direta runtime | 5.12.1 | União dos advisories: <=5.12.4 | **5.12.5** |
| fast-uri, linha 3 | Fastify → @fastify/ajv-compiler 4.0.6 / fast-json-stringify 7.0.1 → AJV 8.20.0 → fast-uri; transitiva runtime | 3.1.7 | >=3.0.0 <3.1.8 | **3.1.8** |
| fast-uri, linha 4 | Fastify → @fastify/ajv-compiler 4.0.6 / fast-json-stringify 7.0.1 → fast-uri; transitiva runtime | 4.1.4 | >=4.0.0 <4.1.5; segundo advisory >=4.1.3 <4.1.5 | **4.1.5** |

AJV também é alcançado via ajv-formats e @fastify/fast-json-stringify-compiler; a única resolução de fast-uri 3 fica em node_modules/ajv/node_modules/fast-uri. A linha 4 fica em node_modules/fast-uri e é deduplicada entre os parents.

| Advisory confirmado | Severidade | Range / primeiro patch relevante |
|---|---|---|
| GHSA-68fv-2mgg-jv7q, source-map-js | Alta | >=1.0.0 <1.2.2 → 1.2.2 |
| GHSA-hrr3-gc8f-f4qj, fast-uri | Moderada | >=3.0.0 <3.1.8 e >=4.0.0 <4.1.5 → 3.1.8 / 4.1.5 |
| GHSA-jvvf-x445-j334, fast-uri | Moderada | >=4.1.3 <4.1.5 → 4.1.5 |
| GHSA-4mh8-r7rc-xpvc, Fastify HTTP/2 trailers | Moderada | <5.12.5 → 5.12.5 |
| GHSA-667r-xxjv-c9mm, Fastify async validation | Alta | <5.12.2 → 5.12.2 |
| GHSA-p68q-wchp-6fh7, Fastify malformed URL/not-found | Alta | >=4.0.0 <5.12.2 → 5.12.2 |
| GHSA-hwr6-493r-vm6h, Fastify false schema | Alta | <5.12.2 → 5.12.2 |
| GHSA-9q9j-q6p8-xq58, Fastify header schema | Alta | <5.12.2 → 5.12.2 |

Links dos advisories estão no histórico acima. Fastify 5.12.2 não fecharia o gate HTTP/2; 5.12.5 é o menor patch que fecha todos os findings reais. Não se usou a sugestão mais ampla 5.12.7.

## 5–9. Arquivos e justificativa dos updates

- `package-lock.json`: somente version/resolved/integrity de source-map-js 1.2.1→1.2.2. PostCSS já aceita ^1.2.1; Vite/PostCSS e manifest raiz preservados.
- `backend/api/package.json`: pin exato fastify 5.12.1→5.12.5, mesma major/minor.
- `backend/api/package-lock.json`: pin raiz e resolution/integrity do Fastify; fast-uri 3.1.7→3.1.8 e 4.1.4→4.1.5 nos caminhos existentes. Parents aceitam ^3.0.1/^4.0.0. Nenhum parent precisou mudar.
- `backend/api/test/unit/app.test.js`: um teste adicional para auth administrativa, URLs malformadas e isolamento de 404, complementando a cobertura existente de schema/body, sanitização, CORS, sessão, orders e analytics.
- `docs/BETA_ANALYTICS_1_REPORT.md` e `docs/CATALOG_BETA_ROADMAP.md`: evidências e classificação atualizadas.

Metadados de tarball/integridade foram obtidos do registry oficial e aplicados somente às entradas afetadas; npm ci validou os lockfiles. Nenhum override, dependência direta artificial, update geral, mudança de major ou audit fix --force. Comparação estrutural antes/depois dos locks confirmou exatamente uma entrada frontend e três entradas de pacotes backend, mais o pin raiz backend; nenhuma outra resolução mudou.

## 10–12. Instalação limpa e audits

- `npm ci --registry=https://registry.npmjs.org --no-audit --no-fund`: **PASS**, 45 pacotes instalados na plataforma atual.
- `npm ci --prefix backend/api --registry=https://registry.npmjs.org --no-audit --no-fund`: **PASS**, 76 pacotes instalados.
- npm avisou que o install script de argon2 0.44.0 não está coberto por allowScripts. Não foi concedida aprovação adicional de scripts nem alterado o pacote. O binário prebuilt instalado funcionou nos testes reais de hash/login e integração; não há falha de instalação neste ambiente.
- Audits JSON após ci e audits finais textuais: frontend **0**, backend **0**, inclusive **0 high / 0 moderate / 0 critical / 0 low / 0 info**.
- `npm ls` confirma source-map-js 1.2.2 único, Fastify 5.12.5 e fast-uri 3.1.8/4.1.5. source-map-js vulnerável não permanece na resolução auditada. Build executado após ci.

## 13–16. Regressões

| Gate executado após ci | Resultado |
|---|---|
| Frontend full: Analytics, Auth, Public Catalog, Cart, Orders/Checkout, Admin Catalog, Admin Orders | **434/434**, zero skips; inclui **10/10** analytics |
| API unit, incluindo teste novo de malformed admin URL/not-found | **44/44**, zero skips |
| API integration sequencial real | **7/7**, zero skips |
| SQL relevante: 001, 003, 004, 005, 006, 007, 008 | **7 suítes PASS**; 81 PASS históricos numerados, gate composto 007 e 13 assertivas analytics 008 |
| Bootstrap 000→150 em PostgreSQL 17 vazio | **PASS** |
| validate:catalog | **0 erros / 0 warnings** |
| build | **PASS**; mesmos dois avisos INEFFECTIVE_DYNAMIC_IMPORT |
| lint | **PASS**, sem warnings |
| git diff --check | **PASS**, apenas avisos Git de normalização LF→CRLF |

O teste novo comprova 401 para detalhe administrativo sem autorização, 404 seguro para caminhos admin inexistentes e 400 para escapes de URL inválidos, sem atingir serviços protegidos ou expor detalhes. Reutilizadas as provas de schema/body validation, JSON inválido, oversized body, sanitização, CORS, cookies/sessões, login limiter, Turnstile e pedidos.

POST /api/analytics/visit, sessão de 30 minutos, HMAC, fail-soft, isolamento HTTP/Supabase e StrictMode/replay preservados. Integração analytics comprovou 12 chamadas concorrentes da mesma visita e 3 visitas/2 visitantes. Nenhuma lógica runtime, privacy boundary, logging, limiter, Turnstile ou fallback foi alterada pelo FIX1.

SQL e integrações rodaram em novo container `capim-analytics-fix1-verification`, PostgreSQL 17, tmpfs, porta loopback 55434. Nenhum banco preexistente foi reutilizado ou apagado; nenhum acesso Supabase. Container descartável parado ao final. Não foi necessário repetir o benchmark/restore da fundação para updates de dependências sem mudança SQL.

## 17–19. Git, findings restantes e classificação

Git status e diffs dos dois manifests/lockfiles conferidos. A alteração preexistente `test:analytics` no package.json raiz foi preservada; FIX1 não editou esse manifest. Todas as alterações BETA-ANALYTICS-1 e o PDF não relacionado permanecem intocados, exceto documentação atualizada conforme autorização. Sem reset/rebase, commit, push ou mutação Cloud/Supabase/DNS.

**Findings npm restantes: zero. Classificação final: PASS IMPLEMENTATION.** Recomenda-se checkpoint BETA-ANALYTICS-1, sem executar commit automaticamente. Gates de Beta público, uso real posterior, legal/consent/DNT, retenção e pollution/abuse continuam nas fases correspondentes; não foram dispensados. PRE-PROD-5.7 permanece pausado. BETA-ANALYTICS-2 não iniciado.
