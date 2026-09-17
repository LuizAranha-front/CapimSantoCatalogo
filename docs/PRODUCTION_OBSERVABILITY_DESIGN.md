# PRE-PROD-4 — Production observability design

Status: **design only — zero Cloud mutation**. No agent, external probe, dashboard, alert, logging sink, metric endpoint, or provider integration exists.

This design targets the initial single-Droplet topology: Caddy, one Fastify process, and PostgreSQL on the same host, with the frontend on App Platform. Supabase remains `ACTIVE LEGACY`; Public Beta remains blocked. Thresholds are candidates, not SLA.

## 1. Observability model

No single endpoint or vendor proves system health. Signals are separated by boundary:

| Plane | Required signals | Primary failure questions |
|---|---|---|
| Infrastructure | CPU/load, RAM/swap, filesystems/inodes, disk I/O, network, reboot, process state | Is the host reachable and within capacity? |
| Application | liveness/readiness, requests/status/latency by route class, restart/shutdown, DB/pool errors | Is Fastify alive and serving correct contracts? |
| Database | service, connections/headroom, waits/locks, long queries, size/growth, checkpoints/WAL symptoms | Can PostgreSQL accept and complete work safely? |
| Security | aggregate auth/CSRF/origin/rate-limit/Turnstile/idempotency events | Is abuse or a security-control failure sustained? |
| Backup/recovery | snapshot age/result/duration/size, stage failures, cleanup, restore-drill age/result | Can an acceptable recovery point actually be restored? |
| External dependencies | public DNS/TLS/HTTPS, Turnstile Siteverify, alert delivery, monitoring provider | Is the customer-visible path or dependency failing? |

Monitoring failure must not affect request handling. Metrics/log export is asynchronous and fail-open for serving traffic; security controls such as Turnstile remain independently fail-closed by their application contract.

## 2. Health, readiness, and external probes

Existing contract remains unchanged:

- `/health`: Fastify process is alive; it does not query PostgreSQL.
- `/ready`: essential database operation succeeds; 503 means alive but not operationally ready.

Interpretation:

| `/health` | `/ready` | Likely class |
|---|---|---|
| down | down/unknown | API/Caddy/network/host path failure |
| up | down | PostgreSQL/dependency/readiness failure |
| up | up | Basic API path healthy; business and backup signals still required |

Future external probes target `https://api.<domain>/health` and `/ready` through public DNS, TLS, firewall, and Caddy. Candidate policy: every 60 seconds, 5-second timeout, WARNING after two consecutive failures, CRITICAL after three, and recovery after two consecutive successes. These values avoid a single transient failure and must be rehearsed/calibrated before activation. Probe bodies are bounded to expected status/shape and contain no credentials.

An additional static-frontend probe must validate the canonical HTTPS origin and one known SPA route without calling the API through a preview origin. External HTTPS validation also checks hostname, chain, expiry, and redirect behavior. Certificate candidates: warning when renewal has not produced adequate remaining lifetime (initially 30 days) and critical at invalid/expired or a short emergency window (initially 7 days); final values depend on tested Caddy renewal behavior.

DNS is not deeply monitored initially. The public probe detects customer impact from wrong DNS, certificate, Caddy, host, or API failure. `DOMAIN — DECISION REQUIRED` remains.

## 3. Host and filesystem metrics

MUST collect:

- CPU utilization and 1/5/15-minute load normalized against vCPU count;
- available RAM, process RSS, swap use and swap-in/out activity;
- filesystem used percentage, absolute free bytes and inodes;
- disk latency/queue/throughput where available;
- public/private network throughput/errors;
- boot time, unexpected reboot/OOM, and service restart counts.

`THRESHOLD — TO CALIBRATE AFTER DEPLOYMENT` applies to CPU, load, memory and I/O. Warning means sustained deviation from measured healthy baseline or loss of recovery headroom; critical means current pressure is causing errors, OOM, prolonged I/O waits, or imminent service loss. Short CPU spikes alone are not incidents.

