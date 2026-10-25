# BETA-ANALYTICS-4 — REAL-USE / OPERATIONAL VALIDATION

Estado em 2026-10-25: **COMPLETE / PASS**. BETA-ANALYTICS-4-FIX1 = PASS; BETA-ANALYTICS-4 = PASS; Analytics track = COMPLETE. Sanity pós-upgrade com Vite 8.2.4 ativo confirmado pelo usuário, resolvendo a última pendência. Regressão e audits aprovados em 2026-10-21 permanecem como evidência; não foram reexecutados integralmente neste fechamento documental. PRE-PROD-5.7 permanece pausado aguardando checkpoint; Supabase ACTIVE LEGACY. Sem autorização de Beta público, commit ou push. Os registros anteriores abaixo preservam a sequência histórica, inclusive bloqueios posteriormente resolvidos; esta abertura e o fechamento final definem o estado atual.

## A. Schema persistente — PASS

Alvo confirmado: container `capim-santo-local-postgres-postgres-1`, PostgreSQL Docker em `127.0.0.1:55432`, banco `capim_santo_local`. Configuração local da API aponta para esse alvo; em 2026-10-21, após GET de catálogo, a conexão TCP Established do PID Fastify 54268 também confirmou destino 127.0.0.1:55432.

Na execução inicial da fase, ambos os objetos 170 estavam inteiramente ausentes; busca por nome em pg_proc também não encontrou outras assinaturas parciais. Aplicada **somente** `backend/db/migrations/170_admin_analytics.sql`, com ON_ERROR_STOP, usando o usuário configurado no container. Nenhuma migration histórica foi reaplicada. A ausência do role postgres no container foi resolvida usando POSTGRES_USER existente, sem criar/alterar roles.

Após aplicação e novamente na retomada de 2026-10-21:

- `api.admin_analytics_summary(uuid)` presente; owner catalog_owner, SECURITY DEFINER, search_path vazio; EXECUTE para catalog_runtime_api.
- `private.admin_analytics_snapshot(timestamptz)` presente; owner catalog_owner, search_path vazio; runtime sem EXECUTE.
- Runtime permanece sem SELECT/INSERT/UPDATE/DELETE em private.analytics_visits e private.analytics_checkout_attempts.

`backend/scripts/localdb.ps1 analytics-test` executou 008/011/013 no persistente: **3 suítes PASS** — visitas 13 assertivas, checkout 17, admin 26 assertivas + 2 negativas de actor. Fixtures existentes executadas dentro de transações com ROLLBACK, sem editar manualmente registros operacionais para envelhecê-los. Nenhum reset ou substituição de dados do banco persistente.

## B. Runtime e smoke real — PENDENTE

Frontend Vite acessível em http://127.0.0.1:5173, servindo composição HTTP com VITE_API_BASE_URL=http://127.0.0.1:3100. Fastify responde health 200, catálogo 200 e recuperação de sessão 200/no-store. GET anônimo de `/api/admin/analytics` retorna **404 ROUTE_NOT_FOUND**, sem no-store: não é a evidência esperada de bloqueio 401 do endpoint atual.

Diagnóstico local: Fastify PID 54268 foi iniciado em **15/10/2026 18:42:13**, antes do checkpoint da fase 3; usa server.js com --env-file-if-exists=.env. Vite PID 48756 também foi iniciado em 15/10. O código atual registra a rota e a integração do código atual passou. Classificação: **processo local desatualizado**, não defeito de implementação comprovado. O operador posteriormente confirmou reinício no mesmo terminal/configuração, preservando os secrets. A checagem posterior está registrada abaixo; não substituímos credenciais.

### Retomada após reinício informado pelo operador

O usuário confirmou reinício do Fastify preservando secrets/configuração. Verificação HTTP independente nesta retomada: /health **200**, /ready **200**, GET /api/admin/analytics sem sessão **401 AUTH_REQUIRED**, com **Cache-Control: no-store** e **X-Content-Type-Options: nosniff**. O 404 do processo antigo foi resolvido sem alteração de código. Essa evidência comprova a rota carregada e negação anônima, não acesso autenticado nem renderização no browser.

