# PRE-PROD-5.5 — PRE-PROD-6 entry gate

Consulta técnica: **2026-09-16**. Classificação atual: **READY FOR USER DECISIONS**.

Este documento consolida decisões necessárias antes de qualquer criação Cloud. Ele não autoriza provisionamento, compra, credencial, secret, bucket, DNS, deploy, migration, acesso a PII ou alteração do Supabase. Supabase permanece `ACTIVE LEGACY`; Public Beta permanece bloqueado; não existe infraestrutura PROD.

## 1. Resumo executivo

| Decisão | Status | Fechar até | Posição técnica |
|---|---|---|---|
| Região | **EXTERNAL VERIFICATION REQUIRED** | antes de PRE-PROD-6 | medir Brasil e confirmar catálogo/capacidade da conta |
| Domínio | **USER DECISION REQUIRED** | pode ocorrer durante provisioning, mas antes de PRE-PROD-7 config final | decidir nome/ownership; não precisa bloquear criação isolada do Droplet |
| Provisioning size | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | 1 vCPU/1 GiB/25 GiB passou localmente com tuning; ainda não aprovado para provisionamento |
| Node major | **DECIDED** | fechado tecnicamente | `NODE_MAJOR_TARGET=24` |
| Backup provider | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | preferência técnica por failure domain externo com upload-only e Object Lock/WORM |
| RPO | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | aprovar, mudar ou bloquear candidato 1h |
| RTO | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | aprovar, mudar ou bloquear candidato 4h |
| Backup cadence | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | 30 min é coerente com RPO 1h; depende da aprovação e medição |
| Retention | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | escolher 48 pontos/24h ou 96 pontos/48h, mais 7 daily + 4 weekly |
| Alert delivery timing | **DECIDED** | provider antes de PRE-PROD-7/8 | não bloqueia criação isolada; operacional antes de deployment público |
| Alert provider/channel | **USER DECISION REQUIRED** | antes de PRE-PROD-7 config; MUST antes de PRE-PROD-8/public traffic | canal externo ao Droplet, owner e teste sintético |
| Cloud account ownership | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | owner/recovery/billing/provisioner e MFA |
| Billing/cost acceptance | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | target humano US$10/mês; validar que todos os componentes cabem |
| Administrative access | **USER DECISION REQUIRED** | antes de PRE-PROD-6 | console Cloud separado de SSH; keys, CIDR e recovery |

`READY FOR PRE-PROD-6 AUTHORIZATION` somente será possível quando todos os MUST da seção 14 estiverem `DECIDED` e houver uma autorização humana separada e explícita para Cloud mutation.

## 2. REGION

**STATUS: EXTERNAL VERIFICATION REQUIRED**

Opções razoáveis a medir para o público principal no Brasil:

- **NYC3**: região madura, com Droplets e opção conhecida de Spaces; tende a ser shortlist operacional para Brasil, mas latência não é presumida.
- **ATL1**: geograficamente plausível e oficialmente listado; disponibilidade exata do plano/Spaces e latência devem ser confirmadas.
- **outra região oficial**: somente se medições do público representativo, capacidade/produtos ou operação mostrarem resultado melhor.

