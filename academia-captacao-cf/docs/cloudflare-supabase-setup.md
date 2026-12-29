# Configuração Cloudflare e Supabase Auth

## 1. Segurança imediata
- **Revogue e rotacione** qualquer credencial R2 exposta anteriormente antes de configurar staging ou produção.
- Nunca exponha chaves S3/R2 no frontend e nunca faça commit de `.env` ou `.dev.vars`.

## 2. Cloudflare (staging primeiro)
```bash
# Criar banco D1 de staging
wrangler d1 create academia-captacao-db-staging

# Criar bucket R2 PRIVADO (não habilite acesso público)
wrangler r2 bucket create academia-captacao-media-staging

# Aplicar migrations no staging
wrangler d1 migrations apply academia-captacao-db-staging --remote

# Configurar secrets
wrangler secret put SUPABASE_URL --env staging
wrangler secret put SUPABASE_JWT_SECRET --env staging
```

Atualize o `database_id` retornado no `wrangler.toml`.

## 3. Supabase Auth (somente identidade)
1. Use o projeto Supabase apenas para **Authentication** (Login, Logout, Reset de senha).
2. Configure `Site URL` e `Redirect URLs` para o ambiente de staging (`https://staging.seu-dominio.com.br`) e, após aprovação, produção.
3. No primeiro login de cada usuário, o Worker cria automaticamente a linha em `users` no D1 com papel `student`.
4. Para promover um administrador inicial, execute manualmente no D1:
   ```sql
   UPDATE users SET role = 'admin' WHERE email = 'seu-admin@dominio.com.br';
   ```
5. O Worker **ignora** `role` e `user_metadata` enviados pelo navegador.
