# Capim Santo Catálogo — Roadmap de Beta, Estabilização e Separação da Loja Online

> **Documento vivo do projeto**
>
> Este arquivo deve permanecer versionado no Git e ser atualizado ao final de cada fase relevante. Ele funciona como fonte de verdade operacional para o caminho do **Capim Santo Catálogo** até a versão estável `v1.0.0` e para a futura criação do projeto separado **Capim Santo Loja Online**.

---

## 1. Objetivo deste documento

Este documento existe para:

- registrar o estado atual do projeto;
- marcar claramente o que já foi concluído e o que ainda falta;
- definir gates obrigatórios antes do Beta e antes da `v1.0.0`;
- impedir que funcionalidades da futura Loja Online contaminem o escopo do Catálogo;
- orientar o Codex em implementações incrementais;
- registrar decisões de arquitetura e de release;
- documentar o ciclo de uso real do Beta;
- evitar que uma feature seja considerada concluída sem validação suficiente;
- preparar uma futura cópia/fork do Catálogo estável para a Loja Online;
- permitir que o Catálogo continue funcionando de forma independente enquanto a Loja Online evolui.

Este documento **não substitui** `AGENTS.md`, migrations, testes automatizados, documentação técnica específica de módulos nem release notes. Ele coordena essas fontes.

---

# 2. Visão de produto

O projeto deve ser tratado como dois produtos distintos.

## 2.1 Capim Santo Catálogo

Produto atual.

Objetivo:

- catálogo público de produtos;
- categorias;
- preços;
- disponibilidade;
- carrinho;
- checkout sem pagamento online;
- solicitação de pedido;
- administração;
- acompanhamento de pedidos;
- estoque;
- autenticação administrativa.

O Catálogo deve chegar a uma versão estável e utilizável em produção.

### Escopo final do Catálogo

Inclui:

- navegação pública;
- catálogo;
- carrinho;
- checkout;
- solicitação de pedido;
- WhatsApp explícito após sucesso;
- administração de produtos;
- lifecycle de produtos;
- inventário;
- pedidos administrativos;
- acompanhamento operacional;
- histórico;
- filtros;
- autenticação administrativa.

### Fora do escopo do Catálogo

- pagamento online;
- gateway de pagamento;
- webhook de pagamento;
- captura/autorização financeira;
- reembolso financeiro automatizado;
- conciliação de pagamentos;
- funcionalidades futuras exclusivas de e-commerce.

Esses itens pertencem à **Loja Online**.

## 2.2 Capim Santo Loja Online

Produto futuro.

A Loja Online deve nascer de uma **release estável do Catálogo**, preferencialmente `v1.0.0`.

Ela deverá possuir:

- repositório próprio;
- Supabase próprio;
- ambiente DEV próprio;
- deploy próprio;
- secrets próprios;
- roadmap próprio.

A Loja Online poderá reutilizar a arquitetura do Catálogo, mas deve evoluir de forma independente.

### Regra fundamental

> O desenvolvimento da Loja Online nunca deve colocar o Catálogo em produção em risco.

---

# 3. Estratégia de separação futura

```text
CapimSantoCatalogo
        |
        | estabilização
        v
      v1.0.0
        |
        +--------------------------+
        |                          |
        v                          v
Catálogo em produção      CapimSantoLojaOnline
permanece estável         novo repositório/projeto
                          desenvolvimento independente
```

## 3.1 Não usar apenas branch permanente

A separação futura não deve depender apenas de uma branch permanente no mesmo projeto como única barreira.

Preferência:

- novo repositório;
- novo projeto Supabase;
- novo deploy;
- novas variáveis;
- novos secrets.

---

# 4. Ambientes

## 4.1 Desenvolvimento atual

Ambiente conhecido:

```text
CapimSantoCatalogo-DE
```

Ref DEV conhecida no projeto:

```text
djizihcdgfwhzxehyrjh
```

O DEV permanece testável, mutável, descartável e separado dos dados reais de produção.

## 4.2 Beta / Produção do Catálogo

Criar futuramente, conforme o target DigitalOcean condicionado aprovado em LOCAL-8:

```text
CapimSantoCatalogo-PROD
```

> Não transformar o projeto DEV atual em produção.

`CapimSantoCatalogo-PROD` agora designa o ambiente isolado do Catálogo, não necessariamente um projeto Supabase. Nenhum recurso PROD existe ainda; Supabase permanece `ACTIVE LEGACY` até cutover e retirement aprovados.

## 4.3 Futuro desenvolvimento da Loja Online

Criar futuramente:

```text
CapimSantoLojaOnline-DE
```

Posteriormente:

```text
CapimSantoLojaOnline-PROD
```

## 4.4 Dados pessoais

Ao criar a Loja Online a partir do Catálogo, **NÃO copiar indiscriminadamente**:

- nomes de clientes;
- telefones;
- endereços;
- observações;
- pedidos reais;
- dados operacionais privados;
- audit logs com conteúdo sensível.

Pode-se copiar de forma controlada:

- código;
- migrations;
- schema;
- fixtures de referência permitidas;
- configuração estrutural;
- catálogo/produtos aprovados por processo específico.

---

# 5. Convenções de status deste roadmap

Usar somente:

- `[x]` — concluído e validado;
- `[ ]` — ainda não iniciado ou pendente;
- `[~]` — em andamento;
- `[!]` — bloqueado;
- `[-]` — explicitamente fora de escopo;
- `[R]` — requer nova rodada de uso real;
- `[D]` — decisão pendente.

Ao concluir uma fase:

1. atualizar checkbox;
2. registrar resultado;
3. registrar baseline de testes;
4. registrar commit/tag relevante, quando existir;
5. adicionar notas em **Histórico de atualização**;
6. não apagar registros históricos relevantes.

---

# 6. Estado técnico consolidado

## 6.1 Orders / Checkout

- [x] **4B.3J.10 — ORDERS / CHECKOUT — COMPLETE**

Cobertura consolidada:

- criação pública de pedido;
- idempotência;
- canonicalização;
- telefone BR;
- `EDIT → REVIEW → SUBMITTING → SUCCESS`;
- retry seguro;
- classificação de timeout/gateway;
- carrinho limpo somente após sucesso remoto;
- WhatsApp explícito;
- admin list/detail/lifecycle;
- inventory decrement/restore;
- stale conflict;
- timeout de lifecycle com estado remoto incerto;
- recuperação por leitura;
- privacy boundaries;
- zero PII indevida em storage.

Baseline no fechamento:

```text
SQL: 561/561
JavaScript: 372/372
Build: PASS
Lint: PASS
```

## 6.2 Admin Orders Operational View

- [x] **4B.3J.11 — ADMIN ORDERS OPERATIONAL VIEW — COMPLETE**

Inclui:

- visão padrão `Em andamento`;
- histórico separado;
- Pendentes antes de Confirmados;
- counts remotos;
- busca por data server-side;
- `America/Fortaleza` para datas civis;
- query params;
- retorno detail → list preservando contexto;
- polling controlado de 15 s;
- pausa em aba hidden;
- refresh imediato em visible;
- single-flight;
- ausência de overlap;
- histórico sem polling;
- smoke runtime completo.

Baseline atual conhecido:

```text
SQL: 610/610
JavaScript: 397/397
Build: PASS
Lint: PASS
Runtime smoke: PASS
```

---

# 7. Plano para Beta e versão final do Catálogo

## Trilha obrigatória BETA ANALYTICS

Autorização BETA-ANALYTICS-1 adiciona analytics ao escopo do Beta. **Analytics track = COMPLETE; checkpoint 0b40027 registrado. PRE-PROD-5.7 = PASS (2026-10-26)**, com dois ciclos operacionais aprovados e remediação backend validada. Beta público continua bloqueado; Supabase ACTIVE LEGACY preservado, sem infraestrutura PROD provisionada.

- [x] **BETA-ANALYTICS-1 — anonymous visit foundation — PASS IMPLEMENTATION após FIX1**: implementação e regressões locais aprovadas; audits frontend/backend com zero vulnerabilidades. Contratos em [BETA_ANALYTICS_DESIGN.md](BETA_ANALYTICS_DESIGN.md); evidências em [BETA_ANALYTICS_1_REPORT.md](BETA_ANALYTICS_1_REPORT.md). Uso real posterior continua obrigatório na fase 4 antes do feature freeze.
- [x] **BETA-ANALYTICS-2 — checkout funnel — COMPLETE / PASS IMPLEMENTATION**: smoke real informado pelo usuário e regressões revalidadas em 2026-10-19. Início anônimo, conclusão server-side best-effort e abandono derivado em 24h. [Relatório](BETA_ANALYTICS_2_REPORT.md).
- [x] **BETA-ANALYTICS-3 — admin analytics UI — PASS IMPLEMENTATION**: agregados privados por sessão admin, Hoje/7 dias/30 dias em America/Fortaleza, funil e taxas terminais; regressão automatizada aprovada. Validação visual/uso real posterior pendente na fase 4. [Relatório](BETA_ANALYTICS_3_REPORT.md).
- [x] **BETA-ANALYTICS-4 — regression/real-use validation — COMPLETE / PASS (2026-10-25)**: smoke real e sanity pós-upgrade Vite 8.2.4 confirmados pelo usuário, incluindo catálogo/checkout/dashboard autenticado, GET 200/no-store e Ctrl+F5. FIX1 PASS, audits frontend/backend zerados e regressão PASS. Analytics track COMPLETE; PRE-PROD-5.7 permanece pausado aguardando checkpoint. Retenção/legal/abuse continuam gates antes do público. [Relatório](BETA_ANALYTICS_4_REPORT.md).

Uma feature nova do Beta exige rodada subsequente de uso/regressão antes de integrar o feature freeze v1.0.0. Legal/consent/DNT e retenção raw permanecem decisões anteriores ao Beta; não há autorização Cloud, DNS, PROD, deploy ou migração de dados reais nesta trilha local.

# Beta 0 — Release Readiness

Status:

- [x] **BETA 0 — RELEASE READINESS**

Objetivo: auditar o projeto antes de qualquer uso real. Não significa ainda abrir o sistema para clientes reais.

Resultado da auditoria:

```text
D. MULTIPLE — BLOCKERS FOUND + INFRA DECISION REQUIRED
```

O core funcional está **READY CORE**, mas o Beta público permanece **BLOQUEADO** até os gates de preparação correspondentes passarem.

## 7.1 Gates do Beta 0

