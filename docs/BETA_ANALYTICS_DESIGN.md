# BETA-ANALYTICS-1 — Anonymous visit foundation

Este documento reúne a fundação de visitas (fase 1, concluída) e de checkout (fase 2, concluída; smoke browser PASS registrado no [relatório](BETA_ANALYTICS_2_REPORT.md)). Agregações administrativas e `/admin/analytics` foram implementadas na fase 3; uso real posterior permanece obrigatório na fase 4. Beta público continua bloqueado; Supabase permanece ACTIVE LEGACY. Nenhuma mutação Cloud, Supabase, DNS ou PROD foi realizada.

## Contratos e fluxo

`Browser → analyticsSession/analyticsTracker → HttpAnalyticsRepository → POST /api/analytics/visit → Fastify analyticsService → api.record_analytics_visit → private.analytics_visits`.

Visitante é um identificador UUID v4 criptograficamente aleatório persistido no browser, não uma pessoa ou aparelho físico identificável. Limpar storage, mudar browser/profile ou usar modo privado pode contar novamente. Browsers compartilhados podem subcontar pessoas. A métrica é uma aproximação operacional/comercial.

Visita é uma sessão de navegação pública. Sem sessão válida, ou após **pelo menos 30 minutos de inatividade**, um novo UUID v4 é gerado. F5, navegação e remontagem não criam uma nova visita dentro da sessão. O tracker inicia fora dos efeitos React; start repetido é seguro. O SQL também elimina duplicatas por visit_hash, inclusive sob concorrência.

`capimSantoAnalyticsVisitor` guarda o UUID do visitante. `capimSantoAnalyticsSession` guarda somente `{ visitId, lastActivityAt }`. Timestamps do browser servem exclusivamente à sessão local. Atividade inicial, pointerdown, keydown, scroll, popstate, pageshow e retorno à visibilidade atualizam a sessão; gravações são limitadas a uma por segundo. Não há heartbeat nem envio por render/page view. Abas ocultas e caminhos `/admin` não registram atividade. Leitura passiva sem interação pode expirar após 30 minutos. Abas compartilham storage; inicializações simultâneas em abas distintas ainda podem disputar criação de IDs, uma limitação de aproximação desta fase.

O envio ocorre somente na criação local da visita. Storage/crypto indisponível desabilita o registro dessa atividade, sem fallback por fingerprint ou métricas locais. Erros HTTP, inclusive timeout de 3 segundos, são silenciosos e não têm retry automático; uma tentativa perdida pode subcontar a sessão. Nenhuma resposta de analytics é dependência de catálogo, carrinho ou pedido.

## Driver e configuração

`VITE_BACKEND_DRIVER=http` compõe exclusivamente o repository HTTP com `VITE_API_BASE_URL`. `supabase` (também o default) não acessa storage de analytics nem chama API HTTP. Não há adapter/tabela Supabase de analytics nem fallback.

No backend, `ANALYTICS_ENABLED=false` é o default seguro; a rota não é registrada. Para habilitar localmente, usar `ANALYTICS_ENABLED=true` e `ANALYTICS_HMAC_SECRET` dedicado com pelo menos 32 caracteres aleatórios. Não usar o placeholder em operação. O mesmo contrato obrigatório vale em produção. Startup rejeita reutilização do secret de auth abuse, order abuse, Turnstile ou senha do DATABASE_URL. Nenhum secret usa prefixo VITE ou entra no frontend.

## HTTP e persistência

Somente `POST /api/analytics/visit`, JSON `{ visitorId, visitId }`. Ambos UUID v4; campos extras e tipos incorretos são rejeitados, sem coerção/remoção silenciosa. Corpo máximo 256 bytes; timeouts HTTP e PostgreSQL existentes continuam aplicados. Resposta de sucesso: 204 vazio. Erros 400/413/503 têm somente código seguro.

Fastify normaliza UUIDs para lowercase e calcula HMAC-SHA256 com domínios `visitor:` e `visit:` separados. PostgreSQL recebe apenas dois digests bytea de 32 bytes. SQL não aceita horário escolhido pelo browser.

