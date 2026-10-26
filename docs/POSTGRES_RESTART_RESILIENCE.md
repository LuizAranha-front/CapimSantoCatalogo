# PRE-PROD-5.7 — Fastify / PostgreSQL restart resilience

Estado em 2026-10-26: **PRE-PROD-5.7 = PASS**. Dois ciclos operacionais com mesmo PID 21236 aprovados conforme evidência fornecida pelo usuário; remediação mínima backend aplicada e audit zerado; regressões afetadas pós-atualização PASS. Registros de 2026-10-25 abaixo são históricos. Esta fase não declara PRE-PROD completo nem autoriza Cloud.

## Causa e correção

O achado de PRE-PROD-5.6 está documentado em LOW_COST_CAPACITY_VALIDATION.md: reinício PostgreSQL encerrava Fastify por erro de pool, sem OOM. Inspeção do código instalado confirma o mecanismo: `pg-pool` recebe `error` do cliente ocioso, remove/fecha esse cliente e emite `error` no Pool. `createDatabase` não tinha listener; um evento error sem listener no EventEmitter lança exceção fora dos handlers de requisição, podendo encerrar Node.

`database.js` agora registra exatamente um listener ao construir o Pool. O listener registra somente o evento fixo `database_pool_connection_error`; não serializa Error, stack, mensagem, SQL, cliente, credenciais ou PII. `app.js` instancia Fastify antes do database para fornecer seu logger existente. Não há handler global uncaughtException/unhandledRejection, reconnect loop, retry automático ou mudança de timeout/pool size.

O driver continua descartando clientes inválidos e adquire conexões novas sob demanda. Erros de query continuam rejeitando normalmente; nenhum resultado é convertido em sucesso. `/health` continua independente de DB; `/ready` consulta o banco e retorna DATABASE_UNAVAILABLE/503 durante indisponibilidade. O catálogo mantém seu contrato DATABASE_UNAVAILABLE/503. `app.close()` continua aguardando `database.end()`; o listener permanece disponível durante a drenagem. Nenhuma semântica de auth, analytics, pedidos, idempotência, rate limit, catálogo, schema ou grants mudou.

## Arquivos da fase

- `backend/api/package.json`
- `backend/api/package-lock.json`
- `backend/api/src/database.js`
- `backend/api/src/app.js`
- `backend/api/test/unit/databaseResilience.test.js`
- `backend/api/scripts/verifyPostgresRestart.js`
- `docs/POSTGRES_RESTART_RESILIENCE.md`
- `docs/CATALOG_BETA_ROADMAP.md`

## Testes automatizados executados

| Validação | Resultado em 2026-10-25 |
|---|---|
| Frontend completo | 454/454 PASS, zero skips |
| API unit completo | 57/57 PASS, zero skips; 3 testes novos |
| Integração real PostgreSQL | 9/9 PASS, zero skips |
| SQL | 9/9 suítes PASS: 001/003/004/005/006/007/008/011/013 |
| Build Vite 8.2.4 | PASS, 173 módulos; 2 avisos conhecidos INEFFECTIVE_DYNAMIC_IMPORT |
| Lint | PASS |
| Catálogo | PASS, 0 erros / 0 warnings |
| Audit frontend | 0 vulnerabilidades |
| Audit backend | FAIL: 1 LOW + 1 MODERATE |
| git diff --check | PASS |

Novos testes: background error tratado uma vez com log sanitizado; dois ciclos simulados de indisponibilidade/recovery na mesma aplicação, health sem query, ready/catalog 503 → 200, listener único e pool fechado pelo onClose; rejeição original da query sem retry/log de background indevido. Não se apresentam esses doubles como prova de reinício real.

Integrações/SQL usaram PostgreSQL 17 descartável separado `capim-preprod57-20261025`, loopback 55436, bootstrap completo até 170 e encerramento ao final. Os testes existentes de auth/admin/orders/analytics passaram. Analytics SQL mantém 13 + 17 + 26 assertivas e 2 negativas de actor. Fixtures de dump/restore não foram reexecutadas. Nenhum secret operacional foi regenerado; ambiente descartável usa credenciais sintéticas próprias.

Audit atual backend identifica Fastify 5.12.2–5.12.5 (GHSA-389g-gv7q-r4x8, LOW) e fast-uri 3.0.0–3.1.8 ou 4.0.0–4.2.2 (MODERATE; GHSA-w74x-v6f9-j3xg, GHSA-xhq7-xmqj-769h, GHSA-wjr9-j795-jxcr, GHSA-333x-w4r6-6crp). Audits consultaram somente registry.npmjs.org. Nenhum install/update/audit fix foi executado; manifests/lockfiles preservados. Resultados históricos zerados de analytics continuam registrados como evidência da data anterior, sem serem substituídos por afirmação de audit atual zerado.

## Validação operacional — procedimento e evidência

Alvo confirmado por Docker ps e URL local sem credenciais: `capim-santo-local-postgres-postgres-1`, `127.0.0.1:55432/capim_santo_local`. Não é o container Supabase. `AUTH_ABUSE_HMAC_SECRET` e `ANALYTICS_HMAC_SECRET` estão ausentes do processo do agente e do arquivo local lido. Solicitada execução no terminal do operador que preserva esses valores, sem enviá-los para a conversa e sem gerar substitutos.

Na raiz do projeto, naquele terminal:

```powershell
node --env-file=backend/api/.env backend/api/scripts/verifyPostgresRestart.js --confirm-local-restart
```

O roteiro verifica URL, nome e binding de porta do container antes de operar; exige analytics habilitado; inicia uma única instância Fastify em porta livre de loopback com a configuração existente. Não reinicia nem substitui o Fastify operacional. Os dois ciclos afetam temporariamente todos os consumidores do PostgreSQL local autorizado.

