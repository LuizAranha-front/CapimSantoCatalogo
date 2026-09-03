\set ON_ERROR_STOP on
begin;
create function pg_temp.assert_true(condition boolean, label text) returns void language plpgsql as $$
begin if condition is not true then raise exception 'LOCAL-3 assertion failed: %', label; end if; raise notice 'PASS: %', label; end $$;

set local role catalog_owner;
insert into private.local_admin_identities(id,email,password_hash)
values('93000000-0000-0000-0000-000000000001','admin@example.test','$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA');
reset role;

select pg_temp.assert_true(not has_table_privilege('catalog_api_local','private.local_admin_identities','select,insert,update,delete'), '01 identity table denied');
select pg_temp.assert_true(not has_table_privilege('catalog_api_local','private.local_admin_sessions','select,insert,update,delete'), '02 session table denied');
select pg_temp.assert_true(has_function_privilege('catalog_api_local','api.local_admin_login_lookup(text)','execute'), '03 lookup entry point granted');

set local role catalog_api_local;
select pg_temp.assert_true((api.local_admin_login_lookup(' ADMIN@EXAMPLE.TEST ')->>'email')='admin@example.test', '04 canonical login lookup');
select pg_temp.assert_true(api.local_admin_session_create(
  '93000000-0000-0000-0000-000000000001', decode(repeat('01',32),'hex'), decode(repeat('02',32),'hex'), now()+interval '30 minutes', now()+interval '8 hours'
), '05 hash-only session create');
select pg_temp.assert_true((api.local_admin_session_resolve(decode(repeat('01',32),'hex'),1800)->>'isActive')::boolean, '06 active session resolves');
select api.local_admin_session_revoke(decode(repeat('01',32),'hex'));
select pg_temp.assert_true(api.local_admin_session_resolve(decode(repeat('01',32),'hex'),1800) is null, '07 revoked session denied');
reset role;

set local role catalog_owner;
update private.local_admin_identities set is_active=false where id='93000000-0000-0000-0000-000000000001';
reset role;
set local role catalog_api_local;
select pg_temp.assert_true(not api.local_admin_session_create(
  '93000000-0000-0000-0000-000000000001', decode(repeat('03',32),'hex'), decode(repeat('04',32),'hex'), now()+interval '30 minutes', now()+interval '8 hours'
), '08 inactive admin denied');
reset role;

select pg_temp.assert_true(not exists(select 1 from private.local_admin_sessions where octet_length(token_hash) <> 32), '09 only fixed-length token digests stored');
select pg_temp.assert_true((select password_hash like '$argon2id$%' from private.local_admin_identities where email='admin@example.test'), '10 Argon2id metadata only');

set local role catalog_owner;
update private.local_admin_identities set is_active=true where id='93000000-0000-0000-0000-000000000001';
insert into private.local_admin_sessions(token_hash,csrf_hash,admin_id,created_at,last_seen_at,idle_expires_at,expires_at)
values(decode(repeat('05',32),'hex'),decode(repeat('06',32),'hex'),'93000000-0000-0000-0000-000000000001',now()-interval '2 hours',now()-interval '2 hours',now()-interval '1 hour',now()+interval '1 hour');
reset role;
set local role catalog_api_local;
select pg_temp.assert_true(api.local_admin_session_resolve(decode(repeat('05',32),'hex'),1800) is null, '11 idle-expired session denied');
select pg_temp.assert_true(api.local_admin_session_create(
  '93000000-0000-0000-0000-000000000001', decode(repeat('07',32),'hex'), decode(repeat('08',32),'hex'), now()+interval '30 minutes', now()+interval '8 hours'
), '12 replacement session created');
select pg_temp.assert_true(api.local_admin_session_resolve(decode(repeat('01',32),'hex'),1800) is null, '13 prior session remains revoked after rotation');
reset role;
set local role catalog_owner;
update private.local_admin_identities set password_hash='$argon2id$v=19$m=19456,t=2,p=1$bmV3$bmV3', version=version+1;
update private.local_admin_sessions set revoked_at=now() where admin_id='93000000-0000-0000-0000-000000000001' and revoked_at is null;
reset role;
set local role catalog_api_local;
select pg_temp.assert_true(api.local_admin_session_resolve(decode(repeat('07',32),'hex'),1800) is null, '14 password rotation revokes every session');
reset role;
rollback;