Migration `150_anonymous_visit_analytics.sql` cria `private.analytics_visits`: id identity, visitor_hash, visit_hash UNIQUE, started_at, last_seen_at, created_at. Os três horários são timestamptz com clock_timestamp do PostgreSQL; a representação é um instante UTC. Índices por visitante e início preparam consultas futuras. `last_seen_at` permanece igual ao primeiro registro nesta fase; não representa presença em tempo real.

`api.record_analytics_visit(bytea,bytea)` usa SECURITY DEFINER, search_path vazio e referências qualificadas. INSERT ON CONFLICT DO NOTHING garante uma row por visita e não troca associação nem timestamps em replay. Runtime tem EXECUTE somente, sem SELECT/INSERT/UPDATE/DELETE na tabela ou acesso à sequence. Uma chamada HTTP faz uma chamada SQL; o índice UNIQUE arbitra conflito sem lookup prévio/N+1.

## Privacidade, logs e abuso

Identificador pseudônimo/anônimo operacional, sem PII intencional. Não é promessa de anonimização jurídica. Não há IP tracking, User-Agent, referrer, URL/query string, device characteristics, fingerprint, publicidade ou SDK terceiro no modelo. O browser envia sem credentials e com referrerPolicy no-referrer. Headers de transporte inevitáveis não são dados de analytics.

Não associar visitor_hash a nome, telefone, endereço, identidade admin ou customer lookup. A fase futura pode usar somente associação técnica de checkoutAttemptId, sem copiar PII para analytics.

Logs da rota contêm somente `analytics_visit_recorded`, `analytics_invalid_payload` ou `analytics_dependency_failure`, sem IDs, hashes, payload ou detalhes de exceção. Não há completion log genérico nessa rota. Proxy/host devem preservar a mesma fronteira no gate de deployment. `analytics_visit_recorded` confirma aceitação idempotente, não necessariamente uma nova row.

Payload pequeno, validação estrita, timeouts e unicidade limitam o custo de cada operação. **Não foi adicionado limiter global nesta fundação local**, sem tráfego público; nenhum limiter de auth/orders é consumido. IDs maliciosos sempre novos podem inflar métricas e aumentar escrita/armazenamento. BETA-ANALYTICS-4 deve avaliar bucket global PostgreSQL e controles de capacidade antes do Beta, sem IP/fingerprint e sem compartilhar quotas comerciais. O endpoint não comprova um visitante humano. Métricas nunca são autoridade de segurança, billing ou fraude.

Não foi implementado consent banner nem interpretação automática de DNT. Necessidade de consentimento, DNT, aviso e base legal: **LEGAL/EXTERNAL REVIEW — DECISION REQUIRED**. Nenhuma conclusão jurídica foi presumida.

## Retenção e backup

**ANALYTICS RAW RETENTION — DECISION REQUIRED BEFORE PUBLIC BETA**. Candidato técnico para discussão em BETA-ANALYTICS-4: 90 dias de raw visits e possível retenção de agregados, após definir utilidade, descarte e efeito sobre totais históricos/visitantes distintos. Não é obrigação jurídica nem política aprovada. Sem scheduler/cleanup nesta fase, não autorizar retenção indefinida por omissão.

Dump padrão inclui analytics. Restore pode preservá-los, mas ausência desses registros não pode impedir recuperação comercial; analytics não é autoridade de pedidos. Secret HMAC deve ter custódia separada e segura; sua rotação quebra continuidade das contagens aproximadas e idempotência de hashes de sessões antigas. Não se amplia o design geral de backup nesta fase.

## Contratos de checkout e evolução

BETA-ANALYTICS-2 implementa checkoutAttemptId aleatório, associação técnica pseudônima visitante/visita, started_at server-side e completed_at **somente quando a criação do pedido tiver sido confirmada pelo servidor**. Evento do browser sozinho nunca confirma conclusão. Idempotência, pricing, inventory, Turnstile e lifecycle comercial existentes permanecem intactos.

