# Automações — índice

Onde vive cada automação ligada a este site. A regra: **o script fica junto da página que ele atende** (facilita achar e evita vínculo errado); esta pasta é só o índice.

| Automação | Onde está o código | Onde roda | O que faz |
|---|---|---|---|
| Diagnóstico odonto (relatório) | `../odonto/apps-script/Code.gs` (+ `README.md` e `sincronizar-score.js` na mesma pasta) | Google Apps Script, conta legalsanitybrasil@gmail.com | Recebe as respostas de `/odonto/diagnostico-odonto`, gera relatório (Doc/PDF/DOCX), registra lead na planilha e avisa a equipe por e-mail |
| Diagnóstico ILPI | Fora deste repositório (Apps Script já implantado) | Google Apps Script | Recebe `/ilpi/diagnostico-ilpi`, gera relatório e registra na planilha "Diagnóstico ILPI - Respostas" |
| Notificação de lead odonto (página) | Dentro de `../odonto/diagnostico-odonto.html` | Web3Forms | E-mail imediato para a equipe a cada resposta, com Ref e código do relatório |

## Ao criar automação nova

1. Código na pasta do segmento que ela atende (ex.: `estetica/apps-script/`), com README de implantação.
2. Linha nova nesta tabela.
3. Nunca colar token/senha em arquivo do repositório — ele é público.
