/* B4 — Guia do mês ligado na tela Salário (lê o fonte; o .tsx não roda no Node).
 *
 *   node --test testes/salario-b4.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const fonte = fs.readFileSync(path.join(__dirname, "..", "src/telas/salario.tsx"), "utf8");
const ini = fonte.indexOf('<Secao titulo="Guia do mês"');
const guiaSecao = ini < 0 ? "" : fonte.slice(ini, fonte.indexOf("</Secao>", ini));

test("a seção Guia do mês existe", () => assert.ok(guiaSecao, "Secao Guia do mês não encontrada"));

test("calcula o plano ativo do mês", () => {
  assert.match(fonte, /const ativo\s*=\s*FC\.planoMensal\.ativoDoMes\(\s*b\.planosMensais\s*\|\|\s*\[\]\s*,\s*mes\s*\)/);
});

test("com plano ativo, o Guia do mês usa <CartaoMes ... guia> com dividendos", () => {
  assert.match(guiaSecao, /ativo\s*\?[\s\S]*<CartaoMes\b[^>]*\bp=\{ativo\}[^>]*\bguia\b[^>]*\bdividendos=\{/);
});

test("PlanosMensais omite o plano ativo", () => {
  assert.match(fonte, /<PlanosMensais\b[^>]*\bomitir=\{ativo\?\.id\}/);
});

test("botão por destino do Guia calculado usa acaoAportar e variante sec com rotuloA11y", () => {
  assert.match(guiaSecao, /FC\.salario\.acaoAportar\(/);
  assert.match(guiaSecao, /<Botao\b(?=[^>]*variante="sec")(?=[^>]*rotuloA11y=)[^>]*>/);
});

test("mantém os estados vazios", () => {
  assert.ok(guiaSecao.includes("Monte o seu plano"));
  assert.ok(guiaSecao.includes("Cadastre seus ganhos"));
});

test("não restou o botão antigo com aportarRapido direto", () => {
  assert.ok(!fonte.includes("<Botao pequeno onPress={() => FC.aportarRapido"));
});

test("topo: Investir e Sobra para gastar vêm do plano ativo, não de guia direto", () => {
  assert.match(fonte, /const investir\s*=\s*ativo\s*\?/);
  assert.match(fonte, /Investir <\/Text><Rs[^>]*>\{FC\.fmt\.brlTexto\(investir\)\}/);
  const chip = fonte.match(/chipV\("Sobra para gastar",[^\n]*/)[0];
  assert.match(chip, /ativo\s*\?[^:]*\binvestir\b[^:]*:[^\n]*guia\.sobra_renda/, "sem plano ativo deve usar guia.sobra_renda; investir só no ramo ativo");
});
