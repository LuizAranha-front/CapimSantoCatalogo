# PRE-PROD-2 — Production host runbooks

Status: **future execution guide only**. Commands and service names must be verified on the provisioned host in PRE-PROD-7. This document authorizes no Cloud or host mutation.

Common safety rules for every incident:

1. Record UTC time, symptom, affected hostname/release, and operator.
2. Prefer read-only checks first. Never paste env files, credentials, request bodies, or PII into tickets/chat.
3. Do not restart PostgreSQL merely because the API is unhealthy; establish which layer failed.
4. Preserve evidence within the approved retention boundary. Do not copy the database to DEV.
5. After recovery, verify `/health`, `/ready`, public catalog, artificial/admin smoke where authorized, disk, certificate, and backup freshness.
6. If recovery requires restore, DNS, secret rotation, firewall widening, or Cloud mutation, stop at that boundary and obtain the phase/incident authorization.

## 1. SSH hardening after bootstrap

Detection/gate: new host accepts initial provider-approved access.

Safe sequence:

1. Patch OpenSSH and base security packages through the approved package source.
2. Create a named administrative operator and grant only audited sudo membership.
3. Install approved public keys in that operator’s `authorized_keys`; verify ownership/modes.
4. Open a second independent SSH session using the named operator and prove sudo.
5. Confirm provider console/recovery access and a separately retained recovery key.
6. Restrict TCP 22 in both Cloud and host firewalls to approved operator CIDRs when feasible.
7. Disable password authentication and direct root SSH; validate SSH configuration before reload.
8. Reload, do not blindly stop, SSH. Prove a new session before closing bootstrap sessions.

Recovery/escalation: if the second session fails, retain the working bootstrap session and revert the last configuration change. If all remote access is lost, use the approved provider console; do not recreate the host until backup/restore authority is confirmed.

## 2. Planned or unexpected reboot

Before a planned reboot:

- confirm the change/reboot window, current release, disk/inodes, database status, and backup freshness;
- ensure no migration, backup, restore, or order reconciliation is active;
- validate Caddy and record systemd failure states;
- notify affected operators, then reboot through the approved host mechanism.

After any reboot:

1. Confirm host time/NTP, disk mounts, filesystem health, and resource pressure.
2. Check PostgreSQL supervision and local readiness.
3. Check Fastify supervision; `/health` then `/ready` locally through Caddy.
4. Check Caddy status, public certificate, HTTP→HTTPS, and API hostname.
5. Perform public catalog smoke and an authorized artificial admin smoke.
6. Check recent sanitized logs and backup freshness.

Unexpected reboot escalation: repeated reboot, filesystem error, missing DB data directory, or failed recovery enters host-loss/restore handling; do not initialize a new empty production database over the expected data path.

## 3. Fastify down or restart loop

Detection: Caddy returns 502/503, `/health` fails, or systemd reports failed/restarting.

Safe checks:

- systemd unit state and restart count;
- journal fields/codes without dumping environment values;
- current symlink and release readability;
- loopback listener on 3100;
- Node version compatibility and free memory/disk;
- PostgreSQL readiness separately.

Recovery: if configuration and release are valid, start/restart only the API unit and observe one bounded recovery cycle. If failure began at release switch, use PRE-PROD-5 rollback rather than editing the release in place. A DB outage may leave `/health` up and `/ready` down; restore DB service instead of looping API restarts.

Verify: local and proxied `/health`/`/ready`, public catalog, authorized admin login, and no restart growth.

Escalate: repeated crashes, migration mismatch, corrupt artifact, secret loss, or any need to expose port 3100.

## 4. PostgreSQL down

Detection: `/ready` 503, DB-backed routes return sanitized unavailable errors, or PostgreSQL service/readiness fails.

Safe checks:

- service state and PostgreSQL logs;
- loopback 5432 listener;
- disk/inodes and data-directory mount/ownership;
- memory/OOM evidence;
- connection exhaustion and long-running maintenance;
- whether a backup/restore or package upgrade is active.