Aberta /admin/analytics no navegador padrão para continuidade manual com a sessão do operador. Solicitada confirmação dos três períodos/rótulos e contadores de Hoje antes da geração de novos eventos. Resultados autenticados e comparação antes/depois ainda pendentes.

Solicitada evidência manual de navegação/autenticação, períodos, rótulos, visita nova/F5, tentativa sem conclusão, outra com pedido aceito e contadores antes/depois. Nenhuma resposta com resultados recebida até este registro. Não houve ferramenta de navegação integrada disponível; HTTP direto, testes de controller e Fastify injection não são apresentados como smoke visual.

| Item de uso real | Evidência nesta fase |
|---|---|
| /admin/analytics protegido no browser e acesso autenticado | Pendente com runtime atualizado |
| Sessão expirada/erro na interface | Pendente; integração automatizada cobre inativação/logout |
| API administrativa no-store / acesso anônimo negado | Runtime reiniciado: GET anônimo 401/no-store/nosniff PASS; acesso autenticado visual pendente |
| Três períodos, visitas/dispositivos aproximados e estados do funil | Rótulos/contratos verificados por testes; observação visual pendente |
| Conversão/abandono, Sem base, ausência de NaN/Infinity | Testes automatizados PASS; observação visual pendente |
| Nova visita, checkout não concluído, outro pedido aceito, mudança de agregados | Pendente; não gerados novos eventos reais nesta fase |
| F5 preserva visitante/visita | Regressão automatizada PASS; smoke posterior da fase 4 pendente |
| Resposta de rede do browser sem PII/hashes/carrinho/timestamps individuais | Pendente no browser; projeção/API e privilégios SQL aprovados automaticamente |
| Falha de agregado não compromete catálogo/checkout | Catálogo real 200 com rota admin ausente; pedido real sob essa condição não testado |

Não reutilizar o smoke da fase 2 como comprovação da nova página da fase 3.

## Semântica e privacidade verificadas

SQL 011/013 existentes confirmam exatamente >=24h sem conclusão = abandoned, <24h = in_progress, completed_at presente prevalece e conclusão tardia reclassifica. Sem espera manual de 24h ou alteração de linhas operacionais.

UI/design usam America/Fortaleza: hoje desde meia-noite local; 7 dias incluindo hoje + seis datas anteriores; 30 dias incluindo hoje + 29 datas anteriores; limite [início, instante da consulta). São janelas de calendário, coorte por started_at e relógio servidor. A interface informa o início e o instante da consulta em texto; a confirmação visual continua pendente.

Conversão terminal = completed/(completed+abandoned); abandono terminal = abandoned/(completed+abandoned). In-progress excluído; denominador zero = null/Sem base. Checkout concluído significa pedido aceito pelo servidor, não pagamento/entrega/status completed comercial. Métricas continuam aproximadas e best-effort.

Verificações automatizadas confirmam agregados com counts/rates e metadados de janela/consulta somente; sem hashes, PII, carrinho ou timestamps individuais. Acesso SQL pelo actor admin validado, runtime sem CRUD privado. Nenhuma nova associação de analytics a orders, preço ou inventory; nenhum acesso/modificação Supabase.

## C. Regressão de 2026-10-21

| Check | Resultado |
|---|---|
| Frontend completo | **454/454**, zero falhas/skips |
| API unitários | **54/54**, zero falhas/skips |
| API integrações sequenciais | **9/9**, zero falhas/skips |
| SQL 001/003/004/005/006/007/008/011/013 | **9 suítes PASS** |
| Bootstrap PostgreSQL 17 vazio 000→170 | PASS em banco descartável |
| Build | PASS; 2 avisos conhecidos INEFFECTIVE_DYNAMIC_IMPORT |
| Lint | PASS |
| Validação do catálogo | 0 erros / 0 warnings |
| Audit frontend | **FAIL: 1 vulnerabilidade alta** |
| Audit backend | **PASS: 0 vulnerabilidades** |
| git diff --check | PASS |

SQL e integrações completas executados no container descartável `capim-analytics-four-20261021`, loopback 55436, tmpfs, encerrado ao final. Somente as suítes analytics rollback-only foram executadas no persistente. Fixtures de carga/restore 009/010/012 e dump/restore completo não foram repetidos; não confundir nove suítes de regressão com uma nova validação de restore.

### Gate de dependências reprovado

