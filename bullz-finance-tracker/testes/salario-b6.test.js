/* B6 — termos, histórico, banner acessível, tabelas no celular (lê o fonte).
 *
 *   node --test testes/salario-b6.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const fonte = fs.readFileSync(path.join(__dirname, "..", "src/telas/salario.tsx"), "utf8");

test("chips do topo usam Recorrente/Pontual", () => {
  assert.match(fonte, /chipV\("Recorrente"/);
  assert.match(fonte, /chipV\("Pontual"/);
  assert.doesNotMatch(fonte, /chipV\("Fixa"/);
  assert.doesNotMatch(fonte, /chipV\("Extra"/);
});

test("colunas e vazios usam Recorrentes/Pontuais", () => {
  assert.match(fonte, />Recorrentes</);
  assert.match(fonte, />Pontuais</);
  assert.doesNotMatch(fonte, />Extras</);
  assert.match(fonte, /titulo="Nenhum ganho recorrente"/);
  assert.match(fonte, /titulo="Nenhum ganho pontual"/);
});

test("Tipo no histórico é Recorrente/Pontual", () => {
  assert.match(fonte, /i\.tipo === "avulso" \? "Pontual" : "Recorrente"/);
});

test("histórico começa no mês anterior e usa uma Tabela com linhas de grupo", () => {
  assert.ok(fonte.includes("FC.salario.historicoGanhos(ganhos, somaMes(mes, -1))"));
  assert.match(fonte, /\{ grupo: /);
});

test("nenhum Detalhes aberto dentro de outro", () => {
  let prof = 0, max = 0;
  for (const m of fonte.matchAll(/<Detalhes\b[^>]*?(\/)?>|<\/Detalhes>/g)) {
    if (m[0].startsWith("</")) prof--;
    else if (!m[1]) { prof++; max = Math.max(max, prof); }
  }
  assert.ok(max <= 1, `profundidade máxima de Detalhes = ${max}`);
});

test("banner Próximo recebimento é grupo acessível com fraseProximo", () => {
  assert.match(fonte, /accessibilityLabel=\{FC\.salario\.fraseProximo\(/);
  assert.match(fonte, /FC\.salario\.fraseProximo\([^)]*privado\)/);
  assert.match(fonte, /role="group"/);
});

test("minimo={640} só condicionado a estreito", () => {
  assert.doesNotMatch(fonte, /minimo=\{640\}/);
  assert.match(fonte, /minimo=\{estreito \? [^}]*\}/);
});

test("Últimos 6 meses vira Lista de Item no celular", () => {
  const i = fonte.indexOf('titulo="Últimos 6 meses"');
  assert.ok(i >= 0);
  const bloco = fonte.slice(i, i + 2500);
  assert.match(bloco, /estreito\s*\?/);
  assert.match(bloco, /<Lista>[\s\S]*<Item\b/);
});

test("Últimos 6 meses: meta do mês do plano ativo vem de ativo.meta_total", () => {
  const i = fonte.indexOf('titulo="Últimos 6 meses"');
  const bloco = fonte.slice(Math.max(0, i - 2500), i + 3000);
  assert.match(bloco, /h\.mes\s*===\s*ativo\?*\.mes[^\n]*ativo\.meta_total|ativo\.meta_total[^\n]*h\.mes\s*===\s*ativo/);
});
