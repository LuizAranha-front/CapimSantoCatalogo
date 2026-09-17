# PRE-PROD-5 — Production deployment design

Status: **DESIGN COMPLETE / OPERATIONAL GATES TODO**. This is a future-state contract, not authorization to create infrastructure, credentials, pipelines, releases, tags, or deployments. Supabase remains `ACTIVE LEGACY`; Public Beta remains blocked.

## 1. Release authority and identity

The repository is the source of truth. A production candidate is one reviewed immutable commit, identified by one immutable annotated release tag. Production must never depend on a workstation tree, an edited host file, an unidentified branch, or a mutable `latest` reference.

Until a formal versioning policy is approved, use the conceptual release ID `catalog-prod-YYYYMMDD.N`; it is unique and ordered but is not created in this phase. Moving or reusing a published tag is forbidden. Every release record maps:

- release ID/tag to the full commit SHA;
- frontend, API, and migration-set versions;
- UTC build time and supported Node major;
- lockfile hashes and artifact SHA-256 checksums;
- predecessor release and compatibility declaration;
- CI result and later deployment evidence.

Annotated Git tags are the baseline release marker; signing is a future SHOULD, not a present blocker. A build is reproducible from its commit and lockfiles, even when byte-for-byte reproduction is not yet proven.

## 2. Minimum future CI flow

The release pipeline is deliberately separate from production deployment:

`clean checkout → verify tag/commit → Node version check → npm ci (root) → npm ci (backend/api) → SQL/static migration validation → clean PostgreSQL bootstrap → JavaScript tests → API integration tests → validate:catalog → build → lint → frontend audit → backend audit → package → checksum/manifest`

