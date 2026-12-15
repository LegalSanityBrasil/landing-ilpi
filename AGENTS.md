# Legal Sanity Brasil — site oficial (contexto para agentes)

Site estático em HTML/CSS/JS puro, sem build. Hospedado na Vercel, deploy automático a cada commit na `main`. Domínio: https://www.legalsanitybrasil.com.br

> Este repositório ainda se chama `landing-ilpi` por histórico, mas é o site inteiro da empresa. Renomeação planejada para `legalsanitybrasil-site` — ver `docs/organizacao-repositorios.md` antes de qualquer renomeação.

## Estrutura (pasta = segmento = URL)

```
index.html                  home institucional (/)
ilpi/                       hub, kit-ilpi, diagnostico-ilpi, manual/pop/pgrss
odonto/                     diagnostico-odonto.html (RDC 1.002/2025)
  apps-script/              backend do diagnóstico odonto (Code.gs)
alimentacao/                hub + manual-de-boas-praticas
estetica/                   hub + pop
assets/                     logo/ícone/foto da home (cada segmento tem assets/ próprio)
automacoes/README.md        índice das automações
docs/                       organização dos repositórios
vercel.json                 redirects/rewrites (links de anúncio e SEO dependem)
sitemap.xml, robots.txt     SEO
```

## Regras

- Não mover/renomear página sem redirect em `vercel.json` + atualizar `sitemap.xml`.
- Canonical/OG sempre com www: `https://www.legalsanitybrasil.com.br`.
- `ilpi/kit-ilpi.html` usa CRLF; preservar.
- Sem promessa de aprovação garantida. WhatsApp empresa: (12) 99163-2742.
- Mudança grande: branch `backup-antes-<tema>-AAAA-MM-DD` antes.
- Diagnóstico odonto: página única em `odonto/diagnostico-odonto.html`; `/odonto/diagnostico` só redireciona. Backend em `odonto/apps-script/` (ver README de lá antes de implantar).

## Contato

- WhatsApp: (12) 99163-2742 · E-mail: contato@legalsanitybrasil.com.br · Instagram: @legalsanitybrasil