Procedimento implementado no roteiro:

1. Iniciar o container se necessário; confirmar DB/role e health/ready/catalog 200.
2. Com conexões ociosas estabelecidas, `docker stop --time 10 capim-santo-local-postgres-postgres-1`.
3. Exigir evento real de background e health 200, ready 503, catálogo 503/DATABASE_UNAVAILABLE no mesmo PID.
4. `docker start capim-santo-local-postgres-postgres-1`; consultar readiness com espera de 1s e limite de 30 tentativas (somente verifier, não aplicação).
5. Exigir ready/catalog 200 no mesmo PID; repetir o ciclo inteiro uma segunda vez.
6. Verificar presença dos entry points orders/checkout/admin analytics e proteção anônima 401; fechar Fastify/pool. O finally tenta religar o DB caso o teste falhe com o container parado.

A saída contém PID, transições, contagem de erros de background e resultado final, sem secrets. **Evidência real fornecida pelo usuário em 2026-10-26: PASS**, conforme tabela abaixo. Checks de presença de funções não equivalem a login/pedido comercial real; integrações cobrem os fluxos básicos isoladamente. O processo de teste usa a mesma fábrica da aplicação e é único nos dois ciclos; nenhuma alegação de sobrevivência do processo operacional preexistente.

## Limites e gates restantes

Gate operacional e gate de segurança PASS; pendências desta fase resolvidas conforme fechamento abaixo. Não há validação de partição de rede prolongada, OOM PostgreSQL, capacidade produtiva ou supervisor systemd nesta fase. Entry gate Cloud, capacidade/custos, backup/RPO/RTO, domínio/TLS/Turnstile e demais gates PRE-PROD continuam independentes. Analytics track COMPLETE preservado; Supabase ACTIVE LEGACY. Sem commit/push/staging; PDF alheio intocado.

## 2026-10-26 — evidência operacional fornecida pelo usuário

Execução com código corrigido atual e configuração original; nenhum HMAC secret gerado ou alterado. DB 127.0.0.1:55432/capim_santo_local, role catalog_api_local.

| Ciclo | PID Fastify em todas as etapas | /health | /ready | /api/catalog |
|---|---|---|---|---|
| 1 | 21236 | 200 → 200 → 200 | 200 → 503 → 200 | 200 → 503 → 200 |
| 2 | 21236 | 200 → 200 → 200 | 200 → 503 → 200 | 200 → 503 → 200 |

Durante outage, ready/catalog responderam DATABASE_UNAVAILABLE; Fastify permaneceu vivo. Recuperação sem reiniciar Fastify. backgroundErrors = 2, tratados sem crash. Admin analytics, checkout analytics e orders presentes; acesso admin anônimo negado; shutdown: pool closed through app.close; result: PASS. Mesmo PID e dois ciclos PostgreSQL up/down/up: PASS. Proveniência: saída e resultados informados pelo operador, não execução independente do agente.

## 2026-10-26 — remediação mínima backend e fechamento

O audit agrupava **dois pacotes vulneráveis, cinco advisories únicos**, não apenas dois advisories: Fastify LOW GHSA-389g-gv7q-r4x8 (header validation bypass via case-sensitive propertyNames), faixa >=5.12.2 <5.12.6; fast-uri com GHSA-w74x-v6f9-j3xg (MODERATE, percent-encoded scheme spoofing), GHSA-xhq7-xmqj-769h (LOW, normalização de referências relativas), GHSA-wjr9-j795-jxcr (MODERATE, canonicalização de host) e GHSA-333x-w4r6-6crp (LOW, scheme injection). Faixas agregadas fast-uri: 3.0.0–3.1.8 e 4.0.0–4.2.2; para o advisory de host, início específico 3.1.3/4.0.1.

Patches mínimos confirmados pelo registry/audit: Fastify **5.12.5 → 5.12.6** (embora npm sugerisse 5.12.7); fast-uri do Ajv **3.1.8 → 3.1.9** e dos consumidores ajv-compiler/fast-json-stringify **4.1.5 → 4.2.3**. Somente Fastify mudou no manifesto backend; lockfile muda exatamente esses três registros e referência raiz. Sem major, override, nova dependência direta, force ou atualização de família não relacionada. pg, auth, Argon2, cors, frontend, schema, grants e secrets preservados.

Comandos executados:

```powershell
npm.cmd install --prefix backend/api --save-exact fastify@5.12.6 --ignore-scripts --registry=https://registry.npmjs.org
npm.cmd update --prefix backend/api fast-uri --ignore-scripts --registry=https://registry.npmjs.org
npm.cmd audit --prefix backend/api --registry=https://registry.npmjs.org
```

Validação pós-remediação: **backend audit 0 vulnerabilidades**, API unit **57/57**, integração **9/9**, SQL **9/9 suítes**, sem falhas/skips. PostgreSQL descartável capim-preprod57-security-20261026, porta 55436, encerrado ao final. Build e lint PASS, dois avisos conhecidos de imports dinâmicos; git diff --check PASS. Frontend 454/454, catálogo 0 erros/0 warnings e audit frontend zerado são resultados anteriores da fase, não reexecutados nesta correção exclusivamente backend.

Os ciclos operacionais fornecidos pelo usuário ocorreram com código de resiliência corrigido antes desta atualização de dependências; não se afirma nova execução dos ciclos após o patch Fastify. Preservada essa evidência e reexecutadas as regressões afetadas, incluindo resiliência unitária e auth/admin/orders/analytics integrados. **PRE-PROD-5.7 = PASS.** Sem commit/push; PDF alheio intocado; Supabase ACTIVE LEGACY. Demais gates PRE-PROD permanecem independentes.
