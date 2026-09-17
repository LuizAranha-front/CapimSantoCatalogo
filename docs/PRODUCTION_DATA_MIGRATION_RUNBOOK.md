# PRE-PROD-5 — Production data migration runbook

Status: **DESIGN COMPLETE / REHEARSAL AND PROD DATA GATES TODO**. This runbook defines future PostgreSQL schema migration and Supabase→owned-PostgreSQL data migration. It executes nothing and authorizes no access to production data.

## 1. Authorities and identities

Schema/data migration runs once, in order, through a temporary migration/owner identity. Fastify runtime, browser and ordinary build/deploy jobs never receive owner credentials and never run migrations at startup. Runtime retains only narrow `EXECUTE` privileges.

An owner-controlled ledger table in the owned schema is an **implementation requirement** before production migration. It records immutable migration ID, checksum, UTC application time and release/tool version. A release manifest declares its expected schema range. The runner fails on a checksum change, missing predecessor, duplicate/unknown state, or unexpected current version. File presence alone is not evidence.

Historical migrations remain immutable. Corrections are new migrations. The present local ordered `psql` runner proves bootstrap behavior only and is not itself approved for PROD.

## 2. Pre-migration gate

The operator must record PASS for every item before acquiring owner access:

- exact release/migration set reviewed and checksummed;
- expected current schema version matches the ledger;
- PostgreSQL, disk/inodes, WAL and connection headroom healthy;
- latest backup completed, encrypted, remotely confirmed and within the approved RPO; a stale/unconfirmed backup is an abort;
- restore/decrypt evidence is current for the backup chain and key custody is available;
- fresh bootstrap and representative restore-clone rehearsal passed;
- measured duration, locks, data changes, compatibility, maintenance need and failure semantics accepted;
- forward-fix/compatibility/restore strategy and abort criteria named;
- application compatibility and observation/monitoring available;
- functional owner and independent verifier authorized; maintenance/write-freeze state known.

Never bypass the gate because the database is small.

## 3. Migration classification and execution

Every material migration has a manifest entry:

| Field | Required decision |
|---|---|
| transaction class | transaction-safe or explicitly non-transactional |
| compatibility | expand/backfill/contract stage and supported API releases |
| lock risk | expected lock modes, timeout and blocked operations |
| data effect | estimated rows/bytes/WAL/disk and invariant checks |
| failure semantics | before commit, partial/non-transactional, after commit |
| response | safe retry, forward fix, compatibility path, or restore decision |