Audit frontend identifica Vite instalado 8.2.1, faixa reportada 8.2.0–8.2.2, com uma dependência vulnerável de severidade alta e seis advisories associados: GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw, GHSA-587h-7wmj-h5pm, GHSA-9jrq-w75r-8gcw, GHSA-rq7h-c2jc-7f22, GHSA-vfpm-58rq-9qcg. Resultado obtido de npm audit no registry.npmjs.org; não atribuir a introdução dos achados à fase 4. O resultado zero de 19/10 permanece histórico, não representa este novo audit.

Nenhum audit fix, install/update ou alteração de manifest/lockfile executado. Remediação de dependência permanece pendente, a ser tratada com escopo explícito BETA-ANALYTICS-4-FIX1 e revalidação afetada. Não foi criada correção de produto/schema nesta fase; a aplicação de 170 já implementada e o diagnóstico de processo antigo são ações de currency do ambiente.

## D. Limitações e fechamento

A interrupção anterior incluiu bloqueio da ferramenta de consulta de processos por revisão automática, devido a limite de uso. Na retomada, as consultas autorizadas e os checks acima foram concluídos; esse bloqueio não explica a vulnerabilidade nem constitui falha do produto.

Restam: smoke real completo e registro de contadores, resolução do gate de dependências e decisões de retenção raw/legal/consent/DNT/abuse/pollution antes do público. Nenhum desses gates é dispensado pela regressão funcional aprovada. BETA-ANALYTICS-4 não está encerrado; conclusão atual **FAIL** por gates pendentes/reprovados. PRE-PROD-5.7 não retomado; Beta público bloqueado; Supabase ACTIVE LEGACY.

Arquivos de produto alterados nesta fase: somente este relatório e docs/CATALOG_BETA_ROADMAP.md. PDF preexistente preservado, untracked. Sem commit/push e sem alterações em manifests/lockfiles.

## Evidência posterior — acesso autenticado e baseline visual

Criada, por autorização explícita do usuário, uma identidade administrativa exclusiva para smoke no banco local, sem alterar contas existentes. Senha aleatória armazenada somente como hash Argon2id no banco; nenhuma credencial é registrada neste relatório. Conta sem expiração automática, a desativar após os testes. Verificação HTTP real: login **200**, agregado autenticado **200/no-store**, logout da sessão de verificação **200**. Não confundir essa verificação HTTP com navegação visual.

O usuário enviou captura do cartão **Hoje**: visitas **0**, dispositivos/navegadores únicos aproximados **0**, checkouts iniciados **0**, em andamento **0**, abandonados **0**, concluídos/pedido enviado **0**. Conversão terminal e abandono terminal exibem **Sem base**, sem NaN/Infinity visíveis. Rótulos de aproximação, abandono 24h e pedido enviado aparecem corretamente nesse cartão.

Esta captura constitui baseline visual do período Hoje. Não comprova os cartões 7/30 dias, o texto explicativo completo, geração de novos eventos, F5, evolução dos contadores ou comportamento sob falha. Próximo passo: gerar visita nova e tentativa sem conclusão em janela privada independente da sessão administrativa, recarregar para verificar estabilidade, e depois realizar outro checkout independente com pedido aceito pelo servidor. Smoke permanece em andamento; audit frontend alto continua pendente.

### Smoke manual — visita nova e checkout sem conclusão

Após as instruções para abrir janela anônima, visitar o catálogo, entrar no checkout sem concluir e repetir F5, o usuário informou “tudo certo” e enviou nova captura de Hoje: visitas **1**, dispositivos/navegadores únicos aproximados **1**, iniciados **1**, em andamento **1**, abandonados **0**, concluídos **0**. Ambas as taxas continuam **Sem base**. Evolução observada em relação ao baseline zerado é compatível com uma nova visita/dispositivo e uma tentativa não terminal.

Resultado: **PASS manual informado pelo usuário** para esse roteiro, incluindo preservação das contagens no F5 conforme confirmação textual. A captura isolada comprova os valores finais; não é uma gravação independente do reload. Pedido aceito em outro checkout e sua atualização nos agregados continuam pendentes.

### Smoke manual — segundo checkout e conclusão no agregado

