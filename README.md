# Legal Sanity Brasil — site institucional

Site estático em HTML puro (sem build), pronto para GitHub + Vercel.

## Estrutura
```
/
├── index.html
├── assets/
│   ├── icon.png          (usado no cabeçalho, rodapé e no selo — obrigatório)
│   ├── logo.png          (logo completa, mantida como referência/backup)
│   └── fiscalizacao.webp (foto do hero)
├── ilpi/
│   ├── index.html                     (hub de documentação ILPI)
│   ├── kit-ilpi.html
│   ├── diagnostico-ilpi.html
│   ├── manual-de-boas-praticas.html
│   ├── pop.html
│   ├── pgrss.html
│   └── assets/                        (logo e ícone próprios da pasta)
├── alimentacao/
│   ├── index.html
│   └── manual-de-boas-praticas.html
├── estetica/
│   ├── index.html
│   └── pop.html
├── odonto/
│   ├── diagnostico.html               (funil curto, com backend já publicado)
│   ├── diagnostico-odonto.html        (diagnóstico de 25 itens — RDC 1.002/2025)
│   ├── assets/                        (logo e ícone usados pela página)
│   └── apps-script/                   (Code.gs + README de implantação)
├── sitemap.xml
├── robots.txt
├── vercel.json
└── README.md
```

**Importante:** o site agora usa `assets/icon.png` (só o símbolo do mapa, sem o texto embutido) no cabeçalho, rodapé e selo giratório, para não duplicar visualmente o nome "Legal Sanity Brasil" que já aparece em texto ao lado. Os dois arquivos de imagem precisam estar na pasta `assets/`.

## Como publicar

### 1. GitHub
1. Crie um repositório novo (ex: `legal-sanity-brasil`).
2. Suba estes arquivos mantendo a pasta `assets/` junto do `index.html` (a imagem é referenciada como `assets/logo.png`, então o caminho relativo precisa ser preservado).

### 2. Vercel
1. Em vercel.com, clique em **Add New → Project**.
2. Importe o repositório do GitHub.
3. Framework preset: **Other** (site estático). Não é necessário build command nem output directory — deixe em branco ou aponte para a raiz (`.`).
4. Clique em **Deploy**.
5. Depois, em **Settings → Domains**, adicione `legalsanitybrasil.com.br` e siga as instruções de DNS mostradas pela Vercel (geralmente um registro `A` ou `CNAME` no seu provedor de domínio).

## O que já está pronto
- Botão de WhatsApp funcional (topo, seção final e botão flutuante) apontando para (12) 99163-2742, com mensagem pré-preenchida.
- Link de e-mail para contato@legalsanitybrasil.com.br.
- Link para o Instagram @legalsanitybrasil.
- Meta tags de SEO (título, descrição, Open Graph) e dado estruturado (JSON-LD) para aparecer melhor em buscas.
- Site responsivo (celular, tablet, desktop).
- **Diagnóstico gratuito de odontologia (RDC 1.002/2025)** em `/odonto/diagnostico-odonto`. Enquanto o Apps Script não está publicado, a página calcula o score na hora e entrega o resumo com botão de WhatsApp; ao colar o ID da implantação no `action` do formulário, o envio passa a gerar o relatório completo em PDF. Backend em `odonto/apps-script/` (siga o `README.md` de lá).
- **Diagnóstico gratuito de ILPI (RDC 502/2021)** em `/ilpi/diagnostico-ilpi`, no mesmo layout do odonto, usando o backend que já está no ar.

## O que você pode querer trocar depois
- **Cores**: estão centralizadas no topo do `<style>`, dentro de `:root { ... }`.
- **Textos**: todos em português, direto no HTML — busque pela seção pelo `id` (ex: `id="servicos"`) para editar.
- **Domínio no `<link rel="canonical">` e nas meta tags Open Graph**: já apontam para `https://legalsanitybrasil.com.br/`.
