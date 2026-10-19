# PRE-PROD-1 technical privacy review

## BETA-ANALYTICS-1 addition

### BETA-ANALYTICS-3 aggregate-only admin read

Authenticated `GET /api/admin/analytics` adds three fixed aggregate windows. Output contains counts/rates, business timezone, query time and window bounds only: no per-row timestamps, visitor/visit/attempt hashes, PII, cart/product contents or commercial order association. Private tables retain CRUD denial. The runtime may execute the actor-checked aggregate SQL function; it cannot execute the private helper that accepts a clock. The HTTP actor comes from the existing opaque admin session, never from a supplied query/body ID. Responses use no-store and existing admin headers. Logs contain only normal route/status/error metadata, not aggregate payload or identifiers. The frontend holds only the current in-memory snapshot and clears it on refresh failure; no analytics result persistence is introduced.

Approximate unique browsers remain distinct random visitor hashes, not people or fingerprinted devices. Small aggregate counts can still reveal activity to an authorized administrator; this is not a legal anonymization claim. Retention, legal/consent/DNT and abuse/pollution decisions remain open before public Beta. No new Supabase surface or credentials were introduced.

### BETA-ANALYTICS-2 checkout addition

Checkout adds a crypto-random attempt UUID and local rotation time only in sessionStorage (`capimSantoCheckoutAnalytics`). PostgreSQL stores attempt/visitor/visit HMAC digests and server timestamps; no order linkage, PII, cart, product IDs or money. Completion has no public endpoint and is attempted only after server-confirmed new order success. Commercial replays are analytics no-ops to avoid double conversion with changed metadata without storing an order link; failed first completion can undercount.

Order metadata stays outside canonical commercial material. Analytics failure cannot roll back or falsely fail an order. Logs expose fixed checkout event names only. Supabase driver remains unchanged/disabled for analytics. Retention and external/legal review decisions below also cover checkout attempts. See [design](BETA_ANALYTICS_DESIGN.md) for derived 24h abandonment, late reclassification and terminal conversion denominators.

HTTP-only visit analytics adds random browser UUIDs in `capimSantoAnalyticsVisitor` and `capimSantoAnalyticsSession`; PostgreSQL stores only domain-separated HMAC-SHA256 digests and server timestamps in private analytics state. These are operational pseudonymous/anonymous identifiers, not a legal assertion of anonymization or identification of a physical device. Storage clearing, profiles and private browsing affect approximate uniqueness.

No intentional PII, fingerprint, IP tracking, User-Agent/referrer/URL/device metadata, advertising, third-party SDK or customer/admin identity association. The browser omits credentials/referrer; route logs contain only fixed analytics events. Runtime has EXECUTE-only access. Supabase mode disables analytics; failure never blocks commerce. See [design](BETA_ANALYTICS_DESIGN.md) for session, pollution and logging boundaries.

Consent, DNT, notice and legal basis: **LEGAL/EXTERNAL REVIEW — DECISION REQUIRED**; no automatic conclusion about required or unnecessary consent. **ANALYTICS RAW RETENTION — DECISION REQUIRED BEFORE PUBLIC BETA**; 90 days is a technical candidate for review, not an approved policy. Default dumps include analytics; records are not commercial authority and must not become a prerequisite for commercial recovery. HMAC rotation affects continuity and requires an operational decision. Beta remains blocked.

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
