# PRE-PROD-2 — Production infrastructure design

Status: **design only — no infrastructure exists and no Cloud mutation is authorized**.

This document defines the intended production boundary for later provisioning. Supabase remains `ACTIVE LEGACY`, the current official backend, until separately authorized migration, cutover, observation, and retirement. Public Beta remains blocked.

## 1. Decisions and unresolved inputs

| Item | Status | Required decision or verification |
|---|---|---|
| Hosting target | Approved conditionally | DigitalOcean App Platform Static Site plus one Droplet |
| Region | **REGION — DECISION REQUIRED** | Human approval after comparing user proximity/latency, Droplet and App Platform availability, operator access, and offsite-backup separation |
| Domain | **DOMAIN — DECISION REQUIRED** | Choose the public frontend hostname and API hostname before TLS, CORS, Turnstile, or DNS configuration |
| Initial host size | **PROVISIONING SIZE — TO VERIFY BEFORE CLOUD CREATION** | Baseline 2 vCPU, 4 GiB RAM, 50–80 GiB SSD; confirm available plan and recovery headroom |
| Backup/recovery | Reserved only | PRE-PROD-3 owns RPO/RTO approval, encryption, offsite target, jobs, and restore procedure |
| Monitoring/logging | Hooks only | PRE-PROD-4 owns collection, retention, dashboards, and alerts |
| Deployment automation | Compatible layout only | PRE-PROD-5 owns pipeline, migration, rollback, and release runbooks |

Region selection must use measurements, not provider labels alone: test latency from representative user locations to candidate App Platform and Droplet regions; confirm all required products are available; avoid making the only offsite backup share the host failure domain; and confirm the operator can support the region. App Platform’s static CDN does not remove the need to choose the API/database region deliberately.

## 2. Target topology and network boundaries

```text
Browser
  ├── HTTPS ──> DigitalOcean App Platform Static Site / CDN
  └── HTTPS ──> api.<domain> ──> DigitalOcean Cloud Firewall
                                  └── Caddy :80/:443
                                      └── Fastify 127.0.0.1:3100
                                          ├── PostgreSQL 17 127.0.0.1:5432
                                          └── Cloudflare Siteverify HTTPS outbound
```

The initial API and database share one Droplet. This deliberately trades availability for operational simplicity and cost. Port 3100 and PostgreSQL 5432 must never be publicly reachable.

Expected listeners:

| Service | Bind | Public? | Authority |
|---|---|---|---|
| Caddy HTTP | `0.0.0.0:80`, and IPv6 only if explicitly enabled | Yes | Redirect/ACME only |
| Caddy HTTPS | `0.0.0.0:443`, and IPv6 only if explicitly enabled | Yes | TLS and API reverse proxy |
| Fastify | `127.0.0.1:3100` | No | Application API |
| PostgreSQL 17 | `127.0.0.1:5432` | No | Persistent state |
| SSH | host port `22` | Restricted | Operator access |
| Metrics | loopback or authenticated private collector | No | PRE-PROD-4 |

### Cloud and host firewalls

The two layers are independent and should implement the same minimum exposure. A permissive rule in an additional DigitalOcean firewall can broaden effective access, so attached firewalls must be audited as a set.

Inbound design:

- TCP 80 from public IPv4/IPv6, only for HTTP redirect and certificate automation;
- TCP 443 from public IPv4/IPv6;
- TCP 22 only from approved operator CIDRs when operationally possible; temporary emergency widening requires a recorded expiry and immediate rollback;
- no public rules for 3100, 5432, journal/log transports, exporters, or backup services.

Host firewall mirrors those rules and defaults unsolicited inbound traffic to deny. Outbound is initially allowed because the host needs package repositories, DNS, NTP, ACME, and Cloudflare Siteverify. Restricting outbound is deferred until destinations and emergency update/recovery behavior are testable; it must never silently block Siteverify or certificate renewal.