Os itens abaixo permanecem como gates de readiness/remediação. O encerramento da auditoria Beta 0 não implica que estes gates tenham passado.

- [ ] auditoria de Git;
- [ ] auditoria de env;
- [ ] auditoria de secrets;
- [ ] busca por valores DEV hard-coded;
- [ ] auditoria de rotas;
- [ ] catálogo público;
- [ ] carrinho;
- [ ] checkout;
- [ ] admin auth;
- [ ] admin products;
- [ ] admin orders;
- [ ] inventory;
- [ ] migrations;
- [ ] reprodução em banco vazio;
- [ ] dados iniciais de PROD;
- [ ] bootstrap do primeiro admin;
- [ ] hosting;
- [ ] domínio/origins;
- [ ] segurança;
- [ ] logs;
- [ ] PII;
- [ ] backup/recovery;
- [ ] monitoring mínimo;
- [ ] mobile;
- [ ] acessibilidade leve;
- [ ] branding/conteúdo;
- [ ] privacidade/legal;
- [ ] WhatsApp/config;
- [ ] testes;
- [ ] build;
- [ ] dependencies;
- [ ] documentação;
- [ ] Git hygiene;
- [ ] classificação de rate limiting/anti-spam;
- [ ] definição dos blockers antes do Beta.

## 7.2 Classificação dos achados

Todo achado deve receber uma categoria:

- **BLOCKER** — impede abrir Beta real.
- **MUST BEFORE BETA** — deve ser resolvido antes do primeiro uso real.
- **SHOULD DURING BETA** — pode entrar depois do primeiro deploy, desde que não comprometa segurança/integridade.
- **CAN WAIT FOR V1** — acabamento que pode esperar até o feature freeze.
- **STORE-ONLY** — não pertence ao Catálogo.

Exemplo conhecido:

```text
Pagamento online = STORE-ONLY
```

## 7.3 Beta 0 — Findings

### BLOCKER

- ~~abuso público de `api.create_order` sem mitigação~~ — resolvido tecnicamente no experimento LOCAL por Turnstile, Fastify, limiter PostgreSQL e autoridade comercial SQL; permanece pendente configurar e validar o equivalente PROD;
- primeiro administrador PROD ainda sem runbook seguro e reproduzível;
- checkout coleta nome, telefone, endereço e notas sem processo/aviso de privacidade validado; requer validação externa;
- ~~infraestrutura PROD ainda não decidida~~ — decisão `GO DIGITALOCEAN — CONDICIONADO A PRE-PROD MUSTS` aprovada em LOCAL-8; provisionamento e gates PROD continuam pendentes.

### MUST BEFORE BETA

- comprovar reprodução limpa do banco;
- corrigir a configuração de seed: `supabase/config.toml` habilita `./seed.sql`, mas o arquivo não existe;
- definir hosting, domínio, HTTPS e SPA fallback;
- configurar security headers;
- validar WhatsApp PROD;
- finalizar identidade HTML e conteúdo comercial sem inventar dados;
- documentar deploy, rollback, backup e recovery;
- executar smoke público, administrativo e mobile.

### SHOULD DURING BETA

- recuperação da tela de sucesso após F5;
- monitoring adicional;
- cobertura E2E;
- auditoria ampliada de acessibilidade;
- limpeza de dead code e assets.

### CAN WAIT FOR V1

- acabamento visual não crítico;
- otimização de chunks;
- remoção de assets antigos React/Vite;
- revisão dos helpers legados de backup/download;
- social metadata avançada.

### STORE-ONLY

- pagamento online;
- providers financeiros;
- webhooks de pagamento;
- refunds;
- reconciliation;
- lifecycle financeiro.

## 7.4 Decisões de infraestrutura reconciliadas

- [x] target de hosting: DigitalOcean, condicionado aos gates PRE-PROD;
- [x] frontend target: App Platform Static Site ou equivalente posteriormente aprovado;
- [x] API target: Caddy HTTPS → Fastify localhost;
- [x] database target: PostgreSQL 17 localhost, inicialmente no mesmo Droplet;
- [x] proteção pública target: Cloudflare Turnstile + limiter PostgreSQL;
- [x] backup target: lógico, criptografado e offsite;
- [D] public domain;
- [D] região PROD;
- [D] método de deployment dos security headers.

Supabase permanece `ACTIVE LEGACY` e backend oficial existente até migração/cutover aprovados. Nenhum ambiente DigitalOcean PROD foi provisionado.

## 7.5 Requisitos de identidade e conteúdo antes do Beta

- [ ] `lang="pt-BR"`;
- [ ] título final;
- [ ] favicon;
- [ ] meta description;
- [ ] nome comercial validado;
- [ ] WhatsApp validado;
- [ ] textos finais;
- [ ] imagens e conteúdo comercial aprovados.

## 7.6 Reconciliação das fases anteriores

1. `4B.3J.12-B1A/B1B` — reconciliadas pelo experimento LOCAL-5/7: o target aprovado é Browser → Turnstile → Fastify → limiter PostgreSQL → autoridade comercial SQL, mantendo idempotência obrigatória. Isso não significa configuração PROD concluída.
2. `4B.3J.12-B2` — reprodução PostgreSQL e bootstrap foram tecnicamente validados em LOCAL; o runbook e a execução PROD permanecem pendentes.
3. `4B.3J.12-B3` — identidade pública, domínio, configuração e conteúdo PROD permanecem pendentes.
4. `4B.3J.12-B4` — decision gate concluído por LOCAL-8; design executável e operação permanecem no plano PRE-PROD.
5. `4B.3J.12-C` — passa a significar provisionar o ambiente DigitalOcean aprovado, não criar automaticamente um projeto Supabase PROD.
6. `4B.3J.12-D` — permanece o smoke técnico do ambiente real.
7. `Beta 3.1` — continua sendo o primeiro ciclo de uso real após todos os gates anteriores.

O histórico original de B1A/B1B permanece preservado. A validação LOCAL-0..8 foi experimental e não autoriza tráfego ou infraestrutura PROD.

---

# Beta 1 — Ambiente Beta/PROD

Status:

- [ ] **BETA 1 — AMBIENTE BETA/PROD**

Objetivo: criar ambiente separado para operações reais.

## 8.1 Requisitos

- [ ] provisionar o ambiente DigitalOcean `CapimSantoCatalogo-PROD` conforme autorização Cloud específica;
- [ ] escolher região conscientemente;
- [ ] configurar autenticação administrativa própria e bootstrap offline;
- [ ] manter autenticação de clientes fora do escopo atual;
- [ ] aplicar migrations;
- [ ] validar schemas e entry points HTTP/SQL;
- [ ] validar grants;
- [ ] validar que o runtime não possui CRUD direto no schema `private`;
- [ ] criar primeiro admin sem senha hard-coded em Git;
- [ ] carregar catálogo real por processo controlado;
- [ ] configurar frontend para PROD;
- [ ] configurar hosting;
- [ ] configurar SPA fallback;
- [ ] configurar HTTPS;
- [ ] configurar env PROD;
- [ ] configurar origins/redirects;
- [ ] validar WhatsApp/configuração pública;
- [ ] registrar procedimento de rollback;
- [ ] registrar backup/recovery possível no plano utilizado.

### Gate de saída

Não avançar para Beta 2 enquanto a infraestrutura não for reproduzível e documentada.

---

# Beta 2 — Smoke Técnico de Produção

Status:

- [ ] **BETA 2 — PRODUCTION SMOKE**

Objetivo: provar o ambiente real antes do uso normal.

## 9.1 Público

- [ ] catálogo abre;
- [ ] categorias;
- [ ] produtos;
- [ ] preços;
- [ ] availability;
- [ ] tracked inventory;
- [ ] untracked inventory;
- [ ] carrinho;
- [ ] reload/F5;
- [ ] checkout retirada;
- [ ] checkout entrega;
- [ ] validação telefone;
- [ ] REVIEW;
- [ ] envio;
- [ ] sucesso;
- [ ] retry de transport;
- [ ] WhatsApp explícito.

## 9.2 Admin

- [ ] login;
- [ ] logout;
- [ ] F5;
- [ ] produtos;
- [ ] inventory;
- [ ] pedidos active;
- [ ] pedidos history;
- [ ] date filters;
- [ ] polling;
- [ ] detail;
- [ ] confirm;
- [ ] cancel;
- [ ] complete;
- [ ] stale behavior;
- [ ] timeout uncertainty recovery.

### Gate

Somente após o smoke técnico:

```text
BETA REAL LIBERADO
```

---

# Beta 3 — Validação por Uso Real Iterativa

Status:

- [ ] **BETA 3 — REAL USE VALIDATION**

Esta é a fase principal para definir a versão final do Catálogo.

## 10.1 Regra central

> O Beta 3 exige no mínimo **duas rodadas completas de uso real**.

Duas rodadas são o mínimo, não o máximo.

Se necessário:

```text
Beta 3.1
Beta 3.2
Beta 3.3
Beta 3.4
...
```

O ciclo continua até o conjunto de features do Catálogo estar estável.

---

# Beta 3.1 — Primeiro Ciclo Obrigatório de Uso Real

Status:

- [ ] **BETA 3.1 — PRIMEIRA RODADA DE USO REAL**

## 11.1 Perspectiva do comprador

- [ ] encontrar categorias;
- [ ] encontrar produtos;
- [ ] entender preços;
- [ ] entender venda por unidade/peso;
- [ ] entender disponibilidade;
- [ ] adicionar/remover carrinho;
- [ ] modificar quantidade/peso;
- [ ] entender retirada/entrega;
- [ ] preencher telefone;
- [ ] preencher endereço;
- [ ] REVIEW;
- [ ] confirmação;
- [ ] entendimento após sucesso;
- [ ] uso do WhatsApp;
- [ ] pontos de confusão;
- [ ] abandono do fluxo;
- [ ] problemas mobile.

## 11.2 Perspectiva administrativa

- [ ] identificação de novos pedidos;
- [ ] prioridade de pendentes;
- [ ] confirmados;
- [ ] histórico;
- [ ] busca por data;
- [ ] detail;
- [ ] confirmação;
- [ ] cancelamento;
- [ ] conclusão;
- [ ] estoque;
- [ ] alteração de produto;
- [ ] lifecycle de produto;
- [ ] tarefas repetitivas;
- [ ] informações faltantes;
- [ ] lentidão operacional;
- [ ] dependências externas desnecessárias;
- [ ] problemas mobile/tablet se usados na operação.