Após o roteiro de manter a primeira tentativa incompleta e concluir outro checkout independente, o usuário enviou captura de Hoje: visitas **2**, dispositivos/navegadores únicos aproximados **2**, iniciados **2**, em andamento **1**, abandonados **0**, concluídos/pedido enviado **1**. Conversão terminal **100%** e abandono terminal **0%**.

Evidência visual **PASS** para coexistência de tentativa em andamento e concluída e taxas terminais: 1/(1+0)=100%, 0/(1+0)=0%, excluindo a tentativa em andamento. A evolução do agregado é compatível com conclusão registrada pelo servidor. A captura não mostra a tela de sucesso do checkout ou a requisição comercial; não atribuir essa observação visual ao executor. Visitas/dispositivos também cresceram de 1 para 2; sem evidência sobre compartilhamento/isolamento de storage entre as janelas, não concluir que abrir uma aba sempre cria visitante novo nem que houve duplicação por F5.

Continuam pendentes a confirmação visual dos cartões 7/30 dias e explicações de período/conclusão, demais cenários manuais de segurança/falha e a remediação do audit frontend alto. O fechamento global da fase ainda não é PASS.

### Smoke manual — três períodos e confirmação de sucesso

O usuário respondeu “tudo certo” à solicitação de confirmar sucesso após envio do pedido e apresentar os demais períodos, fornecendo captura dos três cartões. Sucesso no checkout: **PASS informado pelo usuário**, sem alegar observação independente da requisição comercial.

| Métrica | Hoje | Últimos 7 dias | Últimos 30 dias |
|---|---|---|---|
| Visitas | 2 | 7 | 7 |
| Dispositivos/navegadores aproximados | 2 | 2 | 2 |
| Iniciados | 2 | 4 | 4 |
| Em andamento | 1 | 1 | 1 |
| Abandonados | 0 | 2 | 2 |
| Concluídos/pedido enviado | 1 | 1 | 1 |
| Conversão terminal | 100% | 33,3% | 33,3% |
| Abandono terminal | 0% | 66,7% | 66,7% |

**PASS visual** para os três períodos, estados, rótulos aproximados e arredondamento das taxas. Nos períodos maiores, 1/(1+2) e 2/(1+2) produzem 33,3% e 66,7%, sem incluir a tentativa em andamento. A captura evidencia estados abandonados, mas o limite exato de 24h e a conclusão tardia continuam comprovados pelas fixtures SQL existentes, não pela idade inferida da imagem. Não foi realizada nova edição de timestamps operacionais.

A seção “Como interpretar” aparece apenas pelo título na captura; seu texto está cortado. A confirmação textual geral do usuário não é registrada como inspeção visual independente do conteúdo completo. Texto explicativo/fuso e demais cenários manuais pendentes ainda precisam de evidência específica. Audit frontend alto permanece impeditivo do fechamento global.

### Smoke manual — seção Como interpretar

Nova captura fornecida pelo usuário mostra integralmente os quatro parágrafos de “Como interpretar”. **PASS visual** para: pedido enviado como aceitação pelo servidor, distinto de pagamento/entrega/conclusão comercial e confirmação WhatsApp; fórmulas terminais com in-progress excluído; Sem base quando não há terminais; abandono após 24h, precedência de conclusão tardia e coorte pela data de início; natureza aproximada/best-effort e efeitos de storage/navegador/falhas de registro.

Esta evidência resolve a pendência anterior do texto cortado. A captura não inclui o cabeçalho de timezone/janelas, nem demonstra cenários de sessão expirada, resposta de rede autenticada no browser ou falha do agregado durante uso comercial; não atribuir esses resultados à imagem. O gate de dependências segue reprovado até remediação explícita.

### Smoke manual — proteção da página sem sessão

Após instrução para abrir /admin/analytics em janela anônima sem login administrativo, o usuário respondeu “confirmado”. **PASS manual informado pelo usuário**: página exige autenticação e não apresenta métricas sem sessão. Complementa a verificação HTTP independente já registrada (401 AUTH_REQUIRED/no-store). Não equivale a teste de expiração/revogação de sessão previamente autenticada.

### Smoke manual — logout e acesso revogado entre abas

