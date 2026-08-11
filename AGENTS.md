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
- facilitar substituição futura de mocks/localStorage por API/backend;
- maximizar reutilização do código existente durante a evolução do sistema.

Não realizar grandes refatorações sem necessidade concreta ou autorização.

# Evolução planejada

O projeto deverá futuramente suportar:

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

- produtos ainda são dados mock;
- localStorage é usado para persistência do carrinho;
- WhatsApp é o mecanismo de finalização;
- não existe backend;
- não existe autenticação;
- não existe banco de dados;
- não existe painel administrativo.

Essas soluções atuais são temporárias e devem permanecer substituíveis.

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

Hoje existe localStorage, mas futuramente a persistência poderá ser substituída ou complementada por backend para usuários autenticados.

A arquitetura futura deve permitir:

- visitante -> carrinho local;
- usuário autenticado -> possibilidade de carrinho sincronizado.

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