---

# 12. Registro obrigatório de feedback do Beta 3

Todo feedback deve ser registrado em uma destas categorias.

## BUG

```text
ID:
Tipo: BUG
Origem: comprador/admin
Severidade:
Passos:
Esperado:
Obtido:
Evidência:
Status:
```

## UX

```text
ID:
Tipo: UX
Origem:
Problema:
Impacto:
Fluxo atual:
Sugestão observada:
Decisão:
Status:
```

## FEATURE NECESSÁRIA

```text
ID:
Tipo: FEATURE NECESSÁRIA
Origem:
Problema real:
Por que o fluxo atual não atende:
Escopo mínimo:
Critério de aceite:
Status:
```

## FEATURE DESEJÁVEL

Melhoria útil, mas não obrigatória para a `v1.0.0`.

## STORE-ONLY

Funcionalidade que pertence à futura Loja Online.

---

# 13. Triagem de Features

Antes de implementar qualquer feature descoberta no Beta, perguntar:

> Esta funcionalidade é necessária para o **Catálogo cumprir corretamente sua finalidade** ou pertence à futura **Loja Online**?

A resposta deve ser registrada.

## 13.1 Critérios para FEATURE NECESSÁRIA

A feature deve resolver pelo menos um problema concreto observado de:

- impossibilidade de concluir fluxo essencial;
- risco de erro operacional;
- informação necessária ausente;
- tarefa administrativa inviável;
- experiência do comprador inadequada para o objetivo do Catálogo;
- inconsistência relevante.

## 13.2 Não transformar Beta em expansão ilimitada

Evitar adicionar por impulso:

- pagamentos;
- programa de fidelidade;
- cupons complexos;
- integrações financeiras;
- shipping marketplace;
- funcionalidades típicas de e-commerce que não são necessárias ao Catálogo.

Classificar como STORE-ONLY quando apropriado.

---

# Beta 3.1-F — Correções e Features do Primeiro Ciclo

Status:

- [ ] **BETA 3.1-F — CORREÇÕES / FEATURES APROVADAS**

Após a primeira rodada:

- [ ] consolidar bugs;
- [ ] consolidar UX;
- [ ] classificar features;
- [ ] separar STORE-ONLY;
- [ ] aprovar escopo;
- [ ] implementar incrementos pequenos;
- [ ] adicionar testes;
- [ ] rodar regressões;
- [ ] build/lint;
- [ ] deploy nova Beta;
- [ ] smoke técnico pós-deploy.

### Regra obrigatória

> Uma feature não é considerada validada apenas porque foi implementada.

Toda feature funcional nova criada a partir do Beta deve receber:

```text
[R] REQUER NOVA VALIDAÇÃO DE USO REAL
```

---

# Beta 3.2 — Segundo Ciclo Obrigatório de Uso Real

Status:

- [ ] **BETA 3.2 — SEGUNDA RODADA DE USO REAL**

Objetivo: validar não apenas o sistema, mas também as soluções introduzidas após Beta 3.1.

## 15.1 Validar novamente

- [ ] bugs corrigidos realmente desapareceram;
- [ ] features novas resolvem o problema original;
- [ ] comprador entende as features;
- [ ] administrador consegue operá-las;
- [ ] nenhuma regressão de fluxo;
- [ ] nenhuma etapa nova piorou a anterior;
- [ ] novos problemas foram registrados;
- [ ] novas necessidades foram classificadas.

### Regra

Se uma feature nova foi introduzida em `3.1-F`, ela só pode ser marcada como final quando houver evidência no `3.2`.

---

# Beta 3.n — Rodadas Adicionais

Status inicial:

- [ ] **BETA 3.3+ — SE NECESSÁRIO**

Se a segunda rodada descobrir nova necessidade funcional:

```text
USO REAL
    ↓
OBSERVAÇÃO
    ↓
REGISTRO
    ↓
CLASSIFICAÇÃO
    ↓
DECISÃO DE ESCOPO
    ↓
IMPLEMENTAÇÃO
    ↓
TESTES
    ↓
DEPLOY BETA
    ↓
SMOKE
    ↓
NOVO USO REAL
    └──────────────────↺
```

Não existe número máximo pré-definido de rodadas.

---

# 17. Gate de saída do Beta 3 — Feature Freeze

Status:

- [ ] **FEATURE FREEZE DO CATÁLOGO**

Só pode ser marcado quando:

- [ ] mínimo de duas rodadas reais concluídas;
- [ ] nenhuma feature nova do último ciclo sem revalidação real;
- [ ] nenhum bug crítico conhecido;
- [ ] nenhum bug de alta severidade conhecido;
- [ ] nenhum fluxo essencial bloqueado;
- [ ] comprador consegue concluir o fluxo essencial;
- [ ] admin consegue operar a rotina diária;
- [ ] inventory funciona de forma confiável;
- [ ] novos incrementos passaram por regressão;
- [ ] nenhum item permanece como FEATURE NECESSÁRIA;
- [ ] itens restantes são FEATURE DESEJÁVEL, CAN WAIT FOR V1/post-v1 ou STORE-ONLY.

Quando todos passarem:

```text
CATALOG FEATURE SET
FROZEN
```

---

# Beta 4 — Release Candidate / Acabamento

Status:

- [ ] **BETA 4 — RELEASE CANDIDATE**

Após feature freeze, evitar novas features.

Permitido:

- [ ] corrigir bugs;
- [ ] textos;
- [ ] pequenos ajustes UX;
- [ ] responsividade;
- [ ] configuração;
- [ ] segurança;
- [ ] documentação;
- [ ] deployment;
- [ ] recovery/rollback;
- [ ] smoke final;
- [ ] release notes.

## 18.1 Regra de reabertura

Se uma nova **feature funcional necessária** aparecer durante Beta 4:

```text
BETA 4
   ↓
feature necessária descoberta
   ↓
REABRIR BETA 3
   ↓
implementar
   ↓
nova rodada de uso real
```

Não lançar feature inédita diretamente na `v1.0.0` sem uso real posterior.

---

# 19. Release final — Catalog v1.0.0

Status:

- [ ] **CATALOG v1.0.0**

Gates:

- [ ] Feature Freeze aprovado;
- [ ] Release Candidate aprovada;
- [ ] SQL PASS;
- [ ] JS PASS;
- [ ] build PASS;
- [ ] lint PASS;
- [ ] smoke público PASS;
- [ ] smoke admin PASS;
- [ ] mobile crítico PASS;
- [ ] PROD config revisada;
- [ ] env/secrets revisados;
- [ ] backup/recovery documentado;
- [ ] admin bootstrap documentado;
- [ ] deployment documentado;
- [ ] rollback frontend documentado;
- [ ] privacy/legal validado;
- [ ] dados reais revisados;
- [ ] Git working tree clean;
- [ ] release/tag criada;
- [ ] release notes registradas.

Tag recomendada:

```text
v1.0.0
```

Não criar agora.

---

# 20. Pós-v1 — Catálogo em operação estável

Status:

- [ ] **CATÁLOGO ESTÁVEL EM PRODUÇÃO**

Política:

- somente bugs;
- segurança;
- compatibilidade;
- manutenção necessária;
- melhorias pequenas aprovadas.

Evitar incorporar automaticamente features exclusivas da Loja Online.

---

# 21. Criação futura da Loja Online

Status:

- [ ] **STORE 0 — FORK/CÓPIA CONTROLADA**

Somente iniciar após `v1.0.0` estável.

Procedimento:

1. [ ] confirmar tag `v1.0.0`;
2. [ ] criar novo repositório `CapimSantoLojaOnline`;
3. [ ] inicializar a partir do snapshot da tag;
4. [ ] alterar identificadores de projeto/package;
5. [ ] criar `CapimSantoLojaOnline-DE`;
6. [ ] aplicar migrations em banco vazio;
7. [ ] validar reprodução do schema;
8. [ ] importar somente dados de catálogo/referência aprovados;
9. [ ] não copiar PII;
10. [ ] criar novo admin DEV;
11. [ ] criar env/secrets próprios;
12. [ ] criar deploy próprio;
13. [ ] criar roadmap da Loja;
14. [ ] iniciar funcionalidades STORE-ONLY.

---

# 22. Desenvolvimento futuro da Loja Online

Exemplos de funcionalidades STORE-ONLY:

- [-] pagamento online no Catálogo;
- [ ] pagamento online na Loja;
- [ ] provider selection;
- [ ] webhook;
- [ ] payment idempotency;
- [ ] payment lifecycle;
- [ ] refunds;
- [ ] reconciliation;
- [ ] segurança de webhooks;
- [ ] eventos financeiros;
- [ ] checkout financeiro;
- [ ] features adicionais de e-commerce aprovadas futuramente.

---

# 23. Política de correções após o fork

## Catálogo → Loja

Bug genérico corrigido no Catálogo pode ser reproduzido manualmente, portado ou cherry-picked quando tecnicamente seguro.

## Loja → Catálogo

Features da Loja **não retornam automaticamente** ao Catálogo.

Só portar quando também fizer sentido para o Catálogo, houver decisão explícita e houver testes próprios.

## Regra

Não criar dependência de deploy entre os dois produtos.

---

# 24. Requisitos permanentes de arquitetura

- arquitetura modular;
- baixo acoplamento;
- business logic separada da UI;
- Supabase centralizado em repositories/boundaries;
- páginas não acessam tabelas privadas diretamente;
- `private` não é exposto ao browser;
- admin via RPC autenticada;
- `SECURITY DEFINER` com `search_path=''` quando aplicável;
- preços em cents;
- servidor é autoridade de preço;
- servidor é autoridade de inventory;
- carrinho não persiste preço como autoridade;
- cart Cloud usa product ID canônico;
- seed não é fallback de runtime;
- Cloud empty é estado vazio real;
- Cloud error é erro real;
- lifecycle respeita versões/concurrency;
- não fazer refactor amplo sem aprovação;
- não criar features comerciais inventadas;
- não fazer commit/push automático;
- parar quando o escopo se expandir.

---

# 25. Política de segurança antes de Beta

A auditoria formal Beta 0 foi concluída. Os itens abaixo permanecem pendentes de decisão, implementação ou validação antes do Beta público.

Itens conhecidos para classificar:

- [ ] rate limiting/anti-spam em `create_order`;
- [ ] abuse de endpoint anon;
- [ ] logs sem PII;
- [ ] ausência de service role no frontend;
- [ ] `.env` hygiene;
- [ ] CORS/origins;
- [ ] auth redirects;
- [ ] public signup;
- [ ] security headers;
- [ ] privacy notice;
- [ ] handling de errors;
- [ ] backup/recovery;
- [ ] monitoring mínimo.

Pagamento online é `STORE-ONLY` e não deve bloquear a release do Catálogo.

---

# 26. Política de testes

## Baseline atual

```text
SQL: 610/610
JavaScript: 397/397
Build: PASS
Lint: PASS
Catalog validation: PASS
```

## Antes de qualquer deploy Beta

Rodar conforme scripts reais do projeto:

- [ ] SQL completo quando houver alteração SQL;
- [ ] admin-orders;
- [ ] orders;
- [ ] cart;
- [ ] public-catalog;
- [ ] admin-catalog;
- [ ] auth;
- [ ] validate:catalog;
- [ ] build;
- [ ] lint;
- [ ] `git diff --check`.

## Para feature criada a partir de feedback real

Obrigatório:

1. testes automatizados;
2. regressões;
3. deploy Beta;
4. smoke;
5. nova rodada de uso real.

---

# 27. Política de commits e checkpoints

Após cada fase segura:

```powershell
git status
git diff --check
git diff --stat

git add ...
git commit -m "<mensagem específica>"
git push

git status
```

Codex:

- NÃO deve commit automaticamente;
- NÃO deve push automaticamente;
- NÃO deve reset/rebase automaticamente;
- deve reportar arquivos alterados;
- deve parar ao fim da fase.

---

# 28. Política de versão

Proposta:

```text
v0.9.0-beta.1
v0.9.0-beta.2
v0.9.0-beta.3
...
v1.0.0-rc.1
v1.0.0
```

A numeração final deve acompanhar as rodadas reais.

Não criar tag antes dos gates correspondentes.

---

# 29. Registro de Beta

| Versão | Tipo | Data | Objetivo | Resultado | Nova rodada necessária? |
|---|---|---|---|---|---|
| — | Beta 0 | 2026-09-03 | Release readiness | AUDITORIA CONCLUÍDA — BETA PÚBLICO BLOQUEADO | — |
| — | Beta 1 | — | Infraestrutura PROD | PENDENTE | — |
| — | Beta 2 | — | Smoke técnico | PENDENTE | — |
| — | Beta 3.1 | — | Primeiro uso real | PENDENTE | SIM |
| — | Beta 3.1-F | — | Correções/features | PENDENTE | SIM |
| — | Beta 3.2 | — | Segunda validação real | PENDENTE | A DEFINIR |
| — | Beta 4 | — | Release Candidate | PENDENTE | — |
| — | v1.0.0 | — | Release final | PENDENTE | — |

Adicionar novas linhas `Beta 3.n` quando necessário.

---

# 30. Backlog de feedback real

| ID | Tipo | Origem | Descrição | Prioridade | Escopo | Status | Revalidação real |
|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | — |

Valores possíveis para Escopo:

- CATALOG;
- STORE-ONLY;
- POST-V1;
- REJECTED.

Valores possíveis para Revalidação:

- NÃO NECESSÁRIA;
- PENDENTE;
- PASS;
- FAIL.

---

# 31. PRE-PROD — execução do target DigitalOcean aprovado

Status geral:

- [ ] **PRE-PROD — PUBLIC TRAFFIC BLOCKED**

Origem da decisão:

```text
EXPERIMENT LOCAL-0..7
→ viabilidade, regressão, recovery e restore comprovados
→ LOCAL-8 PRODUCTION INFRASTRUCTURE DECISION GATE
→ GO DIGITALOCEAN — CONDICIONADO A PRE-PROD MUSTS
```

Target aprovado, ainda não provisionado:

```text
React/Vite → DigitalOcean App Platform Static Site (ou equivalente aprovado)
Internet → Caddy HTTPS → Fastify localhost → PostgreSQL 17 localhost
Public order → Cloudflare Turnstile → Fastify → limiter PostgreSQL → SQL authority
PostgreSQL → backup lógico → criptografia → destino offsite
```

Supabase continua intacto e oficial até cutover aprovado e período de observação. Beta permanece bloqueado.

## 31.1 Estado de prontidão

| Área | Estado |
|---|---|
| Application code | READY |
| Database portability | READY |
| Security | READY WITH MUSTS |
| Backup mechanics | READY WITH MUSTS |
| Operations | NOT READY |
| Deployment | NOT READY |
| Observability | NOT READY |
| Infrastructure | NOT READY |

## 31.2 Registry de PRE-PROD MUSTs

Todos os itens começam em `TODO`. `Gate` é a evidência mínima para fechamento; nenhum item é concluído apenas por documentação ou implementação sem verificação. Na coluna `Fase`, `PP-n` é abreviação de `PRE-PROD-n`.

| ID | Descrição | Categoria | Necessidade | Dependência | Gate | Fase | Status |
|---|---|---|---|---|---|---|---|
| PPM-001 | Privacy/PII técnico | Privacy | Mapear e limitar dados pessoais | contratos atuais | checklist 31.3 aprovado e testado | PP-1 | DONE |
| PPM-002 | Review legal/externo | Privacy | Decidir requisitos não técnicos sem inventá-los | PPM-001 | decisão externa registrada | PP-10 | TODO |
| PPM-003 | Domínio e região | Infrastructure | Fixar origem, latência e residência operacional | decisão comercial | domínio/região aprovados | PP-2 | DESIGN COMPLETE / DECISION TODO |
| PPM-004 | Provisionar host | Infrastructure | Criar o target isolado | PP-003, autorização Cloud | inventário e ownership verificados | PP-6 | TODO |
| PPM-005 | Cloud firewall | Security | Expor somente 80/443 e SSH restrito | PPM-004 | scan externo; 5432/3100 fechados | PP-7 | TODO |
| PPM-006 | SSH hardening e patching | Security | Reduzir tomada do host | PPM-004 | login root/senha bloqueados; patch runbook | PP-7 | TODO |
| PPM-007 | TLS/Caddy | Security | HTTPS e renovação | PPM-003/004 | TLS válido e renewal testado | PP-7 | TODO |
| PPM-008 | Bind localhost | Network | Impedir bypass do proxy/DB público | PPM-004 | sockets e scan confirmam localhost | PP-7 | TODO |
| PPM-009 | CORS/APP_ORIGIN PROD | Application security | Fixar browser origin | PPM-003/007 | origins permitida/negada testadas | PP-8 | TODO |
| PPM-010 | Security headers | Application security | Endurecer respostas públicas | PPM-007 | header scan aprovado | PP-1/8 | TODO |
| PPM-011 | Secrets PROD | Security | Isolar credentials e chaves | PPM-004 | scan, permissions e owners aprovados | PP-7 | TODO |
| PPM-012 | Login limiter persistente | Application security | Sobreviver restart/múltiplos processos | PostgreSQL hardened | teste real entre processos | PP-1 | DONE |
| PPM-013 | Session cleanup | Maintenance | Limitar retenção de sessões | scheduler | job, métricas e falha testados | PP-3/7 | DESIGN COMPLETE / OPERATIONAL GATE TODO |
| PPM-014 | Order limiter cleanup | Maintenance | Limitar crescimento de buckets | scheduler | job e janela expirada testados | PP-3/7 | DESIGN COMPLETE / OPERATIONAL GATE TODO |
| PPM-015 | Backup automation | Recovery | Cumprir RPO aprovado | host/DB | execução agendada e alertada | PP-3/7 | DESIGN COMPLETE / OPERATIONAL GATE TODO |
| PPM-016 | Backup encryption | Recovery | Proteger PII fora do banco | secrets | restore exige chave autorizada | PP-3 | DESIGN COMPLETE / KEY+RESTORE GATE TODO |
| PPM-017 | Backup offsite | Recovery | Sobreviver perda do Droplet | PPM-015/016 | cópia fora do host verificada | PP-3/7 | DESIGN COMPLETE / PROVISIONING GATE TODO |
| PPM-018 | Restore drill | Recovery | Provar backup utilizável | PPM-015..017 | API opera contra restore fresh | PP-3/10 | DESIGN COMPLETE / RESTORE GATE TODO |
| PPM-019 | Process supervision | Operations | Restart controlado de Caddy/API/DB | PPM-004 | kill/reboot recovery testado | PP-2/7 | DESIGN COMPLETE / HOST GATE TODO |
| PPM-020 | Monitoring | Observability | Detectar CPU/RAM/disco/DB/API | PPM-004 | dashboards e probes ativos | PP-4/7 | DESIGN COMPLETE / OPERATIONAL GATE TODO |
| PPM-021 | Alerting | Observability | Acionar operador | PPM-020 | alertas sintéticos recebidos | PP-4/7 | DESIGN COMPLETE / PROVIDER+DELIVERY GATE TODO |
| PPM-022 | Log rotation/retention | Privacy/operations | Evitar PII e disco cheio | PPM-004 | rotação, limite e scan PII | PP-4/7 | DESIGN COMPLETE / HOST+PRIVACY GATE TODO |
| PPM-023 | Deployment controlado | Delivery | Releases repetíveis e auditáveis | runbook/CI | tag → deploy → smoke comprovado | PP-5/8 | DESIGN COMPLETE / PIPELINE+DEPLOY+SMOKE GATE TODO |
| PPM-024 | Migration procedure | Database | Aplicar SQL uma vez com owner isolado | backup/deploy | rehearsal em restore fresh | PP-5/9 | DESIGN COMPLETE / REHEARSAL GATE TODO |
| PPM-025 | Rollback | Recovery | Reverter frontend/API e tratar DB | PPM-023/024 | ensaio e abort criteria aprovados | PP-5/10 | DESIGN COMPLETE / ROLLBACK REHEARSAL+ABORT GATE TODO |
| PPM-026 | Data migration | Data | Levar dados autorizados e reconciliados | host hardened/privacy | contagens e invariantes aprovadas | PP-9/11 | TODO |
| PPM-027 | Admin bootstrap | Auth | Criar primeira credential sem reutilizar hash | host hardened/secrets | login/rotate/revoke testados | PP-7/9 | TODO |
| PPM-028 | Turnstile PROD | Abuse protection | Bloquear abuso com chaves reais | domínio/origin | success/failure/hostname/action | PP-8 | TODO |
| PPM-029 | Frontend deploy | Delivery | Servir build, TLS e SPA fallback | domínio/API | deep links e driver HTTP testados | PP-8 | TODO |
| PPM-030 | PROD smoke | Release | Provar público/admin/recovery real | PPM-001..029 aplicáveis | matriz técnica assinada | PP-10 | TODO |
| PPM-031 | Observation gate | Release | Validar estabilidade antes de retirement | cutover | período e critérios aprovados/atingidos | PP-12 | TODO |