Após o roteiro de manter o dashboard aberto, sair em outra aba do mesmo navegador e atualizar a primeira, o usuário informou que as métricas deixaram de ser exibidas e houve retorno à tela de login. **PASS manual informado pelo usuário** para logout/revogação e remoção das métricas após nova verificação. Não se apresenta esse teste como expiração natural por timeout; essa condição não foi observada manualmente.

### Smoke manual — resposta autenticada no Network

Após instrução para autenticar, atualizar o dashboard e inspecionar /api/admin/analytics no Network, o usuário respondeu “confirmado”. **PASS manual informado pelo usuário**: status 200, Cache-Control: no-store, resposta somente com contagens/taxas/fuso e datas de janelas/consulta; sem hashes, dados pessoais ou conteúdo do carrinho. Nenhum cookie/token foi solicitado ou registrado. Esta evidência complementa as verificações automatizadas de projeção de DTO e privilégios privados.

### Smoke manual — falha isolada do agregado e recuperação

Após o roteiro de bloquear somente */api/admin/analytics* no DevTools, atualizar métricas, realizar checkout na mesma aba e remover o bloqueio, o usuário informou “deu tudo certo”. **PASS manual informado pelo usuário** para os três pontos: erro recuperável no dashboard, pedido comercial funcionando durante o bloqueio isolado e recuperação das métricas após desbloqueio/atualização. Não foi solicitado bloquear /api/orders nem parar Fastify. Evidência de isolamento no browser; não equivale a simulação de indisponibilidade total do PostgreSQL/API.

Consolidado manual até aqui: PASS para baseline zero/Sem base, visita/tentativa sem conclusão e F5 conforme confirmação, segundo checkout aceito e evolução de agregados, três períodos/taxas, texto Como interpretar, acesso sem sessão negado, logout entre abas com retorno ao login, resposta autenticada aggregate-only 200/no-store e falha isolada/recovery sem bloquear comércio. Expiração natural por timeout não foi observada; logout/revogação foi o cenário manual de perda de sessão. A imagem do cabeçalho de fuso/janelas ainda não foi fornecida, embora o contrato seja coberto por código/documentação e SQL. A vulnerabilidade alta do Vite continua reprovando o fechamento global; nenhuma remediação foi executada.

### Smoke manual — cabeçalho de fuso e janelas

Captura fornecida pelo usuário confirma **Fuso: America/Fortaleza**, períodos incluindo hoje e os 6 ou 29 dias anteriores, até a consulta no servidor. Instante exibido: **21/10/2026, 18:51:50**. Também explicita dispositivos/navegadores aproximados, não pessoas identificadas. **PASS visual**, resolvendo a pendência anterior do cabeçalho.

Conferências visuais e roteiros manuais solicitados ao usuário estão registrados como PASS, com proveniência indicada. Precisão dos limites [início, consulta), >=24h e conclusão tardia é sustentada pelas suítes SQL; não inferida apenas de capturas. Perda de sessão foi testada manualmente por logout/revogação, não por expiração natural. O gate de dependências permanece **FAIL: 1 vulnerabilidade alta no Vite**; conclusão global BETA-ANALYTICS-4 permanece FAIL/fechamento pendente até remediação e revalidação. Conta administrativa temporária ainda requer desativação ao término dos testes; credenciais não constam deste relatório.

## BETA-ANALYTICS-4-FIX1 — atualização mínima de segurança

Diagnóstico em 2026-10-21: Vite direto 8.2.1, também utilizado pelo peer de @vitejs/plugin-react. Audit: 1 pacote HIGH, seis advisories: GHSA-698v-4r3x-3vcv (moderate), GHSA-r825-w8mm-5pxw (moderate), GHSA-587h-7wmj-h5pm (high; bypass de fs.existsSync no launch-editor em Windows), GHSA-9jrq-w75r-8gcw (low), GHSA-rq7h-c2jc-7f22 (moderate) e GHSA-vfpm-58rq-9qcg (moderate). O resumo agregado informa 8.2.0–8.2.2, mas os detalhes via informam >=8.2.0 <=8.2.3. Registry não publica 8.2.3; menor patch publicado fora de ambas as faixas: **8.2.4**. npm outdated oferecia 8.3.5; não foi adotado.