Transaction-safe migrations run in one explicit transaction with bounded lock/statement timeouts selected from rehearsal. Do not blindly wrap non-transactional commands. For example, PostgreSQL documents that `CREATE INDEX CONCURRENTLY` cannot run inside a transaction block and may leave an invalid index after failure; it also costs extra scans/waits ([PostgreSQL documentation](https://www.postgresql.org/docs/current/sql-createindex.html)). Non-transactional steps require checkpoints, post-step validation and an explicit safe retry/cleanup plan.

Assess `ACCESS EXCLUSIVE`, long `ALTER TABLE`, large updates/backfills, index creation, FK/constraint validation, WAL/disk growth and long transactions. Prefer expand→compatible deploy→bounded backfill→validate→later contract. Use a maintenance window when rehearsal shows unacceptable blocking; do not promise zero downtime.

Execution sequence: verify gate → acquire exclusive migration coordination lock → re-read ledger/version → run exactly the approved ordered set → record each committed migration atomically where possible → validate schema/invariants/invalid indexes → revoke/close owner access → continue deployment only on PASS.

## 4. Bad schema migration decision table

| State | Immediate action | Recovery authority |
|---|---|---|
| transaction failed before commit | stop; confirm rollback and ledger unchanged | correct as new reviewed migration, then rehearse |
| non-transactional/partial | stop writes if invariants may be unsafe; inventory actual catalog/data state | reviewed cleanup or forward fix; never blind rerun |
| migration committed, new app fails | keep writes controlled; assess old API compatibility | compatible API rollback or forward fix |
| corruption suspected | freeze affected writes; preserve evidence; take incident snapshot; restore to isolated clone | compare/reconcile, then formal forward repair or full restore decision |

Do not issue impulsive `DROP`, disable constraints indiscriminately, fabricate DOWN migrations, or overwrite the active database. Code rollback does not undo data/schema. Forward fix or compatibility is preferred; full restore is last resort under the backup/recovery runbook and loses writes after the chosen recovery point unless reconciled.

## 5. Supabase source scope and classification

Only explicitly mapped domains move into the reviewed owned schema; the full Supabase structure is never restored.

| Class/domain | Migration rule |
|---|---|
| public catalog: categories/products | preserve required canonical IDs, slugs, lifecycle/order fields and commercial values |
| commercial state: inventory | preserve product relation, quantity/availability and independent version/invariants |
| order PII/state: orders/items | authorized encrypted path only; preserve IDs, relations, status/version, fulfillment and immutable cent snapshots |
| commercial audit | migrate only fields required for accountability/continuity, with explicit mapping |
| idempotency | preserve keys/linkage/state required to prevent duplicate accepted orders; never log raw keys |
| admin identity | map approved identity/role only; bootstrap a new owned credential offline |
| security/ephemeral | do not migrate Supabase sessions, Auth password hashes, CSRF/session tokens or transient Turnstile tokens; limiter migration only if specifically required and mapped |

Admin bootstrap uses a new password/Argon2id credential on the target through the offline owner command. Evidence records identity mapping, role, activation, secure handoff, first login, rotation/revocation tests—never password/hash/session data. Supabase Auth hashes are not reused.

## 6. Transform contract, IDs, and commercial invariants

Future transformation tooling must be versioned with the release, deterministic, testable and rerunnable only where its idempotency is proven. It reads a named source snapshot/boundary, writes through staging or controlled owner operations, rejects unmapped values and produces only aggregate/opaque logs. Scripts are not created in this phase.

Preserve IDs where referenced by orders/items, inventory, audit, idempotency or stable URLs. Preserve slugs where they are public recovery references. Any remap needs a durable private mapping and referential check. After import, each sequence/identity advances beyond the maximum preserved value and is tested by an artificial insert; never assume sequences follow explicit IDs automatically.

Money remains integer cents. Historical order item/unit/total snapshots are copied, not repriced from the current catalog. Reconcile item arithmetic and order totals without changing accepted history. Server-side pricing authority, inventory non-negativity/availability, product and inventory independent versions, lifecycle versions, audit actor semantics and idempotency uniqueness remain intact.

## 7. PII handling

Real PII may exist only on explicitly authorized source, transfer path, staging and target hosts. It is prohibited on developer laptops, DEV, fixtures, the future Store repository, uncontrolled temporary files, command lines, logs and reports.

Exports/staging require least-privilege identities, encrypted transport and encrypted storage, restrictive ownership/modes, bounded lifetime, capacity check and recorded secure cleanup after acceptance. No raw rows, names, phones, addresses, notes, order/session/idempotency IDs or reversible low-entropy PII hashes appear in evidence. If a temporary artifact or log leaks PII, stop, restrict access and handle it as a privacy/security incident before continuing.

## 8. Rehearsal design (PRE-PROD-9)

With separate authorization and no PII in an unauthorized environment:

`named source snapshot/export → encrypted restricted transfer → fresh reviewed target schema → versioned transform/import → sequence adjustment → reconciliation → API/admin smoke → measure → destroy target/staging → cleanup evidence`

Rehearsal covers both a clean bootstrap and a representative authorized restore clone when material migrations affect existing data. Record duration per phase, locks/waits, CPU/I/O/disk/WAL, rejected rows, transformation behavior, app compatibility, cleanup and proposed window. A rehearsal using synthesized data may prove mechanics but cannot close production-data reconciliation.

## 9. Reconciliation contract

Both initial and final migrations must compare the same explicit source boundary and target import run:

- counts by categories/products lifecycle and active/inactive state;
- inventory count, per-state aggregates, nonnegative invariants and product linkage;
- orders grouped by status/version/fulfillment and UTC/civil-date boundaries where applicable;
- item counts, orphan checks, sum of item snapshots, sum of order totals and arithmetic mismatch count;
- meaningful audit counts/action groups and actor/reference linkage;
- idempotency count/linkage/uniqueness without exposing keys;
- min/max canonical IDs, FK/orphan checks and sequence/identity next-value safety;
- admin identity mapping count/role/active state without credentials.

Safe deterministic digests may compare canonical non-secret representations for public/commercial data. For PII-bearing rows, prefer counts, grouped totals and internal keyed/high-entropy opaque digests generated and compared only inside the authorized boundary, then discard them. Never hash a phone/email/name alone: low-entropy hashes can be reversed. Any mismatch is an abort until explained and approved; do not “round” totals or drop duplicates to force equality.

## 10. Initial copy, delta, and write freeze

An initial bulk copy while legacy remains active is allowed only for domains whose final changes can be identified reliably. Current contracts do not yet prove universal CDC or reliable `updated_at` coverage across every domain. Monotonic IDs alone do not detect updates/deletes. Therefore the safe baseline is:

- use an initial copy to measure/shorten work where mapping permits;
- at cutover, enforce a technical legacy write freeze and take a named final backup/boundary;
- unless a domain-specific timestamp/audit boundary is proven in PRE-PROD-9, perform a full final migration for that domain rather than inventing a delta;
- if a reliable delta is proven, record its predicate/boundary and reconcile the complete final dataset, not only delta counts.

The current application has no approved global maintenance/read-only control. An explicit maintenance/write-freeze mechanism that blocks public orders and admin mutations while providing clear customer/operator behavior is an **implementation requirement before PRE-PROD-11**. Asking operators not to write is insufficient.

## 11. Data-migration failure modes

Duplicate IDs/idempotency, FK violation, sequence collision, total mismatch, inventory mismatch, unmapped PII, timeout, disk/WAL pressure or operator interruption all stop the affected phase. Preserve the source and evidence; keep target traffic disabled; determine whether the import transaction rolled back or staging is partial; correct mapping/tooling as a new reviewed version; rerun on a fresh/reinitialized authorized target when safer; reconcile from the beginning. Never disable constraints wholesale or delete source evidence to make the run pass.

`PPM-024` is **DESIGN COMPLETE / REHEARSAL GATE TODO**. `PPM-026` and `PPM-027` remain TODO for PRE-PROD-9/11 and PRE-PROD-7/9 respectively.