A matriz oficial atual lista 16 datacenters em 13 regiões e separa disponibilidade por produto; App Platform lista regiões como NYC, AMS, SFO, SGP, LON, FRA, TOR, BLR, SYD, ATL, RIC, MKC e MEM. A lista não substitui a disponibilidade real do size na conta no momento da criação ([DigitalOcean regional availability](https://docs.digitalocean.com/platform/regional-availability/), [App Platform availability](https://docs.digitalocean.com/products/app-platform/details/availability/)).

Restrições: medir latência HTTPS/API a partir de localidades representativas no Brasil; confirmar Droplet size, App Platform Static Site e opção de backup; conferir acesso do operador e status/capacidade. App Platform/CDN não remove a latência do API/PostgreSQL.

Recomendação técnica: shortlist NYC3 e ATL1, medir e decidir. O único backup não deve compartilhar automaticamente o mesmo failure domain. Same-region simplifica/abarata transferência; cross-region reduz risco regional; cross-provider reduz também risco de conta/control plane. Não há requisito inventado de multi-region HA.

Impacto/custo: latência, catálogo de sizes, transferência cross-region, operação e recovery. Adiar impede escolher o recurso real e pode causar recriação/migração.

## 3. DOMAIN

**STATUS: USER DECISION REQUIRED**

Nenhum domínio canônico aprovado foi encontrado. O modelo permanece:

```text
https://<frontend-domain>          canonical frontend origin
https://api.<domain>              API
```

Dependência obrigatória:

`DOMAIN → canonical frontend origin → APP_ORIGIN → CORS/cookies → Turnstile hostname → API DNS/Caddy certificate`

Opções: domínio já controlado pela organização ou novo domínio adquirido posteriormente. Devem ser decididos nome, owner administrativo, registrar/DNS owner, renewal/recovery e hostnames finais. App Platform fornece um starter domain e suporta custom domain; isso não substitui a origem final para CORS/Turnstile ([DigitalOcean App Platform domains](https://docs.digitalocean.com/products/app-platform/how-to/manage-domains/)).

Recomendação: pode permanecer aberto durante a criação do Droplet isolado se o provisioning não gravar origens definitivas nem expuser tráfego. Deve fechar antes de secrets/configuração PROD, TLS/Caddy, Turnstile, App Platform custom domain e PRE-PROD-8. Adiar além disso causa rebuild/reconfiguração e invalida smoke de origem.

Custo: registro/renovação, DNS pago se escolhido e tempo operacional. **PRICE — TO VERIFY**. Nenhuma compra é autorizada.

## 4. PROVISIONING SIZE

**STATUS: USER DECISION REQUIRED**

O usuário definiu o candidato **Basic 1 vCPU, 1 GiB RAM, 25 GiB SSD**, ainda sem autorizar provisionamento. PRE-PROD-5.6 classificou-o como **PASS WITH TUNING** para baixo volume inicial; medições e limitações estão em [LOW_COST_CAPACITY_VALIDATION.md](./LOW_COST_CAPACITY_VALIDATION.md).

O teste limitou PostgreSQL+Fastify a 896 MiB e 1 CPU-equivalente, preservou Argon2 e comprovou catálogo/admin/orders, dump/restore e regressões sem OOM/swap. Exige PostgreSQL/pool/Node conservadores, headroom real de OS+Caddy+agent, swap apenas protetivo, disk bounds e monitoring. O restart de PostgreSQL derrubou Fastify por erro de pool; recovery supervisionado funcionou, mas deve ser corrigido ou explicitamente aceito/testado com systemd antes de tráfego.

Opções:

- Basic/shared 1 GiB: candidato medido, menor custo e CPU variável; aceitável somente com tuning, monitoring e resize/abort path.
- dedicated/general purpose: maior previsibilidade; custo maior e tamanhos mínimos podem exceder a baseline.
- v5 configurável onde disponível: composição flexível, mas preço por recurso, sem monthly cap e restrições de resize entre famílias.

DigitalOcean mantém planos shared e dedicated e recomenda consulta atual por API/CLI/control panel; preços e slugs dependem de região/configuração ([Droplet features](https://docs.digitalocean.com/products/droplets/details/features/), [Droplet pricing](https://docs.digitalocean.com/products/droplets/details/pricing/)).

Preço oficial consultado em 2026-09-16: Basic regular 1 GiB/1 vCPU/25 GiB, 1,000 GiB transfer, **US$6/mês**. Antes de PRE-PROD-6, ainda confirmar disponibilidade na região/conta, slug, resize path, IPv4 e cotação final. A escolha humana entre aceitar este risco/capacidade, subir para 2 GiB/US$12, outra arquitetura ou permanecer Supabase continua aberta.

## 5. NODE MAJOR

**STATUS: DECIDED**

`NODE_MAJOR_TARGET=24`.

Evidência:

- `backend/api/package.json` aceita `>=22.9 <25`;
- backend documenta testes locais de 22.9 a 24;
- build/lint desta linha foram executados localmente em Node `v24.19.0`;
- Vite/oxlint e dependências travadas aceitam a linha 24;
- Node 24 é LTS atual e tem suporte planejado até abril de 2028; Node 22 também é LTS, mas tem horizonte menor ([Node.js download/LTS](https://nodejs.org/en/download.), [migration 22→24](https://nodejs.org/uk/blog/migrations/v22-to-v24)).

Impacto: host, CI, artifact manifest e App Platform devem usar a mesma major, com minor/patch atualizado e testado. Esta decisão não altera `package.json`; formalizar `engines` raiz/pinning pertence à implementação de pipeline/deploy. Adiar criaria builds não reproduzíveis.

## 6. BACKUP PROVIDER AND DELETION BLAST RADIUS

**STATUS: USER DECISION REQUIRED — MONTHLY BUDGET TARGET DECIDED AT US$10**

### Option A — DigitalOcean Spaces

Vantagens: S3-compatible, integração simples, versioning e lifecycle; preço oficial consultado em 2026-09-16: base Spaces Standard **US$5/mês**, incluindo 250 GiB, com storage/transfer adicional conforme tabela atual ([Spaces pricing](https://docs.digitalocean.com/products/spaces/details/pricing/)).

Limitações relevantes: mesmo provider/control plane; versioning é desabilitado por padrão; versioning não é imutabilidade. A permissão limitada documentada oferece `Read` ou `Read/Write/Delete`, agrupando upload e delete; ela não demonstra um credential nativo upload-only. Limited keys e bucket policies também são incompatíveis entre si ([Spaces access](https://docs.digitalocean.com/products/spaces/how-to/manage-access/), [Spaces versioning](https://docs.digitalocean.com/products/spaces/how-to/enable-versioning/)).

Consequência: Spaces só é aceitável com compensating controls aprovados, como credencial/job intermediário que não exponha delete ao Droplet, versioning+lifecycle administrados fora do host e uma segunda cópia independentemente protegida. A capacidade real de impedir exclusão histórica deve ser provada, não inferida.

### Option B — external object storage with granular IAM and Object Lock

Vantagens: cross-provider failure domain; separar `PutObject` de `DeleteObject`; WORM/Object Lock pode impedir overwrite/delete pelo período. Amazon S3 é um candidato concreto cuja documentação separa permissões e oferece Object Lock em buckets versionados ([S3 required permissions](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-with-s3-policy-actions.html), [S3 Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html)).

Desvantagens: segunda conta/billing/recovery, IAM e região adicionais; storage/requests/egress/retention têm preço **TO VERIFY**. Outros S3-compatible só entram após prova oficial de IAM, versioning, Object Lock, lifecycle, durability e restore.

Recomendação técnica: **Option B**, com client-side encryption, upload credential sem read/delete/bypass, restore identity separada, Object Lock/governance ou proteção equivalente, lifecycle fora do Droplet e recovery account. A escolha comercial continua do usuário. Object Lock não protege contra perda da chave de criptografia; key custody continua separada.

Momento limite: provider e failure domain antes de PRE-PROD-6 porque afetam conta, ownership, billing, região e recovery design. Adiar bloqueia o entry gate.

## 7. RPO, RTO, CADENCE AND RETENTION

### RPO

**STATUS: USER DECISION REQUIRED**

Escolher `APPROVE RPO candidate 1h`, `CHANGE para <valor>` ou `DEFER/BLOCK`. É objetivo operacional, não SLA garantido. RPO 1h exige que backup bem-sucedido e remoto tenha margem abaixo de uma hora; agenda horária não basta após atraso/falha.

### RTO

**STATUS: USER DECISION REQUIRED**

Escolher `APPROVE RTO candidate 4h`, `CHANGE para <valor>` ou `DEFER/BLOCK`. RTO 4h implica infraestrutura/config/secrets recuperáveis, restore medido, operator availability e host-loss drills. Documentação não o prova.

### Cadence

**STATUS: USER DECISION REQUIRED**

- **30 minutos**: recomendação técnica se RPO 1h for aprovado; oferece uma tentativa/margem, sujeita a dump+encrypt+upload medidos e lock sem sobreposição.
- **outra cadence sub-hourly**: justificável a partir da duração/carga medida.
- **hourly**: incompatível com RPO formal de 1h sem PITR/margem adicional.

Para DB pequeno, 30 min tende a ser operacionalmente simples, mas staging, I/O, WAL/disk e duração precisam de rehearsal. Se um run ainda estiver ativo, o próximo não executa em paralelo.

### Retention

**STATUS: USER DECISION REQUIRED**

Opções claras com cadence de 30 min:

- A: **48 recent points = 24 horas**, + 7 daily + 4 weekly;
- B: **96 recent points = 48 horas**, + 7 daily + 4 weekly.

Recomendação técnica: Option B oferece duas jornadas de pontos recentes e tolera detecção/backup falho melhor, a custo de storage/version count. Daily/weekly são classificações de recovery points existentes, não dumps adicionais. Lifecycle expira; o upload credential não apaga. Retenção legal/comercial permanece decisão externa. Adiar impede configurar lifecycle/capacidade e fecha o PRE-PROD-6 apenas quando a opção for aprovada.

## 8. ALERT DELIVERY

### Timing

**STATUS: DECIDED**

O provider não bloqueia a mera criação isolada dos recursos no PRE-PROD-6. Deve ser escolhido antes de configurar/testar alertas em PRE-PROD-7 e estar operacional, externo ao Droplet e testado antes de PRE-PROD-8/public traffic. Backup não pode ser declarado operacional antes da entrega de alertas.

### Provider/channel/owner

**STATUS: USER DECISION REQUIRED**

Opções: serviço/provider externo já controlado pela organização ou solução DigitalOcean + canal externo capaz de entregar durante perda do host/conta. Avaliar owner, MFA, escalonamento, synthetic delivery, rate/dedup, recovery e custo. Email isolado pode ser baseline, mas a adequação depende da resposta humana esperada. **PRICE — TO VERIFY**.

Adiar após PRE-PROD-6 é aceitável; adiar até exposição pública é bloqueador.

## 9. CLOUD ACCOUNT OWNERSHIP

**STATUS: USER DECISION REQUIRED**

Registrar papéis funcionais, sem nome pessoal no documento público:

- administrative owner: ownership e recuperação, não usado diariamente;
- billing owner: método de pagamento, invoices e spend alerts;
- provisioner/operator: menor privilégio para recursos aprovados;
- recovery access: segundo acesso controlado, fora do mesmo dispositivo/fator;
- security expectation: MFA obrigatório para funções administrativas/recovery, códigos/fluxo de recovery sob custódia independente.

Decidir se a conta/team é organizacional, quem assume cada função, como aprovação/revogação funciona e como recuperar perda do operador. Recursos não devem nascer em conta pessoal transitória. Adiar bloqueia PRE-PROD-6 porque ownership posterior pode exigir migração de recursos/contas.

## 10. BILLING AND COST ACCEPTANCE

**STATUS: USER DECISION REQUIRED**

Componentes de custo:

- Droplet, disco/IPv4/transferência e eventual resize;
- App Platform Static Site; a documentação atual oferece free tier para até três apps somente estáticos, sujeito aos limites/termos atuais ([App Platform pricing](https://docs.digitalocean.com/products/app-platform/details/pricing/));
- object storage, versões/Object Lock, requests e restore/download egress;
- monitoring/alert provider se pago;
- domínio/DNS/renewal;
- build minutes/artifact storage e futuros managed services.

Fatos atuais: o usuário definiu target de **US$10/mês**; o candidato Droplet custa US$6/mês na tabela oficial consultada; Spaces Standard base custa US$5/mês conforme seção 6. Portanto Droplet+Spaces já excederia o target antes de domínio/alertas. Todos os demais totais e o custo completo são **PRICE — TO VERIFY AT AUTHORIZATION**. Antes do PRE-PROD-6, escolher backup/custos compatíveis, registrar teto e responsável por billing/spend alert, e obter aceitação humana. Nenhuma compra foi autorizada.

## 11. ADMINISTRATIVE ACCESS MODEL

**STATUS: USER DECISION REQUIRED**

Cloud console e host SSH são boundaries diferentes:

| Boundary | Modelo requerido |
|---|---|
| Cloud console/API | contas individuais/team, MFA, least privilege, owner/recovery separados, nada de credential compartilhada |
| Host SSH | chaves individuais, root/password login desabilitados, named sudo operator, CIDR administrativo restrito quando viável |
| Recovery | chave/acesso separado, armazenado fora do host e testado; uso registrado e revogado/rotacionado após incidente |

Decidir operadores funcionais, fonte dos CIDRs, custody/recovery e approval process antes da criação. Keys não são geradas aqui. Se CIDR fixo ainda não existir, documentar controle temporário restrito e expiry; não abrir SSH global permanentemente.

## 12. APP PLATFORM STATIC SITE REVALIDATION

**STATUS: DECIDED — TARGET REMAINS APPROPRIATE**

Não há evidência para reabrir a decisão. App Platform continua suportando build/deploy de assets estáticos a partir de Git, `dist/`, public build env, custom domains, TLS/CDN, catch-all `index.html` para SPA e rollback entre até dez deployments recentes ([static sites](https://docs.digitalocean.com/products/app-platform/how-to/manage-static-sites/), [App Platform features](https://docs.digitalocean.com/products/app-platform/details/features/)).

Limitações/gates: custom domain depende de ownership/DNS; `VITE_*` é público; catch-all e deep links precisam de smoke; rollback depende de compatibilidade API/schema; retenção de apenas deployments recentes não substitui artifact provenance.

## 13. FAILURE DOMAIN DECISION

**STATUS: USER DECISION REQUIRED AS PART OF BACKUP PROVIDER**

- same-region/same-provider: operação e transferência mais simples; não cobre provider/account/region failure;
- cross-region/same-provider: cobre parte do risco regional; mantém conta/control plane comum e pode gerar egress;
- cross-provider: melhor independência para o único backup offsite; mais IAM/billing/operação.

Recomendação: pelo menos uma cópia cross-provider protegida contra delete do host. O objetivo é sobreviver à perda do Droplet; multi-region active HA não é requisito.

## 14. MUST BEFORE PRE-PROD-6 CLOUD CREATION

Todos precisam estar `DECIDED` e registrados:

- região após medição/availability check;
- size/plan/disk e preço atual;
- backup provider, região/failure domain e modelo de deletion protection;
- RPO, RTO, cadence e retention que orientam storage/recursos;
- Cloud organizational ownership, recovery, MFA e papéis;
- billing owner, método/teto/custo aceito e spend-alert responsibility;
- console/API provisioning authority e modelo inicial SSH/CIDR/recovery;
- Node major 24 (já fechado);
- autorização separada especificando exatamente os recursos que PRE-PROD-6 poderá criar.

O domínio pode permanecer aberto somente se PRE-PROD-6 criar recursos isolados sem configuração definitiva de origin/TLS/Turnstile/DNS e se houver owner/prazo explícito. Se a própria criação envolver App Platform custom domain, certificado ou DNS, DOMAIN torna-se MUST antes dessa ação.

## 15. MAY REMAIN OPEN AFTER PROVISIONING, MUST CLOSE BEFORE PRE-PROD-8/PUBLIC TRAFFIC

- nome do domínio/hostnames e ownership final, se não necessário na criação isolada;
- alert delivery provider/channel/owner e synthetic delivery;
- thresholds calibrados e dashboards/probes reais;
- secrets PROD, APP_ORIGIN/CORS, cookies e Turnstile real;
- TLS/Caddy/DNS e App Platform custom domain;
- pipeline/tag/artifacts/deployment rehearsal;
- maintenance/write-freeze UX, migration rehearsal e cutover decisions (fases posteriores);
- legal/external retention decisions antes do tratamento/migração aplicável de PII.

Itens que só podem ser provados no host—firewall scan, binds, restore, restart, disk/log/backup jobs e alert delivery—continuam operational gates; não bloqueiam logicamente a criação do host, mas bloqueiam deployment/tráfego.

## 16. Human decision record

Preencher por decisão; recomendações acima não equivalem a aprovação:

```text
REGION: <value / BLOCK>
DOMAIN: <value / DEFER WITH DEADLINE / BLOCK>
PROVISIONING_SIZE: <APPROVE Basic 1 vCPU/1 GiB/25 GiB with required tuning / CHANGE / BLOCK>
BACKUP_PROVIDER_AND_REGION: <value>
BACKUP_DELETION_MODEL: <value>
RPO: <APPROVE 1h / CHANGE / BLOCK>
RTO: <APPROVE 4h / CHANGE / BLOCK>
BACKUP_CADENCE: <APPROVE 30m / CHANGE / BLOCK>
RETENTION: <48 points/24h OR 96 points/48h> + <daily/weekly choice>
ALERT_PROVIDER_DEADLINE/OWNER: <value>
CLOUD_OWNER/RECOVERY/BILLING/PROVISIONER: <functional assignment>
BILLING_CAP_ACCEPTED: <confirm whether US$10 is hard cap or target and approve complete estimate>
SSH/CIDR/RECOVERY MODEL: <value>
PRE-PROD-6 CLOUD MUTATION AUTHORIZATION: <separate explicit authorization; absent now>
```

## 17. Current verdict

**READY FOR USER DECISIONS**, not ready for PRE-PROD-6 authorization.

Open hard blockers: region measurement/availability, exact size/cost, backup provider/deletion model, RPO/RTO/cadence/retention, account ownership/recovery, billing acceptance and administrative access. Domain may be time-bounded after isolated creation; alert provider may remain open until PRE-PROD-7/8 as defined above.
