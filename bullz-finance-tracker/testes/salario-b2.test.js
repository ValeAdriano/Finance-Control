/* Salário B2 — o cartão do mês vira o Guia (planos-mensais.tsx).
 *
 *   node --test testes/salario-b2.test.js
 *
 * O .tsx não roda no Node: confere o fonte. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const fonte = fs.readFileSync(path.join(__dirname, "..", "src/telas/comum/planos-mensais.tsx"), "utf8");

test("B2 · usa o núcleo: situacao, ROTULO_STATUS, acaoAportar", () => {
  for (const s of ["FC.planoMensal.situacao(", "ROTULO_STATUS", "acaoAportar("]) assert.ok(fonte.includes(s), s);
  assert.doesNotMatch(fonte, /function situacao\(/, "situacao local removida");
});

test("B2 · CartaoMes exportado, com guia e dividendos; PlanosMensais aceita omitir", () => {
  assert.match(fonte, /export function CartaoMes\(\{ p, e, guia, dividendos \}/);
  assert.match(fonte, /omitir/);
  assert.match(fonte, /id === omitir|id !== omitir/, "exclui o plano omitido dos abertos");
});

test("B2 · fora o gráfico, o texto antigo e o status cru", () => {
  assert.doesNotMatch(fonte, /Grafico12/);
  assert.doesNotMatch(fonte, /Divisão do que entrou/);
  assert.doesNotMatch(fonte, /\{p\.status\}<\/Pilula>/, "status cru na Pilula");
  assert.match(fonte, /Divisão do que foi aportado/);
});

test("B2 · reconstruído ganha o texto acessível", () => {
  assert.match(fonte, /recriado a partir dos aportes/);
});

const bloco = (fonte.match(/\{guia \? \(\s*(<Kpis>[\s\S]*?<\/Kpis>)\s*\) : \(/) || [])[1] || "";

test("B2 · com guia: <Kpis> no ramo guia com Investir no mês, Já aportado no plano e Falta", () => {
  assert.ok(bloco, "ramo `guia ? (<Kpis>…</Kpis>) : (` existe");
  for (const s of ["Investir no mês", "Já aportado no plano", "Falta"]) assert.ok(bloco.includes(`rotulo="${s}"`), s);
  assert.ok(fonte.includes("de dividendos do mês para reinvestir"));
});

test("B2 · linhaMeta não é renderizada no ramo guia", () => {
  assert.ok(!bloco.includes("linhaMeta"));
  assert.match(fonte, /\{guia \? null : <T[^\n]*\{linhaMeta\}<\/T>\}/);
});

test("B2 · acaoAportar recebe terceiro argumento com !fechado", () => {
  assert.match(fonte, /acaoAportar\([^,()]+,\s*[^,]+,\s*!fechado\b[^;\n]*\)/);
});

test("B2 · omitir é seguro para id ausente", () => {
  assert.match(fonte, /omitir == null \|\||omitir === undefined \|\|/);
});

test("B2 · botões por destino: variante sec e rótulo acessível com o destino", () => {
  const m = fonte.match(/<Botao variante="sec"[^\n]*acao\.rotulo[^\n]*<\/Botao>/);
  assert.ok(m, "botão do destino");
  assert.match(m[0], /rotuloA11y=\{`[^`]*\$\{[^`]*\} em \$\{/, "rotuloA11y com `… em <destino>`");
});
