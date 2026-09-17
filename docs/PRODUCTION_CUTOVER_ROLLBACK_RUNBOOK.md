# PRE-PROD-5 — Production cutover and rollback runbook

Status: **DESIGN COMPLETE / CUTOVER, REHEARSAL AND DECISION GATES TODO**. Normal release and first Supabase→DigitalOcean cutover are different operations. This document grants no Cloud, DNS, Supabase, deploy, data, or cutover authority.

## 1. Preconditions and roles

Cutover requires explicit named authorization for production data migration, application deploy, legacy write freeze, routing/DNS/frontend change and rollback data action. Functional roles are cutover lead/decision owner, source operator, target DB migration operator, application deployer, DNS/frontend operator, verifier and privacy/security contact. Separation can be adapted to team size, but one person must not silently approve their own failed reconciliation.

Entry requires hardened healthy infrastructure, approved DOMAIN/REGION/size, backups/RPO/RTO/provider decisions, restored-backup evidence, monitoring and alert-delivery coverage, reviewed target migrations, accepted rehearsal, authorized admin bootstrap, approved maintenance UX, current compatibility matrix and intact Supabase source/rollback reference.

## 2. Planned cutover order

1. Confirm target infrastructure, TLS, firewall, Caddy, API, PostgreSQL, disk and monitoring healthy.
2. Confirm target and source backups, remote verification, decryption/restore evidence and rollback source.
3. Apply reviewed target schema migrations with isolated owner identity.
4. Run authorized initial migration and reconciliation without routing traffic.
5. Accept rehearsal measurements, window, tooling and cleanup evidence.
6. Obtain explicit go/no-go authorization; record roles and UTC start.
7. Start the approved maintenance experience and operator communication.
8. Technically freeze legacy public/admin writes; verify rejection/read-only behavior.
9. Create and remotely confirm the final legacy backup/snapshot boundary.
10. Run proven final delta, or the safer full final migration where delta cannot be demonstrated.
11. Complete final reconciliation and sequence/invariant validation.
12. Bootstrap/verify the new admin credential, role, login, rotation/revocation path without migrating Supabase credentials.
13. Smoke target API through its intended TLS path while public routing remains controlled.
14. Switch frontend public config/deployment and DNS/routing exactly as separately authorized.
15. Run public smoke with artificial data.
16. Run admin catalog/orders/lifecycle/logout smoke with artificial data.
17. Enter the early rollback/observation window; keep Supabase intact and frozen.
18. End maintenance only after the decision owner accepts reconciliation, smoke and critical observability.

DNS TTL/reduction, propagation and restoration must be designed against the chosen domain/provider before PRE-PROD-11; this runbook does not invent them.

## 3. Abort criteria before traffic switch

Abort—do not “continue and fix later”—if any applies:

- reconciliation mismatch or unexplained rejected/duplicate data;
- stale, failed, unconfirmed, undecryptable or unrestorable required backup;
- target health/readiness, TLS, disk, DB headroom or required schema is not ready;
- target admin login/authorization fails;
- critical public/admin/order/inventory/idempotency smoke fails;
- PII scope, mapping, transfer, staging, cleanup or access is uncertain;
- unexpected migration error, partial state, lock/duration outside accepted rehearsal, or sequence/invariant failure;
- critical health/readiness/DB/disk/backup/security signals or alert delivery are unavailable;
- source freeze cannot be technically verified or rollback source/Supabase is not intact;
- decision owner, operator authority or required evidence is missing.

Before target receives production writes, rollback is: keep/restore legacy routing, unfreeze Supabase only after confirming it remained authoritative and unchanged, remove target from traffic, preserve target/evidence and investigate. No target PII is casually destroyed; cleanup follows authorization and retention/privacy rules.

## 4. Smoke and cutover observation

Smoke uses artificial identifiable test records and validates health/readiness, public catalog, guest order plus safe idempotent retry, inventory effect, admin login/catalog/orders/lifecycle, logout, Turnstile hostname/action/failure, CORS/CSRF/cookies/security headers, expected audit, no fallback and PII-free logging. Cleanup/history treatment is predetermined; no real customer is used.

Observation is criteria-based; PRE-PROD-10 approves the duration and thresholds. Monitor:

- order create rate/success/idempotency and operational fulfillment;
- admin login, catalog, orders, lifecycle/audit and inventory invariants;
- external HTTPS, `/health`, `/ready`, 5xx, latency and restarts;
- PostgreSQL connections, locks, WAL/disk and capacity;
- backup completion/remote confirmation and recovery headroom;
- Turnstile/provider and privacy-safe security aggregates;
- reconciliation indicators and any source/target divergence.

Observation cannot close while a critical blind spot, unresolved mismatch, overdue backup or material incident exists.

