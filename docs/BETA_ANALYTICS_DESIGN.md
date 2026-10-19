# BETA-ANALYTICS-1 — Anonymous visit foundation

Este documento descreve a fundação de visitas da fase 1, concluída. Checkout analytics pertence à fase 2 futura; agregações administrativas pertencem à fase 3. Beta público continua bloqueado; Supabase permanece ACTIVE LEGACY.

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

BETA-ANALYTICS-2 deverá implementar checkoutAttemptId aleatório, associação técnica pseudônima visitante/visita, started_at server-side e completed_at **somente quando a criação do pedido tiver sido confirmada pelo servidor**. Evento do browser sozinho nunca confirma conclusão. Idempotência, pricing, inventory, Turnstile e lifecycle comercial existentes permanecem intactos.

- Checkout iniciado: tentativa iniciada.
- Checkout em andamento: iniciado, nenhum pedido criado e idade <24h.
- Checkout abandonado: iniciado, nenhum pedido criado e idade >=24h.
- Checkout concluído: pedido efetivamente criado; não significa entrega da mensagem WhatsApp nem status comercial `completed`.

Preferir abandono derivado por timestamps na consulta, sem job de mudança de status. Não usar o termo "Pedido finalizado" em analytics.

BETA-ANALYTICS-3: total de visitas, visitantes aproximados, Hoje/7 dias/30 dias, iniciados/em andamento/concluídos/abandonados e taxas de conversão/abandono. Fronteiras civis dos relatórios em America/Fortaleza; armazenamento permanece timestamptz. Denominadores e cohorts exigem contrato explícito na fase correspondente.

BETA-ANALYTICS-4: regressão e uso real posterior à implementação, privacidade/retention/pollution, smoke de recursos e validação de isolamento de drivers. Só depois retomar PRE-PROD-5.7. Feature nova exige rodada subsequente de uso/regressão antes de integrar o feature freeze v1.0.0.

## Verificação reproduzível

`npm run test:analytics`, `npm test --prefix backend/api` e `node --test --test-concurrency=1 test/integration/*.test.js` dentro de backend/api (DATABASE_URL runtime e TEST_DATABASE_URL owner de ambiente descartável). Sequencial evita colisão entre cleanups de audit das fixtures legadas.

Após bootstrap local, `localdb.ps1 analytics-test` ou `localdb.sh analytics-test` executa 008, com rollback. SQL 009 e 010 são exclusivamente fixtures/smoke/restore em banco descartável vazio: 009 deixa 100 visitas sintéticas/20 visitantes; após dump completo e restore em novo banco, 010 prova dados, horários, grants e replay. Nunca executar 009 em banco operacional. O check de restore geral 002 também verifica a existência e os privilégios do novo objeto.
