# Checklist de Migração e Produção

## Pré-produção (sem afetar a Vercel)
- [ ] Credencial R2 antiga revogada e rotacionada.
- [ ] `npm test` passando sem falhas.
- [ ] Banco D1 e bucket R2 **privado** criados em staging.
- [ ] `SUPABASE_URL` e `SUPABASE_JWT_SECRET` configurados via `wrangler secret put`.
- [ ] Testado com usuários fictícios: login, logout, recuperação de senha, aluno sem matrícula bloqueado, aluno matriculado liberado, streaming com `Range` e proteção de `/api/admin/*`.

## Virada controlada (somente após aprovação)
- [ ] Backup/exportação dos dados antigos da plataforma atual.
- [ ] Registros `MX`, `SPF`, `DKIM` e `DMARC` da Hostinger conferidos na Cloudflare (DNS only).
- [ ] Domínio personalizado associado ao Worker de produção.
- [ ] Monitoramento de logs (`wrangler tail`) sem vazamento de tokens ou PII.
- [ ] Manter o ambiente antigo da Vercel congelado por um período de rollback antes de qualquer desligamento.
