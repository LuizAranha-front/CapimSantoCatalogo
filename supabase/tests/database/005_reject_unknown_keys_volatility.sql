begin;
select plan(6);

select is(
  (
    select p.provolatile::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'reject_unknown_keys'
      and p.proargtypes = '3802 1009'::oidvector
  ),
  's'::text,
  'reject_unknown_keys is STABLE in pg_proc metadata'
);

select throws_ok(
  $$select private.reject_unknown_keys(null, array['name'])$$,
  '22023',
  'PAYLOAD_MUST_BE_OBJECT',
  'null payload is rejected'
);

select throws_ok(
  $$select private.reject_unknown_keys('[]'::jsonb, array['name'])$$,
  '22023',
  'PAYLOAD_MUST_BE_OBJECT',
  'non-object payload is rejected'
);

select throws_ok(
  $$select private.reject_unknown_keys('{"z":1,"a":2}'::jsonb, array['name'])$$,
  '22023',
  'UNKNOWN_FIELDS',
  'unknown keys remain rejected'
);

create temporary table unknown_key_details(detail text) on commit drop;

do $$
declare
  error_detail text;
begin
  begin
    perform private.reject_unknown_keys('{"z":1,"a":2}'::jsonb, array['name']);
  exception when sqlstate '22023' then
    get stacked diagnostics error_detail = pg_exception_detail;
    insert into unknown_key_details(detail) values (error_detail);
  end;

  begin
    perform private.reject_unknown_keys('{"a":2,"z":1}'::jsonb, array['name']);
  exception when sqlstate '22023' then
    get stacked diagnostics error_detail = pg_exception_detail;
    insert into unknown_key_details(detail) values (error_detail);
  end;
end;
$$;

select results_eq(
  $$select detail from unknown_key_details order by ctid$$,
  $$values ('a,z'::text), ('a,z'::text)$$,
  'unknown key details remain deterministic'
);

select lives_ok(
  $$select private.reject_unknown_keys('{"name":"valid"}'::jsonb, array['name'])$$,
  'allowlisted payload remains accepted'
);

select * from finish();
rollback;