- Checkout iniciado: tentativa iniciada.
- Checkout em andamento: iniciado, nenhum pedido criado e idade <24h.
- Checkout abandonado: iniciado, nenhum pedido criado e idade >=24h.
- Checkout concluído: pedido efetivamente criado; não significa entrega da mensagem WhatsApp nem status comercial `completed`.

Preferir abandono derivado por timestamps na consulta, sem job de mudança de status. Não usar o termo "Pedido finalizado" em analytics.

BETA-ANALYTICS-3: total de visitas, visitantes aproximados, Hoje/7 dias/30 dias, iniciados/em andamento/concluídos/abandonados e taxas de conversão/abandono. Fronteiras civis dos relatórios em America/Fortaleza; armazenamento permanece timestamptz. Denominadores e cohorts exigem contrato explícito na fase correspondente.

BETA-ANALYTICS-4: regressão e uso real posterior à implementação, privacidade/retention/pollution, smoke de recursos e validação de isolamento de drivers. Só depois retomar PRE-PROD-5.7. Feature nova exige rodada subsequente de uso/regressão antes de integrar o feature freeze v1.0.0.

## BETA-ANALYTICS-2 — contrato implementado

START ocorre no effect de entrada do checkout após catálogo/inventory válidos e carrinho hidratado, não vazio, com todos os itens compráveis e sem inconsistência de inventory (`canSubmit`). Catálogo, adicionar item e carrinho vazio não iniciam tentativa. Não há dependência do preenchimento de nome/telefone: iniciar checkout não é submeter pedido.

`checkoutAnalyticsSession` isola storage/lifecycle da UI. `capimSantoCheckoutAnalytics` em sessionStorage guarda somente `{ attemptId, createdAt }`, com UUID v4 seguro. F5, review/edit e navegação interna preservam a tentativa. Nova aba com storage independente gera outra; duplicação de aba/opener pode copiar sessionStorage, limitação nativa do browser. Ao entrar em novo fluxo com idade local >24h, gera outra tentativa; fluxo já aberto mantém seu ID para permitir conclusão tardia. Após sucesso confirmado, limpa somente a tentativa correspondente. Falha comercial preserva o ID. Storage/crypto indisponível desabilita analytics, nunca o pedido.

O client reutiliza visitor/visit da fase 1 e envia somente os três IDs a `POST /api/analytics/checkout/start`. Um novo mount pode reenviar START com o mesmo ID (F5/StrictMode); a operação SQL é idempotente, com uma row lógica. Não há retry infinito. Se necessário cria a visita pelo endpoint já existente, sem bloquear o checkout. Falha de start, inclusive race em que o pedido termina antes de START persistir, pode subcontar conclusão.

Endpoint start: JSON estrito com visitorId, visitId, checkoutAttemptId UUID v4, máximo 256 bytes, 204 vazio; 400/413/503 sanitizados. Sem timestamp, PII, cart, produtos ou preços. HMAC-SHA256 com domínios visitor:/visit:/checkout: e o mesmo secret analytics dedicado. API desabilitada não registra a rota; Supabase/default não cria sessão analytics nem envia HTTP escondido.

Migration 160 cria private.analytics_checkout_attempts: id, attempt_hash UNIQUE, visitor_hash, visit_hash, started_at, completed_at nullable, created_at. Digests bytea 32 e timestamptz server-side. Índices UNIQUE attempt, started_at e completed_at parcial. Sem order_id/order_code, idempotency key comercial, dinheiro, PII ou FK para orders. Funções SECURITY DEFINER com search_path vazio: api.start_analytics_checkout e api.complete_analytics_checkout; runtime somente EXECUTE, sem CRUD/sequence. Complete só atualiza row existente e ainda não concluída; repetição/unknown são no-op. Nenhum endpoint público complete existe.

