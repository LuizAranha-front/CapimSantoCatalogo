\set ON_ERROR_STOP on
begin;
set local role catalog_owner;
delete from private.analytics_checkout_attempts;
set local role catalog_runtime_api;
select api.start_analytics_checkout(decode(repeat('01',32),'hex'),decode(repeat('11',32),'hex'),decode(repeat('21',32),'hex'));
select api.start_analytics_checkout(decode(repeat('01',32),'hex'),decode(repeat('12',32),'hex'),decode(repeat('22',32),'hex'));
select api.start_analytics_checkout(decode(repeat('02',32),'hex'),decode(repeat('11',32),'hex'),decode(repeat('21',32),'hex'));
select api.start_analytics_checkout(decode(repeat('03',32),'hex'),decode(repeat('12',32),'hex'),decode(repeat('22',32),'hex'));
select api.start_analytics_checkout(decode(repeat('04',32),'hex'),decode(repeat('12',32),'hex'),decode(repeat('22',32),'hex'));
select api.complete_analytics_checkout(decode(repeat('03',32),'hex'));
select api.complete_analytics_checkout(decode(repeat('04',32),'hex'));
do $$ begin
  if api.complete_analytics_checkout(decode(repeat('03',32),'hex')) then raise exception 'Duplicate completion changed row'; end if;
  if api.complete_analytics_checkout(decode(repeat('05',32),'hex')) then raise exception 'Unknown completion created row'; end if;
  begin perform * from private.analytics_checkout_attempts; raise exception 'SELECT allowed'; exception when insufficient_privilege then null; end;
  begin insert into private.analytics_checkout_attempts default values; raise exception 'INSERT allowed'; exception when insufficient_privilege then null; end;
  begin update private.analytics_checkout_attempts set completed_at=now(); raise exception 'UPDATE allowed'; exception when insufficient_privilege then null; end;
  begin delete from private.analytics_checkout_attempts; raise exception 'DELETE allowed'; exception when insufficient_privilege then null; end;
  begin perform api.start_analytics_checkout(null,null,null); raise exception 'Invalid hashes accepted'; exception when invalid_parameter_value then null; end;
end $$;
set local role catalog_owner;
do $$ begin
  if (select count(*) from private.analytics_checkout_attempts)<>4 then raise exception 'Duplicate start'; end if;
  if (select count(distinct visitor_hash) from private.analytics_checkout_attempts)<>2 then raise exception 'Visitor association'; end if;
  if (select visitor_hash from private.analytics_checkout_attempts where attempt_hash=decode(repeat('01',32),'hex'))<>decode(repeat('11',32),'hex') then raise exception 'Association changed'; end if;
  if exists(select from private.analytics_checkout_attempts where started_at<transaction_timestamp() or started_at>clock_timestamp() or created_at<>started_at or completed_at<started_at) then raise exception 'Server time'; end if;
  if (select count(*) from information_schema.columns where table_schema='private' and table_name='analytics_checkout_attempts')<>7 then raise exception 'Unexpected data columns'; end if;
  if exists(select from private.analytics_checkout_attempts where octet_length(attempt_hash)<>32 or octet_length(visitor_hash)<>32 or octet_length(visit_hash)<>32) then raise exception 'Raw IDs'; end if;
end $$;
update private.analytics_checkout_attempts set started_at=now()-interval '1 hour' where attempt_hash=decode(repeat('01',32),'hex');
update private.analytics_checkout_attempts set started_at=now()-interval '25 hours' where attempt_hash=decode(repeat('02',32),'hex');
update private.analytics_checkout_attempts set started_at=now()-interval '30 hours' where attempt_hash=decode(repeat('03',32),'hex');
do $$ begin
  if (select array_agg(private.analytics_checkout_state(started_at,completed_at,clock_timestamp()) order by attempt_hash) from private.analytics_checkout_attempts) <> array['in_progress','abandoned','completed','completed'] then raise exception 'A/B/C/D classification'; end if;
  if private.analytics_checkout_state(now()-interval '24 hours',null,now())<>'abandoned' then raise exception 'Exact 24h'; end if;
  if private.analytics_checkout_state(now()-interval '24 hours'+interval '1 microsecond',null,now())<>'in_progress' then raise exception 'Before 24h'; end if;
end $$;
set local role catalog_runtime_api;
select api.complete_analytics_checkout(decode(repeat('02',32),'hex'));
set local role catalog_owner;
do $$ begin
  if (select private.analytics_checkout_state(started_at,completed_at,clock_timestamp()) from private.analytics_checkout_attempts where attempt_hash=decode(repeat('02',32),'hex'))<>'completed' then raise exception 'Late completion'; end if;
end $$;
rollback;
\echo 'PASS: checkout analytics 17 assertions, start/completion idempotency, A/B/C/D, exact 24h, late completion, server time, hash-only state and denied private CRUD.'
