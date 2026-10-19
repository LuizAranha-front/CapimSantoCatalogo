\set ON_ERROR_STOP on
begin;
do $$ begin
  if (select count(*) from private.analytics_checkout_attempts)<>2
    or (select count(*) from private.analytics_checkout_attempts where completed_at is not null)<>1 then
    raise exception 'Restore fixture counts';
  end if;
  if exists(select from private.analytics_checkout_attempts where started_at<>created_at or completed_at<started_at) then raise exception 'Restore timestamps'; end if;
  if not has_function_privilege('catalog_runtime_api','api.start_analytics_checkout(bytea,bytea,bytea)','EXECUTE')
    or not has_function_privilege('catalog_runtime_api','api.complete_analytics_checkout(bytea)','EXECUTE')
    or has_table_privilege('catalog_runtime_api','private.analytics_checkout_attempts','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Restore privileges'; end if;
end $$;
set local role catalog_runtime_api;
select api.start_analytics_checkout(decode(repeat('a1',32),'hex'),decode(repeat('b1',32),'hex'),decode(repeat('c1',32),'hex'));
do $$ begin
  if api.complete_analytics_checkout(decode(repeat('a1',32),'hex')) then raise exception 'Completed timestamp changed'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from private.analytics_checkout_attempts)<>2 then raise exception 'Restore duplicate start'; end if;
end $$;
rollback;
\echo 'PASS: checkout restore counts, times, privileges, duplicate start and completion.'