Disk views separate PostgreSQL data/WAL, journal/logs, backup staging, release artifacts, and OS where filesystem layout permits. Alerting uses both percent and absolute bytes:

- warning when free space cannot cover projected DB/log/release growth through the next operator window plus one measured backup-staging operation and one rollback release;
- critical when PostgreSQL writes, journal rotation, current backup cleanup, or recovery/restore staging is threatened;
- inode exhaustion is independently warning/critical even when bytes remain.

Backup/log producers must be bounded and stopped safely before they consume PostgreSQL operating headroom. No automated disk response deletes DB/WAL, current backup, active release, audit, or orders.

DigitalOcean Monitoring is a candidate baseline for host CPU, load, memory, disk and bandwidth after its opt-in agent is explicitly approved and installed. It does not cover application 5xx/readiness, DB semantics, Turnstile, backup validity or restore drills. Official reference: [DigitalOcean Droplet metrics](https://docs.digitalocean.com/products/monitoring/concepts/metrics/).

## 4. Fastify and HTTP metrics

Minimum process signals:

- systemd active/restart count, process uptime, RSS/CPU and graceful-shutdown failure;
- event-loop lag or saturation symptom if future instrumentation exposes it safely;
- requests total by method, route template/class and status group;
- latency distribution by route template/class (count, p50/p95/p99 candidates where volume supports them);
- 5xx rate/count, selected safe 4xx/security aggregates, dependency-unavailable codes;
- PostgreSQL pool total/idle/waiting, acquisition/query timeouts and connection errors.

Current `pg` pool maximum is five per process. The library’s current wrapper does not expose pool gauges, so pool total/idle/waiting is a future instrumentation requirement, not justification for a new dependency in PRE-PROD-4. Until implemented, DB connection errors/timeouts plus PostgreSQL connection counts are partial proxies and must be labeled incomplete coverage.

Allowed low-cardinality labels: service, environment, method, known route template/category, status group or stable safe error code. Forbidden labels: raw URL/path, order/product/user ID, email, phone, customer, session, cookie, CSRF, idempotency key, HMAC/digest, Turnstile token, arbitrary error text, IP, or User-Agent.

Latency and 5xx thresholds are `TO CALIBRATE`: use a measured healthy baseline, sustained windows and minimum request volume. A controlled absolute-error condition is also needed for low traffic, because percentage alone is misleading. One expected 404/401/429 never opens an incident.

## 5. Caddy and certificate signals

Monitor Caddy systemd state/restarts, public HTTPS probe, TLS chain/expiry/renewal errors, upstream connection/timeout errors, and proxy response groups. Caddy access logs are sanitized and must omit query strings, raw paths containing identifiers, headers, IP/client IP, User-Agent, Referer, cookies, authorization, bodies and upstream secrets. Prefer aggregate metrics or a minimal access record containing timestamp, method, host class, status group, duration, bytes and non-PII correlation ID.

Caddy automatic HTTPS does not eliminate certificate monitoring. A failed renewal signal is WARNING before customer impact; invalid/expired TLS or failed external HTTPS is CRITICAL. Validate the last known-good configuration and use the existing Caddy runbook rather than bypassing TLS or exposing port 3100.

Caddy supports structured access logs and bounded rolling; final sink/rotation is chosen on the host. Reference: [Caddy logging and rotation](https://caddyserver.com/docs/caddyfile/directives/log/).

## 6. PostgreSQL signals and logging

Minimum metrics:

- systemd/service and local readiness;
- active/idle/total connections, configured maximum and reserved operational headroom;
- connection failures, API acquisition/query timeouts and rejected connections;
- long-running transactions/queries, abnormal lock waits/deadlocks;
- database/table size and growth;
- filesystem/WAL/checkpoint/write-latency symptoms where relevant;
- backup duration/resource impact and autovacuum/analyze health where relevant.

Connection alerts use capacity rather than arbitrary percentages: warning when remaining connections approach less than one additional API pool plus the separately reserved operator/migration/backup headroom; critical when that reserve is consumed, waiters/timeouts appear, or new operational connections fail. Adding API processes requires recalculating the pool budget.

Do not enable `log_statement = all`. It can record SQL and PII-bearing parameters. Prefer aggregate statistics and duration-oriented slow-query logging only after confirming the chosen PostgreSQL settings/protocol do not emit sensitive statements or bind values. Any query logging requires a privacy test. PostgreSQL operational logs are not the commercial audit trail. The private audit table remains authoritative for business lifecycle actions, and logs must not duplicate its payload.

PostgreSQL requires bounded rotation whether using its collector, journald, or an approved external mechanism. Reference: [PostgreSQL log maintenance](https://www.postgresql.org/docs/17/logfile-maintenance.html).

## 7. Security and external-dependency signals

Only safe aggregates/counts over time:

- invalid admin credentials;
- admin login rate-limited;
- inactive/unauthorized admin denied;
- CSRF and Origin rejection;
- public order rate-limited;
- Turnstile challenge rejected, verification timeout/unavailable, hostname/action mismatch;
- idempotency conflict/reuse;
- dependency-unavailable and unexpected server error classes.

Individual wrong-password, CSRF, Turnstile rejection or 429 events are expected client/security outcomes, not ERROR incidents. Use INFO or bounded WARNING event classes and alert only on sustained rates, baseline deviation, control failure, or correlated customer impact. A spike is an investigation signal, not proof of attack.

Turnstile provider failure is distinct from challenge rejection. Sustained Siteverify timeout/unavailability is operationally important because checkout fails closed; alert it independently and link to the dependency/checkout runbook. Never log or label the token, hostname input beyond approved configured class, customer identifier, or provider response body.

## 8. Backup and restore observability

Import the PRE-PROD-3 contract without changing it:

- `last_successful_backup_snapshot_at` and remotely verified completion time;
- duration by dump/encrypt/upload/verify/cleanup stage and artifact size/growth;
- backup failed, encryption/upload/remote-confirmation/cleanup failed;
- exclusive-lock contention or skipped/delayed run;
- staging headroom;
- last restore drill timestamp/result/duration, artifact ID, PostgreSQL major and verifier version.

RPO alert formula uses approved target `R`, scheduled cadence `C`, and measured completion/jitter grace `G`:

- WARNING when a scheduled success is missing or projected next valid completion would consume recovery margin;
- CRITICAL before/when the newest valid snapshot age will exceed approved `R`, or immediately when no confirmed offsite artifact/key path can meet it;
- values for `C`, `G`, warning lead and `R` remain `TO CALIBRATE / TO APPROVE`;
- an exactly hourly cadence cannot provide warning margin for a formal one-hour RPO.

A failed/overdue restore drill is an operational event even while backups continue. Drill evidence is metadata-only and follows [PRODUCTION_BACKUP_RECOVERY_DESIGN.md](./PRODUCTION_BACKUP_RECOVERY_DESIGN.md).

## 9. Metrics and logging privacy

[PRIVACY_TECHNICAL_REVIEW.md](./PRIVACY_TECHNICAL_REVIEW.md) remains authoritative. Never emit or display:

- password, raw admin email, customer name/phone/address/notes;
- request/response body or arbitrary URL/query;
- cookies, authorization, CSRF, session token, Turnstile token;
- HMAC input/digest/secret, `DATABASE_URL`, connection string, private key or any secret;
- order/idempotency/session identifiers or client IP/User-Agent as metric labels.

Dashboards and alerts use aggregates. If an unexpected stack trace is retained server-side, it is restricted to unexpected errors, never returned to the browser, and must be sanitized/tested against request data, DB values, headers and secrets. Known client/security outcomes do not need stack traces.

If a future `/metrics` endpoint exists, it is a separate implementation requiring review. It binds to loopback/private collection or requires authenticated collection, is blocked by public firewall/Caddy, and exposes no identifiers. No endpoint is added now.

## 10. Request correlation

Fastify already generates a non-PII request ID and logs it with route template/status/duration. This is MUST within the application. Cross-layer Caddy→Fastify correlation is SHOULD for incident response, provided Caddy generates or overwrites the ID at the trusted proxy boundary and neither layer accepts an arbitrary client value as trusted identity. IDs must be random, bounded, nonsemantic, nonpersistent and never derived from customer/session/order data.

Cross-layer correlation requires a future code/proxy change and privacy test; PRE-PROD-4 does not implement it.

## 11. Alerting model and deduplication

**ALERT DELIVERY PROVIDER — DECISION REQUIRED.** It must be outside the Droplet, reachable during host failure, controlled by an operational role and able to deliver CRITICAL notifications. No person/vendor/channel is selected.

Severities:

| Severity | Meaning | Examples |
|---|---|---|
| INFO | State/change requiring no immediate action | deploy/reboot window, backup success, recovered alert |
| WARNING | Degradation or trend requiring timely investigation | readiness intermittent, resource/recovery margin shrinking, one scheduled backup failed, cert renewal warning |
| CRITICAL | Current/imminent customer or recovery failure requiring immediate attention | external API down, DB unavailable sustained, disk threatens writes, invalid TLS, backup beyond approved RPO |

Every alert defines a duration or consecutive-failure threshold, stable deduplication key (`environment + service + condition`), one open incident per root condition, recovery notification, and documented maintenance suppression. Suppression is time-bounded and scoped; an unexpected condition outside the window is not silenced.

Same-Droplet correlation: simultaneous external health failure, missing DB metrics and Caddy/Fastify/PostgreSQL signals are grouped as a possible host incident. Child alerts remain evidence but do not page as three independent incidents. Conversely, health-up/ready-down remains a database/readiness incident, not host-down.

Monitoring/alert-provider failure has its own heartbeat/absence signal from an independent perspective. Production traffic does not depend on it. If observability is blind, operations enter a degraded-risk state and use bounded manual checks until restored.

## 12. Minimum dashboard and daily view

One dashboard, no customer data:

- external frontend/API HTTPS and `/health` status;
- `/ready` status;
- CPU/load, available RAM/swap, disk bytes/%/inodes/I/O and reboot time;
- Caddy/Fastify/PostgreSQL service state and restart counts;
- PostgreSQL connections/headroom, waits/locks and DB growth;
- API request volume, latency and 5xx;
- login failures/rate limit, order rate limit and Turnstile classes;
- last remotely verified backup and failures;
- last restore drill/result;
- TLS validity/expiry.

Daily view is deliberately smaller: `all green` or action list for external path, readiness, resource/restart anomalies, DB headroom, backup/RPO, restore drill, TLS and active alerts. Operators should not need to inspect dozens of graphs when no action is required.

## 13. Initial incident conditions and runbook routing

| Condition | Incident rule | Runbook |
|---|---|---|
| External `/health` down | Sustained/consecutive failures | [Production operations: Fastify/Caddy/host](./PRODUCTION_OPERATIONS_RUNBOOK.md) |
| `/health` up, `/ready` down | Sustained readiness failure | [Production operations: PostgreSQL](./PRODUCTION_OPERATIONS_RUNBOOK.md) |
| Disk/restarts/host pressure critical | Recovery capacity or service threatened | [Production operations: disk/reboot](./PRODUCTION_OPERATIONS_RUNBOOK.md) |
| TLS invalid/renewal failure | Immediate invalid or sustained renewal risk | [Production operations: Caddy/TLS](./PRODUCTION_OPERATIONS_RUNBOOK.md) |
| Backup/RPO/drill failure | Contract warning/critical reached | [Backup/recovery runbook](./PRODUCTION_BACKUP_RECOVERY_RUNBOOK.md) |
| Sustained 5xx/latency | Baseline+volume condition and customer impact | Operations runbook first; application diagnostics gap below |
| Sustained Turnstile outage | Provider timeout/unavailable correlated with checkout failure | Operations dependency checks; application-specific recovery remains a documentation gap |
| Abuse aggregates elevated | Sustained rate deviation, not individual event | Security investigation procedure remains a future runbook gap |

Documented gaps for later implementation: detailed application 5xx diagnosis, Turnstile-provider incident handling, and security-abuse investigation. They must exist before operational gates close; PRE-PROD-4 does not duplicate or invent executable procedures.

## 14. Retention, rotation, and central logging

Candidate local policy, subject to measured volume/filesystem/privacy approval:

| Source | Format/owner | Candidate local retention | Rotation/limits | Alert use |
|---|---|---|---|---|
| Fastify + systemd service | structured JSON to journal; root/journal access | 14 days | journald size + time caps and rate limits | crashes, safe errors, latency/status |
| systemd/kernel | journal; root/operator | 14 days | same bounded journal | reboot/OOM/service failures |
| Caddy runtime/access | structured sanitized journal or restricted file; caddy/root | access 7 days, runtime 14 days | size + time + count limits | TLS/upstream/status aggregates |
| PostgreSQL | structured/distro log or journal; postgres/root | 14 days | collector/journal rotation with size/time caps | availability, connections, locks, slow operations |
| Backup/maintenance jobs | metadata-only journal plus PII-free evidence | logs 30 days | journal caps; evidence separate | RPO/job/cleanup failures |
| Restore drill evidence | PII-free evidence store | 12-month candidate | controlled evidence lifecycle | drill age/result/trend |
| Business audit table | PostgreSQL private table | Not governed by log retention | Product/privacy retention decision | lifecycle accountability, not infrastructure alerting |

All durations are proposed and `TO APPROVE`; filesystem byte caps are `TO CALIBRATE AFTER DEPLOYMENT`. Prefer deletion/minimization of sensitive fields over extending retention. Rotation must never be disabled or configured for unlimited count/time. A rotation failure/disk growth triggers an alert.

External log aggregation remains SHOULD, not a launch-blocking enterprise platform by default. Start with bounded local structured logs plus external probes/alerts; adopt aggregation when incident response, host-loss evidence, multiple hosts, retention, or query needs justify it. Vendor selection and prices are **TO VERIFY**. Cost drivers: host metrics, uptime probes, log ingestion/storage/query/retention, alert delivery, and metrics retention.

## 15. Provider coverage and evolution

Potential DigitalOcean Monitoring coverage: Droplet CPU, load, memory, filesystem and bandwidth after agent installation, plus provider alert policies. Gaps requiring other probes/instrumentation: public app behavior, `/ready`, route 5xx/latency, PostgreSQL semantic health/pool waits, Turnstile, backup remote validity, restore drill and privacy-safe security aggregates.

No Kubernetes, Prometheus cluster, enterprise APM or central SIEM is required for the initial single host. Metric names and low-cardinality dimensions should remain portable so a later collector/aggregation service can replace the initial provider without changing domain/application behavior.

## 16. Future deployment verification gates

PRE-PROD-8 or the applicable deployment gate must safely prove:

- external frontend/API HTTPS, `/health`, `/ready`, DNS and certificate checks;
- controlled 5xx signal and recovery notification;
- PostgreSQL stop/recovery while Fastify liveness remains distinguishable;
- Fastify and Caddy restart/recovery/deduplication;
- certificate inspection and renewal-failure signal without breaking production TLS;
- disk warning/critical simulation without filling the production filesystem;
- backup failure/lock/remote-confirmation and restore-drill signals;
- login and order rate-limit aggregates with artificial inputs;
- Turnstile rejection and provider-unavailable signals without tokens;
- monitoring provider/agent failure and bounded manual fallback;
- log rotation, privacy scan, retention expiry and nonpublic metrics.

No test above is executed in PRE-PROD-4.

## 17. Registry boundary

- `PPM-020` Monitoring: design complete; agents, probes, dashboards, calibration and host tests remain operational.
- `PPM-021` Alerting: severity/dedup/channel contract complete; provider/channel, policies and synthetic delivery tests remain operational.
- `PPM-022` Log rotation/retention: sources/privacy/candidate lifecycle complete; real limits, rotation, PII scan and disk behavior remain operational.

No infrastructure-dependent item is `DONE`.