## 31.3 Privacy/PII gate

### Technical privacy review — MUST

- campos identificados: nome, telefone, endereço/complemento, observações e dados operacionais de pedidos;
- persistência autorizada somente em `private.orders`, `private.order_items`, audit estritamente necessário e backups;
- acesso somente por entry points administrativos autenticados e operadores autorizados;
- `POST /api/orders` retorna somente o snapshot do pedido recém-criado; `/api/catalog` não retorna PII; `GET /api/admin/orders` e `GET /api/admin/orders/:id` são os endpoints HTTP autorizados a retornar as allowlists operacionais de pedido ao admin autenticado;
- password, session/CSRF tokens, Turnstile token, endereço, notas e request bodies não podem aparecer em logs;
- backups contêm PII e exigem criptografia, controle de acesso, retenção e destruição verificável;
- definir retenção por tipo de dado, procedure de correção/deleção e efeitos em backup/audit;
- definir processo de concessão/revogação e revisão de acesso administrativo;
- definir detecção, contenção, rotação, comunicação e recovery para incidente;
- proibir PII real em DEV/test e cópia indiscriminada para a futura Loja Online;
- exigir boundary, autorização, reconciliação e descarte seguro na migração PROD.

### LEGAL/EXTERNAL REVIEW — DECISION REQUIRED

Uma revisão externa deve decidir aviso de privacidade, bases/requisitos aplicáveis, retenção e atendimento ao titular. Este roadmap não presume nem inventa obrigação jurídica específica. O gate fecha somente com decisão externa registrada e refletida nos critérios técnicos.

## 31.4 Fases PRE-PROD

| Fase | Objetivo | Cloud mutation |
|---|---|---|
| PRE-PROD-0 | Reconciliar roadmap e plano | Não autorizada |
| PRE-PROD-1 | Application security closure | Não, salvo autorização nova explícita |
| PRE-PROD-2 | Infrastructure design e runbooks | Não autorizada |
| PRE-PROD-3 | Backup/recovery production design | Não autorizada |
| PRE-PROD-4 | Observability/logging design | Não autorizada |
| PRE-PROD-5 | Deployment/migration/rollback design | Não autorizada |
| PRE-PROD-6 | Provisionamento de infraestrutura | **EXPLICIT CLOUD MUTATION AUTHORIZATION REQUIRED** |
| PRE-PROD-7 | Hardened host e bootstrap | **EXPLICIT CLOUD/PROD MUTATION AUTHORIZATION REQUIRED** |
| PRE-PROD-8 | Production application deployment | **EXPLICIT CLOUD/PROD MUTATION AUTHORIZATION REQUIRED** |
| PRE-PROD-9 | Data migration rehearsal | Autorização de dados/targets obrigatória; sem PII em DEV |
| PRE-PROD-10 | Cutover readiness audit | Read-only por padrão; mutações exigem autorização |
| PRE-PROD-11 | Production cutover | **EXPLICIT CUTOVER, DNS AND PROD DATA AUTHORIZATION REQUIRED** |
| PRE-PROD-12 | Observation e Supabase retirement decision | Retirement exige aprovação formal própria |

Cada fase deve ter escopo pequeno, precondições, rollback, evidências e report próprios. PRE-PROD-6 é a primeira fase autorizável a criar recursos, mas PRE-PROD-0 não concede essa autorização.

## 31.5 Supabase retirement lifecycle

1. `ACTIVE LEGACY` — estado atual; backend oficial intacto e mutável conforme operação aprovada.
2. `READ-ONLY LEGACY` — após bloqueio de writes no cutover, preservado para conferência.
3. `ROLLBACK REFERENCE` — mantido sem novos writes enquanto rollback/reconciliação ainda forem possíveis.
4. `RETIREMENT ELIGIBLE` — somente após cutover bem-sucedido, observation gate cumprido, backup validado, reconciliação completa e ausência de necessidade de rollback.
5. `RETIRED` — somente após aprovação formal, export final e revogação controlada.

A duração da janela de observação será definida em PRE-PROD-10 conforme volume, criticidade, RPO/RTO aprovados e capacidade de reconciliação; não é fixada arbitrariamente aqui.

## 31.6 Data migration policy

- migrar categories, products, inventory, orders, order items, audit necessário e idempotency aplicável;
- preservar relações, IDs/keys necessários, centavos, versões e snapshots;
- não copiar sessões antigas;
- não presumir compatibilidade de hashes Supabase Auth;
- criar o primeiro admin PROD por bootstrap offline com credential nova;
- não copiar PII real para DEV, rehearsal não autorizado ou Loja Online;
- executar migração PROD somente após host hardened, privacy gate e backup/rollback;
- reconciliar contagens, totais, inventory, entry points, PII e audit antes do cutover.

## 31.7 Same-Droplet, backup, images e Realtime

PostgreSQL + Fastify no mesmo Droplet é `ACCEPTABLE INITIAL RISK`. Reavaliar/separar diante de pressão de recursos ou disco/I/O, connection exhaustion, RTO inadequado, necessidade de HA, múltiplas APIs, crescimento relevante de pedidos/PII ou indisponibilidade do host tornando-se inaceitável.

Objetivos candidatos, ainda `TO BE FORMALLY APPROVED` e não SLA:

- RPO candidate: 1 hora;
- RTO candidate: 4 horas.

Image hosting permanece `ACCEPTABLE INITIAL RISK / UNRESOLVED` enquanto URLs/referências existentes atenderem ao Beta. Não criar storage próprio sem requisito real.

Admin Orders polling de 15 segundos é aceito inicialmente. Realtime é `NOT REQUIRED FOR INITIAL PROD`.

---

# 32. Decision Log

## DEC-001 — Pagamento online fora da versão final do Catálogo

**Status:** APROVADA

Pagamento online será desenvolvido somente na futura Loja Online.

## DEC-002 — Catálogo e Loja Online serão produtos independentes

**Status:** APROVADA

A Loja Online será criada futuramente a partir da versão estável do Catálogo, com repositório/backend/deploy próprios.

## DEC-003 — Beta exige validação iterativa de uso real

**Status:** APROVADA

Beta 3 possui no mínimo duas rodadas de uso real. Uma feature nova descoberta e implementada durante Beta precisa passar por uma rodada posterior antes de integrar o feature freeze da `v1.0.0`.

## DEC-004 — Public Beta requires production readiness gates

**Status:** APROVADA

O core funcional não é suficiente para autorizar exposição pública. Antes do primeiro Beta público devem passar os gates de abuse protection, privacy validation, clean reproduction, admin bootstrap, infraestrutura PROD, configuração de deployment/security e production smoke.

## DEC-005 — Backend próprio em DigitalOcean como target condicionado

**Status:** APROVADA EM LOCAL-8

LOCAL-0..7 provaram a viabilidade técnica do backend próprio. LOCAL-8 decidiu `GO DIGITALOCEAN — CONDICIONADO A PRE-PROD MUSTS`, com frontend estático, Caddy/Fastify, PostgreSQL 17 inicialmente no mesmo Droplet, Turnstile e backup lógico criptografado offsite.

Esta decisão não significa deploy concluído. Supabase permanece intacto como backend oficial existente até migração, cutover, observação e retirement formalmente aprovados.

---

# 33. Próxima fase autorizada

Estado atual:

```text
4B.3J.10 COMPLETE
4B.3J.11 COMPLETE
4B.3J.12-A COMPLETE
LOCAL-0..7 PASS IMPLEMENTATION
LOCAL-8 GO DIGITALOCEAN — CONDITIONED
PRE-PROD-0 ROADMAP RECONCILIATION COMPLETE

Próxima:
PRE-PROD-1 — APPLICATION SECURITY CLOSURE
```

Status:

- [ ] **PRE-PROD-1 — APPLICATION SECURITY CLOSURE**

Objetivo: fechar o desenho e os gates verificáveis de privacy técnico, security headers, login limiter persistente e configurações application-level antes de qualquer provisionamento.

PRE-PROD-1 não autoriza criação de recursos Cloud, DNS, secrets PROD, deploy, migração ou cutover.

---

# 34. Regras para o Codex atualizar este documento

Ao final de uma fase, Codex deve:

1. abrir este arquivo antes de implementar;
2. confirmar fase atual;
3. não marcar item como `[x]` antes de gates reais;
4. atualizar somente as seções afetadas;
5. manter histórico;
6. registrar baseline novo;
7. registrar novo risco conhecido;
8. registrar decisão de escopo;
9. registrar qualquer item `[R]`;
10. nunca marcar FEATURE NECESSÁRIA como final sem revalidação real posterior;
11. não remover STORE-ONLY para encaixá-la no Catálogo;
12. não alterar decisões aprovadas sem pedir autorização;
13. incluir no report exatamente quais linhas/seções do roadmap precisam ser atualizadas;
14. não fazer commit/push automático.

---

# 35. Definition of Done do Catálogo

O Capim Santo Catálogo somente poderá ser considerado final quando:

- [x] Beta 0 concluído;
- [ ] Beta 1 concluído;
- [ ] Beta 2 concluído;
- [ ] Beta 3.1 concluído;
- [ ] Beta 3.1-F concluído quando necessário;
- [ ] Beta 3.2 concluído;
- [ ] todas as rodadas adicionais necessárias concluídas;
- [ ] todas as features necessárias revalidadas;
- [ ] feature freeze aprovado;
- [ ] Beta 4 / RC concluído;
- [ ] segurança de produção revisada;
- [ ] documentação mínima concluída;
- [ ] smoke final concluído;
- [ ] `v1.0.0` criada;
- [ ] Catálogo operando de forma independente;
- [ ] Loja Online ainda não interfere no Catálogo.

---

# 36. Histórico de atualização

## 2026-09-15 — PRE-PROD-0 roadmap reconciliation

Registrado:

