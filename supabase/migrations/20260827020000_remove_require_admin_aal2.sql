do $$
declare
  admin_rpc regprocedure;
  definition text;
  legacy_call constant text := 'private.require_admin_aal2()';
  active_call constant text := 'private.require_active_admin()';
begin
  foreach admin_rpc in array array[
    'api.admin_create_category(text)'::regprocedure,
    'api.admin_create_product(jsonb)'::regprocedure,
    'api.admin_update_product(integer,bigint,jsonb)'::regprocedure,
    'api.admin_change_product_lifecycle(integer,bigint,text)'::regprocedure,
    'api.admin_update_inventory(integer,bigint,text,integer)'::regprocedure
  ]
  loop
    definition := pg_get_functiondef(admin_rpc);

    if (length(definition) - length(replace(definition, legacy_call, '')))
      / length(legacy_call) <> 1 then
      raise exception 'EXPECTED_SINGLE_LEGACY_ADMIN_HELPER_CALL: %', admin_rpc;
    end if;

    execute replace(definition, legacy_call, active_call);
  end loop;
end;
$$;

drop function private.require_admin_aal2();
