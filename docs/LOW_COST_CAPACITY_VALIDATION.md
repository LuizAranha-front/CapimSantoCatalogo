# PRE-PROD-5.6 — Low-cost capacity validation

Date: 2026-09-16. Final classification: **PASS WITH TUNING**.

This is local experimental evidence, not authorization to provision. The candidate is DigitalOcean Basic shared CPU, 1 vCPU, 1 GiB RAM, 25 GiB SSD. The user-defined budget target is **US$10/month**. Official pricing checked on 2026-09-16 lists this Basic configuration at **US$6/month**; region/account availability and the complete bill still require verification ([DigitalOcean pricing](https://www.digitalocean.com/pricing/droplets)).

## 1. Environment and method

- Windows host with Docker Desktop 29.7.2, Linux/WSL2 kernel, cgroup v2, 20 host CPUs and 11.49 GiB assigned to Docker.
- Official `postgres:17` and `node:24-bookworm-slim` images; Node runtime reported 24.21.0 in the container.
- Dedicated disposable network, PostgreSQL volume and Node dependency volume; normal local PostgreSQL and Supabase containers were not changed.
- PostgreSQL: 512 MiB memory, 640 MiB memory+swap limit, 0.65 CPU, 128 PIDs.
- Fastify: 384 MiB memory, 512 MiB memory+swap limit, 0.35 CPU, 128 PIDs, V8 `--max-old-space-size=256`.
- Combined application/database ceiling: 896 MiB and 1.0 CPU-equivalent. The remaining 128 MiB was deliberately not assigned, representing only a narrow reserve; Caddy, monitoring and the guest OS were not actually colocated.
- PostgreSQL conservative experimental settings: `shared_buffers=96MB`, `work_mem=2MB`, `maintenance_work_mem=32MB`, `max_connections=30`, `effective_cache_size=256MB`. Fastify's existing pool remained `max=5`.
- Dataset: reviewed schema plus 20 artificial published products. No Supabase, Cloud or real PII was read or changed.

This is conservative for the API/DB pair but not a faithful Droplet reproduction: Windows/WSL2 storage, scheduler, kernel/page cache and shared-CPU steal differ from DigitalOcean. OS/Caddy/agent memory is budgeted, not measured.

## 2. Memory budget and observed use

| Component/state | Observation | Proposed production budget |
|---|---:|---:|
| PostgreSQL idle | 35–40 MiB initially; 19 MiB after clean restart | 96–192 MiB normal, 512 MiB hard safety ceiling |
| PostgreSQL under catalog/test load | sampled 52–70 MiB | included above; alert on sustained growth |
| Fastify idle | 28–34 MiB | 64–128 MiB normal |
| Fastify after 2,000 requests | 49.5 MiB; 48.8 MiB after 5 s idle | included above |
| Argon2 test process | 49.7 MiB after one; 88.0 MiB after 3 sequential; 125.8 MiB after 3 concurrent | allow bounded transient CPU/RAM; keep low login concurrency |
| backup/restore | no material memory pressure observed; PG cgroup stayed far below 512 MiB | included in PG plus staging reserve |
| Caddy | not measured | reserve 25–50 MiB, verify on host |
| monitoring agent | not measured | reserve 50–100 MiB, verify on host |
| Linux/system services/page-cache headroom | not reproduced | protect at least ~256 MiB reclaimable/available headroom after real install |

The service cgroups reported zero swap use and zero `oom`/`oom_kill` events during normal tests. Free/cache semantics on a real Linux host must be read through available memory, pressure and swap activity, not “free RAM” alone.

Recommendation: a small encrypted swap area (candidate 512 MiB–1 GiB) may protect against a transient OOM, with low swappiness and alerts. It is not capacity and sustained swap activity is a resize/failure signal.

## 3. PostgreSQL, pool and dataset

- Fresh database after migrations: 8.13 MiB. With 20 product fixtures: ~8.3 MiB. After tests, restore and additional fresh gate DBs, the disposable PGDATA was ~58 MiB.
- Pool `max=5` did not exhaust under catalog concurrency 1/5/10/20 or integration tests. It is already suitably small; increasing it on 1 GiB is not justified.
- SQL fresh-bootstrap gates passed on an isolated fresh database. An initial portability gate against the measurement DB failed only because that gate expects an empty catalog and the 20 capacity fixtures were present; rerunning correctly on fresh bootstrap passed.
- Configuration is intentionally conservative. Production must measure before changing `shared_buffers`, `work_mem`, `maintenance_work_mem` or connection limits.

## 4. Argon2id

Security parameters were preserved: 19 MiB, time cost 2, parallelism 1.

| Profile | Duration | Process RSS after |
|---|---:|---:|
| one hash | 90.45 ms | 49.71 MiB |
| three sequential | 200.93 ms total | 88.03 MiB |
| three concurrent | 286.13 ms total | 125.84 MiB |

One login is practical. Small concurrency is still practical but strongly CPU-serializes a 1-vCPU host. Login limiter and low pool/concurrency must remain; no Argon2 weakening is warranted.

## 5. Catalog and functional workload

Public catalog, 20 artificial products, 100 requests per profile:

| Concurrency | Total | p50 | p95 | max | Errors |
|---:|---:|---:|---:|---:|---:|
| 1 | 1461.5 ms | 15.17 ms | 16.68 ms | 54.79 ms | 0 |
| 5 | 258.1 ms | 5.83 ms | 66.20 ms | 67.52 ms | 0 |
| 10 | 205.2 ms | 6.57 ms | 79.82 ms | 81.39 ms | 0 |
| 20 | 201.4 ms | 16.44 ms | 85.05 ms | 88.31 ms | 0 |

The experiment intentionally does not claim maximum throughput. A repeated moderate run of 2,000 catalog requests at concurrency 10 completed in 4.03 s with zero errors. Memory rose from API/PG 28.35/56.72 MiB to 49.52/69.12 MiB and remained 48.8/69.7 MiB after five seconds. That is consistent with connections/cache after load and is not sufficient evidence of a leak; a real long-duration soak remains an operational gate.

Limited-container integration timings, including fixture setup and teardown:

| Use case | Result/duration |
|---|---:|
| public catalog | PASS, 1.32 s |
| admin login/session/recovery | PASS, 1.50 s |
| admin catalog/inventory | PASS, 1.73 s |
| protected order/pricing/idempotency/limiter | PASS, 1.28 s |
| admin orders/lifecycle/audit | PASS, 1.39 s |
| persistent concurrent login limiter | PASS, 1.73 s |

No commercial error, inventory inconsistency, pool starvation or OOM occurred.

## 6. CPU saturation and health

The 1 CPU-equivalent was divided between PG and API, which is stricter for each component than an unconstrained shared core but does not exactly reproduce scheduling/CPU steal. Catalog remained responsive. The important adverse case—three Argon2 hashes, catalog, `/health`, `/ready`, and `pg_dump` launched together—showed serialization:

- dump: 197 ms;
- full adverse group: 490 ms;
- catalog: 200 in 488.77 ms;
- `/health`: 200 in 195.62 ms;
- `/ready`: 200 in 393.94 ms;
- Argon2 test-process RSS: 77.03 MiB at completion.

This is degraded but usable for a small initial workload: health/readiness did not become permanently unavailable. Sustained shared-CPU steal or repeated concurrent logins would make latency unacceptable and must trigger observation/resize.

## 7. Backup and restore

- `pg_dump -Fc`: PASS, 256 ms, 137,727 bytes for the artificial dataset.
- Fresh `pg_restore`: PASS, 343 ms; restored DB 8.31 MiB with all 20 products.
- Dump concurrent with the protected-order integration: dump 195 ms; order suite PASS in 1.28 s.
- Dump concurrent with Argon2/catalog/health/readiness: all returned successfully, with the latency above.

The dump is too short and dataset too small to prove future sustained I/O behavior or the 30-minute cadence. Production rehearsal must remeasure dump, encryption, upload and restore with real authorized volume. The result does show no present commercial or connection failure during a short dump.

## 8. Disk headroom

Observed:

- PGDATA during the expanded experiment: ~58.1 MB;
- custom dump: ~138 KB; encrypted equivalent would add modest envelope/metadata overhead, but staging must budget at least current+next artifacts;
- frontend `dist/`: ~1.35 MB;
- API working tree including local dependencies: ~10.2 MB;
- Docker-reported image layer sizes: Node slim ~80.8 MB and PostgreSQL ~161.3 MB (not a direct production filesystem forecast).

At current scale, 25 GiB is acceptable initially, provided installation leaves explicit headroom for OS/packages, DB/WAL, two releases, bounded journal, encrypted backup staging and one isolated restore. Do not allow local backups/logs/releases to consume recovery space. Warning policy should consider both bytes and percent; sustained growth or inability to stage backup+restore requires resize before exhaustion.

No multi-year growth forecast is claimed.

## 9. Restart, recovery and OOM

- Fastify restart with PostgreSQL active: `/ready` recovered in 1.389 s.
- PostgreSQL restart: PostgreSQL itself cleanly checkpointed and returned, but the Fastify process exited on a pool error instead of staying alive/degraded and self-recovering. It was **not OOM**.
- Starting Fastify after PostgreSQL recovery restored `/ready` in 1.146 s.

This contradicts the documented expectation that the pool recovers without an API restart. The production systemd design would supervise/restart Fastify, but PRE-PROD-7 must prove automatic ordered recovery and bounded restart behavior. Before public traffic, either handle the pool error safely in application code or explicitly accept and prove systemd-supervised recovery. This finding is not caused by 1 GiB, but prevents an unconditional PASS.

A separate 64 MiB disposable container was deliberately OOM-killed (`OOMKilled=true`, exit 137). The PostgreSQL/API containers remained `/health=200` and `/ready=200`, proving cgroup isolation in this harness. PostgreSQL itself was not OOM-tested because deliberately killing it adds corruption/recovery risk without improving the 1-GiB capacity conclusion.

## 10. Required tuning and acceptance gates

The 1 GiB candidate is acceptable only with:

- conservative PostgreSQL memory/connection settings close to the tested order of magnitude;
- Fastify pool kept at 5 unless evidence supports change;
- Node old-space cap around 256 MiB, confirmed against production startup/tests;
- systemd memory/restart limits and proven PostgreSQL→API recovery;
- small swap as OOM guard only, with pressure/swap alerts;
- bounded journal, releases and backup staging;
- host measurement of OS+Caddy+monitoring agent and at least ~256 MiB operational/reclaimable headroom in healthy state;
- no security reduction: current Argon2, TLS, encryption, rate limits, sessions, Turnstile and logging privacy remain intact;
- resize/abort criteria for sustained swap, OOM, latency, DB connection/disk pressure or backup duration threatening RPO.

Because Basic uses shared CPU, the Beta observation gate must watch p95/5xx, CPU steal/saturation, Argon2/login latency, readiness and backup duration. This is an initial low-volume choice, not an architecture ceiling.

## 11. Regression evidence

- API unit: 37/37 PASS.
- Limited-environment API integration: 6/6 suites PASS.
- Root auth: 79/79 PASS.
- Admin catalog: 123/123 PASS.
- Admin orders: 94/94 PASS.
- Public catalog: 36/36 PASS.
- Cart: 28/28 PASS.
- Orders: 64/64 PASS.
- SQL gates: portability, auth, admin catalog, protected order, admin orders and PRE-PROD-1 security PASS on fresh bootstrap.
- `validate:catalog`: 0 errors, 0 warnings.
- `npm run build`: PASS with two pre-existing ineffective dynamic-import warnings.
- `npm run lint`: PASS.

## 12. Recommendation

**PASS WITH TUNING** for the 1 vCPU / 1 GiB / 25 GiB initial low-volume candidate.

It may proceed as the selected technical candidate in the PRE-PROD-6 decision process, but this does not authorize provisioning and does not make the entry gate ready. Region, backup/RPO/RTO/retention, account ownership, billing acceptance and administrative access remain open. The US$6 Droplet leaves only about US$4 inside the US$10 target for backup, domain, alerts and auxiliary costs; the complete budget is therefore not yet proven.

If real-host OS/Caddy/agent headroom fails, swap becomes sustained, or supervised DB/API recovery fails, stop and present: safe tuning, the US$12 2-GiB class, another architecture within budget, or continued Supabase operation. Do not silently weaken security to fit.

