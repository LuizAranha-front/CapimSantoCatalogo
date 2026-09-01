create or replace function private.normalize_brazilian_phone(phone text)
returns text
language plpgsql
immutable
strict
security invoker
set search_path = ''
as $$
declare
  valid_ddds constant text[] := array[
    '11','12','13','14','15','16','17','18','19',
    '21','22','24','27','28',
    '31','32','33','34','35','37','38',
    '41','42','43','44','45','46','47','48','49',
    '51','53','54','55',
    '61','62','63','64','65','66','67','68','69',
    '71','73','74','75','77','79',
    '81','82','83','84','85','86','87','88','89',
    '91','92','93','94','95','96','97','98','99'
  ];
  presented_phone text := pg_catalog.btrim(phone);
  national_phone text;
  ddd text;
  subscriber text;
begin
  if presented_phone ~ '^\+55[0-9 ()-]+$' then
    presented_phone := pg_catalog.substr(presented_phone, 4);
  elsif presented_phone !~ '^[0-9 ()-]+$' then
    raise exception using errcode = '22023', message = 'INVALID_CUSTOMER';
  end if;

  national_phone := pg_catalog.regexp_replace(presented_phone, '[ ()-]', '', 'g');
  ddd := pg_catalog.substr(national_phone, 1, 2);
  subscriber := pg_catalog.substr(national_phone, 3);

  if national_phone !~ '^[0-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$'
     or not (ddd = any(valid_ddds))
     or subscriber ~ '^([0-9])\1+$' then
    raise exception using errcode = '22023', message = 'INVALID_CUSTOMER';
  end if;

  return national_phone;
end;
$$;

revoke all on function private.normalize_brazilian_phone(text) from public, anon, authenticated;

comment on function private.normalize_brazilian_phone(text) is
  'Validates plausible Brazilian DDD and subscriber structure. It does not prove existence, reachability, ownership, or WhatsApp availability.';
