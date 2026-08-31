# Capim Santo Catálogo

Catálogo de produtos naturais com painel administrativo, carrinho local e finalização de pedidos pelo WhatsApp. O catálogo público e a administração usam um backend Supabase DEV.

## Stack

- React
- Vite
- Supabase

## Execução local

Instale as dependências:

```powershell
npm install
```

Copie `.env.example` para `.env` e configure somente as variáveis públicas usadas pelo frontend:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_PUBLISHABLE_KEY
```

Não use uma chave `service_role` no frontend.

Inicie o ambiente local:

```powershell
npm.cmd run dev
```

## Testes e validações

```powershell
npm.cmd run test:cart
npm.cmd run test:public-catalog
npm.cmd run test:admin-catalog
npm.cmd run test:auth
npm.cmd run validate:catalog
npm.cmd run build
npm.cmd run lint
```

`validate:catalog` valida as referências locais em `src/data/products.js` e `src/data/categories.js`; ele não consulta nem valida os dados Cloud.

## Arquitetura resumida

Catálogo público:

```text
RPCs públicos Cloud
→ repository público
→ mapper
→ PublicCatalogDataProvider
→ CatalogContext / InventoryContext
→ UI e carrinho
```

Admin:

```text
RPCs autenticados
→ repository administrativo
→ controllers e UI administrativa
```

Carrinho:

```text
localStorage (capimSantoCart)
→ reconciliação com o catálogo Cloud atual
→ preço recalculado e inventory atual aplicado em runtime
```

Preço e inventory não são persistidos no carrinho.

## Dados locais

`src/data/products.js` e `src/data/categories.js` são referências/fixtures locais. Eles não são fallback nem fonte operacional do catálogo público.

## Supabase

A configuração documentada atualmente é do ambiente DEV. Não há workflow de produção documentado neste repositório.

- migrations ficam em `supabase/migrations`;
- testes SQL ficam em `supabase/tests/database`;
- tabelas do schema `private` não devem ser expostas ou consultadas diretamente pelo browser;
- páginas e componentes acessam o backend por repositories e RPCs, nunca por credenciais privilegiadas.
