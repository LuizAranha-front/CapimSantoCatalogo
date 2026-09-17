# PRE-PROD-4 — Logging and observability runbook

Status: **future execution guide only**. No monitoring or logging system is configured by this document.

## 1. Common triage

1. Record UTC time, environment, alert deduplication key, affected external path, recent release/reboot/maintenance and functional operator role.
2. Start with external HTTPS plus `/health` and `/ready`; do not assume a host, API or DB cause from one alert.
3. Check host/service metrics and sanitized logs using a narrow time window and known service/event fields.
4. Never broaden logging, enable statement/body/header logging, expose `/metrics`, or copy production logs to a laptop as an emergency shortcut.
5. Redact/stop if output includes PII, credentials, tokens, cookies, queries or request bodies; treat exposure as a privacy/security incident.
6. Link to the recovery procedure instead of repeatedly restarting unrelated services.

## 2. Signal-to-action matrix

| Signal | Safe first correlation | Action/runbook boundary |
|---|---|---|
| `/health` external down | DNS/TLS/Caddy/host, then loopback Fastify/systemd | Operations Caddy/Fastify/host runbook |
| `/health` up + `/ready` down | PostgreSQL service, disk, connections, locks/timeouts | Operations PostgreSQL runbook |
| Simultaneous host/API/DB missing | Provider/host reachability, reboot/OOM, monitoring-agent heartbeat | Deduplicate as possible host incident |
| Sustained 5xx/latency | route template/status class, release, DB/provider errors, resource pressure | Rollback decision belongs PRE-PROD-5; do not inspect bodies |
| Restart loop | systemd count/journal, OOM, config/release, dependency state | Component runbook; one bounded restart only after cause check |
| Disk warning/critical | absolute bytes/inodes by DB/log/staging/release | Disk-pressure runbook; stop safe producer, never delete DB/WAL |
| TLS/public HTTPS failure | certificate/DNS/Caddy/80/443/external time | Caddy/TLS runbook; never expose 3100 |
| Backup/RPO/drill alert | last remote success, job stage/lock, staging/provider/key | Backup/recovery runbook |
| Turnstile provider failure | timeout/unavailable aggregate versus ordinary rejects | Confirm external dependency; checkout remains fail-closed |
| Abuse aggregate | compare baseline, status mix and control availability | Investigate; do not identify users or declare attack from spike alone |

## 3. Logging levels and event classes

- `INFO`: normal lifecycle, bounded request completion, expected client/security rejection aggregates, backup success and recovery notices.
- `WARNING`: dependency degradation, controlled denial-rate anomaly, one failed scheduled operation, approaching resource/recovery boundary.
- `ERROR`: unexpected server error, failed dependency operation, backup stage failure, graceful-shutdown failure.
- `CRITICAL` is an alert severity, not a requirement to emit secrets or full stacks; use it for sustained/imminent service or recovery failure.

Wrong password, individual 401/403/404/429 and challenge rejection are not ERROR by themselves. Alert from safe aggregate metrics.

Permitted Fastify fields: UTC timestamp, level, service/environment, stable event/code/kind, generated request ID, method, route template, status, duration and nonsemantic release identifier. Forbidden: full headers, body, raw URL/query, PII, identifiers, arbitrary DB/provider error text or secrets.

Stack traces are server-side only for unexpected errors after sanitization. They never enter browser responses. If a stack/error object can carry request values, SQL parameters, provider bodies or configuration, emit only stable safe class/code until a privacy test proves otherwise.

## 4. Privacy inspection procedure

Before operational approval and after logging/instrumentation changes, generate only artificial requests covering:

- valid/invalid/rate-limited login and inactive admin;
- CSRF and Origin rejection;
- public order success/rate-limit/idempotency conflict;
- Turnstile rejected/timeout/unavailable;
- DB unavailable and unexpected server error;
- backup and cleanup failures.

