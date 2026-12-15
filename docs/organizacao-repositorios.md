# Organização dos repositórios — LegalSanityBrasil

Levantamento de 15/12/2026. Objetivo: achar qualquer coisa rápido e não quebrar site, anúncio nem automação ao mexer.

## Os 4 repositórios

| Repositório | O que é | Onde está no ar | Deploy |
|---|---|---|---|
| `landing-ilpi` | **Site oficial da Legal Sanity Brasil** (home + ILPI + Odonto + Alimentação + Estética). Nome histórico, não é só ILPI | www.legalsanitybrasil.com.br | Vercel, automático a cada commit na `main` |
| `advogadaisabellacortez` | Site da advogada Isabella Cortez (Next.js) | isabellacortez.legalsanitybrasil.com.br | Vercel, automático na `main` |
| `alencar-odontologia` | Apresentação de cliente (Clínica Alencar) | legalsanitybrasil.github.io/alencar-odontologia, também via rewrite `/apresentacao_alencar_odonto` no site oficial | GitHub Pages (branch `master`) |
| `perfeito-sorriso` | Apresentação de cliente | legalsanitybrasil.github.io/perfeito-sorriso | GitHub Pages (branch `master`, build por workflow) |

Separação que deve continuar: site da empresa ≠ site da advogada ≠ apresentação de cliente. Diagnóstico de segmento (odonto, ILPI) mora **dentro do site da empresa**, na pasta do segmento — é página do site, não produto separado.

## Renomear `landing-ilpi` → `legalsanitybrasil-site` (planejado, não executado)

Por que não foi feito em 15/12/2026:

1. O token de API usado pela automação tem escopo só de conteúdo: tentativa de editar descrição/homepage do repositório retornou **403**. Renomear exige permissão de administração — precisa ser feito logado como dono no GitHub ou com token novo.
2. O projeto Vercel está ligado ao repositório pelo nome atual. Há relatos dos dois lados (vínculo seguir o ID do repo × vínculo quebrar e exigir reconexão em Settings → Git). Sem acesso ao painel Vercel na hora da renomeação, o risco é o site parar de atualizar sem ninguém perceber.
3. Referências ao nome atual existem fora do GitHub: clone local `~/workspace/site-legalsanity/repo` (remote), documentação interna da automação e tarefas agendadas que fazem commit via API usando `LegalSanityBrasil/landing-ilpi`.

Checklist para renomear com segurança (janela curta, com painel Vercel aberto):

1. Avisar e pausar automações que commitam no repo durante a janela.
2. Renomear no GitHub: Settings → Repository name → `legalsanitybrasil-site`. O GitHub redireciona a URL antiga automaticamente.
3. Na Vercel: projeto do site → Settings → Git → conferir se o repositório conectado já mostra o nome novo; se mostrar erro/desconectado, desconectar e reconectar `legalsanitybrasil-site`.
4. Fazer um commit pequeno de teste e confirmar deploy de produção novo + site respondendo em www.legalsanitybrasil.com.br, /kit-ilpi e /odonto/diagnostico-odonto.
5. Atualizar: remote do clone local, documentação interna, tarefas agendadas e descrição/homepage do repo (descrição sugerida: "Site oficial Legal Sanity Brasil — home, ILPI, Odonto, Alimentação e Estética"; homepage: https://www.legalsanitybrasil.com.br).
6. Não criar repositório novo com o nome antigo `landing-ilpi` depois — isso quebra o redirect do GitHub.

O mesmo vale para a descrição/homepage dos outros repos (ex.: `advogadaisabellacortez` ainda aponta homepage para o endereço Vercel antigo, já desativado; o correto é isabellacortez.legalsanitybrasil.com.br) — ajustar logado como dono.

## Convenções daqui para frente

- Repo novo de site da empresa: nome diz o que é (`legalsanitybrasil-*`), descrição e homepage preenchidas na criação.
- Página nova de segmento: pasta própria na raiz deste repo + redirect se houver URL curta de anúncio + entrada no `sitemap.xml`.
- Automação nova: código na pasta do segmento + linha em `automacoes/README.md`.
- Backup antes de mudança grande: branch `backup-antes-<tema>-AAAA-MM-DD`.
- Nada de segredo em repositório público.
