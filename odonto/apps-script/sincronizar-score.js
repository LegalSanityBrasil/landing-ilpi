// Mantém o score do modo local (sem backend) sincronizado com o Code.gs.
//
// O Code.gs é a fonte única das perguntas. Este script lê `QUESTIONS` de lá,
// gera o bloco `QD` e regrava entre os marcadores da página.
//
// Uso: node sincronizar-score.js
//      node sincronizar-score.js --check   (só confere, não grava)
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const codeGs = path.join(dir, 'Code.gs');
const pagina = path.join(dir, '..', 'diagnostico-odonto.html');
const INICIO = '/* INICIO QD — gerado por apps-script/sincronizar-score.js a partir do Code.gs */';
const FIM = '/* FIM QD */';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, ' ')
    .trim();
}

const src = fs.readFileSync(codeGs, 'utf8');
const base = new Function(src + '\nreturn { QUESTIONS: QUESTIONS, SECOES: SECOES };')();
const questions = base.QUESTIONS;

const linhas = questions.map(function (q) {
  const artigo = String(q.artigo || '').replace(/^RDC 1\.002\/2025,\s*/, '');
  const opcoes = Object.keys(q.opcoes).map(function (k) { return k + ':' + q.opcoes[k].score; }).join(',');
  return "    " + q.id + ":{p:" + q.peso + ",c:" + (q.critica ? 1 : 0) +
    ",a:'" + esc(artigo) + "',t:'" + esc(q.titulo) + "',r:'" + esc(q.recomendacao) +
    "',o:{" + opcoes + "}}";
}).join(',\n');

const bloco = '  ' + INICIO + '\n  var QD = {\n' + linhas + '\n  };\n  ' + FIM;

let html = fs.readFileSync(pagina, 'utf8');
const marcado = new RegExp('[ \\t]*' + INICIO.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + FIM.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const legado = /  var QD = \{[\s\S]*?\n  \};/;

if (marcado.test(html)) {
  html = html.replace(marcado, bloco);
} else if (legado.test(html)) {
  html = html.replace(legado, bloco);
} else {
  console.error('Não encontrei o bloco QD na página. Verifique o marcador.');
  process.exit(1);
}

if (process.argv.indexOf('--check') !== -1) {
  const atual = fs.readFileSync(pagina, 'utf8');
  const igual = atual.replace(/\r\n/g, '\n') === html.replace(/\r\n/g, '\n');
  console.log(igual ? 'sincronizado' : 'desatualizado — rode sem --check');
  process.exit(igual ? 0 : 1);
}

fs.writeFileSync(pagina, html, 'utf8');
console.log('QD atualizado com ' + questions.length + ' perguntas (' + bloco.length + ' bytes).');