- LOCAL-0..7 como validação técnica do backend próprio;
- LOCAL-8 como `GO DIGITALOCEAN — CONDICIONADO A PRE-PROD MUSTS`;
- target DigitalOcean ainda não provisionado;
- B1A/B1B e demais fases B reconciliadas sem apagar histórico;
- registry rastreável de PRE-PROD MUSTs;
- privacy/PII gate técnico separado de decisão legal/externa;
- fases PRE-PROD-1..12 e boundaries explícitos de Cloud/PROD mutation;
- lifecycle de retirement Supabase;
- política de migração sem sessões/hashes Supabase Auth presumidos;
- same-Droplet como risco inicial aceito com exit criteria;
- RPO 1h/RTO 4h apenas como candidatos a aprovação;
- Beta público mantido bloqueado;
- próxima fase definida como PRE-PROD-1.

## 2026-09-03 — 4B.3J.12-A concluída

Registrado:

- preflight de release readiness concluído;
- classificação `D. MULTIPLE — BLOCKERS FOUND + INFRA DECISION REQUIRED`;
- core funcional classificado como READY CORE;
- Beta público mantido BLOQUEADO;
- blockers de abuso público, bootstrap PROD, privacidade/PII e decisões de infraestrutura registrados;
- gaps MUST/SHOULD/CAN WAIT/STORE-ONLY classificados;
- baseline preservado em SQL `610/610`, JavaScript `397/397`, build PASS, lint PASS e Runtime Admin Orders PASS;
- próxima fase autorizada definida como `4B.3J.12-B1A`.

## 2026-09-02 — Documento inicial

Registrado:

- encerramento de Orders/Checkout;
- encerramento de Admin Orders Operational View;
- baseline SQL `610/610`;
- baseline JavaScript `397/397`;
- decisão de retirar pagamento online do escopo do Catálogo;
- estratégia futura Catálogo → Loja Online;
- criação de ciclo Beta com mínimo de duas rodadas de uso real;
- regra de revalidação obrigatória para features descobertas durante Beta;
- preparação da próxima fase `4B.3J.12-A`.

---

# 37. Resumo executivo atual

```text
CAPIM SANTO CATÁLOGO

Core catalog/order/admin:
████████████████████  COMPLETE

Beta readiness:
████████████████████  AUDIT COMPLETE — PUBLIC BETA BLOCKED

Production/Beta environment:
██░░░░░░░░░░░░░░░░░░  TARGET APPROVED — NOT PROVISIONED

Real-use validation:
░░░░░░░░░░░░░░░░░░░░  PENDING

Feature freeze:
░░░░░░░░░░░░░░░░░░░░  PENDING

v1.0.0:
░░░░░░░░░░░░░░░░░░░░  PENDING

Future Online Store:
STORE-ONLY / AFTER CATALOG v1.0.0
```

## 2026-09-15 — PRE-PROD-1 application security closure

Resultado de implementação: `ENVIRONMENT VERIFICATION GAP` somente para o smoke humano/browser e o scan no deployment futuro; nenhum recurso Cloud foi criado.

Registry executado nesta fase:

- `PPM-001` — technical privacy/PII application review concluída e testada; review legal/externa permanece `PPM-002`;
- `PPM-012` — login limiter PostgreSQL persistente concluído, com HMAC dedicado, privilégios EXECUTE-only, concorrência atômica e prova entre PIDs distintos;
- `PPM-010` — application headers do Fastify concluídos; o item permanece aberto no registry até `PPM-007` e o header scan de `PP-8`, incluindo TLS/HSTS e static frontend boundary.

Baseline novo:

- migration `140_preprod1_login_security.sql` em bootstrap limpo;
- API unit `37/37` e integration `6/6` (PIDs `30464` e `49344` na prova de process replacement);
- suites frontend `424/424`, SQL LOCAL/PRE-PROD-1, concorrência, dump/restore, catalog validation, build e lint aprovados;
- audits frontend e API: zero vulnerabilidades reportadas.

Decisões de escopo e riscos restantes:

- limiter de login não possui fallback em memória e falha como `AUTH_UNAVAILABLE` quando PostgreSQL está indisponível;
- e-mail normalizado gera somente HMAC-SHA-256 com `AUTH_ABUSE_HMAC_SECRET`; raw email não entra na tabela;
- nenhum IP limiter ou `trustProxy`; dependem da topologia de proxy;
- HSTS e CSP do frontend não foram antecipados; pertencem ao proxy/deployment;
- cleanup do novo limiter não foi criado porque maintenance/scheduling permanece em `PPM-013/014` (`PP-3/7`);
- backups contêm PII; criptografia, acesso, retenção e destruição permanecem gates `PPM-015..018`;
- browser smoke mínimo permanece pendente como verificação de ambiente.

## 2026-09-16 — PRE-PROD-2 infrastructure design and runbooks

Resultado: `ENVIRONMENT/DECISION GAP`, com o desenho concluído e nenhuma mutação Cloud executada.

Entregas:

- topologia App Platform Static Site + Caddy/Fastify/PostgreSQL 17 no mesmo Droplet;
- listeners, firewall Cloud/host, SSH, usuários Unix, filesystem, secrets e credenciais separados;
- contratos futuros de Caddy, trust proxy restrito, headers, systemd e PostgreSQL;
- frontend, DNS, CORS, Turnstile outbound, startup/reboot e release boundaries;
- baseline de recursos, política de disco/OS/time e hooks para logging, monitoring e backup;
- runbooks futuros para SSH, reboot, Fastify, PostgreSQL, Caddy/TLS, disco e perda de host;
- privacy boundary preservado e Supabase mantido `ACTIVE LEGACY`.

Registry:

- `PPM-003`: design concluído; `REGION — DECISION REQUIRED` e `DOMAIN — DECISION REQUIRED`, portanto gate continua aberto;
- `PPM-019`: supervision/runbooks desenhados; kill/reboot recovery depende do host real em PP-7, portanto gate continua aberto;
- nenhum item dependente de host real foi marcado `DONE`.

Decisões pendentes: domínio canônico, região, confirmação do tamanho antes da criação Cloud, critérios detalhados de backup em PRE-PROD-3 e posterior verificação no host. Beta continua bloqueado; nenhuma infraestrutura PROD existe.

## 2026-09-16 — PRE-PROD-3 backup and recovery production design

Resultado: `ENVIRONMENT/DECISION GAP`, com desenho e runbooks concluídos e zero mutação Cloud.

Entregas:

- arquitetura de dump lógico, lock, staging, criptografia client-side, upload offsite e sucesso atômico;
- conteúdo recuperável, idempotência, sessões/limiters e reconstrução de roles/globals definidos;
- identidade de backup, split de upload/download/decrypt e política candidata de retenção/imutabilidade;
- manifest/checksum seguro, observability contract, classes de restore e fallback para artefato anterior;
- monthly restore drill candidato, host-loss recovery, secret/HMAC recovery e ownership funcional;
- cleanup de sessões e limiter buckets desenhado sem antecipar scheduler/primitive;
- privacy boundary preservado para PII em backups e drills.

Registry `PPM-013..018`: design concluído; todos permanecem abertos para seus respectivos provisioning, key, job, monitoring e restore gates reais. Nenhum item dependente de infraestrutura foi marcado `DONE`.

Decisões pendentes:

- `RPO 1h` e `RTO 4h` continuam candidatos, não SLA; agenda exatamente horária não oferece margem suficiente para formalizar RPO 1h;
- `BACKUP PROVIDER DECISION REQUIRED BEFORE PRE-PROD-6`;
- frequência/retention finais, provider, região/failure domain, immutability e secret custody exigem aprovação;
- Supabase continua `ACTIVE LEGACY`, Beta bloqueado e nenhuma infraestrutura PROD existe.

## 2026-09-16 — PRE-PROD-4 observability and logging design

Resultado: `ENVIRONMENT/DECISION GAP`, com desenho/runbook concluídos e zero mutação Cloud.

Entregas:

- modelo separado de infrastructure, application, database, security, backup e external-dependency signals;
- contratos distintos de `/health`, `/ready`, probes externos, host/disco, Fastify/Caddy/PostgreSQL/pool e HTTP metrics;
- security/Turnstile/backup/restore-drill aggregates sem identificadores ou PII;
- RPO alert logic, severidades, deduplicação, maintenance suppression e same-Droplet correlation;
- dashboard mínimo, daily action view, incident triggers e runbook links;
- fontes, campos, stack traces, rotation, retenção candidata, privacy scan e central logging evolution;
- gates futuros para probes, restart/recovery, disk, backup, rate limits, Turnstile e monitoring failure.

Registry:

- `PPM-020`: design concluído; provider agent, probes, dashboard, calibration e host tests permanecem abertos;
- `PPM-021`: alert policy concluída; `ALERT DELIVERY PROVIDER — DECISION REQUIRED`, políticas e synthetic delivery permanecem abertos;
- `PPM-022`: fontes/privacy/rotation/retention concluídas; limites reais, rotação e scan PII no host permanecem abertos;
- nenhum item dependente de infraestrutura foi marcado `DONE`.

Decisões pendentes: provider/canal de alertas, uso futuro do DigitalOcean Monitoring agent, thresholds calibrados, byte caps e retenções aprovadas, necessidade/vendor de central logging e instrumentação futura de pool/application metrics. Supabase continua `ACTIVE LEGACY`, Beta bloqueado e nenhuma infraestrutura PROD existe.

## 2026-09-16 — PRE-PROD-5 deployment, migration and rollback design

Resultado: `ENVIRONMENT/DECISION GAP`, com desenho/runbooks concluídos e zero mutação Cloud, Supabase ou dados PROD.

Entregas:

- source of truth commit/tag, release manifest, CI gates, artefatos separados e integridade;
- flows de App Platform e release atômica da API, configuração, smoke, observation e rollback compatível;
- autoridade owner isolada, ledger de migrations, preflight, rehearsal, transaction/locking e expand/contract;
- mapeamento Supabase→schema próprio, classificação, transformação, IDs/sequences, centavos/inventory, PII e reconciliação;
- initial copy/final migration, requisito de write freeze, ordem de cutover e abort criteria;
- boundary após o primeiro write no target, lifecycle do Supabase, retirement e evidências sem PII;
- decisões de entrada do PRE-PROD-6 explicitadas sem escolhê-las.

Registry:

- `PPM-023`: design concluído; pipeline, tag/deploy/smoke reais permanecem abertos;
- `PPM-024`: design concluído; ledger/runner PROD e rehearsal em fresh/restore permanecem abertos;
- `PPM-025`: design concluído; rollback rehearsal e aprovação operacional dos abort criteria permanecem abertos;
- itens de dados, admin bootstrap, frontend/PROD smoke, observation e retirement não foram antecipados.

