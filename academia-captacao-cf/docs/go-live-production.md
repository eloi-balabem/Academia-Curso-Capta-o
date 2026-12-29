# Produção Real — Plano de Go-Live (Academia da Captação)

Sequência segura para sair do MVP atual e colocar o produto final no ar na
Cloudflare, **sem desligar a Vercel antes da hora** e sem quebrar o e-mail da
Hostinger. Nada deste documento executa alterações sozinho: cada fase termina
com uma validação e um botão de "voltar".

## 0. Inventário atual (levantado em modo leitura — 19/12/2026)

| Item | Estado atual |
| :--- | :--- |
| Vercel | Projeto `academy-cursos`, **sem domínio próprio** (só `*.vercel.app`). Crons ativos: backup diário, lembretes diários e resumo semanal. |
| Supabase | Projeto `academy` (São Paulo, ativo). Base **compartilhada** com outros produtos (prospector, IA, campanhas, mh-digital): 45 tabelas públicas. |
| Núcleo do curso | 7 cursos · 38 módulos · 135 aulas · 12 matrículas · 4 usuários/profiles · 0 registros de progresso · 1 certificado. |
| Auth | `site_url` atual aponta para `mh-digital-gold.vercel.app`; redirects da Academia **não** estão na allow-list. SMTP próprio não configurado (templates padrão em inglês). |
| Mídia | Aulas referenciam arquivos por `video_key` / `file_key` / `hls_key` no bucket R2 atual. |
| E-mail/domínio | Hostinger (caixas + registro) — intocado até a Fase 5. |

## 1. Decisões antes de codar o resto (Fase 1)

1. **Escopo do lançamento:** recomendado lançar o **núcleo profissional**
   (catálogo, login/logout, recuperação de senha, matrícula, player com
   `Range`, progresso, admin básico) e deixar para a Fase 2: certificados,
   quiz, comentários, cupons, checkout próprio e crons de lembrete/resumo.
   Os dados dessas tabelas atuais são preservados no backup — nada se perde.
2. **Supabase:** manter o mesmo projeto `academy` apenas como Auth (rápido e
   preserva os 4 usuários), adicionando os redirects da Academia à allow-list
   **sem trocar o `site_url`** dos outros apps. Projeto dedicado pode ser um
   passo pós-lançamento.
3. **Player no navegador:** `<video>` não envia header `Authorization`.
   Antes do lançamento, trocar o acesso por token curto assinado via query
   (`/api/media/:id?t=...`, validade de minutos) emitido só para matriculado/admin.

## 2. Completar o produto (Fase 2 — código)

- [x] Estender o schema D1 com os campos reais atuais (ex.: `courses.subtitulo,
  categoria, nivel, horas, cover/poster, preco, sales_url`;
  `lessons.conteudo, tipo, link_url, attachment_key/nome, duracao,
  gratuita → is_preview, hls_key`), mantendo IDs/slugs atuais.
- [x] Frontend final: telas de login/cadastro/logout/recuperar senha via
  Supabase Auth (chave pública `anon/publishable` no navegador), player de
  vídeo/PDF, continuar de onde parou e painel admin (cursos, módulos, aulas,
  upload, matrículas).
- [x] `npm test` verde incluindo os novos fluxos (token de mídia, expiração).

## 3. Ambientes Cloudflare (Fase 3 — você executa com `wrangler login`, pois a API da Cloudflare não é acessível a partir de ambientes automatizados)

```bash
cd academia-captacao-cf
npm install && npx wrangler login

# Staging (já previsto no wrangler.toml) → validar → repetir para produção
npx wrangler d1 create academia-captacao-db-staging
npx wrangler r2 bucket create academia-captacao-media-staging   # PRIVADO
npx wrangler d1 create academia-captacao-db                      # produção
npx wrangler r2 bucket create academia-captacao-media-private    # PRIVADO
```

Depois: colocar os `database_id` reais no `wrangler.toml` (há um bloco
`staging`; criar o de produção), aplicar `migrations/` e configurar segredos:

```bash
npx wrangler secret put SUPABASE_URL --env staging
npx wrangler secret put SUPABASE_JWT_SECRET --env staging
npm run deploy:staging
```

## 4. Migração de dados e mídia (Fase 4)

1. Exportar do Supabase atual (somente leitura): `profiles`
   (`id→supabase_user_id`, `nome`, `email`, `papel→role`, `bloqueado`),
   `courses`, `modules`, `lessons`, `enrollments`, `progress` (hoje vazia).
2. Importar no D1 com script SQL gerado (conferir contagens: 7/38/135/12/4).
3. Copiar os arquivos referenciados por `video_key`/`file_key`/`hls_key` do
   bucket atual para o novo bucket **privado**, mantendo as mesmas chaves;
   conferir uma amostra com `Range` (HTTP 206) e soma de tamanhos.
4. Promover seu admin no D1: `UPDATE users SET role='admin' WHERE email=...`.

## 5. Auth, domínio e e-mail (Fase 5 — virada)

1. Supabase Auth: adicionar redirects de staging e do domínio final à
   allow-list; configurar SMTP próprio (caixa Hostinger ou Resend) e
   templates em português para confirmação/recuperação de senha.
2. Cloudflare: adicionar o domínio à zona (registro continua na Hostinger),
   associar domínio personalizado ao Worker de produção.
3. **Antes** de trocar nameservers: replicar na Cloudflare, em modo
   "DNS only" (nuvem cinza), todos os `MX`, `SPF` (TXT), `DKIM` (CNAME/TXT) e
   `DMARC` atuais da Hostinger. Trocar os nameservers só após o staging aprovado.
4. Testar: enviar/receber e-mail nas caixas, recuperar senha, login em
   celular, vídeo com seek, PDF, progresso retomado.

## 6. Go-live e rollback (Fase 6)

- [ ] `ALLOWED_ORIGINS` = domínio final; secrets de produção via `wrangler secret put`.
- [ ] `wrangler tail` sem erros; backup exportado do D1 agendado (substitui o cron da Vercel) e, na sequência, Cron Triggers para lembretes/resumo (Fase 2).
- [ ] **Manter a Vercel `academy-cursos` congelada por 2–4 semanas** como rollback: se algo falhar, basta reverter nameservers/registros.
- [ ] Só então revogar credenciais antigas (R2 exposta e chaves não usadas) e aposentar o ambiente antigo.

## Resumo em uma frase

Completar schema/frontend/player → subir staging na Cloudflare → migrar
dados+mídia → ligar Auth/domínio/e-mail → virar a chave mantendo a Vercel
como rede de segurança. O núcleo já está testado localmente (6/6 testes).


## Status da Fase 2 (concluída em 19/12/2026)

- [x] Migração `0002_production_fields.sql` com os campos reais (cursos, aulas, usuários bloqueados, origem de matrícula, conclusão do progresso).
- [x] Token curto de mídia (5 min, `POST /api/media/:id/token`) para o player `<video>`/PDF, sempre revalidando matrícula no D1 a cada requisição.
- [x] Frontend final: login/cadastro/recuperar senha via Supabase Auth (REST), player com retomada de posição, salvamento automático de progresso a cada 10s/pausa/fim e painel admin mínimo (criar curso + upload para o R2).
- [x] Conteúdo/link/anexo de aula bloqueada não são mais expostos pela API; usuário `is_blocked` recebe 403.
- [x] Script `scripts/migrate-from-supabase.mjs` (`npm run db:export:supabase`) gerando SQL idempotente para o D1 (arquivo em `imports/`, fora do git).
- [x] Validação: `npm test` **12/12** e `npm run typecheck` limpo; schema aplicado com sucesso em SQLite local.
