begin;
select plan(30);

insert into auth.users(id,email)
values ('80000000-0000-0000-0000-000000000001','editorial-sentinel@test.local');

insert into private.admin_users(user_id,role,is_active)
values ('80000000-0000-0000-0000-000000000001','admin',true);

insert into private.categories(id,name,normalized_name,sort_order)
values ('editorial-sentinel','Editorial Sentinel','editorial-sentinel',987);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select lives_ok(
  $$select api.admin_create_product($json${
    "slug":"editorial-sentinel",
    "name":"Produto Editorial Sentinela",
    "categoryId":"editorial-sentinel",
    "isAvailable":true,
    "isFeatured":false,
    "saleType":"bulk",
    "priceCents":12345,
    "imagePrimary":"/images/products/sentinel.webp",
    "shortDescription":"Sentinela short",
    "description":"Sentinela description",
    "usageSuggestion":"Sentinela usage",
    "properties":["Propriedade sentinela A","Propriedade sentinela B"],
    "cautions":["Cuidado sentinela A"],
    "ingredients":["Ingrediente sentinela A","Ingrediente sentinela B"],
    "glutenStatement":"Declaração sentinela",
    "sortOrder":987
  }$json$::jsonb)$$,
  'create editorial sentinel succeeds'
);
reset role;
select set_config(
  'test.editorial_product_id',
  (select id::text from private.products where slug='editorial-sentinel'),
  true
);

select is((select image_primary from private.products where id=current_setting('test.editorial_product_id')::integer),'/images/products/sentinel.webp','create preserves image');
select is((select short_description from private.products where id=current_setting('test.editorial_product_id')::integer),'Sentinela short','create preserves short description');
select is((select description from private.products where id=current_setting('test.editorial_product_id')::integer),'Sentinela description','create preserves description');
select is((select usage_suggestion from private.products where id=current_setting('test.editorial_product_id')::integer),'Sentinela usage','create preserves usage');
select is((select properties from private.products where id=current_setting('test.editorial_product_id')::integer),array['Propriedade sentinela A','Propriedade sentinela B'],'create preserves properties');
select is((select cautions from private.products where id=current_setting('test.editorial_product_id')::integer),array['Cuidado sentinela A'],'create preserves cautions');
select is((select ingredients from private.products where id=current_setting('test.editorial_product_id')::integer),array['Ingrediente sentinela A','Ingrediente sentinela B'],'create preserves ingredients');
select is((select gluten_statement from private.products where id=current_setting('test.editorial_product_id')::integer),'Declaração sentinela','create preserves gluten statement');
select is((select sort_order from private.products where id=current_setting('test.editorial_product_id')::integer),987,'create preserves sort order');
select is((select status from private.products where id=current_setting('test.editorial_product_id')::integer),'draft','create keeps draft status');
select is((select sku from private.products where id=current_setting('test.editorial_product_id')::integer),'CS-' || lpad(current_setting('test.editorial_product_id'),5,'0'),'create generates SKU');
select is((select tracking_mode from private.inventory where product_id=current_setting('test.editorial_product_id')::integer),'untracked','create starts inventory untracked');
select is((select available_quantity from private.inventory where product_id=current_setting('test.editorial_product_id')::integer),null::integer,'create starts quantity null');
select is((select version from private.inventory where product_id=current_setting('test.editorial_product_id')::integer),1::bigint,'create starts inventory version one');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select set_config(
  'test.editorial_create_dto',
  (select item::text from jsonb_array_elements(api.admin_list_products()) item
   where (item->'product'->>'id')::integer=current_setting('test.editorial_product_id')::integer),
  true
);
reset role;
select is(
  ((current_setting('test.editorial_create_dto')::jsonb)->'product') - array['id','sku','slug','name','categoryId','status','isAvailable','isFeatured','saleType','pricePolicy','bulkConfig','unitConfig','version','createdAt','updatedAt'],
  $json${
    "imagePrimary":"/images/products/sentinel.webp",
    "shortDescription":"Sentinela short",
    "description":"Sentinela description",
    "usageSuggestion":"Sentinela usage",
    "properties":["Propriedade sentinela A","Propriedade sentinela B"],
    "cautions":["Cuidado sentinela A"],
    "ingredients":["Ingrediente sentinela A","Ingrediente sentinela B"],
    "glutenStatement":"Declaração sentinela",
    "sortOrder":987
  }$json$::jsonb,
  'admin DTO preserves create editorial fields'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"80000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
select lives_ok(
  format(
    'select api.admin_update_product(%s,1,$json${"imagePrimary":"/images/products/sentinel-update.webp","shortDescription":"Sentinela update short","description":"Sentinela update description","usageSuggestion":"Sentinela update usage","properties":["Propriedade update A"],"cautions":["Cuidado update A","Cuidado update B"],"ingredients":["Ingrediente update A"],"glutenStatement":"Declaração update","sortOrder":988}$json$::jsonb)',
    current_setting('test.editorial_product_id')
  ),
  'update editorial sentinel succeeds'
);
reset role;

select is((select image_primary from private.products where id=current_setting('test.editorial_product_id')::integer),'/images/products/sentinel-update.webp','update preserves image');
select is((select short_description from private.products where id=current_setting('test.editorial_product_id')::integer),'Sentinela update short','update preserves short description');
select is((select description from private.products where id=current_setting('test.editorial_product_id')::integer),'Sentinela update description','update preserves description');
select is((select usage_suggestion from private.products where id=current_setting('test.editorial_product_id')::integer),'Sentinela update usage','update preserves usage');
select is((select properties from private.products where id=current_setting('test.editorial_product_id')::integer),array['Propriedade update A'],'update preserves properties');
select is((select cautions from private.products where id=current_setting('test.editorial_product_id')::integer),array['Cuidado update A','Cuidado update B'],'update preserves cautions');
select is((select ingredients from private.products where id=current_setting('test.editorial_product_id')::integer),array['Ingrediente update A'],'update preserves ingredients');
select is((select gluten_statement from private.products where id=current_setting('test.editorial_product_id')::integer),'Declaração update','update preserves gluten statement');
select is((select sort_order from private.products where id=current_setting('test.editorial_product_id')::integer),988,'update preserves sort order');
select is((select name from private.products where id=current_setting('test.editorial_product_id')::integer),'Produto Editorial Sentinela','update preserves omitted name');
select is((select status from private.products where id=current_setting('test.editorial_product_id')::integer),'draft','update preserves omitted status');
select is((select version from private.products where id=current_setting('test.editorial_product_id')::integer),2::bigint,'update increments version once');
select is(
  (select jsonb_build_object(
    'imagePrimary',image_primary,'shortDescription',short_description,
    'description',description,'usageSuggestion',usage_suggestion,
    'properties',properties,'cautions',cautions,'ingredients',ingredients,
    'glutenStatement',gluten_statement,'sortOrder',sort_order
  ) from private.products where id=current_setting('test.editorial_product_id')::integer),
  $json${"imagePrimary":"/images/products/sentinel-update.webp","shortDescription":"Sentinela update short","description":"Sentinela update description","usageSuggestion":"Sentinela update usage","properties":["Propriedade update A"],"cautions":["Cuidado update A","Cuidado update B"],"ingredients":["Ingrediente update A"],"glutenStatement":"Declaração update","sortOrder":988}$json$::jsonb,
  'updated editorial record matches sentinel patch'
);

select * from finish();
rollback;