Decisões pendentes: `REGION`, `DOMAIN`, provisioning size, Node major PROD, Cloud ownership/billing/access, `BACKUP PROVIDER` antes de PRE-PROD-6, aprovação RPO/RTO/cadência/retenção/key custody, e timing/provider de alert delivery. Maintenance/write freeze é requisito de implementação antes do cutover. Supabase continua `ACTIVE LEGACY`, Beta bloqueado e nenhuma infraestrutura PROD existe.

**Próximo passo proposto:** resolver formalmente o entry gate do PRE-PROD-6; qualquer provisionamento exige nova autorização explícita de Cloud mutation. PRE-PROD-6 não foi iniciado.

## 2026-09-16 — PRE-PROD-5.5 PRE-PROD-6 entry gate decisions

Resultado: `READY FOR USER DECISIONS`. O checklist factual está em `docs/PREPROD6_ENTRY_GATE.md`; nenhuma recomendação técnica foi tratada como aprovação humana e houve zero Cloud/DNS/Supabase/PROD mutation.

Fechado tecnicamente: `NODE_MAJOR_TARGET=24`; App Platform Static Site permanece apropriado; alert delivery provider não bloqueia criação isolada no PRE-PROD-6, mas deve ser escolhido/configurado em PRE-PROD-7 e estar operacional antes de PRE-PROD-8/public traffic.

Entry gate ainda aberto: região/latência e availability, size/price, backup provider/failure domain/deletion protection, aprovação RPO/RTO/cadence/retention, Cloud ownership/recovery/MFA, billing acceptance e administrative access. `DOMAIN` pode ficar time-bounded somente durante provisioning isolado sem origin/TLS/Turnstile/DNS definitivos; deve fechar antes da configuração PROD.

PRE-PROD-6 continua não autorizado e não iniciado. Supabase permanece `ACTIVE LEGACY`; Beta continua bloqueado; nenhuma infraestrutura PROD existe.

## 2026-09-16 — PRE-PROD-5.6 low-cost capacity validation

Resultado: `PASS WITH TUNING` para o candidato local de 1 vCPU/1 GiB/25 GiB, sem autorização de provisionamento e com zero Cloud/Supabase/PROD mutation.

Evidência: PostgreSQL+Fastify limitados a 896 MiB e 1 CPU-equivalente; Argon2 atual, catálogo com concorrência 1/5/10/20, auth/admin/orders, dump/restore e regressões passaram sem OOM ou swap nos serviços. O disco de 25 GiB tem headroom inicial para o dataset atual, sujeito a limites reais de OS/WAL/logs/releases/staging/restore.

Tuning/gates: configurações conservadoras de PostgreSQL, pool 5, Node old-space limitado, swap apenas protetivo, monitoring e resize criteria. Restart de PostgreSQL encerrou Fastify por erro de pool; restart supervisionado recuperou `/ready`, mas o comportamento deve ser corrigido ou aceito/provado com systemd antes de tráfego.

Decisão humana registrada: `MONTHLY BUDGET TARGET = US$10`. Preço oficial consultado do Basic 1 GiB: US$6/mês; o custo completo com backup/domínio/alertas ainda não cabe comprovadamente no target. Size continua candidato, não provisionamento aprovado. Entry gate PRE-PROD-6 permanece aberto e a fase não foi iniciada.

## 2026-10-14 — BETA-ANALYTICS-1 anonymous visit foundation

Resultado: `ENVIRONMENT VERIFICATION GAP` exclusivamente nos audits de dependências, cuja consulta externa foi bloqueada pela revisão automática e aguarda autorização específica. Implementados sessão de 30 minutos, IDs aleatórios, HMAC dedicado, endpoint HTTP estrito e persistência privada EXECUTE-only/idempotente. Supabase permanece ACTIVE LEGACY e não registra analytics.

Evidências: frontend 434/434, API unit 43/43, integration sequencial 7/7, sete suítes SQL locais, bootstrap vazio isolado, dump/restore e smoke de 100 POSTs com limites combinados 896 MiB/1 CPU passaram. Build, lint, validate:catalog e diff check passaram; avisos de import dinâmico e interferência entre fixtures de integration paralelas estão no relatório. Nenhum commit ou deploy.

PRE-PROD-5.7 pausado até BETA-ANALYTICS-4; fases 2–4 não iniciadas. Legal/consent/DNT, retenção raw e pollution/abuse devem fechar antes do Beta. Feature nova exige rodada posterior de uso real antes do feature freeze. [Relatório completo](BETA_ANALYTICS_1_REPORT.md).

### 2026-10-14 — complemento: audits autorizados

O bloqueio de rede foi resolvido por autorização explícita restrita ao registry.npmjs.org e metadados necessários ao npm audit. Resultado: frontend com 1 vulnerabilidade alta (source-map-js); backend com 1 alta (fastify) e 1 moderada (fast-uri). Classificação atual: `REGRESSION FOUND` por reprovação do gate de dependências, sem atribuir a introdução dos achados à feature. Não promover a `PASS IMPLEMENTATION`.

Nenhum audit fix, install/update ou alteração de manifests/lockfiles nesta etapa; o script test:analytics preexistente no diff de package.json foi preservado. Git status e diff check conferidos. Remediação depende de nova autorização; BETA-ANALYTICS-2 não iniciado, Beta bloqueado, sem commit/push ou mutação Cloud/Supabase/DNS.

### 2026-10-14 — BETA-ANALYTICS-1-FIX1 dependency security remediation

Resultado: **PASS IMPLEMENTATION**, substituindo REGRESSION FOUND após autorização específica de updates mínimos. source-map-js 1.2.1→1.2.2; Fastify 5.12.1→5.12.5; fast-uri 3.1.7→3.1.8 e 4.1.4→4.1.5. Fastify 5.12.2 ainda seria afetado pelo advisory HTTP/2; 5.12.5 fecha todos os findings confirmados. Sem major upgrade, override, parent update ou atualização geral.

Ambos npm ci passaram. Audits finais: frontend **0 vulnerabilidades**, backend **0 vulnerabilidades**. Regressão: frontend **434/434** (10 analytics), API unit **44/44**, API integration **7/7** sequencial e **7 suítes SQL** aprovadas em PostgreSQL descartável separado. Build, lint, validate:catalog e git diff --check passaram; avisos existentes de imports e aviso de install script argon2 documentados no relatório, com hash/login reais funcionando.

Recomendado checkpoint BETA-ANALYTICS-1; nenhum commit/push executado. BETA-ANALYTICS-2 não iniciado. PRE-PROD-5.7 permanece pausado até fase 4 e Beta público bloqueado pelos gates restantes. Retenção/legal/abuse e rodada posterior de uso real não foram dispensados. [Relatório FIX1 completo](BETA_ANALYTICS_1_REPORT.md).

### 2026-10-14 — BETA-ANALYTICS-2 checkout funnel foundation

Resultado: **ENVIRONMENT VERIFICATION GAP** exclusivamente para evidência de browser. START anônimo com sessionStorage/UUID/HMAC, migration 160 privada EXECUTE-only, completion server-side após pedido novo e abandono derivado em 24h implementados. Sem linkage com orders/PII ou alteração de material comercial. Replay comercial é no-op analytics para impedir conversão extra com outro attemptId; falha da primeira completion pode subcontar e não é recuperada por replay, limitação explicitamente documentada.

Validações: frontend **444/444** (analytics **20/20**), API unit **49/49**, integration **8/8**, **8 suítes SQL**, bootstrap vazio 000→160, dump/restore checkout e smoke start/order/completion sob **896 MiB / 1 CPU** aprovados. Audits frontend/backend **0 vulnerabilidades**; build/lint/validate:catalog/diff check aprovados. [Relatório e gate manual](BETA_ANALYTICS_2_REPORT.md).

BETA-ANALYTICS-1 permanece COMPLETE/PASS IMPLEMENTATION; fase 2 é a atual, sem declarar browser ou uso real validado. Fases 3/4 não iniciadas, PRE-PROD-5.7 pausado, Beta bloqueado. Nenhum commit/push ou mutação Cloud/Supabase/DNS/PROD.

### 2026-10-19 — BETA-ANALYTICS-2 fechamento / smoke manual

Resultado: **COMPLETE / PASS IMPLEMENTATION**, substituindo o gap de browser de 2026-10-14. Os 15 resultados do smoke real fornecidos pelo usuário estão no [relatório canônico](BETA_ANALYTICS_2_REPORT.md): START 204, sessionStorage presente, F5/replay idempotente e Review → Edit → Review preservam a tentativa; parada de Fastify falha sem falso sucesso e preserva o mesmo ID. Reinício no mesmo ambiente/secrets permite pedido real, sucesso e limpeza da tentativa somente após criação; checkout independente gera novo ID.

404 inicial: ANALYTICS_ENABLED desabilitado. 503 posterior: migrations 150/160 ausentes no runtime capim_santo_local, Docker PostgreSQL em 127.0.0.1:55432. Aplicação e confirmação dos objetos corrigiram o ambiente, com smoke PASS. Questão de configuração/schema local, não falha do produto; privilégios privados preservados.

Revalidação: frontend **444/444** (analytics **20/20**), API unit **49/49**, integrações **8/8**, **8 suítes SQL PASS** (visitas 13 assertivas; checkout 17) em banco descartável separado. Build/lint/validate:catalog aprovados; audits frontend/backend **0 vulnerabilidades**. Build mantém dois avisos conhecidos de imports dinâmicos.

Sem PII/conteúdo do carrinho em analytics; checkoutAttemptId permanece metadata analytics-only, fora de pedidos/idempotência/preço/inventory canônicos. Fail-soft e autoridade do sucesso comercial preservados. completed sobrepõe abandono; >=24h sem conclusão = abandoned; <24h = in_progress. Subcontagem best-effort continua possível. Fases 3/4 não iniciadas; uso real posterior da fase 4 e gates retenção/legal/abuse mantidos. PRE-PROD-5.7 pausado, Supabase ACTIVE LEGACY, Beta público bloqueado. Sem commit/push ou mutação Cloud/Supabase/DNS/PROD.

### 2026-10-19 — BETA-ANALYTICS-3 admin aggregates + dashboard

Resultado: **PASS IMPLEMENTATION**. Migration 170 fornece agregados de visitas/dispositivos aproximados e funil, somente para administrador autenticado, em GET /api/admin/analytics e /admin/analytics. Privacidade aggregate-only: sem linhas/hashes/PII/carrinho/produtos, CRUD privado negado. Driver Supabase permanece sem analytics.