Scan every relevant sink/dashboard/alert payload for password, email, name, phone, address, notes, cookie, authorization, CSRF/session/Turnstile token, HMAC material, connection string, query parameters, raw request/response body, order/idempotency/session IDs and private keys. PASS requires absence, correct route templates and bounded cardinality. Record only PII-free scan evidence.

If leakage is found: stop export/aggregation, restrict access, preserve minimal evidence, rotate exposed secrets where applicable, correct the source/filter, handle retained copies under incident/privacy authority, and rerun the full scan before resuming.

## 5. Rotation and disk verification

Future host verification:

1. Inventory every source and actual sink; prove there is no unmanaged duplicate file output.
2. Confirm owner/group/modes and that Caddy cannot serve log paths.
3. Confirm journald/Caddy/PostgreSQL/job size and time caps, compression where safe, and bounded file counts.
4. Force a safe rotation with artificial logs; prove writers continue into the new sink and old handles do not hide disk usage.
5. Verify expiry at the candidate lifecycle and that rotation failure is visible.
6. Correlate total log/staging growth with absolute PostgreSQL recovery headroom.

Do not truncate active PostgreSQL/Caddy logs ad hoc. Use their supported rotation mechanism. Caddy file rotation changes may require restart rather than reload; validate current official behavior during implementation.

## 6. Alert lifecycle

Every policy documents query/signal, baseline, warning/critical condition, consecutive/duration threshold, dedup key, suppression rules, channel, owner, runbook and recovery condition.

On alert:

1. acknowledge one deduplicated incident;
2. verify monitoring itself is current;
3. identify root boundary using `/health`, `/ready`, external path and host signals;
4. follow the linked operations or backup runbook;
5. keep maintenance suppression scoped and expiring;
6. require recovery threshold before closing and retain a recovery notification;
7. record threshold false positives/negatives for calibration.

Do not silence a broad environment to hide alert noise. Tune aggregation/duration or fix the source.

## 7. Monitoring blind spot

Detection: provider heartbeat/agent/export stops while services may still operate.

Response:

- confirm from an independent external probe and a bounded operator check;
- do not restart healthy API/DB/Caddy merely to restore telemetry;
- restore agent/export through its approved service/config path;
- treat inability to see disk, backup or TLS state as degraded operational risk;
- if both monitoring and service path are unreachable, escalate as possible host/provider incident.

Verification: metrics timestamps advance, external probes and alert test recover, no backlog exposes PII or exhausts disk, and API traffic remained independent.

## 8. Reboot/startup observation

After planned/unexpected reboot, dashboard ordering should show:

1. host boot/NTP/filesystems;
2. PostgreSQL service/readiness;
3. Fastify process `/health`, then `/ready` recovery;
4. Caddy public HTTPS;
5. external frontend/API probes;
6. backup timer/last remote success and monitoring-agent heartbeat.

Deduplicate transient child alerts during the approved reboot window, but fail the window if services do not recover by their measured startup envelope. Complete the service-verification checklist in [PRODUCTION_OPERATIONS_RUNBOOK.md](./PRODUCTION_OPERATIONS_RUNBOOK.md).

## 9. Daily operational review

Review the action list, not every graph:

- external frontend/API and readiness green;
- no unacknowledged warning/critical alerts;
- disk/recovery headroom and DB connection reserve healthy;
- no restart/OOM/abnormal latency or 5xx trend;
- Turnstile/provider controls available;
- latest offsite backup within candidate/approved objective;
- restore drill and certificate not overdue;
- monitoring heartbeat current.

Escalate overdue backup/drill, invalid TLS, DB unavailability, repeated restarts, disk critical, sustained 5xx/readiness or sustained Turnstile provider outage. Isolated 404/401/429 remains normal evidence, not an incident.

## 10. Evidence and retention

Operational evidence contains UTC timestamps, incident/alert ID, safe condition/service/release, aggregate measurements, actions, outcome and operator functional role. It does not contain screenshots/query results with PII, raw log bundles, credentials or request payloads.

Business lifecycle evidence remains in the private audit table. Observability records system behavior and must not recreate customer/order histories.
