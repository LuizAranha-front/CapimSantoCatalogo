# Projeto

CapimSantoCatalogo é atualmente um catálogo de produtos naturais com carrinho e finalização de pedido pelo WhatsApp.

A arquitetura deve, porém, ser preparada para evolução gradual para uma loja virtual completa.

# Princípio arquitetural principal

O sistema deve permanecer modular.

Novas funcionalidades devem ser implementadas buscando:

- baixo acoplamento;
- separação de responsabilidades;
- componentes reutilizáveis;
- regras de negócio separadas da interface;
- evitar duplicação de dados e lógica;
- manter infraestrutura, persistência e regras de domínio substituíveis;
- maximizar reutilização do código existente durante a evolução do sistema.

Não realizar grandes refatorações sem necessidade concreta ou autorização.

# Capacidades e evolução planejada

A arquitetura contempla capacidades já implementadas e direções futuras:

1. Painel administrativo.
2. Cadastro, edição, ativação/desativação e remoção lógica de produtos.
3. Gerenciamento de categorias.
4. Produtos vendidos a granel e por unidade.
5. Gerenciamento de preços.
6. Gerenciamento de imagens.
7. Controle de disponibilidade.
8. Produtos em destaque e ordenação.
9. Métricas de acesso ao catálogo:
   - total;
   - mensal;
   - diário.
10. Métricas e relatórios administrativos.
11. Curva de saída/desempenho de produtos.
12. Histórico de pedidos.
13. Possível controle de estoque.
14. Autenticação de clientes.
15. Cadastro/login e área do cliente.
16. Backend/API e banco de dados.
17. Evolução para e-commerce.
18. Possível pagamento online.
19. Manutenção da opção de compra sem cadastro ("continuar como visitante").

Não implementar essas funcionalidades antecipadamente apenas porque estão listadas aqui. Elas são direções arquiteturais futuras.

# Estado atual

Atualmente:

- existe um backend Supabase DEV com dados comerciais persistidos;
- o catálogo público é carregado exclusivamente por RPCs públicos;
- o painel administrativo usa autenticação Supabase e RPCs administrativos;
- o carrinho é persistido em localStorage;
- WhatsApp continua sendo o mecanismo de finalização;
- autenticação de clientes, pedidos persistidos e pagamento online ainda não existem;
- MFA administrativo não faz parte da arquitetura atual.

# Backend e fronteiras de acesso

- tabelas do schema `private` não devem ser acessadas diretamente pelo browser;
- o admin usa RPCs autenticados e controle otimista por `version`;
- lifecycle de produto, edição comercial e inventory são operações separadas;
- inventory possui versão própria e não deve alterar a versão do produto;
- valores monetários atravessam as fronteiras em centavos inteiros;
- componentes e páginas não devem importar o client Supabase diretamente;
- acesso ao backend deve passar por repositories e contratos explícitos;
- não expor chaves secretas, `service_role`, tokens ou dados de sessão.

# Catálogo público Cloud

Fluxo operacional:

`public RPC -> SupabasePublicCatalogRepository -> publicCatalogMapper -> PublicCatalogDataProvider -> CatalogContext / InventoryContext -> páginas e carrinho`

Regras:

- não usar fallback silencioso para seeds ou localStorage;
- resposta Cloud vazia representa catálogo realmente vazio;
- erro Cloud deve permanecer erro recuperável por nova tentativa, não virar lista vazia;
- Product e Inventory são derivados da mesma resposta de `list_public_products`;
- categorias exibidas permanecem derivadas dos produtos públicos disponíveis;
- helpers de pricing e regras de domínio continuam sendo a autoridade frontend.

# Contrato de produto

Os campos novos do contrato Product são a fonte oficial de verdade.

Evitar criar novas dependências nos aliases legados.

Aliases como:

- category
- pricePerKg
- image
- available
- featured

existem somente para compatibilidade temporária e deverão ser removidos gradualmente conforme os consumidores forem migrados.

Valores monetários novos devem preferencialmente trabalhar com centavos inteiros (`priceCents`), evitando introduzir novas regras baseadas em ponto flutuante.

# Carrinho

O `CartContext`/`CartProvider` deve continuar sendo a interface pública do carrinho para os componentes.

A implementação de persistência deve permanecer separada.

Hoje o carrinho usa a key `capimSantoCart` no localStorage:

- `productId` Cloud é a identidade canônica;
- `productSlug` é apenas identidade auxiliar de recuperação;
- preço e inventory não são persistidos;
- o preço é recalculado a partir do Product Cloud atual;
- a hidratação só reconcilia itens após um snapshot Cloud válido.

Futuramente a persistência poderá ser substituída ou complementada por backend para usuários autenticados.

A arquitetura futura deve permitir:

- visitante -> carrinho local;
- usuário autenticado -> possibilidade de carrinho sincronizado.

# Seeds locais

`src/data/products.js` e `src/data/categories.js` não são fonte operacional do runtime público.

Eles permanecem como referência/fixtures locais e como entrada de `validate:catalog`. Essa validação verifica os dados locais, não o conteúdo do ambiente Cloud.

# Regras de trabalho

Antes de alterações relevantes:

1. ler os arquivos envolvidos;
2. explicar a abordagem;
3. listar arquivos que serão criados/modificados;
4. aguardar aprovação quando a tarefa envolver mudança arquitetural ou escopo significativo.

Durante implementação:

- alterar somente arquivos necessários;
- evitar dependências novas sem justificativa;
- não inventar dados comerciais;
- não inventar preços, telefones, descrições definitivas ou regras comerciais;
- preservar funcionalidades existentes salvo autorização explícita;
- não fazer refatorações não relacionadas à tarefa.

Depois de alterações:

- executar `npm run build`;
- executar `npm run lint`;
- informar arquivos alterados;
- informar resultado das validações;
- informar warnings relevantes.

# Git

Não executar automaticamente:

- `git commit`;
- `git push`;
- `git reset`;
- `git rebase`;
- exclusão de branches;
- comandos destrutivos.

Essas ações dependem de autorização explícita.

# Segurança de mudanças

Se durante uma tarefa for descoberto que é necessário alterar arquivos fora do escopo aprovado, interromper e explicar a necessidade antes de expandir a alteração.

# Qualidade

Ao criar novas partes do sistema, preferir uma organização que permita futuramente separar claramente:

- domain/model;
- data/repository;
- services/use-cases;
- UI/components/pages;
- infraestrutura/persistência.

Não criar essas camadas artificialmente antes de serem necessárias, mas evitar decisões que dificultem essa separação posteriormente.
