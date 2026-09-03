-- LOCAL-3 only: pure PostgreSQL admin identity and opaque server-side sessions.
set role catalog_owner;

create table private.local_admin_identities (
  id uuid primary key default extensions.gen_random_uuid(),
  email text not null,
  password_hash text not null,
  role text not null default 'admin' check (role = 'admin'),
  is_active boolean not null default true,
  password_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  constraint local_admin_email_canonical check (email = lower(btrim(email)) and email <> '' and length(email) <= 320),
  constraint local_admin_password_argon2id check (password_hash like '$argon2id$%')
);
create unique index local_admin_email_unique on private.local_admin_identities (email);

create table private.local_admin_sessions (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  csrf_hash bytea not null check (octet_length(csrf_hash) = 32),
  admin_id uuid not null references private.local_admin_identities(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  idle_expires_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  constraint local_admin_session_expiry check (created_at < idle_expires_at and idle_expires_at <= expires_at)
);
create index local_admin_sessions_admin_idx on private.local_admin_sessions (admin_id);
create index local_admin_sessions_expiry_idx on private.local_admin_sessions (expires_at) where revoked_at is null;

create or replace function api.local_admin_login_lookup(p_canonical_email text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', identity.id,
    'email', identity.email,
    'passwordHash', identity.password_hash,
    'isActive', identity.is_active
  )
  from private.local_admin_identities identity
  where identity.email = lower(btrim(p_canonical_email));
$$;

create or replace function api.local_admin_session_create(
  p_admin_id uuid, p_token_hash bytea, p_csrf_hash bytea,
  p_idle_expires_at timestamptz, p_expires_at timestamptz
) returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from private.local_admin_identities identity
    where identity.id = p_admin_id and identity.is_active
  ) then return false; end if;
  update private.local_admin_sessions set revoked_at = now()
  where local_admin_sessions.admin_id = p_admin_id and revoked_at is null;
  insert into private.local_admin_sessions(token_hash, csrf_hash, admin_id, idle_expires_at, expires_at)
  values(p_token_hash, p_csrf_hash, p_admin_id, p_idle_expires_at, p_expires_at);
  return true;
end;
$$;

create or replace function api.local_admin_session_resolve(p_token_hash bytea, p_idle_seconds integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare result jsonb;
begin
  update private.local_admin_sessions session
  set last_seen_at = now(),
      idle_expires_at = least(session.expires_at, now() + make_interval(secs => p_idle_seconds))
  from private.local_admin_identities identity
  where session.token_hash = p_token_hash
    and identity.id = session.admin_id
    and identity.is_active
    and session.revoked_at is null
    and session.expires_at > now()
    and session.idle_expires_at > now()
  returning jsonb_build_object(
    'id', identity.id, 'email', identity.email, 'role', identity.role,
    'isActive', identity.is_active, 'csrfHash', encode(session.csrf_hash, 'hex'),
    'expiresAt', extract(epoch from session.expires_at)::bigint
  ) into result;
  return result;
end;
$$;

create or replace function api.local_admin_session_revoke(p_token_hash bytea)
returns void language sql security definer set search_path = ''
as $$ update private.local_admin_sessions set revoked_at = coalesce(revoked_at, now()) where local_admin_sessions.token_hash = p_token_hash $$;

create or replace function api.local_admin_expired_sessions_cleanup()
returns bigint language sql security definer set search_path = ''
as $$
  with deleted as (
    delete from private.local_admin_sessions where expires_at <= now() or idle_expires_at <= now() or revoked_at is not null returning 1
  ) select count(*) from deleted;
$$;

revoke all on private.local_admin_identities, private.local_admin_sessions from public, catalog_runtime_api, catalog_test;
revoke execute on function api.local_admin_login_lookup(text) from public, catalog_test;
revoke execute on function api.local_admin_session_create(uuid,bytea,bytea,timestamptz,timestamptz) from public, catalog_test;
revoke execute on function api.local_admin_session_resolve(bytea,integer) from public, catalog_test;
revoke execute on function api.local_admin_session_revoke(bytea) from public, catalog_test;
revoke execute on function api.local_admin_expired_sessions_cleanup() from public, catalog_runtime_api, catalog_test;
grant execute on function api.local_admin_login_lookup(text) to catalog_runtime_api;
grant execute on function api.local_admin_session_create(uuid,bytea,bytea,timestamptz,timestamptz) to catalog_runtime_api;
grant execute on function api.local_admin_session_resolve(bytea,integer) to catalog_runtime_api;
grant execute on function api.local_admin_session_revoke(bytea) to catalog_runtime_api;
reset role;
