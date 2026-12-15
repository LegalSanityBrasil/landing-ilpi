# Legal Sanity Brasil — site oficial

Repositório do site **https://www.legalsanitybrasil.com.br** (HTML estático, sem build, deploy automático na Vercel a cada commit na branch `main`, `cleanUrls` ativo).

> **Nome do repositório:** ainda se chama `landing-ilpi` por histórico — nasceu como landing do Kit ILPI e virou o site inteiro da empresa. A renomeação para `legalsanitybrasil-site` está planejada e documentada em [`docs/organizacao-repositorios.md`](docs/organizacao-repositorios.md); **não renomeie sem seguir aquele checklist** (deploy Vercel, referências locais e automações apontam para o nome atual).

## Mapa de pastas → URLs

| Pasta | O que é | URL pública |
|---|---|---|
| `index.html` | Home institucional | `/` |
| `ilpi/` | Hub ILPI, Kit ILPI, diagnóstico e páginas de documento | `/ilpi`, `/kit-ilpi` (redirect), `/ilpi/diagnostico-ilpi`, `/ilpi/manual-de-boas-praticas`, `/ilpi/pop`, `/ilpi/pgrss` |
| `odonto/` | Diagnóstico odontológico RDC 1.002/2025 | `/odonto/diagnostico-odonto` (`/odonto/diagnostico` redireciona) |
| `alimentacao/` | Hub alimentação + manual | `/alimentacao`, `/alimentacao/manual-de-boas-praticas` |
| `estetica/` | Hub estética + POP | `/estetica`, `/estetica/pop` |
| `assets/` | Logo, ícone e foto do hero da home | — |
| `automacoes/` | Índice das automações (Apps Script etc.) | — (documentação) |
| `docs/` | Organização dos repositórios e decisões | — (documentação) |
| `vercel.json` | Redirects e rewrites — **não apagar**: links de anúncio e SEO dependem deles | — |
| `sitemap.xml` / `robots.txt` | SEO / Search Console | `/sitemap.xml`, `/robots.txt` |

Cada pasta de segmento tem seu próprio `assets/` (logo/ícone usados pelas páginas dela) para a página funcionar isolada. Não mova arquivos de página sem criar redirect em `vercel.json` e atualizar `sitemap.xml`.

## Automações

Veja [`automacoes/README.md`](automacoes/README.md). Resumo: o backend do diagnóstico odonto (Google Apps Script que gera relatório, planilha e e-mail) fica em `odonto/apps-script/` junto da página que ele atende; o diagnóstico ILPI usa backend Apps Script já implantado fora deste repositório.

## Como publicar uma mudança

1. Edite o arquivo na branch `main` (ou abra branch e faça merge).
2. A Vercel faz deploy automático de produção a cada commit na `main`.
3. Confira a URL pública depois do deploy. Mudança grande: crie antes uma branch `backup-antes-<tema>-AAAA-MM-DD` a partir da `main` atual.

## Cuidados que já morderam

- `ilpi/kit-ilpi.html` usa quebras de linha CRLF — preserve ao editar, para o diff ficar mínimo.
- Canonical/OG usam `https://www.legalsanitybrasil.com.br` (com www). Não volte para sem www.
- Não prometa aprovação garantida em página nenhuma; documentação é "conforme a RDC", não garantia de inspeção.
- WhatsApp da empresa: (12) 99163-2742. Não confundir com o WhatsApp da advogada.
- O site usa `assets/icon.png` (só o símbolo) no cabeçalho/rodapé/selo; `assets/logo.png` é a logo completa de referência.

## Outros repositórios da conta

Mapa completo em [`docs/organizacao-repositorios.md`](docs/organizacao-repositorios.md): site da advogada (`advogadaisabellacortez`, Next.js/Vercel) e apresentações de clientes em GitHub Pages (`alencar-odontologia`, `perfeito-sorriso`) são repositórios separados de propósito — não misturar com este.
