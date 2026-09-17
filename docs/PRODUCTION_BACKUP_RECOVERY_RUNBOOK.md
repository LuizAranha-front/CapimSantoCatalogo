# PRE-PROD-3 — Production backup and recovery runbook

Status: **future execution guide only**. Placeholders must be replaced and every command/tool tested during authorized implementation. This document executes nothing and contains no production values.

## 1. Common safety and decision rules

1. Record UTC incident/run ID, operator role, affected environment, last known-good release, last remotely verified backup, and approved recovery point.
2. Freeze only the writes required by the incident; do not destroy the source before recovery evidence is secured.
3. Use the backup, upload, restore, and decryption identities only for their bounded purposes. Never use the Fastify runtime credential for dump or restore.
4. Never paste env files, connection strings, private keys, PII, raw SQL output, or provider credentials into logs/tickets/chat.
5. Prefer a fresh restore target. Never run `initdb`, `DROP`, constraint/trigger disabling, or overwrite against active PROD without an approved recovery plan.
6. A production artifact contains PII: use only the authorized isolated restore environment and record secure destruction.
7. DNS, firewall, Cloud creation, secret rotation, migration/cutover, and acceptance of data loss require their separate authority.

## 2. Future automated backup state machine

Preflight:

- acquire the exclusive lock; if unavailable, emit delayed/skipped and exit without overlap;
- confirm PostgreSQL readiness, backup identity, tool versions, UTC/NTP, staging ownership/modes, free-space headroom, recipient fingerprint, provider reachability, and age of last success;
- generate an opaque random backup ID and safe temporary names.

Execution:

1. Create a complete custom-format logical snapshot with the dedicated backup identity.
2. Treat any nonzero exit or warning requiring review as dump failure.
3. Encrypt locally to the approved public recipient; the private key is never present.
4. Remove plaintext after encryption succeeds and validation permits.
5. Compute strong checksum of the encrypted artifact and create the PII-free manifest.
6. Upload encrypted artifact and manifest over TLS using upload-only credentials.
7. Confirm remote object/version/size/checksum metadata.
8. Mark success evidence atomically, classify retention, and clean staging.

Postcondition: success requires a remotely verified encrypted artifact. Local dump/encryption alone is failure. Cleanup failure is separately visible.

## 3. Routine backup failures

| Failure | Detection | First safe action | Recovery | Escalation |
|---|---|---|---|---|
| Prior job still running | Lock unavailable; duration exceeds measured envelope | Do not start another dump or kill the first | Inspect stage/resource health; allow healthy job to finish | Alert if projected/actual recoverable age threatens RPO |
| `pg_dump` failure | Nonzero exit, missing/invalid archive | Preserve sanitized stderr and DB health | Correct privilege/connectivity/resource cause; retry as a new backup ID | DB instability, repeated failure, or RPO breach |
| Encryption failure | Tool nonzero, recipient mismatch, absent output | Keep plaintext restricted only while immediate retry is safe | Validate public recipient/tool; retry encryption; then securely remove plaintext | Key configuration uncertainty or staging exposure |
| Disk insufficient/full | Preflight failure, write error, DB pressure | Do not start/stop producer safely; protect PostgreSQL headroom | Remove only verified partial staging/expired releases via approved policy | Resize/infrastructure authorization; never delete DB/WAL |
| Upload failure/offsite unavailable | API/TLS error or remote verification absent | Keep encrypted artifact within staging budget; do not mark success | Retry with bounded backoff and new verification | Provider incident, credential issue, or RPO breach |
| Upload credential expired/revoked | Authentication/authorization failure | Do not substitute restore/admin credentials | Rotate/recover upload credential through secret owner | Suspected compromise or provider control failure |
| Staging cleanup failure | Artifact remains after terminal state | Restrict access; do not broadly recurse/delete | Resolve exact file ownership/process and perform targeted cleanup | Plaintext exposure or repeated disk growth |
| Backup stale | Last valid snapshot/projected completion outside approved objective | Confirm whether job is running/failed and freeze risky changes if needed | Restore automation/provider health and create a new valid point | Incident owner assesses effective RPO and data-risk window |

## 4. Checksum, key, and corrupt-artifact failures

Checksum mismatch:

1. Stop using the artifact; quarantine its object version and local copy.
2. Re-download once through a clean path and recompute the encrypted checksum.
3. If mismatch persists, select the preceding known-good artifact.
4. Open incident, report effective RPO, and investigate transfer/storage/manifest generation.

Private key unavailable:

1. Do not rotate/delete objects or generate an unrelated replacement key expecting it to decrypt history.
2. Invoke the secret custodian and retrieve the independent emergency copy through approved access.
3. Prove the recipient fingerprint and decrypt an approved test artifact.
4. If all private copies are lost, retained encrypted backups are unrecoverable: declare a recovery/security blocker and preserve all objects for investigation.

Latest artifact corrupt or restore fails:

- never repeatedly mutate the same target hoping it will pass;
- retain evidence, destroy/recreate the disposable target, and try the previous validated artifact;
- record which stage failed and the older snapshot’s effective data-loss window;
- do not declare service recovered until verifier and application smoke pass.

## 5. Validation restore drill

Authorization: monthly candidate or event-triggered drill; production PII requires isolated controlled infrastructure and destruction approval.

Procedure:

1. Select a completed artifact by manifest/checksum and record its snapshot age.
2. Issue time-bounded restore/download access; retrieve encrypted artifact and manifest over TLS.
3. Verify encrypted checksum before decrypting.
4. Obtain the decryption identity from the custodian without saving it in shell history, logs, repository, or provider storage.
5. Decrypt into restricted temporary staging; inspect archive contents/version.
6. Create a fresh compatible PostgreSQL target—never ordinary DEV.
7. Recreate roles/extensions/prerequisites from reviewed bootstrap with nonproduction drill credentials.
8. Restore using the authorized restore identity; stop on errors and run `ANALYZE` after success.
9. Run restore verifier, invariants, ownership/grants, and runtime negative-privilege tests.
10. Run isolated API `/health`, `/ready`, public catalog, admin login/catalog/orders, and protected artificial-order smoke.
11. Prove restored administrative sessions are revoked before any exposure; verify limiter/idempotency policy.
12. Record PII-free drill evidence, effective RPO and measured RTO.
13. Revoke temporary credentials and securely destroy restored DB, decrypted dump, staging, and derived logs; record destruction.

PASS requires successful checksum/decrypt/restore/verifier/API smoke and cleanup. Any missing stage is FAIL, not partial success.

## 6. Recovery by incident class

### Accidental logical data loss or operator mistake

- Stop the affected mutation path and preserve audit/application evidence.
- Identify exact rows/time and whether an authoritative replay or targeted correction is safer.
- Compare candidate backup age with writes that would be lost by full restore.
- Obtain incident-owner approval for reconciliation or fresh-target restore.
- Never replace the whole database merely because it is simpler.

### Bad migration

- Stop deployment and further migrations.
- Preserve current DB and migration output; identify transactional/nontransactional effects.
- Use PRE-PROD-5 migration rollback/forward-fix decision.
- Restore a fresh target for analysis if needed; production replacement requires explicit data reconciliation and cutover authority.

### PostgreSQL corruption

- Stop unsafe writes, preserve service/storage evidence, and avoid repeated restart/initdb/WAL manipulation.
- Select the newest validated artifact before the corruption cutoff.
- Restore to a fresh compatible target, run verifier and application smoke, then use authorized return-to-service procedure.

### Total host loss

1. Incident owner authorizes replacement and selects recovery point.
2. Provision/harden a new host under infrastructure authority.
3. Install compatible PostgreSQL and recreate Unix/DB identities/extensions.
4. Recover offsite download access and decryption key independently.
5. Download, checksum, decrypt, and restore into fresh DB.
6. Verify DB, privileges, API, revoke restored sessions, and recover application secrets.
7. Install approved release, Caddy/TLS, monitoring and backup job.
8. Perform complete smoke and reconcile writes since snapshot.
9. Change DNS/IP only under explicit authorization.

Database restore alone does not recover DNS, firewall, Caddy, release, Unix users, monitoring, secrets, or backup automation.

## 7. Session, limiter, HMAC, and idempotency actions

Before recovered API exposure:

- revoke all restored administrative sessions through an owner-authorized maintenance action, then verify old cookies cannot authenticate;
- recover the same `AUTH_ABUSE_HMAC_SECRET` and `ORDER_ABUSE_HMAC_SECRET` from the independent secret system where possible;
- retain limiter buckets until normal expiry/approved cleanup; if a secret changed, document the effective quota reset and monitor abuse during return to service;
- preserve order idempotency records and material hashes; test replay behavior against restored artificial fixtures;
- never recover secrets from manifests, filenames, DB rows, application logs, or the storage object itself.

## 8. Restore verification checklist

- compatible PostgreSQL server/client versions and required extensions;
- expected schemas, tables, sequences, indexes, constraints, functions/triggers and security-definer search paths;
- categories/products/prices/inventory invariants;
- orders/items/totals/status/version, audit and idempotency invariants without exposing PII;
- identities/password hashes present; all restored sessions revoked;
- limiter schemas/functions present and runtime direct CRUD denied;
- runtime/owner/backup roles and grants match reviewed source;
- public/admin entry points and negative privileges pass;
- `/health` and `/ready` pass;
- catalog, admin auth/catalog/orders and protected order smoke pass;
- checksum, artifact/manifest identity, effective RPO, measured RTO, cleanup and destruction evidence recorded.

## 9. Drill and incident evidence

Retain only: backup/run ID, encrypted checksum, UTC timestamps, PostgreSQL/tool/release/migration/verifier versions, encrypted size, remote object version identifier, result/stage, duration, effective RPO/RTO, operator functional role, incident reference, and cleanup/destruction result.

Never retain screenshots or output containing customer/admin data, addresses, notes, tokens, credentials, SQL parameters, private keys, or decrypted filenames derived from data.

## 10. Return-to-service gate

The incident decision owner confirms:

- selected recovery point and known data-loss/reconciliation window;
- restore verifier and application smoke PASS;
- session revocation, secrets, limiter/idempotency consequences addressed;
- Caddy/TLS/firewall/DNS boundaries correct;
- backup automation and monitoring restored or a time-bounded exception approved;
- operators informed of unresolved reconciliation;
- old/corrupt targets isolated, not impulsively deleted before evidence and retention decisions.

Only then may traffic return. Restore is always manual/controlled; no cron or monitoring action may automatically restore production.
