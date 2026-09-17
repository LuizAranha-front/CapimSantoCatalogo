# PRE-PROD-3 — Production backup and recovery design

Status: **design only — zero Cloud mutation**. No provider, bucket, credential, key, timer, production backup, or production restore exists.

This design turns the LOCAL dump/restore proof into a production recovery contract. Supabase remains `ACTIVE LEGACY`; Public Beta remains blocked. Values below are candidates, not an SLA.

## 1. Objectives, assumptions, and decisions

| Item | Status |
|---|---|
| RPO | **1 hour candidate — TO BE FORMALLY APPROVED** |
| RTO | **4 hours candidate — TO BE FORMALLY APPROVED** |
| Backup provider | **BACKUP PROVIDER DECISION REQUIRED BEFORE PRE-PROD-6** |
| Logical backup | PostgreSQL 17 `pg_dump -Fc`, automated after provisioning |
| Restore drill | **MONTHLY RESTORE DRILL — candidate policy** |
| Encryption | Client-side public-key encryption before offsite upload |
| Offsite | Required; local staging never counts as disaster backup |

`pg_dump` creates a consistent logical snapshot while normal reads/writes continue, but it is not point-in-time recovery. With an exactly hourly schedule, an otherwise healthy backup can approach one hour old before the next snapshot, and a single delayed or failed job exceeds the candidate RPO. Therefore:

- hourly `pg_dump -Fc` is an appropriate initial mechanism for a small database, subject to measured I/O and duration;
- it cannot honestly guarantee a formal one-hour RPO without operational margin;
- before approval, either schedule more frequently than the RPO (30 minutes is the initial measurement candidate), prove dump/encrypt/upload duration and alerting, or adopt WAL archival/managed PostgreSQL if write volume or strict recovery requires PITR;
- the four-hour RTO requires timed host-loss drills, prepared infrastructure/config/secret sources, and cannot be established by documentation alone.

## 2. Backup architecture and atomic success

```text
systemd timer
  -> exclusive job lock
  -> capacity/preflight
  -> PostgreSQL snapshot via dedicated backup identity
  -> restricted local custom-format dump
  -> public-key encryption on host
  -> encrypted checksum + safe manifest
  -> authenticated TLS upload to offsite object storage
  -> remote presence/metadata verification
  -> publish success evidence
  -> remove plaintext and bounded staging artifacts
```

A run is `SUCCESS` only after every step completes: dump, encryption, local encrypted-artifact validation, upload, and remote presence/metadata confirmation. Any earlier failure is `BACKUP FAILED`. A new run never deletes or invalidates the last known-good remote artifact. An upload uses a unique backup ID and temporary/incomplete object convention where supported; only a completely uploaded and verified artifact is eligible for retention and restore.

The future job uses a nonblocking exclusive lock (for example systemd plus `flock`). If a prior job is running, the new job does not start a concurrent dump: it records `BACKUP_DELAYED_OR_SKIPPED`, checks the age of the last recoverable snapshot, and alerts before the candidate RPO is threatened. It must never kill a healthy prior dump merely to satisfy the timer.

## 3. Content and state classification

One complete database dump must reconstruct:

- schemas, extensions referenced by the database, types, functions, triggers, constraints, indexes, sequences, grants/ACLs, and security-definer entry points;
- categories, products, prices, inventory, commercial configuration, and audit records;
- orders, order items, customer/fulfillment PII, totals, lifecycle/version state;
- idempotency keys and material hashes required to distinguish replay from duplicate orders;
- admin identities and password hashes;
- session table/schema and login/order rate-limit tables/schema;
- migration/security objects included in the database.

Classification:

| State | Dumped? | Disaster policy |
|---|---|---|
| Catalog/inventory/orders/audit/idempotency | Yes | Commercially recoverable; preserve |
| Admin identities/password hashes | Yes | Preserve identity; validate privileges |
| Admin sessions | Yes as part of complete dump | Revoke all restored sessions before exposing recovered API |
| Login/order limiter buckets | Yes as part of complete dump | Preserve initially and let fixed windows expire; do not treat as commercial history |
| Runtime/owner/backup passwords and application secrets | No | Recover from independent secret inventory |

Idempotency is commercial recovery state, not ephemeral security state. Losing it can produce duplicate orders or ambiguous retries after outage, so it remains in the encrypted backup and verifier scope.

### Sessions, limiter state, and HMAC secrets

Full restore security policy:

1. Restore the complete dump into an isolated target.
2. Before Caddy/public API exposure, use the authorized owner/maintenance path to revoke every restored administrative session.
3. Preserve restored rate-limit buckets initially. Once the same HMAC secrets are recovered, matching identifiers continue in their prior windows; naturally expired buckets are handled by existing window semantics and later cleanup.
4. If an HMAC secret is lost or intentionally rotated, old buckets become unreachable by new HMACs and effective limiter state resets. Authentication and order creation still work because these secrets protect abuse buckets, not password verification, order identity, or idempotency. Treat the temporary quota reset as a security incident/change: keep the API in maintenance until the new secret and monitoring are active, then clean unreachable buckets through an approved maintenance mechanism.

`AUTH_ABUSE_HMAC_SECRET` and `ORDER_ABUSE_HMAC_SECRET` should therefore be recoverable with their existing values from the independent secret-recovery system, but must never be placed in the DB dump, manifest, filename, logs, or object metadata.

## 4. Roles, globals, and database credentials

`pg_dump` covers one database, not cluster-global roles/tablespaces. Production recovery uses the repository’s reviewed role/extension/bootstrap migrations plus a separate credential inventory as the source of truth:

1. provision compatible PostgreSQL;
2. create required owner/runtime/backup roles from the reviewed bootstrap using newly recovered/generated passwords;
3. install required extensions;
4. restore database objects/data with an authorized restore identity;
5. reapply/verify grants and negative privileges;
6. rotate credentials when incident scope requires it.

Passwords are not backed up in plaintext or copied from `pg_authid`. Scheduled `pg_dumpall --globals-only` is not selected: it adds high privilege, can capture cluster-wide definitions beyond this application, and duplicates reproducible bootstrap. If a future audit needs a globals inventory, it must use `--no-role-passwords`, client-side encryption, restricted access, and cannot replace the declarative bootstrap.

Future database identities:

| Identity | Minimum purpose | Explicitly denied |
|---|---|---|
| API runtime | Existing narrow function execution | Owner/superuser, table CRUD outside contract, backup/restore |
| backup login | Connect and read all application objects needed by a complete dump; no application writes | Owner, superuser if rehearsal proves unnecessary, role administration, restore |
| migration/restore owner | Bounded schema migration and restore | Persistent API use |
| offsite upload credential | Upload new artifact/manifest, ideally no read/delete | Historical deletion and restore |
| restore/download credential | List/read selected versions during authorized restore | Routine presence on production host |

PostgreSQL documentation notes that a complete logical dump needs read access to every included object and often uses a superuser. PRE-PROD-7 must prove the dedicated non-superuser backup identity can dump all private schemas, sequences, and definitions (for example via narrowly granted access/`pg_read_all_data` plus required schema access) and that it cannot mutate application data. If that proof fails, stop and review privileges; do not silently grant superuser.

