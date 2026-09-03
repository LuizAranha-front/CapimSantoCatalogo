import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { buildApp } from '../../src/app.js'
import { loadApiConfig } from '../../src/config.js'
import { createDatabase } from '../../src/database.js'

test('real runtime role serves catalog and cannot read private tables', async (t) => {
  const adminUrl = process.env.TEST_DATABASE_URL
  if (!adminUrl) return t.skip('TEST_DATABASE_URL is required')
  const admin = new pg.Pool({ connectionString: adminUrl, max: 1 })
  const slug = 'local-2-http-fixture'
  try {
    await admin.query(`
      set role catalog_owner;
      select private.local1_create_category('LOCAL-2 HTTP');
      select private.local1_create_product('{"slug":"${slug}","name":"LOCAL-2 Product","categoryId":"local-2-http","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":700,"properties":[]}'::jsonb);
      select private.local1_change_product_lifecycle((select id from private.products where slug='${slug}'),1,'publish');
      reset role;
    `)

    const config = loadApiConfig(process.env)
    const database = createDatabase(config)
    const identity = await database.query(`
      select
        current_user as role,
        rolcanlogin as "canLogin",
        not rolsuper as "notSuperuser",
        not rolcreatedb and not rolcreaterole as "notOwnerLike",
        rolinherit as "inheritsPrivileges",
        pg_has_role(current_user, 'catalog_runtime_api', 'member') as "runtimeMember",
        not pg_has_role(current_user, 'catalog_owner', 'member') as "notOwnerMember"
      from pg_roles
      where rolname = current_user
    `)
    assert.deepEqual(identity.rows, [{
      role: 'catalog_api_local',
      canLogin: true,
      notSuperuser: true,
      notOwnerLike: true,
      inheritsPrivileges: true,
      runtimeMember: true,
      notOwnerMember: true,
    }])
    await assert.rejects(database.query('select * from private.products'), /permission denied/)
    await assert.rejects(database.query('select * from private.orders'), /permission denied/)
    await assert.rejects(database.query('select * from private.inventory'), /permission denied/)
    await assert.rejects(database.query("insert into private.categories (id, name) values ('forbidden', 'Forbidden')"), /permission denied/)
    await assert.rejects(database.query("update private.products set name = 'Forbidden' where false"), /permission denied/)
    await assert.rejects(database.query("delete from private.inventory where false"), /permission denied/)

    const app = await buildApp({ config, database, logger: false })
    const ready = await app.inject('/ready')
    const catalog = await app.inject('/api/catalog')
    assert.equal(ready.statusCode, 200)
    assert.equal(catalog.statusCode, 200)
    const body = catalog.json()
    assert.deepEqual(
      body.categories.find((category) => category.id === 'local-2-http'),
      { id: 'local-2-http', name: 'LOCAL-2 HTTP' },
    )
    assert.equal(body.products.find((product) => product.slug === slug)?.name, 'LOCAL-2 Product')
    await app.close()
  } finally {
    await admin.query(`
      reset role;
      delete from private.audit_log where entity_id in (
        select id::text from private.products where slug='${slug}'
      );
      delete from private.inventory where product_id in (select id from private.products where slug='${slug}');
      delete from private.products where slug='${slug}';
      delete from private.categories where id='local-2-http';
    `).catch(() => {})
    await admin.end()
  }
})