Janelas de calendário em America/Fortaleza: hoje desde meia-noite; 7/30 dias incluindo hoje e 6/29 dias anteriores, até o instante server-side da consulta, limites [início, consulta). Coorte por started_at. Completed prevalece; incompleto >=24h abandoned, <24h in_progress. Conversão = completed/(completed+abandoned), abandono = abandoned/(completed+abandoned); sem base = null, in_progress excluído. Pedido enviado é aceitação pelo servidor, não conclusão do lifecycle comercial.

Validação: frontend **454/454**, API unit **54/54**, integração **9/9**, **9 suítes SQL PASS** (nova 013: 26 assertivas e 2 negativas de actor), build/lint/catalog aprovados; audits frontend/backend **0 vulnerabilidades**. Build mantém dois avisos conhecidos de imports dinâmicos. Smoke visual em browser não executado nesta sessão; evidência automatizada não é apresentada como uso real. [Relatório completo](BETA_ANALYTICS_3_REPORT.md).

BETA-ANALYTICS-4 não iniciado; uso real posterior e decisões retenção/legal/abuse continuam obrigatórios. PRE-PROD-5.7 pausado, Supabase ACTIVE LEGACY, Beta público bloqueado. Sem commit/push ou mutação Cloud/Supabase/DNS/PROD; migration aplicada somente em banco descartável de teste.

### 2026-10-21 — BETA-ANALYTICS-4 validação operacional em andamento

Conclusão atual: **FAIL — fechamento pendente**, sem invalidar os checkpoints funcionais anteriores. Migration 170 inteiramente ausente no persistente foi aplicada isoladamente em capim_santo_local, Docker 127.0.0.1:55432. Funções/owner/search_path/grants conferidos; CRUD privado e EXECUTE do helper continuam negados ao runtime. Suítes analytics rollback-only 008/011/013 passaram no persistente, incluindo exatamente 24h e conclusão tardia.

Runtime Fastify PID 54268, iniciado em 15/10 antes do dashboard, ainda retorna 404 ROUTE_NOT_FOUND em /api/admin/analytics. Conexão efetiva ao banco 55432 confirmada. Catálogo e health retornam 200; sessão administrativa retorna 200/no-store. Solicitado reinício preservando configuração/secrets; smoke autenticado, geração de novos eventos e comparação de contadores no browser ainda não registrados. Não confundir testes automatizados com evidência visual ou presumir defeito no produto por processo desatualizado.

Regressão em banco descartável separado: frontend **454/454**, API unit **54/54**, integração **9/9**, **9 suítes SQL PASS**, build/lint/catalog aprovados. Build mantém dois avisos conhecidos. Audit backend **0 vulnerabilidades**; audit frontend **1 vulnerabilidade alta no Vite 8.2.1**, reprovando o gate de dependências. Sem atualização de dependências/audit fix; remediação pendente de escopo explícito BETA-ANALYTICS-4-FIX1. Detalhes e limites em [BETA_ANALYTICS_4_REPORT.md](BETA_ANALYTICS_4_REPORT.md).

Somente relatório da fase 4 e roadmap alterados; PDF preservado. Sem commit/push ou mutação Cloud/Supabase/DNS/PROD. PRE-PROD-5.7 continua pausado, Supabase ACTIVE LEGACY, Beta público bloqueado. Retenção raw/legal/consent/DNT/abuse e uso real continuam pendentes.

#### BETA-ANALYTICS-4 — retomada após reinício do Fastify

Operador confirmou reinício preservando configuração/secrets. Checagem HTTP posterior: /health e /ready **200**; /api/admin/analytics anônimo **401 AUTH_REQUIRED**, com no-store/nosniff. Resolvido o 404 por processo antigo, sem mudança de código. Página aberta para smoke manual; acesso autenticado visual e geração/comparação de eventos continuam pendentes. Audit frontend alto ainda não remediado; conclusão da fase permanece FAIL/fechamento pendente. PRE-PROD-5.7 pausado; Supabase ACTIVE LEGACY; sem commit/push.

#### BETA-ANALYTICS-4 — evidência manual incremental

Usuário confirmou sucesso do checkout e enviou capturas do dashboard: baseline zerado/Sem base; nova visita e tentativa em andamento com F5 preservado conforme confirmação; segundo checkout concluído; três períodos exibidos. Hoje: 2 visitas/2 dispositivos, 2 iniciados/1 em andamento/0 abandonados/1 concluído, taxas 100%/0%. Em 7 e 30 dias: 7 visitas/2 dispositivos, 4 iniciados/1 em andamento/2 abandonados/1 concluído, taxas 33,3%/66,7%. Evidência visual compatível com denominadores terminais; detalhes de proveniência e cenários ainda pendentes no relatório. Isso não encerra a fase: audit frontend alto e validações manuais restantes continuam pendentes.

#### BETA-ANALYTICS-4 — complemento de smoke manual

Usuário confirmou proteção sem sessão, logout entre abas removendo métricas/retornando ao login, resposta autenticada 200/no-store somente com agregados, e bloqueio isolado do endpoint administrativo com erro recuperável, pedido funcionando e recuperação das métricas após desbloqueio. Captura da seção Como interpretar validou os conceitos do funil. Evidências registradas como observação fornecida pelo usuário, sem alegar expiração natural por timeout. Audit frontend com vulnerabilidade alta permanece impeditivo; fase não encerrada e PRE-PROD-5.7 pausado.

#### BETA-ANALYTICS-4 — fuso/janelas confirmados visualmente

Captura do cabeçalho confirma America/Fortaleza, hoje + 6/29 dias anteriores até a consulta no servidor, e natureza aproximada dos dispositivos. Smoke manual e conferências visuais registrados como PASS, sem alegar teste de expiração natural por timeout. Limites exatos e conclusão tardia cobertos por SQL. O audit frontend alto permanece reprovado: BETA-ANALYTICS-4 segue FAIL/fechamento pendente, PRE-PROD-5.7 pausado, Supabase ACTIVE LEGACY; sem commit/push.

#### BETA-ANALYTICS-4-FIX1 — patch Vite e regressão

Vite 8.2.1 → 8.2.4 (patch mínimo publicado fora das faixas do audit), com resolução da cadeia Rolldown e sem upgrade de famílias não relacionadas. Frontend 454/454, API unit 54/54, integração 9/9, SQL 9/9 suítes PASS; build/lint/catalog PASS; audits frontend/backend 0 vulnerabilidades. Código e configuração preservados. Smoke real anterior permanece PASS; sanity de catálogo/checkout/dashboard autenticado após reinício do frontend ainda aguarda confirmação. Fase 4 BLOCKED até essa evidência. PRE-PROD-5.7 pausado, Supabase ACTIVE LEGACY, sem commit/push. Detalhes e limites no [relatório](BETA_ANALYTICS_4_REPORT.md).

#### 2026-10-25 — BETA-ANALYTICS-4 fechamento final

Usuário confirmou sanity pós-upgrade com Vite 8.2.4 ativo: catálogo, checkout e /admin/analytics autenticado carregam; GET /api/admin/analytics 200 e Cache-Control: no-store; Ctrl+F5 sem regressão bloqueante visível. Smoke real anterior permanece válido e preservado. Evidência resolve a pendência registrada em 2026-10-21. Regressão já aprovada: frontend 454/454, API unit 54/54, integração 9/9, SQL 9/9 suítes, build/lint/catalog PASS; audits frontend/backend 0 vulnerabilidades.

**BETA-ANALYTICS-4-FIX1 = PASS; BETA-ANALYTICS-4 = PASS; Analytics track = COMPLETE.** Fechamento documental, sem alteração adicional de código/dependências. Sem commit/push; **PRE-PROD-5.7 permanece pausado aguardando checkpoint**; Supabase **ACTIVE LEGACY**. Beta público continua sujeito aos gates restantes. [Evidências completas](BETA_ANALYTICS_4_REPORT.md).

## 2026-10-25 — PRE-PROD-5.7 resiliência a reinício PostgreSQL

Autorização posterior ao checkpoint analytics 0b40027 permite retomar esta fase local. Causa identificada: pg-pool emite error após remover cliente ocioso desconectado; ausência de listener no wrapper podia encerrar Node. Correção localizada registra evento fixo sanitizado pelo logger Fastify; sem handlers globais, retries ou mudança de contratos comerciais/schema/grants.

Regressão: frontend 454/454, API unit 57/57, integração 9/9, SQL 9/9 suítes, build/lint/catalog PASS. Audit frontend 0; backend atual 1 LOW + 1 MODERATE (Fastify/fast-uri), sem alteração de dependências. **PRE-PROD-5.7 = FAIL no fechamento / validação operacional pendente**: roteiro de dois ciclos reais pronto, aguardando terminal com secrets existentes; não apresentar doubles como prova de restart. [Relatório e procedimento](POSTGRES_RESTART_RESILIENCE.md).

Analytics COMPLETE preservado. Supabase ACTIVE LEGACY; nenhum provisioning Cloud, commit ou push. Não declarar PRE-PROD completo; demais gates e Beta público continuam bloqueados.

## 2026-10-26 — PRE-PROD-5.7 fechamento / PASS

Evidência operacional fornecida pelo usuário: mesmo Fastify PID 21236 em dois ciclos PostgreSQL up/down/up; /health 200→200→200, /ready e /api/catalog 200→503→200, DATABASE_UNAVAILABLE durante outage. Dois erros de background tratados sem crash; recuperação sem restart API; pool encerrado por app.close. Configuração original preservada, nenhum HMAC alterado.

Remediação mínima posterior: Fastify 5.12.5→5.12.6, fast-uri 3.1.8→3.1.9 e 4.1.5→4.2.3; nenhuma dependência não relacionada atualizada. Backend audit 0 vulnerabilidades; regressões pós-patch API unit 57/57, integração 9/9, SQL 9/9 suítes, build/lint/diff-check PASS. Resultados anteriores frontend 454/454 e catálogo/audit frontend PASS preservados. Ciclos reais não foram repetidos após o patch; proveniência e limites no [relatório](POSTGRES_RESTART_RESILIENCE.md).

**PRE-PROD-5.7 = PASS**, sem declarar PRE-PROD completo. Analytics COMPLETE preservado; demais gates e autorização Cloud independentes. Sem commit/push; Supabase ACTIVE LEGACY.
