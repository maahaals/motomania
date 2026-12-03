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
tests/db/              testes das regras do banco (estoque, vendas, O.S., notas, fiscal, relatórios)
tests/unit/            testes de leitura de XML e montagem das notas fiscais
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

## Notas de entrada (compras)
- **Estoque → Notas de entrada:** importe o XML da NF-e do fornecedor (um ou vários arquivos) ou use
  **Buscar notas na SEFAZ** (com o provedor fiscal configurado, traz as NF-e emitidas contra o CNPJ da loja).
- **Conciliação item a item** antes de dar entrada: o sistema sugere o produto pelo vínculo já aprendido com o
  fornecedor (código do fornecedor → produto) ou pelo código de barras. Cada item pode ser vinculado a um produto
  existente, cadastrado como novo (só quando o usuário decide) ou ignorado.
- Ao confirmar: soma a quantidade, recalcula o custo médio, atualiza custo/preço e grava o vínculo com o fornecedor.
  Gerente/admin pode estornar a entrada.

## Fiscal (notas de saída)
Estrutura pronta para conectar o provedor de emissão na implantação. Hoje está implementado o adaptador da
**Focus NFe** (API v2) e um modo **simulação** (treinamento, sem valor fiscal). Outro provedor pode ser ligado
implementando a interface `ProvedorFiscal` em `src/lib/fiscal/provedor.ts`.

- **Notas separadas:** peças/produtos em **NFC-e** (consumidor) ou **NF-e** (com destinatário completo) e
  serviços (mão de obra) em **NFS-e** — padrão nacional (DPS) ou layout da prefeitura. Emitidas a partir da venda
  finalizada ou da O.S. entregue, com os dados do cliente. O desconto geral da O.S. é rateado entre as duas notas.
- **Telas:** botão *Notas fiscais* na venda e na O.S.; menu **Fiscal** com pendências e documentos emitidos;
  **Configurações → Dados fiscais** (regime, CFOP, CSOSN/CST, códigos do ISS etc.).
- **Variáveis na Vercel** (Settings → Environment Variables; nunca no banco nem no navegador):

  | Variável | Valor |
  |---|---|
  | `FISCAL_PROVEDOR` | `focusnfe` (ou `simulacao` para treinamento) |
  | `FISCAL_AMBIENTE` | `homologacao` (testes) → `producao` |
  | `FOCUS_NFE_TOKEN` | token da empresa no painel da Focus NFe |

- **Checklist da implantação:** contratar o provedor; cadastrar a empresa, o certificado A1 e o CSC da NFC-e no painel
  dele; preencher CNPJ, IE, IM, UF e código IBGE da loja e os dados fiscais em Configurações (validar com o contador);
  preencher NCM (e CEST) dos produtos; emitir notas de teste em homologação; trocar `FISCAL_AMBIENTE` para `producao`.
- Os retornos do provedor são gravados pelas funções do banco com a sessão do usuário (sem chave *service_role*).
  NF-e e NFS-e são assíncronas: a tela consulta a situação sozinha por alguns segundos e há o botão *Consultar*.

## Relatórios
- **DRE gerencial:** receitas (balcão, peças da O.S., mão de obra, extras), descontos, CMV (custo médio no momento
  da venda), lucro bruto, comissões e resultado, por mês.
- **Ordens de Serviço:** por período (entrada ou entrega), situação, técnico e modelo de moto; peças × mão de obra.
- **Comissões:** por técnico, sobre cada serviço e peça lançados para ele nas O.S. entregues (percentuais do cadastro).