No POST /api/orders, checkoutAttemptId é metadata opcional ao lado de order/challengeToken. Metadata inválida é ignorada por analytics, sem reprovar o pedido; limite geral de corpo continua valendo. Somente `order` é enviado a api.local5_create_order. Material/hash/idempotência/preço/inventory/snapshots comerciais não recebem analytics.

Após sucesso SQL confirmado e `replay=false`, o servidor tenta completar analytics em operação separada. Erro não faz rollback nem muda resposta comercial, não repete criação ou inventory. Usa os timeouts DB existentes, sem outbox ou retry. Logs somente analytics_checkout_started/start_failed/completed/completion_failed, sem IDs, hashes, payload ou PII. Unknown/invalid/disabled completion não cria START artificial.

**Decisão de replay sem vínculo com orders:** replay comercial é um no-op de analytics, inclusive se vier outro attemptId. Isso evita converter dois checkouts pelo mesmo pedido sem persistir associação técnica com orders. A primeira conclusão bem-sucedida continua única; uma falha na primeira conclusão não é recuperada pelo replay e pode subcontar. Esta é a escolha conservadora best-effort; não se promete exactly-once nem recuperação de conversão. Qualquer futura recuperação por replay requer decisão explícita sobre associação/deduplicação, sem mudar material comercial.

`private.analytics_checkout_state(started_at,completed_at,server_now)` é contrato de classificação para queries futuras: completed tem precedência; não concluído com idade >=24h é abandoned; demais são in_progress. Sem flag irreversible ou job. Conclusão tardia pode reclassificar histórico de abandoned para completed; abandono nunca inclui completed. Todas as decisões temporais de métricas são server-side. Filtros futuros de coorte usarão started_at com boundaries America/Fortaleza.

Denominadores previstos para fase 3: terminal eligible = completed + abandoned; conversion = completed / terminal eligible; abandonment = abandoned / terminal eligible. In-progress fica fora. Denominador zero deve ser "sem base" (null), não divisão por zero ou taxa arbitrária. completed / all started pode ser mostrado apenas com rótulo distinto. Taxas são relativas à coorte de início escolhida e ao instante server-side da consulta; conclusões tardias podem alterá-las. Nenhuma UI/agregação endpoint implementada.

Start continua sujeito a metric pollution; nenhum CAPTCHA/IP/fingerprint ou quota comercial acrescentado. O limiter global analytics ainda não existe e será avaliado na fase 4. Tentativas estão sujeitas a **ANALYTICS RAW RETENTION — DECISION REQUIRED BEFORE PUBLIC BETA** e **LEGAL/EXTERNAL REVIEW — DECISION REQUIRED**, sem inventar nova retenção. Dump padrão inclui schema/dados; ausência de analytics não pode impedir disaster recovery comercial.

## Verificação reproduzível

`npm run test:analytics`, `npm test --prefix backend/api` e `node --test --test-concurrency=1 test/integration/*.test.js` dentro de backend/api (DATABASE_URL runtime e TEST_DATABASE_URL owner de ambiente descartável). Sequencial evita colisão entre cleanups de audit das fixtures legadas.

Após bootstrap local, `localdb.ps1 analytics-test` ou `localdb.sh analytics-test` executa 008, com rollback. SQL 009 e 010 são exclusivamente fixtures/smoke/restore em banco descartável vazio: 009 deixa 100 visitas sintéticas/20 visitantes; após dump completo e restore em novo banco, 010 prova dados, horários, grants e replay. Nunca executar 009 em banco operacional. O check de restore geral 002 também verifica a existência e os privilégios do novo objeto.

## BETA-ANALYTICS-3 — agregados administrativos implementados

Fluxo: função PostgreSQL aggregate-only → serviço Fastify autenticado → repository HTTP → controller de estado → /admin/analytics dentro do AdminRouteGuard. Navegação e retorno após login seguem os padrões existentes. Supabase/default apresenta indisponibilidade sem chamada HTTP oculta, sem nova tabela/RPC legacy.