## 3. Identity, SSH, and filesystem ownership

Minimum Unix identities:

| Identity | Purpose | Login/shell | Ownership |
|---|---|---|---|
| named administrative operator | SSH and audited sudo | Key-only interactive login | No application runtime ownership |
| `capim-api` | Fastify service | No interactive login | Read release; read API env; no DB owner credential |
| `postgres` | PostgreSQL service | Distribution-managed, no SSH | PostgreSQL data and service files |
| `caddy` | Reverse proxy | Distribution-managed, no SSH | Caddy state/config access only |

Fastify must never run as root. The future SSH hardening sequence is specified in [PRODUCTION_OPERATIONS_RUNBOOK.md](./PRODUCTION_OPERATIONS_RUNBOOK.md): create a named sudo operator, install and test keys in a second session, then disable password authentication and root SSH. At least two independently stored recovery keys or an approved console recovery path must exist before closing bootstrap access.

Future filesystem layout:

```text
/opt/capim-santo/releases/<immutable-tag>/   root:root, read-only to capim-api
/opt/capim-santo/current -> releases/<tag>  atomic release pointer
/etc/capim-santo/api.env                    root:capim-api, mode 0640
/etc/caddy/Caddyfile                        root:caddy, restricted write
/var/lib/capim-santo/backup-staging/        root/postgres-controlled, not web-accessible
/var/log/capim-santo/                       only if a file sink is approved; journal is preferred
```

Secrets stay outside Git, release directories, web roots, logs, and backup manifests. Backup staging must be a transient local workspace, not the offsite backup and not the only copy.

## 4. Caddy and proxy contract

Future route: `api.<domain>` → Caddy HTTPS → `http://127.0.0.1:3100`.

Caddy owns public TLS, certificate renewal, HTTP-to-HTTPS redirects, public Host matching, upstream connectivity, and sanitized access logging. A future Caddyfile must be validated before reload and use placeholders until the domain is approved. Design values:

- accept only the configured API hostname; do not create a catch-all API virtual host;
- proxy only to loopback `127.0.0.1:3100`;
- upstream dial timeout approximately 2 seconds and response-header timeout greater than Fastify’s 10-second request timeout (proposed 15 seconds, to rehearse);
- upstream keepalive shorter than Fastify’s current 5-second keepalive timeout (proposed 4 seconds, to rehearse);
- reject clearly oversized bodies at the edge while retaining Fastify’s 16 KiB limit as application authority; the exact Caddy allowance must include framing overhead and be verified before activation;
- `/health` may prove process liveness; `/ready` proves DB readiness. Neither is a substitute for authenticated functional smoke;
- never log query strings, request/response bodies, cookies, authorization, CSRF, Turnstile tokens, or forwarded identifier material;
- use service-manager reload after `caddy validate`; failed validation must leave the current process/config serving.

Caddy provides automatic HTTPS and HTTP redirects when configured with a public hostname and reachable ports 80/443. HSTS is enabled only after the real HTTPS path, renewal, rollback hostname, and subdomain impact are verified.

### Forwarded headers and Fastify trust

PRE-PROD-2 does not enable `trustProxy`. When Caddy is installed on the same host, a later application change may trust only loopback peers (`127.0.0.1/8` and `::1/128` if IPv6 loopback is used). It must not use `true`, hop-count trust, or arbitrary public CIDRs. Caddy must replace/sanitize inbound forwarding headers before supplying its own `X-Forwarded-For`, `X-Forwarded-Proto`, and `X-Forwarded-Host` values.

If another CDN/proxy is later inserted before Caddy, its documented egress CIDRs and header behavior require a new review. Client IP is not currently an authorization or abuse-limit input, so proxy trust must not be enabled merely for logging convenience.

### Security-header ownership

