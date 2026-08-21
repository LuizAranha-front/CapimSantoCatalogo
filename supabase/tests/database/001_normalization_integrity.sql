begin;
select plan(40);

select is(private.normalize_slug('Óleos e Azeites'), 'oleos-e-azeites', 'accent normalization');
select is(private.normalize_slug('oleos e azeites'), 'oleos-e-azeites', 'plain normalization');
select is(private.normalize_slug('  Óleos   e   Azeites  '), 'oleos-e-azeites', 'spaces normalization');
select is(private.normalize_slug('ÓLEOS E AZEITES'), 'oleos-e-azeites', 'case normalization');
select is(private.normalize_slug('Cúrcuma / Açafrão_da terra'), 'curcuma-acafrao-da-terra', 'accents and separators');
select is(private.normalize_slug('---Casa...e___Cozinha---'), 'casa-e-cozinha', 'multiple edge separators');

with expected(name, id) as (values
 ('Chás e Ervas','chas-e-ervas'), ('Temperos e Especiarias','temperos-e-especiarias'),
 ('Farinhas e Pós','farinhas-e-pos'), ('Grãos','graos'), ('Sementes','sementes'),
 ('Castanhas e Oleaginosas','castanhas-e-oleaginosas'), ('Frutas Secas','frutas-secas'),
 ('Petiscos e Snacks','petiscos-e-snacks'), ('Mixes','mixes'),
 ('Granolas e Cereais','granolas-e-cereais'), ('Mel e Derivados','mel-e-derivados'),
 ('Geleias e Pastas','geleias-e-pastas'), ('Óleos e Azeites','oleos-e-azeites'),
 ('Vitaminas e Suplementos','vitaminas-e-suplementos'), ('Óleos Essenciais','oleos-essenciais'),
 ('Cuidados Pessoais','cuidados-pessoais'), ('Casa e Cozinha','casa-e-cozinha')
)
select is(private.normalize_slug(name), id, 'createSlug category: ' || name) from expected;

insert into private.categories(id,name,normalized_name,sort_order)
values ('base','Base','base',0), ('segunda','Segunda','segunda',0);

select throws_ok($$insert into private.categories values ('x',' BASE ','base',1,now(),now(),1)$$, '23505', null, 'semantic duplicate category fails');
select lives_ok($$insert into private.products(id,sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency) values (10,'Legacy-X','legacy-x','Legacy','base','draft',true,false,'bulk','per_kg',1234,'BRL')$$, 'explicit product id and legacy SKU accepted');
select throws_ok($$insert into private.products(id,sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency) values (10,'other','other','Other','base','draft',true,false,'bulk','per_kg',1,'BRL')$$, '23505', null, 'A duplicate ID fails');
select throws_ok($$insert into private.products(sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency) values ('legacy-x','other','Other','base','draft',true,false,'bulk','per_kg',1,'BRL')$$, '23505', null, 'B duplicate SKU case insensitive fails');
select throws_ok($$insert into private.products(sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency) values ('other','LEGACY-X','Other','base','draft',true,false,'bulk','per_kg',1,'BRL')$$, '23505', null, 'C duplicate slug case insensitive fails');
select throws_ok($$insert into private.products(sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency) values ('a','a','A','missing','draft',true,false,'bulk','per_kg',1,'BRL')$$, '23503', null, 'D unknown category fails');
select throws_ok($$insert into private.products(sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency) values ('b','b','B','base','draft',true,false,'other','per_kg',1,'BRL')$$, '23514', null, 'E invalid sale type fails');
select throws_ok($$insert into private.products(sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency) values ('c','c','C','base','draft',true,false,'unit','per_kg',1,'BRL')$$, '23514', null, 'F incompatible price mode fails');
select throws_ok($$insert into private.products(sku,slug,name,category_id,status,is_available,is_featured,sale_type,price_mode,price_cents,currency) values ('d','d','D','base','draft',true,false,'unit','per_unit',-1,'BRL')$$, '23514', null, 'G negative price fails');

insert into private.inventory(product_id,tracking_mode) values(10,'untracked');
select throws_ok($$insert into private.inventory(product_id,tracking_mode) values(10,'untracked')$$, '23505', null, 'H second inventory fails');
select throws_ok($$update private.inventory set tracking_mode='tracked' where product_id=10$$, '23514', null, 'I tracked without quantity fails');
select throws_ok($$update private.inventory set tracking_mode='tracked',available_quantity=-1 where product_id=10$$, '23514', null, 'J negative tracked quantity fails');
select throws_ok($$update private.inventory set tracking_mode='untracked',available_quantity=1 where product_id=10$$, '23514', null, 'K untracked quantity fails');

select lives_ok($$update private.inventory set tracking_mode='tracked',available_quantity=0 where product_id=10$$, 'tracked zero accepted');
select lives_ok($$update private.inventory set tracking_mode='untracked',available_quantity=null where product_id=10$$, 'untracked null accepted');
select throws_ok($$update private.products set properties=array_fill('x'::text,array[101]) where id=10$$, '23514', null, 'array max elements enforced');
select throws_ok($$update private.products set ingredients=array['ok',' '] where id=10$$, '23514', null, 'empty ingredient rejected');

select * from finish();
rollback;