Vite atualizado **8.2.1 → 8.2.4**. package.json mudou somente o mínimo de ^8.2.0 para ^8.2.4; a faixa antiga já admitia o patch, portanto a mudança do manifesto não era tecnicamente obrigatória, mas impede resolução abaixo do mínimo corrigido. package-lock.json atualizou Vite e sua cadeia necessária Rolldown (1.2.3 → 1.2.15, exigência nova ~1.2.4), bindings opcionais e @oxc-project/types (0.143.0 → 0.155.0). Nenhuma família não relacionada foi atualizada. Sem --force ou audit fix. Requisitos Node mantidos; código-fonte, contratos de ambiente/configuração, manifests/locks backend e comportamento da aplicação não foram alterados.

Validação após upgrade:

- Frontend: **454/454 PASS**, zero falhas/skip.
- API unit: **54/54 PASS**, zero falhas/skip.
- Integração: **9/9 PASS**, zero falhas/skip, PostgreSQL descartável isolado, incluindo checkout fail-soft/idempotência e admin analytics autenticado.
- SQL: **9/9 suítes PASS** (001, 003, 004, 005, 006, 007, 008, 011, 013), bootstrap completo até 170. Analytics: 13 + 17 + 26 assertivas e 2 negativas de actor. Fixtures específicas de dump/restore não foram reexecutadas neste FIX1.
- npm audit frontend: **0 vulnerabilidades**; backend: **0 vulnerabilidades**.
- Build com Vite 8.2.4: PASS, 173 módulos; lint PASS; validate:catalog PASS, 0 erros/0 warnings. Dois avisos conhecidos INEFFECTIVE_DYNAMIC_IMPORT preservados.
- Rotas /checkout e /admin/analytics preservadas no build; nenhuma alteração em src/.
- Instalação teve aviso EPERM de limpeza de binding antigo em uso; instalação, resolução e build concluíram. Reinício do frontend solicitado para validar o processo atualizado.
- Sanity real pós-upgrade: **PASS manual informado pelo usuário em 2026-10-25**, com catálogo, checkout, /admin/analytics autenticado e request 200. Smoke anterior preservado, incluindo contagens, F5, estados, fórmulas terminais, Fortaleza, auth/no-store/privacy e fail-soft.

Sem commit/push/staging. PDF alheio preservado e não rastreado. PRE-PROD-5.7 pausado; Supabase ACTIVE LEGACY. Sanity pós-upgrade confirmado no fechamento abaixo.

## 2026-10-25 — fechamento final / PASS

Evidência manual fornecida pelo usuário, após o upgrade, com **Vite 8.2.4 ativo**:

- Catálogo carrega normalmente: PASS.
- Checkout carrega normalmente: PASS.
- /admin/analytics autenticado carrega normalmente: PASS.
- GET /api/admin/analytics: 200 PASS; Cache-Control: no-store PASS.
- Ctrl+F5 sem regressão bloqueante visível: PASS.

O usuário reconfirmou a validade do smoke real anterior: Hoje/7/30 dias; visitas e dispositivos aproximados; semântica de visitante/visita no F5; checkout em andamento e conclusão após sucesso real do pedido; taxas terminais e denominador zero como Sem base; janelas America/Fortaleza; acesso anônimo negado e logout/perda de sessão; agregado autenticado 200/no-store sem hashes, PII ou carrinho; falha de analytics sem bloquear pedido e recuperação posterior do dashboard. Evidências anteriores preservadas, sem atribuir ao teste de logout uma observação de expiração natural.

FIX1 resolveu GHSA-587h-7wmj-h5pm com Vite 8.2.1 → 8.2.4. Mantidos os resultados já executados: audits frontend/backend 0 vulnerabilidades; frontend 454/454, API unit 54/54, integração 9/9 e SQL 9/9 suítes PASS; build PASS com dois avisos conhecidos de imports dinâmicos, lint PASS e catálogo 0 erros/0 warnings. Este fechamento altera somente relatório e roadmap, sem nova mudança de código ou dependências.

**BETA-ANALYTICS-4-FIX1 = PASS. BETA-ANALYTICS-4 = PASS. Analytics track = COMPLETE.** Sem commit/push. **PRE-PROD-5.7 permanece pausado aguardando checkpoint**; Supabase permanece **ACTIVE LEGACY**. Gates restantes do Beta público não foram dispensados.
