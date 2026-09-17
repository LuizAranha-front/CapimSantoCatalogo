# PRE-PROD-1 technical privacy review

This review covers application-level data handling in the current Catalog architecture. It is a technical control record, not legal advice or the external/legal decision reserved for PPM-002.

## Data inventory and minimization

| Data | Purpose and boundary | Persistence | Technical control |
|---|---|---|---|
| Customer name, phone, delivery address, notes | Guest order fulfillment | Private PostgreSQL order tables and authorized admin order DTOs | Public creation and authenticated admin RPCs only; runtime has no direct table CRUD |
| Order line snapshots and totals | Fulfillment, history, price authority | Private order tables | Server-derived price/inventory; cent integers; idempotency |
| Admin email and password hash | Administrative authentication | Private identity table | Email only through narrow auth functions; Argon2id hash; generic credential failures |
| Session and CSRF tokens | Admin session and write protection | Only SHA-256 digests in PostgreSQL; opaque token in cookies | Auth cookie HttpOnly/SameSite=Strict; production Secure and `__Host-`; no local/session storage |
| Login abuse identifier | Global and per-identifier throttling | HMAC-SHA-256 digest in private limiter table | Dedicated server-only secret; no raw email; atomic function; runtime EXECUTE only |
| Order abuse identifier | Per-phone throttling | HMAC-SHA-256 digest in private limiter table | Dedicated server-only secret; canonical phone is not stored in limiter state |
| Turnstile token | Bot challenge verification | Not persisted | Sent server-to-server to Siteverify; excluded from logs and idempotency |
| Order lifecycle audit | Accountability for administrative state changes | Private audit table | Stores actor, action, order ID, status, total, fulfillment type, version, counts, and inventory effects; excludes customer name, phone, address, and notes |
| Database backups | Recovery of the private operational database | Future encrypted/off-host backup boundary | Necessarily contains the order PII above; encryption, access, retention, destruction, and restore authorization remain production gates |

The checkout remains guest and collects only fields already required by the current fulfillment contract. PRE-PROD-1 adds no customer account, payment, IP-based limiter, analytics identifier, or new commercial data.

## Exposure and logging review

- Browser code has no direct access to `private` tables. Public and administrative operations cross explicit repository/API contracts.
- Administrative order PII is returned only after server-side session authorization. Admin API responses use `Cache-Control: no-store`.
- Fastify request logging is disabled; completion logs contain request ID, method, route, status, and duration. Error logs contain stable code/kind, not request bodies, cookies, authorization values, database errors, email, phone, address, Turnstile token, HMAC secret, or digests.
- Logger redaction covers authorization and cookie headers as defense in depth. Authentication infrastructure errors are translated to a sanitized `AUTH_UNAVAILABLE` response.
- Secrets are server configuration only. Production configuration requires an exact HTTPS `APP_ORIGIN`; credentialed CORS does not allow wildcard origins. `AUTH_ABUSE_HMAC_SECRET` is required, length-checked, and rejected when reused with the order or Turnstile secret.

## Retention and deferred decisions

Business retention periods, data-subject procedures, legal bases, privacy notices, and any external compliance review remain PPM-002/external decisions and are not invented here. Automated cleanup for login limiter state is intentionally not introduced in PRE-PROD-1; it remains assigned to the later session/order/limiter operational-cleanup work. Production log aggregation, access retention, encrypted backup retention, and restore access are deployment/operations gates.

## Verification gates

- Unit tests cover HMAC-only limiter input, dedicated-secret configuration, sanitized database failure, exact origin behavior, secure production cookies, response headers, and no-store admin responses.
- PostgreSQL tests cover runtime EXECUTE-only access, denied table CRUD, digest-only schema, fixed windows, global/per-identifier limits, and expiry.
- Integration tests use distinct real Node process IDs to prove persistence across process replacement, then prove window expiry and concurrent atomic counting.
- Clean migration, dump/restore, the full application regression suite, dependency audits, and a later environment/browser header gate complete the evidence set.