## 5. Post-switch rollback boundary

The decisive complexity boundary is the **first new production write on the target**. It is not an irreversible instant, but it changes the required procedure:

| State | Permitted response |
|---|---|
| no target production writes | routing/frontend may return to frozen/intact Supabase after compatibility and authority checks |
| target has production writes | do not simply point back; freeze target writes, capture a protected target delta/boundary, reconcile both systems and obtain a data-authority decision |

After new target orders, Supabase fallback is **not instantaneous**: it lacks those writes. Options are forward recovery on target; repair then resume; or an explicitly designed reverse reconciliation/import into legacy followed by validated routing rollback. The decision owner considers PII, IDs, idempotency, order/inventory/audit effects and customer operations. No dual-write is invented during the incident.

For application-only failure with a backward-compatible target DB, use the deployment runbook to roll API R2→R1 and/or frontend F2→F1, then smoke and observe. If schema/data is incompatible, keep writes frozen and choose a reviewed forward fix or formal database recovery. Full restore is last resort; it requires accounting for all writes after the recovery point.

## 6. Supabase lifecycle and legacy access

Lifecycle remains:

`ACTIVE LEGACY → READ-ONLY LEGACY → ROLLBACK REFERENCE → RETIREMENT ELIGIBLE → RETIRED`

Cutover moves legacy at most into read-only/reference states; it never implies retirement. During observation, retain only credentials/integrations needed for authorized read-only verification, backup/export and controlled rollback, with access logged/reviewed. Do not leave ordinary application writes active.

Retirement eligibility requires accepted observation, no unresolved reconciliation/incident, proven target backup/restore, no remaining rollback need, documented legacy access/ownership, retention/external decisions and formal approval. Retirement/deletion then needs its own final export/evidence, credential revocation, backup retention and legally/operationally approved deletion decision. There is no automatic “delete everything” job.

## 7. Maintenance experience requirement

An explicit maintenance/read-only UX is **required before PRE-PROD-11** unless a later approved design proves another enforceable freeze. It must prevent public checkout and admin mutations at the authoritative boundary, avoid queueing ambiguous submissions, preserve cart/form locally where safe, display no invented deadline and give operators a reliable freeze verification. Implementation is deferred.

## 8. Failure ownership and evidence

Cutover failure modes include migration/reconciliation defects, target/API/frontend/DNS/TLS failure, monitoring blind spot, PII incident and source/target divergence. The cutover lead stops progression; the DB operator does not independently restore; the routing operator does not switch back after target writes without the data decision.

PII-free cutover evidence includes legacy snapshot/backup ID, target backup ID, release/tag/commit and artifact checksums, migration/transform version and schema ledger, UTC phase start/end, aggregate row/status/count/cent/invariant reconciliation, sequence result, smoke status, monitoring/observation status, abort/rollback decision and functional roles. It contains no raw rows, credentials or customer/order/session/idempotency identifiers.

## 9. PRE-PROD-6 entry decisions

No Cloud mutation should be authorized until humans resolve and record:

- `REGION` and `DOMAIN`;
- Droplet/App Platform provisioning size and supported production Node major;
- Cloud account ownership, billing/cost acceptance, administrative/SSH/sudo access model and recovery ownership;
- backup provider/failure domain, key custody, approved RPO/RTO, cadence, retention, immutability and restore-drill policy;
- alert delivery provider timing: provider/channel/owner must be selected before PRE-PROD-7 alert configuration and MUST be operational before PRE-PROD-8 public-facing deployment or any PRE-PROD-11 traffic; it need not block creation of isolated resources in PRE-PROD-6 if monitoring is not yet claimed active;
- artifact location/retention, release Node major and production authorization workflow;
- maintenance/write-freeze implementation owner before cutover (not necessarily before isolated provisioning);
- domain/DNS ownership and Turnstile production ownership before public deployment;
- privacy/external retention decisions required by the data scope before real PII migration.

`BACKUP PROVIDER — DECISION REQUIRED BEFORE PRE-PROD-6` remains a hard entry decision. Candidate RPO 1h/RTO 4h are not SLA until approved. No provider or value is chosen here.

## 10. Registry boundary and next gate

- `PPM-023`: **DESIGN COMPLETE / PIPELINE+DEPLOY+SMOKE GATE TODO**.
- `PPM-024`: **DESIGN COMPLETE / REHEARSAL GATE TODO**.
- `PPM-025`: **DESIGN COMPLETE / ROLLBACK REHEARSAL+ABORT GATE TODO**.
- `PPM-026`, `PPM-027`, `PPM-029`, `PPM-030` and `PPM-031` remain TODO.

PRE-PROD-6 may be proposed only after its decision gate is resolved and requires new explicit Cloud mutation authorization. This runbook does not start it.