| Boundary | Header authority |
|---|---|
| Fastify | Existing `X-Content-Type-Options`, frame denial, referrer, permissions, CORP, and admin `Cache-Control: no-store` |
| Caddy | TLS transport; HSTS only after production HTTPS validation; no duplicate application headers unless a documented override is required |
| App Platform static site | CSP and static-response headers; cache behavior; frontend-specific frame/referrer policy |

The final header scan must check both frontend and API hostnames and flag duplicates with different values.

Official references: [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https), [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy), and [DigitalOcean firewall rules](https://docs.digitalocean.com/products/networking/firewalls/how-to/configure-rules/).

## 5. Fastify service supervision

The future systemd unit is a design, not an installable artifact:

| Directive | Intended value/behavior |
|---|---|
| `User` / `Group` | `capim-api` |
| `WorkingDirectory` | `/opt/capim-santo/current/backend/api` |
| `ExecStart` | absolute supported Node binary plus `src/server.js`; no shell and no `npm` indirection |
| `EnvironmentFile` | `/etc/capim-santo/api.env` |
| `Restart` / `RestartSec` | `on-failure`; bounded delay (proposed 5 seconds) |
| `TimeoutStopSec` | longer than graceful Fastify/DB shutdown (proposed 30 seconds) |
| `LimitNOFILE` | explicit conservative service limit, sized/tested before install |
| Hardening | `NoNewPrivileges=true`, `PrivateTmp=true`, `ProtectSystem=strict`, `ProtectHome=true` after compatibility rehearsal |
| Writes | None required by normal API runtime; journal receives stdout/stderr |

Systemd should start PostgreSQL before the API and Caddy after the network, but correctness must use readiness rather than timing alone. The API is already designed to remain alive while PostgreSQL is unavailable and recover through its pool when DB service returns. Restart storms require investigation, not an unbounded tight loop.

`PPM-019` cannot be marked done until a real host proves kill/restart/reboot behavior in PRE-PROD-7.

## 6. PostgreSQL production posture

- PostgreSQL 17 is distribution/repository managed and supervised by systemd.
- `listen_addresses` is loopback only; `pg_hba.conf` permits the minimum local runtime, migration/maintenance, and backup identities with strong authentication.
- Fastify receives only the restricted runtime credential already modeled by `catalog_runtime_api`; never an owner, superuser, migration, bootstrap, or backup credential.
- Migration/maintenance credentials live outside `/etc/capim-santo/api.env`, are available only for the bounded operation, and are removed from the execution environment afterward.
- A future backup identity, if required, is separate and least-privileged; PRE-PROD-3 decides the mechanism.
- Current API pool maximum is 5 connections per process. Before adding API processes, compute the total pool budget plus operator, migration, backup, and maintenance headroom against PostgreSQL `max_connections`.
- PostgreSQL logs go through the distribution/journal or an explicitly rotated directory. Statement logging must not capture PII-bearing SQL parameters.
- Minor/security updates follow the OS maintenance policy. Major upgrades require a separate tested backup/restore or replication plan and are never performed implicitly during API deploy.
- Local PostgreSQL is not modified merely to imitate production.

## 7. Production configuration and credential boundaries

`/etc/capim-santo/api.env` is root-owned, group-readable only by `capim-api`, mode `0640`, outside Git and web roots. It contains the runtime database credential only.

Required/available variable names, without values:

```text
NODE_ENV
API_HOST
API_PORT
APP_ORIGIN
DATABASE_URL
DB_CONNECTION_TIMEOUT_MS
DB_STATEMENT_TIMEOUT_MS
SESSION_ABSOLUTE_SECONDS
SESSION_IDLE_SECONDS
LOGIN_LIMIT_PER_EMAIL
LOGIN_LIMIT_GLOBAL
LOGIN_WINDOW_SECONDS
AUTH_ABUSE_HMAC_SECRET
TURNSTILE_SECRET_KEY
TURNSTILE_EXPECTED_HOSTNAME
TURNSTILE_EXPECTED_ACTION
TURNSTILE_TIMEOUT_MS
TURNSTILE_TEST_MODE
ORDER_ABUSE_HMAC_SECRET
ORDER_LIMIT_GLOBAL
ORDER_LIMIT_PER_PHONE
ORDER_LIMIT_WINDOW_SECONDS
```

Production invariants: `NODE_ENV=production`; `API_HOST=127.0.0.1`; `API_PORT=3100`; exact HTTPS `APP_ORIGIN`; real Turnstile values with test mode disabled; dedicated independent HMAC secrets; and PostgreSQL URL restricted to loopback/runtime role. No value is defined here and none may be copied into `VITE_*` variables.

Credential separation:

- runtime: persistent in `api.env`, usable only by Fastify;
- migration/owner: separate root-controlled input for an explicit migration step, never loaded by systemd API;
- backup: separate later credential if PRE-PROD-3 shows it is necessary;
- administrative bootstrap: offline bounded use, not an API environment variable.

## 8. Frontend, domain, DNS, and CORS

App Platform Static Site design:

```text
GitHub tagged/approved source
  -> npm ci
  -> npm run build
  -> dist/
  -> static CDN deployment
  -> catchall_document: index.html
```

Only public build variables:

```text
VITE_BACKEND_DRIVER=http
VITE_API_BASE_URL=https://api.<domain>
VITE_TURNSTILE_SITE_KEY=<public-site-key>
```

The source commit/tag must be recorded. Hashed assets should receive long immutable caching. `index.html` should be revalidated or use the shortest practical browser cache; App Platform’s actual CDN/browser behavior must be measured because static-site CDN cache cannot simply be disabled. A deployment must test deep links and stale-index behavior before cutover. App Platform officially supports a static-site `catchall_document`; no API route is hosted in this component.

Official references: [App Platform static sites](https://docs.digitalocean.com/products/app-platform/how-to/manage-static-sites/), [app spec `catchall_document`](https://docs.digitalocean.com/products/app-platform/reference/app-spec/), and [edge/cache behavior](https://docs.digitalocean.com/products/app-platform/how-to/configure-edge-settings/).

Proposed naming, pending domain decision:

- frontend: one canonical origin, either `https://<domain>` or `https://www.<domain>`;
- API: `https://api.<domain>`;
- the noncanonical frontend hostname redirects to the canonical one and is not a second `APP_ORIGIN`.

DNS is not created in this phase. Before cutover, lower TTL with enough lead time, validate both provider ownership and certificates, and retain documented rollback values. App Platform’s frontend record and the API record are separate. DNS and certificates must not be changed by an ordinary API release.

`APP_ORIGIN` equals the exact canonical frontend origin—no path, wildcard, comma-separated list, preview URL, or alternate apex/www origin. Preview deployments do not receive production API CORS access automatically. Localhost remains confined to development configuration. Turnstile expected hostname must match the separately approved frontend hostname contract.

## 9. Release, startup, and failure boundaries

Infrastructure must support immutable/tagged releases under `/opt/capim-santo/releases/<tag>` and an atomic `current` symlink. PRE-PROD-5 will define staging, migrations, health checks, switch, rollback, and pruning. An API release must not stop PostgreSQL, change firewall/DNS, rotate secrets without cause, or run destructive migrations implicitly.

Expected reboot recovery:

1. PostgreSQL becomes supervised and starts accepting local connections.
2. Fastify starts or remains alive in degraded mode; `/health` may be 200 while `/ready` is 503.
3. Caddy serves only after config/network availability and proxies readiness accurately.
4. Automated supervision restores processes, but operators verify database, catalog, authentication, disk, certificate, and backup freshness.

Runbooks for planned/unexpected reboot and component failures are in [PRODUCTION_OPERATIONS_RUNBOOK.md](./PRODUCTION_OPERATIONS_RUNBOOK.md).

## 10. Capacity, disk, OS, and time

Initial sizing baseline: 2 vCPU, 4 GiB RAM, 50–80 GiB SSD. This is not a purchase decision. Resize evidence includes sustained memory pressure or swap activity, load/CPU saturation, storage latency, low disk headroom, PostgreSQL connection pressure, API latency/error trends, backup duration, and inability to meet approved RTO.

Disk alerts should be based on recoverability, not only arbitrary percentages:

- warning when remaining space cannot safely hold projected database/log/release growth through the next operator window plus one backup-staging operation;
- critical when remaining space threatens PostgreSQL writes, journal rotation, one rollback release, or the active recovery operation;
- PRE-PROD-4 must translate those conditions into measured byte/percentage thresholds and alerts after actual disk/DB size is known.

Keep a bounded number of releases after a verified rollback window; rotate journals/Caddy/PostgreSQL logs; clean only documented temporary backup staging. Offsite backup must not depend on this disk or Droplet.

OS policy: apply security patches in a defined maintenance window with pre-checks, backup freshness confirmation, post-service verification, and explicit handling of `reboot-required`. Automatic download/notification is acceptable; unattended reboot or blind service restart is not approved. Emergency critical patches use the same recovery checks with an expedited record.

Server time is UTC with active NTP synchronization. Business civil-date semantics remain in the existing application/database contracts (including Fortaleza where already defined); host timezone must not silently change order behavior.

## 11. Logging, monitoring, backup, and privacy boundaries

- API logs: stdout/stderr to systemd journal; retain PRE-PROD-1’s metadata-only policy.
- Caddy: structured sanitized access logs with no query, cookies, bodies, authorization, or forwarded identifier material.
- PostgreSQL: operational logs without parameter/statement logging that could expose PII.
- Rotation/retention/aggregation are PRE-PROD-4 decisions; no public log endpoint.
- Monitoring hooks include existing `/health` and `/ready`, systemd status, host CPU/RAM/load, disk/inodes/I/O, PostgreSQL status/connections, TLS expiry, and backup freshness. Metrics remain loopback/private by default.
- Reserve `/var/lib/capim-santo/backup-staging`; PRE-PROD-3 defines encrypted offsite copies, credential separation, RPO/RTO, retention, deletion, and restore drills. Local staging is never sufficient recovery.
- PostgreSQL remains nonpublic; secrets are root-controlled; DEV/test remain separate; real PII is not copied to rehearsals without explicit authorization and a disposal plan. [PRIVACY_TECHNICAL_REVIEW.md](./PRIVACY_TECHNICAL_REVIEW.md) remains authoritative.

## 12. Host loss and same-Droplet exit criteria

One Droplet means API and database can fail together. Future host-loss sequence:

```text
new approved host
  -> baseline hardening and firewall
  -> PostgreSQL 17
  -> encrypted offsite restore
  -> schema/consistency verification
  -> approved API release and runtime secrets
  -> Caddy/TLS
  -> technical smoke
  -> DNS/IP change only if authorized
```

PRE-PROD-3 owns the detailed restore mechanics. Escalate away from the same-Droplet design when any of these are observed or required: sustained CPU/RAM pressure, database I/O contention, connection exhaustion, RTO the host-loss procedure cannot meet, HA requirement, multiple API hosts/processes that need independent database capacity, material PII/order growth, or business rejection of a single-host outage. Managed DB is not selected in this phase.

## 13. Verification gates before provisioning

PRE-PROD-6 must not provision until domain, region, sizing, ownership, billing/operator access, and the preceding design gates are approved. PRE-PROD-7 must prove firewall exposure, SSH hardening, loopback binds, systemd recovery, PostgreSQL privilege separation, Caddy TLS/renewal, restricted proxy trust, log privacy, and reboot behavior on the real host.

No Terraform, Pulumi, Ansible, cloud-init, functional Caddyfile, systemd unit, secret, DNS record, or Cloud resource is created by this document.