Recovery: correct the identified host/service issue and start PostgreSQL through systemd. Do not run `initdb`, delete lock files, reset WAL, promote anything, or restore over the data directory without the recovery runbook and authorization. Fastify should reconnect without restart once DB returns.

Verify: PostgreSQL readiness, API `/ready`, catalog, artificial order/admin read smoke, connection count, and error recovery.

Escalate to PRE-PROD-3 restore boundary for corruption, missing data directory, unrecoverable startup, or host loss.

## 5. Caddy down, TLS, or certificate issue

Detection: public connection/HTTPS failure while Fastify loopback health remains available.

Safe checks:

- Caddy service and sanitized logs;
- config validation before any reload;
- 80/443 listeners and both firewall layers;
- DNS resolution/CAA, host clock, certificate validity, ACME reachability, and API hostname;
- upstream `127.0.0.1:3100` health.

Recovery: fix only the proven config/DNS/network cause. Validate and reload Caddy; preserve the last known-good config. Do not disable TLS validation, expose Fastify directly, or weaken firewall rules as a workaround.

Verify: HTTP redirects to HTTPS, expected hostname/certificate chain, header scan, `/health`, `/ready`, and API smoke.

Escalate: certificate renewal failure needing DNS/provider mutation, unknown key compromise, or repeated proxy failure.

## 6. Disk pressure

Detection: remaining space falls below the recovery-based warning/critical conditions in the infrastructure design, inode exhaustion, PostgreSQL write failures, or abnormal I/O latency.

Safe checks: filesystem usage/inodes, PostgreSQL size/growth, journal/Caddy/PostgreSQL log usage, backup staging, release count, deleted-open files, and I/O pressure. Do not print database contents.

Recovery priority:

1. stop or pause the producer that is safe to pause (for example, a backup staging operation);
2. use configured log rotation/vacuum mechanisms, not ad-hoc deletion of active logs;
3. remove only verified obsolete release artifacts or completed temporary staging according to retention;
4. resize storage only with explicit infrastructure authorization and a rollback/recovery plan.

Never delete PostgreSQL data/WAL, the active release, current backup, or audit/order data to recover space.

Verify: database writes/readiness, stable disk trend, services, and backup state. Escalate if critical headroom cannot be restored safely.

## 7. Host inaccessible or host loss

Detection: provider and network checks show the Droplet unavailable, or the host/data disk is unrecoverable.

Safe first checks: provider status, instance power/console, network/firewall attachment, recent authorized changes, and offsite-backup freshness. Avoid repeated power cycling if filesystem/storage failure is suspected.

Recovery boundary:

```text
authorize replacement
  -> provision/harden new host
  -> install matching PostgreSQL major version
  -> restore encrypted offsite backup
  -> verify schema/data invariants
  -> install approved API release and secrets
  -> configure/validate Caddy
  -> smoke
  -> authorized DNS/IP change
```

PRE-PROD-3 must supply the exact restore procedure, credentials, integrity checks, and approved RPO/RTO. PRE-PROD-2 does not authorize executing this sequence.

## 8. Service verification checklist

- system clock/NTP synchronized, no unexpected reboot/OOM;
- PostgreSQL supervised, loopback-only, connection headroom acceptable;
- Fastify supervised, loopback-only, stable restart count;
- Caddy supervised, only intended public listeners;
- `/health` 200 and `/ready` 200 through the intended API hostname;
- public catalog returns the expected contract, including legitimate empty behavior;
- authorized artificial login/order/admin smoke succeeds without real PII;
- exact CORS origin and expected security headers present;
- certificate valid and renewal state healthy;
- disk/inodes/I/O healthy;
- latest backup status known (once PRE-PROD-3 exists);
- logs contain no password, email, phone, address, notes, tokens, cookies, CSRF, or secrets.
