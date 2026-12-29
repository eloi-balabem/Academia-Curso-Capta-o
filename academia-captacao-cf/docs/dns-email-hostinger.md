# DNS e E-mail na Hostinger (Cloudflare DNS)

A **Hostinger** continua responsável pelo registro do domínio e pelas caixas de e-mail. A zona DNS pode ser gerenciada pela Cloudflare sem interromper o recebimento/envio de e-mails.

## Checklist antes de trocar nameservers
1. Exporte ou anote **todos** os registros atuais na Hostinger:
   - `MX` (ex.: `mx1.hostinger.com`, `mx2.hostinger.com`)
   - `TXT` de **SPF** (`v=spf1 include:_spf.mail.hostinger.com ~all`)
   - `CNAME` / `TXT` de **DKIM**
   - `TXT` de **DMARC** (`_dmarc`)
2. Cadastre o domínio na Cloudflare e confirme que **todos os registros de e-mail estão em modo "DNS only" (nuvem cinza)** — nunca faça proxy em `MX` ou registros de e-mail.
3. Só troque os nameservers na Hostinger depois que o ambiente de staging estiver testado e aprovado.

## E-mail transacional da aplicação
Caixas postais da Hostinger e e-mails automáticos (boas-vindas, compra aprovada) são serviços diferentes. Como Workers não devem depender de SMTP direto, na Fase 2 utilize uma API HTTP compatível (ex.: Resend, Postmark ou Brevo) configurando os respectivos registros SPF/DKIM sem remover os da Hostinger.
