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

Criar futuramente:

```text
CapimSantoCatalogo-PROD
```

> Não transformar o projeto DEV atual em produção.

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

- abuso público de `api.create_order`: a idempotência evita duplicação da mesma tentativa, mas não impede spam com chaves diferentes;
- primeiro administrador PROD ainda sem runbook seguro e reproduzível;
- checkout coleta nome, telefone, endereço e notas sem processo/aviso de privacidade validado; requer validação externa;
- infraestrutura PROD ainda não decidida.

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

## 7.4 Decisões de infraestrutura pendentes

- [D] hosting provider;
- [D] public domain;
- [D] projeto Supabase PROD;
- [D] região PROD;
- [D] Auth Site URL;
- [D] redirect URLs;
- [D] método de deployment dos security headers.

## 7.5 Requisitos de identidade e conteúdo antes do Beta

- [ ] `lang="pt-BR"`;
- [ ] título final;
- [ ] favicon;
- [ ] meta description;
- [ ] nome comercial validado;
- [ ] WhatsApp validado;
- [ ] textos finais;
- [ ] imagens e conteúdo comercial aprovados.

## 7.6 Plano preliminar de fases

1. `4B.3J.12-B1A` — Public Order Abuse Mitigation Design;
2. `4B.3J.12-B1B` — Implement Approved Abuse Protection;
3. `4B.3J.12-B2` — Database Reproduction + Admin Bootstrap;
4. `4B.3J.12-B3` — Release Identity + Public Configuration;
5. `4B.3J.12-B4` — Hosting / Domain / Operations Decisions;
6. `4B.3J.12-C` — Create Catalog PROD;
7. `4B.3J.12-D` — Production Technical Smoke;
8. `Beta 3.1` — First Real Use Cycle.

`4B.3J.12-B1A` é exclusivamente design e decisão. Nenhuma mitigação deve ser implementada antes de aprovação explícita.

---

# Beta 1 — Ambiente Beta/PROD

Status:

- [ ] **BETA 1 — AMBIENTE BETA/PROD**

Objetivo: criar ambiente separado para operações reais.

## 8.1 Requisitos

- [ ] criar `CapimSantoCatalogo-PROD`;
- [ ] escolher região conscientemente;
- [ ] configurar Auth;
- [ ] manter public signup conforme arquitetura aprovada;
- [ ] aplicar migrations;
- [ ] validar schemas/Data API;
- [ ] validar grants;
- [ ] validar RLS/FORCE;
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

# 31. Decision Log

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

---

# 32. Próxima fase autorizada

Estado atual:

```text
4B.3J.10 COMPLETE
4B.3J.11 COMPLETE
4B.3J.12-A COMPLETE

Próxima:
4B.3J.12-B1A — PUBLIC ORDER ABUSE MITIGATION DESIGN
```

Status:

- [ ] **4B.3J.12-B1A — PUBLIC ORDER ABUSE MITIGATION DESIGN**

Objetivo: avaliar alternativas e produzir uma decisão aprovada para mitigar abuso de `api.create_order` antes do Beta público.

NÃO implementar mitigação durante esta fase de design.

---

# 33. Regras para o Codex atualizar este documento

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

# 34. Definition of Done do Catálogo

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

# 35. Histórico de atualização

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

# 36. Resumo executivo atual

```text
CAPIM SANTO CATÁLOGO

Core catalog/order/admin:
████████████████████  COMPLETE

Beta readiness:
████████████████████  AUDIT COMPLETE — PUBLIC BETA BLOCKED

Production/Beta environment:
░░░░░░░░░░░░░░░░░░░░  PENDING

Real-use validation:
░░░░░░░░░░░░░░░░░░░░  PENDING

Feature freeze:
░░░░░░░░░░░░░░░░░░░░  PENDING

v1.0.0:
░░░░░░░░░░░░░░░░░░░░  PENDING

Future Online Store:
STORE-ONLY / AFTER CATALOG v1.0.0
```

**Próximo passo:** `4B.3J.12-B1A — PUBLIC ORDER ABUSE MITIGATION DESIGN`.
