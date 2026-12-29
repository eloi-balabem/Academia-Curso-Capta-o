# Academia da Captação — Cloudflare Workers + D1 + R2 + Supabase Auth

Nova versão independente da Vercel da plataforma **Academia da Captação**, construída para rodar com:

- **Cloudflare Workers** (API + roteamento)
- **Cloudflare Workers Static Assets** (`public/`)
- **Cloudflare D1** (banco relacional principal — perfis, papéis, cursos, módulos, aulas, matrículas, progresso e auditoria)
- **Cloudflare R2 privado** (vídeos e PDFs entregues apenas após validação no Worker, com suporte a HTTP `Range`)
- **Supabase Auth** (restrito a autenticação, sessão e recuperação de senha; sem Postgres nem Storage como dependência)
- **Hostinger** (registro de domínio e caixas de e-mail preservados)

## Estrutura

```text
academia-captacao-cf/
├── migrations/0001_initial_schema.sql
├── seeds/0001_seed_demo.sql
├── public/                 # Frontend servido via Static Assets
├── src/
│   ├── index.ts            # Entrada do Worker
│   ├── auth.ts             # Validação JWT Supabase + sincronização D1
│   ├── http.ts             # CORS, origem, headers de segurança e erros
│   ├── rate-limit.ts       # Rate limit básico por isolate (MVP)
│   └── routes/             # courses, progress, media (R2 Range), admin
├── tests/worker.test.ts    # Testes automatizados (node:test)
└── docs/                   # Guias de setup, DNS/Hostinger, migração e custos
```

## Desenvolvimento local

```bash
cd academia-captacao-cf
npm install
cp .env.example .dev.vars
# Preencha .dev.vars com valores de teste (nunca commite .dev.vars)

npm run db:migrate:local
npm run db:seed:local
npm run dev
```

## Testes automatizados

Os testes validam sessão válida/inválida/expirada, bloqueio de aluno sem matrícula, acesso de aluno matriculado com `Range` (`206 Partial Content`), proteção de rotas admin, rejeição de `user_metadata.role` forjado, mídia preview e fluxo de erro `404`:

```bash
npm test
```

## Migração dos dados reais (Supabase atual → D1)

```bash
# Defina na SUA sessão local (nunca em chat ou commit):
export SUPABASE_URL=https://SEU-PROJETO.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=...

npm run db:export:supabase          # gera imports/supabase_import.sql (ignorado pelo git)
npm run db:export:supabase -- --admin-only   # base nova vazia: só o dono/admin (alunos ficam na origem)
npx wrangler d1 execute academia-captacao-db --remote --file=imports/supabase_import.sql
```

O script apenas lê `profiles/courses/modules/lessons/enrollments/progress` e gera
`INSERT OR IGNORE` idempotente, preservando IDs e o vínculo `supabase_user_id`.

## Documentação adicional

- [Configuração Cloudflare e Supabase](docs/cloudflare-supabase-setup.md)
- [DNS e preservação de e-mail Hostinger](docs/dns-email-hostinger.md)
- [Checklist de migração e produção](docs/migration-checklist.md)
- [Custos estimados e premissas](docs/costs.md)
- [Produção real — plano de go-live](docs/go-live-production.md)