All gates fail closed. A failure creates no approved artifact and cannot trigger migration, deploy, or cutover. Dependency audit findings follow the approved severity/exception policy; they cannot be silently ignored. `npm ci` is required because it rejects a package/lockfile mismatch and does not update the lockfiles ([npm documentation](https://docs.npmjs.com/cli/commands/npm-ci/)). Root and API lockfiles are independent inputs.

The supported production Node major must be pinned in the pipeline, App Platform, and host release contract before PRE-PROD-8. The current local compatibility evidence is Node 22.9 through 24, but this document does not select a production major.

No normal build job receives Cloud deploy, database owner, backup, DNS, or secret-rotation credentials. Deployment and migration are explicit protected jobs with distinct least-privilege identities and human authorization. Merge alone never performs production migration or cutover.

## 3. Artifacts and integrity

| Unit | Contents | Exclusions | Integrity |
|---|---|---|---|
| Frontend | built `dist/`, public build metadata | source secrets, `.env`, tests, `node_modules` | commit/tag, public config, checksum |
| API | immutable runtime source/package, API lockfile, production dependencies or deterministic install instructions, release manifest | workstation `node_modules`, test secrets, local DB, Git credentials | commit/tag, Node major, lockfile and artifact checksum |
| Database | ordered reviewed SQL migrations plus manifest | runtime credential, dumps, PII | ordered IDs/checksums, expected before/after schema version |

The unrelated contract PDF is never an artifact. Artifacts are stored with immutable release identity and bounded retention that preserves at least the current and verified predecessor. Supply-chain signing remains SHOULD; checksums and provenance are MUST.

Build minutes, artifact storage, static hosting, transfer bandwidth, and operator/migration downtime are cost drivers. Current price is **TO VERIFY** before provisioning.

## 4. Configuration contract

Before switch or restart, a non-secret validator must fail closed unless it can confirm:

- `NODE_ENV=production`, expected `HOST`/`PORT` (API remains loopback on the approved topology), exact HTTPS `APP_ORIGIN`, and a structurally valid runtime `DATABASE_URL`;
- presence—not value—of distinct `AUTH_ABUSE_HMAC_SECRET` and `ORDER_ABUSE_HMAC_SECRET` satisfying application constraints;
- secure production cookies and exact credentialed-origin behavior;
- `TURNSTILE_TEST_MODE=false`, real non-dummy credentials, and expected hostname/action;
- release ID, supported Node major, required schema range, and filesystem ownership/modes.

Validation output contains only key name, valid/invalid, and safe reason. It never prints URLs with credentials, tokens, cookies, HMAC material, or values.

Frontend public configuration is exactly the approved equivalent of:

```text
VITE_BACKEND_DRIVER=http
VITE_API_BASE_URL=https://api.<domain>
VITE_TURNSTILE_SITE_KEY=<public-site-key>
```

No `VITE_*` value is secret. `DOMAIN — DECISION REQUIRED` prevents final values today.

Secret rotation is a separate authorized operation. A normal release reuses existing secrets and must not rotate HMACs, DB roles, Turnstile, backup, SSH, or alert credentials. Rotation requires its own impact/overlap/revocation evidence; changing an HMAC can affect abuse buckets, and changing DB or backup credentials affects independent consumers.

## 5. API deployment and atomic switch

The approved host layout remains:

```text
/opt/capim-santo/releases/<immutable-release>/
/opt/capim-santo/current -> /opt/capim-santo/releases/<immutable-release>/
```

Future normal release procedure:

1. authorize the exact release and record current predecessor;
2. transfer/verify the artifact and manifest into a new directory, never overwriting a prior release;
3. install production dependencies deterministically if they are not packaged, using the locked contract;
4. validate ownership, modes, Node major and configuration without exposing values;
5. independently verify that the database schema is compatible; migrations, if any, use the data-migration runbook and owner identity;
6. atomically replace the `current` symlink with a prepared link/rename on the same filesystem;
7. restart Fastify once through systemd; do not start an unmanaged process;
8. verify systemd state, `/health`, `/ready`, logs and smoke; observe before acceptance.

The service unit targets `current`; the old release remains intact. Code rollback therefore switches a pointer and does not rebuild. PRE-PROD-8 must prove that symlink replacement is atomic on the actual filesystem and that systemd resolves the intended working directory/executable after restart.

A normal application deployment may change the release target and restart Fastify. It must not restart PostgreSQL, rewrite Caddy, alter firewall/DNS, rotate secrets, run a destructive migration, delete predecessors, or modify backup/monitoring infrastructure. Caddy remains unchanged while the upstream stays `127.0.0.1:3100`.

## 6. Frontend deployment

Future App Platform flow is:

`approved tag/commit → locked build → immutable candidate/deployment ID → verify public config and artifact → candidate smoke → explicitly promote/use → observe`

The exact Git commit and deployment ID join the release evidence. App Platform supports rollback to a previous deployment, but the rollback decision must first pass component compatibility ([DigitalOcean deployment documentation](https://docs.digitalocean.com/products/app-platform/how-to/manage-deployments/)). A frontend predecessor is not presumed compatible with the current API/schema. SPA fallback, deep links, headers, TLS, API origin and HTTP driver are operational gates in PRE-PROD-8.

## 7. Compatibility declaration

Each release manifest states ranges, not assumptions:

| Candidate action | Required declaration |
|---|---|
| deploy frontend F2 alone | F2 supports active API versions and public contract |
| rollback frontend F2→F1 | F1 supports active API and exposed response shapes |
| deploy API A2 | active frontend supports A2; schema is within A2 range |
| rollback API A2→A1 | A1 supports current schema and data written by A2 |
| retain schema S2 | both selected API and maintenance/recovery tools support S2 |

Default compatibility strategy is expand/contract: add compatible schema, deploy code able to coexist, backfill/migrate, observe, and remove old structures only in a later release after rollback dependence expires. Do not remove a column/function in the release where the predecessor still needs it. Code rollback is not database rollback.

## 8. Smoke and observation

After API deployment, use only artificial approved data and verify:

- `/health`, `/ready`, public catalog and representative security headers;
- admin login, catalog and orders list/detail;
- one safe artificial protected order, including Turnstile production behavior and idempotent retry contract;
- one authorized lifecycle read/write only when the smoke plan provides cleanup/traceability;
- logout/revocation, exact origin/CSRF behavior and no PII/secret leakage in logs.

After frontend promotion, verify root/deep link, HTTP backend requests, catalog/cart/guest checkout boundaries, admin routes and no Supabase fallback. Never use a real customer.

The normal-release observation duration is calibrated later and proportional to risk. Acceptance requires stable external health/readiness, no sustained 5xx/latency regression, no restart loop, DB connection/disk headroom, expected security/Turnstile aggregates and no new backup blind spot. The cutover observation gate is separately stricter.

## 9. Application rollback and failure handling

For R2 failure with a backward-compatible database: stop promotion/new change; record evidence; atomically point `current` to verified R1; restart Fastify once; verify health/readiness/smoke; observe; retain R2 for investigation. Never delete or edit R2 during incident response.

| Failure | Safe stop and response | Verification |
|---|---|---|
| CI/test/audit fails | no artifact/deploy | failed gate recorded |
| package/checksum fails | quarantine candidate | checksum/provenance match before retry |
| dependency install fails | do not switch `current` | current service unchanged |
| migration fails | stop deployment; follow migration runbook | schema/version/data assessed |
| Fastify start or `/health` fails | switch to compatible predecessor | systemd + health |
| `/ready` fails | do not promote; diagnose DB/schema/config | readiness and DB headroom |
| Caddy upstream fails | distinguish proxy from API; do not rewrite Caddy reflexively | loopback then external path |
| frontend candidate fails | keep/restore predecessor after compatibility check | deep links and API smoke |
| smoke/observation fails | abort acceptance; rollback or forward-fix by declared compatibility | repeated smoke and observation |

Database restore is never an automatic deployment response.

## 10. Authorization, evidence, and registry boundary

Separate explicit authorization is required for production deploy, production migration, cutover, DNS/frontend routing, secret rotation, and any rollback that mutates data. Pipeline permissions remain separated into build, frontend deploy, API deploy and migration; only the migration job/operator can temporarily receive owner identity.

Release evidence is PII-free: tag/release, full commit, migration/schema versions, Node major, artifact/lockfile checksums, UTC start/end, functional operator/run ID, CI gates, backup ID when migration applies, deployment IDs, smoke PASS/FAIL, observation decision, predecessor and rollback outcome.

`PPM-023` and `PPM-025` are **DESIGN COMPLETE / OPERATIONAL GATE TODO**. Tag→deploy→smoke and rollback rehearsal remain for PRE-PROD-8/10. `PPM-029` remains TODO. No Cloud or production state changed.

