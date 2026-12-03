# Motomania — ERP / PDV / Oficina

Sistema de gestão da loja de motopeças e oficina Motomania: vendas, orçamentos, ordens de serviço,
estoque unificado, notas de entrada com conciliação, fiscal e relatórios.

**Stack:** Next.js 15 (App Router, TypeScript, Tailwind 4) na Vercel · Supabase (Postgres, Auth, Realtime) · GitHub.

## Estrutura
```
supabase/migrations/   SQL do banco (aplicar em ordem no Supabase)
src/app/(app)/         telas do sistema (com menu)
src/app/imprimir/      páginas de impressão (etiquetas, O.S., orçamento)
src/components/        componentes (pesquisa de produtos, etiqueta, UI)
src/lib/               utilidades, tipos, modelos de etiqueta / ZPL
tests/db/              testes das regras do banco (estoque, busca, permissões)
public/brand/          logo vetorizada
```

## Regras importantes
- **Estoque unificado:** o saldo só muda pela função `_movimentar_estoque` (com trava de linha);
  ninguém altera `estoque_atual` direto. Cada alteração gera um registro em `movimentos_estoque`.
- **Reserva:** peças de O.S. aguardando autorização ficam em `estoque_reservado` (disponível = atual − reservado)
  e só são baixadas na aprovação.
- **Código de barras:** aceita o de fábrica; sem código, o sistema gera um interno de 12 dígitos (`000000003664`).
  Códigos adicionais ficam em `produto_codigos_barras`.
- **Papéis:** admin, gerente, balcao, mecanico (RLS no banco). O primeiro usuário criado vira admin.

## Desenvolvimento
```bash
cp .env.example .env.local   # preencher URL e chaves do Supabase
npm install
npm run dev
```

Testes do banco (Postgres 16 local):
```bash
./scripts/db-reset-local.sh && npx vitest run tests/db
```

## Atalhos
F2 Consulta de preço · F3 Venda direta · F4 Nova venda · F6 Nova O.S. · F7 Novo orçamento.
O leitor de código de barras funciona em qualquer tela de consulta/venda/O.S., mesmo sem clicar no campo.

## Implantação (produção)
- **Supabase:** projeto `motomania` (São Paulo). Migrations em `supabase/migrations/`, aplicadas em ordem.
- **Vercel:** projeto `motomania`, deploy automático a cada push na branch `main`.
- **Primeiro acesso:** crie o usuário do dono em Supabase → Authentication → Users → *Add user* (marque *Auto Confirm*).
  O primeiro usuário vira administrador. Os demais são criados pela tela **Configurações** do sistema.
- **Usuários:** o administrador cria funcionários e redefine senhas em **Configurações** (funções `admin_criar_usuario` /
  `admin_redefinir_senha` no banco, só para admin). Não é preciso a chave *service_role* na Vercel.
  Cada usuário troca a própria senha clicando no seu nome, no rodapé do menu.
- **Recomendado:** em Supabase → Authentication → Sign In / Providers, desative *Allow new users to sign up*.
  (Mesmo ligado, quem se cadastra por fora nasce inativo e sem acesso.)