Official references: [PostgreSQL 17 `pg_dump`](https://www.postgresql.org/docs/17/app-pgdump.html), [SQL dump and restore](https://www.postgresql.org/docs/17/backup-dump.html), and [`pg_dumpall` global objects](https://www.postgresql.org/docs/17/app-pg-dumpall.html).

## 5. Restricted local staging

Staging path: `/var/lib/capim-santo/backup-staging/`, outside Git, release paths, Caddy roots, and ordinary operator homes. It is owned by a dedicated backup OS identity, with root-controlled configuration and directory/file modes permitting no unrelated user access.

Rules:

- preflight estimates required free space from recent dump/encrypted sizes plus safety headroom;
- if safe capacity is unavailable, do not start; report failure and preserve PostgreSQL operating headroom;
- plaintext custom dump exists only for the dump-to-encrypt interval; streaming dump directly into encryption may be adopted only after error propagation and validation are proven;
- success deletes plaintext immediately and removes bounded encrypted staging after remote verification;
- failure removes partial plaintext/encrypted files when safe, records cleanup outcome without sensitive paths, and never recursively cleans an unresolved/broad directory;
- a cleanup failure is a separate alert; it does not convert a failed upload into success;
- PostgreSQL data/WAL and the last valid backup are never removed to make staging space.

## 6. Encryption and key recovery

Preferred design: an audited public-key encryption tool such as `age`.

- The production host stores only the public recipient and tool/config version.
- The private decryption identity is absent from the Droplet and object-storage account.
- The encrypted artifact is uploaded over TLS; provider-side encryption may add defense in depth but does not replace client-side encryption.
- The primary private key is held by the secret custodian in an approved encrypted recovery store; an independently secured emergency copy protects against custodian/device loss.
- Access requires controlled restore authorization and is recorded without exposing the key.
- Loss of every private-key copy means permanent loss of all artifacts encrypted only to that recipient.

Rotation uses an overlap period: new backups encrypt to the new approved recipient (or both recipients if tooling/policy supports it), a decrypt drill proves the new key, retained backups under the old key remain decryptable until their lifecycle expires, and only then may the old key be retired. Re-encryption is optional and must never overwrite the only copy.

Quarterly or restore-drill key checks should prove that an authorized operator can retrieve the private identity and decrypt a small approved test artifact. A production backup decrypt test occurs only in the controlled PII restore environment.

## 7. Offsite destination and provider decision

The destination must be outside the Droplet/filesystem and remain recoverable after total host loss. Required capabilities:

- authenticated TLS API, durable object storage, lifecycle retention, and recoverable object versions;
- credentials scoped to the backup namespace/bucket where possible;
- independent restore/download access;
- versioning or equivalent protection from overwrite/delete;
- auditability of upload, lifecycle, and administrative deletion;
- sufficient region/failure-domain separation from the Droplet;
- documented export/download path that does not depend on the lost host.

Provider options remain unselected:

| Option | Advantages to evaluate | Risks/tradeoffs to evaluate |
|---|---|---|
| DigitalOcean Spaces in an appropriate region | Operational simplicity, S3-compatible tooling, versioning support | Same provider/control-plane risk; access-key permission granularity and deletion controls require proof |
| External S3-compatible provider | Stronger provider/failure-domain independence | Additional account, billing, credentials, egress, and operational complexity |
| Equivalent durable target | May offer stronger immutability or recovery controls | Tooling compatibility, portability, support, and cost must be proven |

No winner is chosen. Before PRE-PROD-6, verify current durability claims, regions, lifecycle, versioning/object-lock behavior, least-privilege API actions, recovery independence, egress, and operator access. Current prices are **TO VERIFY**; cost drivers are stored GB-month, request volume, restore/download egress, version retention, immutability, and optional cross-region replication.

DigitalOcean documents Spaces versioning, but versioning is not immutable object lock and is disabled by default; its exact deletion and scoped-key behavior must be tested before acceptance. Reference: [DigitalOcean Spaces versioning](https://docs.digitalocean.com/products/spaces/how-to/enable-versioning/).

### Permission split and immutability

MUST:

- production upload credential cannot download plaintext (none exists offsite) and should not delete historical versions;
- restore credential is not permanently stored on the production host;
- decryption private key is separate from both storage credentials;
- lifecycle/deletion authority is an administrative role separate from the compromised-host blast radius;
- object versioning or equivalent is enabled and tested.

SHOULD: provider-enforced retention/object lock for at least the short recovery window. It materially protects a small environment from host compromise, ransomware, and operator deletion, but a provider lacking affordable object lock may be accepted only with documented compensating controls such as separate credentials, versioning, lifecycle-controlled deletion, and an independently protected copy.

## 8. Proposed retention policy

Status: **proposed policy — requires privacy/operational approval**.

- retain 48 successful recovery points at the selected sub-hourly/hourly cadence; if cadence becomes 30 minutes, decide whether this represents 24 hours or retain 96 points for 48 hours;
- retain 7 daily points: the last successful snapshot associated with each completed UTC day;
- retain 4 weekly points: the last successful snapshot associated with each completed ISO week in UTC;
- daily/weekly retention is a lifecycle tag/classification of an already successful artifact, not a second DB dump;
- lifecycle, not the upload credential, performs ordinary expiry;
- administrative early deletion requires incident/change authorization and must never remove the last known-good artifact or its predecessor before successor validation.

Business/legal retention and deletion requirements remain external decisions under PPM-002. This technical proposal minimizes the window while retaining multiple recovery generations.

## 9. Artifact identity, checksum, and manifest

Opaque filename example (format only): `catalog-db-<UTC timestamp>-<random backup ID>.dump.age`. It contains no customer/order/admin identifiers, host secret, database password, or bucket key.

The safe manifest may be stored alongside the encrypted artifact and contains:

- random backup ID and UTC snapshot/job timestamps;
- result/status (`COMPLETE` only for remotely verified success);
- PostgreSQL server, `pg_dump`, and archive-format versions;
- nonsecret database/environment identifier;
- application release and migration/schema version identifiers;
- plaintext dump size (metadata) and encrypted artifact size;
- strong checksum of the encrypted artifact and checksum algorithm;
- backup job/tool version, encryption recipient fingerprint (not private key), duration, and remote object version/ETag where meaningful;
- no PII, SQL, filenames derived from PII, connection strings, credentials, secrets, tokens, or raw stderr.

Checksum is computed after encryption and verified after download. `pg_restore --list` or an equivalent archive inspection is performed on the decrypted artifact during validation, not treated as proof of a successful logical restore.

## 10. Observability contract for PRE-PROD-4

Events/metrics:

- last successful snapshot timestamp and last remotely verified completion time;
- current/last run state, duration by stage, dump/encrypted size and growth;
- lock contention or skipped/delayed run;
- dump, encryption, upload, remote verification, and credential failures;
- staging free space and cleanup failure;
- checksum mismatch/corrupt artifact;
- age/result/duration of last restore drill;
- effective recoverable RPO when falling back to an older artifact.

Alert logic must be based on measured cadence and p95/p99 job duration:

- warn before projected completion would cross the approved RPO, or immediately on a failed/skipped scheduled run;
- critical when no valid recovery point can meet the approved RPO, the offsite copy is unconfirmed, key/credential recovery is unavailable, or the restore drill is overdue/failed;
- an exactly hourly schedule cannot wait until one hour after the last success to warn. This is another reason a formal one-hour RPO requires sub-hourly margin or PITR.

PRE-PROD-4 will choose delivery channels, dashboards, retention, and tested alert thresholds.

### Session and limiter maintenance design

These maintenance jobs are separate from backup and never run with the Fastify runtime role:

- session cleanup: an owner/maintenance-only operation removes sessions already expired or revoked according to the database authority; proposed daily cadence after backup health is known, with deleted count, duration, failure and oldest eligible row metrics;
- order/login limiter cleanup: an owner/maintenance-only operation removes only buckets whose fixed window has safely expired, using the configured maximum window plus a measured grace; proposed daily cadence, never resetting active counters;
- each job is mutually exclusive with itself, bounded/batched if table growth requires it, and failure does not trigger broad deletion or application fallback;
- PRE-PROD-7 must implement and test the scheduler, privilege boundary, active-window negative control, retry/failure alert, and disk impact. The login limiter currently has no cleanup primitive, so its future owner-only primitive requires explicit implementation authorization rather than ad-hoc SQL in a timer.

The exact retention grace/cadence is confirmed from production volume before activation. Cleanup does not replace business/legal retention decisions and does not delete orders, audit, identities, or idempotency state.

## 11. Restore classes and safety

| Class | First response | Restore boundary |
|---|---|---|
| Validation drill | Isolated fresh target | Never production |
| Accidental logical loss | Stop affected writes; determine narrow corrective/replay option first | Full restore only after loss/reconciliation analysis |
| Bad migration | Stop rollout; use PRE-PROD-5 rollback and migration-specific plan | Do not overwrite active DB impulsively |
| PostgreSQL corruption | Preserve evidence; stop unsafe writes; assess service/storage | Restore to a new target |
| Total host loss | Invoke new-host recovery | Offsite artifact plus independent config/secrets |
| Operator mistake | Freeze further mutation; record exact action | Prefer targeted correction; full restore is not default |

Prohibited: restoring over the active production database without a reviewed plan, impulsive `DROP`, `initdb` as troubleshooting, overwriting the only backup, using the API runtime credential for restore, disabling constraints/triggers outside a reviewed restore procedure, or exposing a restored PII environment publicly.

Restoring an archive executes database definitions from the source. Only trusted artifacts from the controlled production pipeline may be restored; inspect archive contents and use a fresh target wherever possible.

## 12. Validation restore and drill policy

Candidate cadence: monthly, plus an additional drill after migration/schema changes, PostgreSQL major/minor tooling changes that affect backup/restore, backup/encryption/provider changes, a backup incident, any failed drill, or before a high-risk cutover. Formal frequency remains subject to operational approval.

Controlled drill sequence:

```text
select completed offsite artifact and manifest
  -> authorize restore credential and decryption key use
  -> download over TLS to controlled restricted staging
  -> verify encrypted checksum
  -> decrypt without persisting key in logs/shell history
  -> inspect archive
  -> provision fresh compatible PostgreSQL target
  -> create roles/extensions/prerequisites from reviewed sources
  -> pg_restore with restore identity
  -> ANALYZE
  -> run restore verifier and privilege-negative checks
  -> point isolated API at restored DB
  -> /health and /ready
  -> catalog, admin login/catalog/orders, protected artificial order smoke
  -> revoke restored sessions and verify security-state policy
  -> record evidence
  -> securely destroy drill target and decrypted staging
```

Production backups contain PII. They may be drilled only in an authorized, isolated environment with equivalent access/logging controls and a destruction record—never ordinary DEV or a casual laptop. Unprivileged/non-PII rehearsal uses artificial local fixtures instead of production data.

Mandatory verifier scope: expected schemas/tables/extensions/functions, constraints/indexes, catalog/inventory/orders/order items/audit/idempotency/auth/session/limiter objects, role ownership and runtime negative privileges, public/admin entry points, row-count/invariant checks that do not leak PII, API readiness, public catalog, authenticated admin reads, and protected order behavior. The existing restore verifier is the base; production extensions occur in the later implementation phase.

## 13. Host-loss recovery dependencies

Full host recovery:

```text
authorize incident recovery
  -> provision and harden new host
  -> install compatible PostgreSQL major/tooling
  -> recreate Unix users and DB roles/extensions
  -> recover storage download credential and private decryption identity
  -> select newest valid artifact within incident cutoff
  -> download, checksum, decrypt, restore to fresh DB
  -> verifier, ANALYZE, session revocation
  -> recover independent application secrets/config
  -> install approved API release
  -> Caddy/TLS and monitoring
  -> local/technical/application smoke
  -> authorized DNS/IP change if required
```

The DB dump does not restore DNS, firewall, Caddy configuration/state, API release, Unix users, monitoring, object-storage credentials, runtime/owner DB passwords, Turnstile secret, either HMAC secret, deployment credentials, or the private decryption key. Those require independent versioned configuration and secret-recovery inventories. This phase does not select or create a secret store.

## 14. Corruption and fallback

If the newest artifact fails checksum, decrypt, archive inspection, or restore:

1. quarantine it without deleting it or exposing content;
2. open an incident and preserve safe job/provider evidence;
3. select the preceding known-good artifact and repeat validation;
4. report the effective RPO/data-loss window from that older snapshot;
5. do not delete the predecessor until a successor has completed backup validation and the retention policy permits expiry;
6. investigate source, staging, encryption, transfer, storage, key, and tooling compatibility before resuming normal status.

PostgreSQL major version is recorded in every manifest. Prefer the same supported major version used by the source for disaster recovery. Logical dumps are generally restorable into newer PostgreSQL versions, but never assume downgrade compatibility; every major upgrade needs its own dump/restore rehearsal and application validation. Reference: [PostgreSQL restore compatibility](https://www.postgresql.org/docs/17/app-pgdump.html).

## 15. Ownership and evidence

Functional roles:

- backup job owner: maintains scheduled mechanism and handles routine failures, without restore/decrypt authority;
- restore operator: executes approved restore/drill using time-bounded download access;
- secret custodian: controls decryption-key and independent secret recovery;
- incident decision owner: authorizes production recovery point, write freeze, data-loss acceptance/reconciliation, DNS, and return to service;
- privacy/security reviewer: approves production-PII drill environment and destruction evidence.

Automated: snapshot, encryption, checksum, upload, remote verification, lifecycle classification, and monitoring events. Manual/controlled: restore selection, download/decrypt authorization, production restore, reconciliation, return to service, and early deletion. A validation drill may become semi-automated but never an unattended automatic restore.

Minimum evidence without PII: backup ID, encrypted checksum, snapshot/completion UTC time, PostgreSQL and tool versions, release/migration version, duration/size, remote version identifier, drill UTC date, PASS/FAIL, operator/run ID, verifier version, and effective RPO/RTO measurements. Do not retain screenshots, query output, logs, filenames, or manifests containing PII/secrets.

## 16. Registry gates and implementation boundary

- `PPM-013` session cleanup: policy designed, but owner job/metrics/failure test remains PP-7.
- `PPM-014` order/login limiter cleanup: retention/cleanup boundary designed, but job and window-expiry operation remain PP-7.
- `PPM-015` backup automation: architecture/lock/success contract designed; timer, alerts, and runs remain PP-7.
- `PPM-016` backup encryption: client-side encryption and key recovery design complete; real keys/provider restore proof remain operational gates.
- `PPM-017` offsite backup: requirements and credential split complete; provider, bucket, upload, and host-loss retrieval remain provisioning/PP-7.
- `PPM-018` restore drill: procedure/evidence complete; production-like drill remains PP-10 after prerequisites.

No item requiring real infrastructure is `DONE`. No backup script, timer, key, credential, provider, bucket, or Cloud resource is created here.
