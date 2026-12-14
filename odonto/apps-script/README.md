# Diagnóstico RDC 1.002/2025 — Odontologia

Página de diagnóstico gratuito + backend em Google Apps Script para gerar relatório em PDF, salvar o lead e notificar a equipe.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `../diagnostico-odonto.html` | Página pública do diagnóstico (formulário de 25 itens). |
| `Code.gs` | Backend: calcula o score, gera o Google Docs/PDF, salva na planilha e envia e-mails. |
| `sincronizar-score.js` | Copia as perguntas e os pesos do `Code.gs` para o modo local da página. |
| `README.md` | Este guia. |

### Modo local (padrão)

A página calcula o score no navegador, mostra o nível de risco e as prioridades, e avisa a equipe por e-mail com o diagnóstico completo já formatado — pronto para revisar e repassar ao lead.

O aviso sai pelo **Web3Forms** (gratuito, 250 envios/mês, sem cadastro). Para ativar:

1. Acesse [web3forms.com](https://web3forms.com).
2. Informe `contato@legalsanitybrasil.com.br` e peça a chave.
3. Copie a chave que chega no e-mail.
4. No fim de `../diagnostico-odonto.html`, preencha:

   ```js
   var CHAVE_WEB3FORMS = 'sua-chave-aqui';
   ```

Sem a chave, a página continua funcionando: mostra o resultado e o botão do WhatsApp já leva para a equipe o score, o nível e as 5 prioridades.

Quando mudar pesos, opções ou recomendações no `Code.gs`, rode:

```
node odonto/apps-script/sincronizar-score.js
```

O script regrava o bloco `QD` da página. Rode com `--check` para apenas verificar se está sincronizado.

A página deve ser publicada em:

```
https://legalsanitybrasil.com.br/odonto/diagnostico-odonto
```

O `cleanUrls` do `vercel.json` já resolve `/odonto/diagnostico-odonto` para o arquivo `.html`.

---

## 1. Criar o projeto no Apps Script

1. Acesse [script.google.com](https://script.google.com) com a conta Google da Legal Sanity.
2. Clique em **Novo projeto**.
3. Apague o conteúdo padrão de `Code.gs`.
4. Cole todo o conteúdo de `Code.gs`.
5. Salve com o nome **Diagnóstico RDC 1002 — Odontologia**.

> Use uma conta que tenha Drive e Gmail ativos. Se a conta for Google Workspace com restrição de compartilhamento externo, o link público do PDF pode não funcionar. Nesse caso, use uma conta Gmail pessoal ou ajuste a política de compartilhamento do domínio.

---

## 2. Rodar o setup uma vez

No editor do Apps Script:

1. Selecione a função `setup` na barra de funções.
2. Clique em **Executar**.
3. Autorize o script (Drive, Docs, Sheets, Gmail).
4. Abra **Execuções** ou **Registro** para ver os links criados:
   - pasta `Diagnósticos LSB — RDC 1.002/2025` no Drive;
   - planilha `Diagnósticos LSB — Leads`;
   - propriedades `PASTA_DRIVE_ID` e `PLANILHA_ID`.

O `setup` é idempotente: se rodar de novo, reaproveita a pasta e a planilha já criadas.

### O que é criado

- **Pasta no Drive:** recebe o Google Docs e o PDF de cada diagnóstico.
- **Planilha de leads:** uma linha por diagnóstico, com data, protocolo, nome, cidade, tipo, WhatsApp, e-mail, score, nível, críticas, respostas em JSON, link do PDF e origem da campanha.
- **E-mails:** a equipe recebe um resumo com o PDF anexado; o lead recebe uma cópia se informar e-mail.

---

## 3. Publicar como app da web

1. No editor, clique em **Implantar** → **Nova implantação**.
2. Tipo: **App da Web**.
3. Descrição: `Diagnóstico RDC 1002 — v1`.
4. **Executar como:** `Eu`.
5. **Quem tem acesso:** `Qualquer pessoa`.
6. Clique em **Implantar** e copie a URL que termina em `/exec`.

A URL será parecida com:

```
https://script.google.com/macros/s/AKfycb.../exec
```

> Não use a URL `/dev`; ela só funciona para a conta logada e não serve para o formulário público.

---

## 4. Conectar o formulário (opcional)

**A página já funciona sem este backend.** Ela calcula o score no navegador, mostra o resultado e avisa a equipe por e-mail (`CHAVE_WEB3FORMS`, gratuita e sem cadastro — veja o bloco de configuração no fim de `../diagnostico-odonto.html`).

Para ativar também o relatório em PDF, a planilha de leads e o histórico no Drive:

1. Publique o Apps Script (passos 1 a 3) e copie a URL `/exec`.
2. Abra `../diagnostico-odonto.html` e procure a linha:

   ```js
   var URL_BACKEND = '';
   ```

3. Cole a URL entre as aspas:

   ```js
   var URL_BACKEND = 'https://script.google.com/macros/s/AKfycb.../exec';
   ```

4. Pronto: a partir daí o formulário envia para o Apps Script em vez do e-mail simples.

Para voltar ao modo e-mail, apague a URL — a página volta sozinha ao fluxo local.

---

## 5. Testar antes de divulgar

### Teste no editor

1. Selecione a função `testeRapido`.
2. Clique em **Executar**.
3. Veja no registro o score, o link do PDF e o link do Doc.

O `testeRapido` **não envia e-mail** e **não grava lead** na planilha. Ele só valida a geração do relatório.

### Teste de ponta a ponta

1. Abra a página publicada.
2. Preencha com dados fictícios.
3. Envie.
4. Confira:
   - a página de resultado com score e botões;
   - a pasta no Drive com o PDF;
   - a planilha com a linha do lead;
   - o e-mail da equipe;
   - o e-mail do lead, se você informou um e-mail válido.

Se o PDF não abrir para outras pessoas, verifique o compartilhamento do arquivo no Drive. O script tenta `ANYONE_WITH_LINK` + `VIEW`, mas políticas do Workspace podem bloquear.

---

## 6. Como o score funciona

Cada pergunta tem:

- `peso`: 1 (menor), 2 (médio) ou 3 (crítico);
- `critica`: `true` ou `false`;
- respostas com valores `1` (conforme), `0,5` (parcial), `0` (não conforme) ou `null` (não se aplica).

O score é a média ponderada dos itens aplicáveis:

```
score = soma(peso × valor) / soma(pesos aplicáveis) × 100
```

O nível de risco considera o score **e** o número de não conformidades críticas:

| Condição | Nível |
|---|---|
| 3 ou mais críticas | Crítico |
| 1 ou 2 críticas | Alto |
| Sem críticas e score ≥ 85 | Baixo |
| Sem críticas e score 70–84 | Moderado |
| Sem críticas e score 50–69 | Alto |
| Sem críticas e score < 50 | Crítico |

Respostas **“não sei”** contam como pendência (valor 0) e aparecem no relatório com um alerta. Isso é intencional: na dúvida, a fiscalização trata como não comprovado.

Itens **“não se aplica”** saem do denominador. Exemplos: processamento em sala exclusiva (q10) e serviço sem raio X (q22, q23 e q24 — a página marca os itens de radiologia automaticamente).

### Ajustar perguntas ou pesos

No `Code.gs`, edite o array `QUESTIONS`. Cada item tem:

```js
{
  id: 'q1',
  secao: '1. Marco regulatório e prazo',
  titulo: 'Licença sanitária vigente',
  pergunta: 'A licença sanitária do serviço está vigente?',
  peso: 3,
  critica: true,
  artigo: 'RDC 1.002/2025, art. 8º',
  porque: '...',
  recomendacao: '...',
  opcoes: {
    sim: O('Sim, vigente', 1),
    nao: O('Não possui', 0),
    nao_sei: O('Não sei', 0)
  }
}
```

Se você mudar as opções, atualize também o HTML (os `value` dos radios precisam ser iguais às chaves de `opcoes`).

---

## 7. O que o relatório contém

1. Dados do serviço e enquadramento (licença em 16/12/2025, tipo, sedação, última visita).
2. Alerta de prazo vencido (11/12/2026) e dias corridos.
3. Score, nível de risco, número de críticas e itens avaliados.
4. Resumo executivo com as prioridades.
5. As 8 mudanças principais da RDC 1.002/2025.
6. Não conformidades por bloco, com resposta, por que importa, o que fazer e base normativa.
7. Pontos em conformidade.
8. Plano de ação em 30, 60 e 90 dias.
9. Checklist para a próxima vistoria.
10. Próximos passos e contato.
11. Nota metodológica e limites.

O texto é gerado a partir das respostas. Se você editar `porque` ou `recomendacao` em `QUESTIONS`, o relatório muda junto.

---

## 8. Limitações importantes

### WhatsApp

O Apps Script **não envia mensagem automática de WhatsApp** (a API oficial é paga e exige aprovação). O fluxo é:

1. O lead informa o número.
2. O número é salvo na planilha e aparece no e-mail da equipe.
3. A página de resultado e o e-mail trazem um botão `wa.me` com mensagem pronta.
4. A equipe faz o primeiro contato manualmente.

Se quiser automatizar, o caminho é integração com a API oficial do WhatsApp Business ou com um provedor (Z-API, Evolution, Twilio). Isso é um projeto separado.

### PDF e Drive

O PDF é público apenas via link (qualquer pessoa com o link pode ver). Não indexe a pasta e não use nomes de pacientes. O relatório contém dados do serviço, não prontuários.

### LGPD

- Colete apenas o necessário: nome do serviço, cidade, WhatsApp e e-mail opcional.
- A página já informa a finalidade e o direito de exclusão.
- Crie um processo simples para apagar lead e PDF quando solicitado.
- Não use os dados para outra finalidade sem base legal.

### Conflito de interesse

O formulário coleta cidade para qualificar o lead. **Não rode anúncios segmentados para o município onde você atua na vigilância sanitária.** Se necessário, filtre a cidade na planilha antes do primeiro contato e encaminhe o lead para outra pessoa da equipe. A página já deixa claro que a Legal Sanity não é órgão fiscalizador.

---

## 9. Publicação na Vercel

O site é estático. Depois de criar a pasta `odonto/`:

1. Confira se o arquivo está em `landing-ilpi/odonto/diagnostico-odonto.html`.
2. Faça commit e push para o repositório que a Vercel acompanha.
3. Acesse `https://legalsanitybrasil.com.br/odonto/diagnostico-odonto`.

O `vercel.json` pode receber um redirecionamento amigável:

```json
{
  "source": "/diagnostico-odonto",
  "destination": "/odonto/diagnostico-odonto",
  "permanent": true
}
```

---

## 10. Fontes normativas usadas

- **RDC ANVISA nº 1.002, de 15/12/2025**, publicada no DOU de 16/12/2025. Vigência na publicação; 360 dias para adequação (art. 182), com término em 11/12/2026.
- **RDC 63/2011** — boas práticas de funcionamento dos serviços de saúde.
- **RDC 222/2018** — PGRSS.
- **RDC 611/2022** — radiologia.
- **RDC 50/2002** — instalações não previstas na RDC 1.002.
- **NR 32** — EPI e segurança no trabalho em serviços de saúde.
- **ABNT NBR 7256** — climatização.
- **ABNT NBR 9050** — acessibilidade.

O conteúdo do diagnóstico é orientativo. A palavra final é da Vigilância Sanitária local e do responsável técnico do serviço.

---

## 11. Checklist de lançamento

- [ ] `Code.gs` colado no Apps Script.
- [ ] `setup()` executado e autorizado.
- [ ] App da Web publicado como “Eu” + “Qualquer pessoa”.
- [ ] URL `/exec` colada no `action` do formulário.
- [ ] `testeRapido()` gerou PDF sem erro.
- [ ] Teste real gerou linha na planilha e e-mail na equipe.
- [ ] PDF abre em janela anônima (teste de compartilhamento).
- [ ] Página testada no celular (botões, opções, WhatsApp).
- [ ] Link do diagnóstico adicionado ao site e ao Instagram.
- [ ] Município de atuação na vigilância excluído de qualquer segmentação de anúncio.