GET /api/admin/analytics não aceita seleção arbitrária de período nem clock do cliente. A sessão opaca existente fornece actorId; api.admin_analytics_summary(uuid) revalida administrador ativo. A função SECURITY DEFINER pertence a catalog_owner, usa search_path vazio e EXECUTE somente para catalog_runtime_api. O helper private.admin_analytics_snapshot(timestamptz) é inacessível ao runtime/public/catalog_test. CRUD privado continua negado. O GET usa as mesmas convenções de leitura admin; CSRF/Origin continuam exigidos nas escritas existentes. Respostas preservam no-store e demais headers administrativos.

Contrato: { timezone, generatedAt, periods: { today, last7Days, last30Days } }. Cada período contém from/to, traffic { visits, uniqueVisitors } e checkout { started, inProgress, abandoned, completed, terminalConversionRate, terminalAbandonmentRate }. Só contagens/taxas e metadados da janela/consulta; nenhum identificador ou timestamp individual. API e frontend projetam os campos conhecidos e rejeitam contagens inválidas, totais inconsistentes, datas inválidas e taxas incompatíveis. Datas são instantes ISO com offset; não são datas locais do browser.

Fuso civil canônico: **America/Fortaleza**. A consulta captura **statement_timestamp()** uma vez. Hoje começa à meia-noite local; last7Days começa à meia-noite de seis datas anteriores; last30Days começa à meia-noite de 29 datas anteriores. Todas terminam no instante da consulta: intervalo **[from, generatedAt)**. São janelas de calendário incluindo hoje parcial, não últimas 168/720 horas e não sete/trinta dias completos anteriores. O timezone da conexão/browser não escolhe fronteiras. Eventos futuros ou exatamente no limite superior não entram. Os períodos sobrepõem-se; não somar suas contagens.

Visitas = número de registros de visita iniciados na janela; uniqueVisitors = distinct visitor_hash nessa janela (não soma de visitantes diários). É aproximação de navegadores/perfis com IDs aleatórios, sem IP/User-Agent/fingerprint. Limpar storage, perfis e compartilhamento de navegador afetam essa aproximação. A página não cria visitas ou novas tentativas.

Checkout usa coorte pelo started_at e private.analytics_checkout_state existente: completed_at presente sempre prevalece; sem conclusão, idade >=24h = abandoned e <24h = in_progress. Conclusão tardia altera a coorte original, mesmo se concluída fora da janela de início. Conversão terminal = completed / (completed + abandoned); abandono terminal = abandoned / (completed + abandoned). In-progress excluído; denominador zero = null, exibido como “Sem base”. Taxas trafegam como frações [0,1] e a UI formata percentuais. Nenhuma métrica alternativa substitui essas taxas.

A UI compara Hoje/7 dias/30 dias lado a lado (empilhados em tela pequena), com atualização manual e estados loading/empty/error/unavailable. Zero dados não substitui falha. Refresh limpa o snapshot anterior; geração de requisição descarta respostas obsoletas após desmontagem ou nova carga. Sessão recusada oferece novo login. Checkout concluído/pedido enviado significa aceitação comercial pelo servidor, não pagamento, entrega, mensagem WhatsApp confirmada ou status completed de orders.

Consultas usam os índices existentes em started_at, com três janelas fixas e resposta de tamanho fixo; o trabalho SQL cresce com a atividade dos últimos 30 dias. Não há cache, polling, tabela de agregados, novo índice, ORM, scheduler ou alteração dos caminhos públicos/comerciais. Leituras continuam disponíveis com coleta desabilitada para inspecionar histórico. Falha de agregação retorna erro seguro e não modifica pedidos.

Retenção raw, legal/consent/DNT, metric pollution/abuse, dimensionamento com volume real e rodada posterior de uso real permanecem gates antes do público. Esta implementação não libera Beta ou feature freeze. PRE-PROD-5.7 pausado; Supabase ACTIVE LEGACY. Evidências e limites em [BETA_ANALYTICS_3_REPORT.md](BETA_ANALYTICS_3_REPORT.md).
