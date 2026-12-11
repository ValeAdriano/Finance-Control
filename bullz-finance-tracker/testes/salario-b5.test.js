/* B5 — "Seu plano" vira resumo + edição em folha (lê o fonte; o .tsx não roda no Node).
 *
 *   node --test testes/salario-b5.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const fonte = fs.readFileSync(path.join(__dirname, "..", "src/telas/salario.tsx"), "utf8");
// trecho de uma função de topo: do início até a próxima declaração de topo
const trecho = (re) => {
  const m = re.exec(fonte);
  if (!m) return "";
  const resto = fonte.slice(m.index + m[0].length);
  const fim = resto.search(/\n(?:export )?(?:function|const) /);
  return fonte.slice(m.index, m.index + m[0].length + (fim < 0 ? resto.length : fim));
};
const cartao = trecho(/function CartaoPlano\(/);
const form = trecho(/function FormPlano\(/);
const folhaPlano = trecho(/export function formPlano\(/);

test("CartaoPlano mostra resumoPlano e botão Editar plano (sec) que abre formPlano", () => {
  assert.ok(cartao, "CartaoPlano não encontrado");
  assert.match(cartao, /<Cartao>/);
  assert.match(cartao, /Seu plano/);
  assert.match(cartao, /FC\.salario\.resumoPlano\(/);
  assert.match(cartao, /<Botao\b[^>]*variante="sec"[^>]*>\s*Editar plano\s*<\/Botao>/);
  assert.match(cartao, /formPlano\(\s*plano\s*,\s*ganhos\s*\)/);
});

test("o cartão não carrega mais o formulário (sem Seletor de destino nem Salvar plano)", () => {
  assert.doesNotMatch(cartao, /Salvar plano/);
  assert.doesNotMatch(cartao, /<Seletor\b/);
});

test("FormPlano existe no padrão de FormGanho: useSujo e FormPlano.salvar Map", () => {
  assert.match(fonte, /function FormPlano\(\s*\{\s*plano\s*,\s*ganhos\s*,\s*api\s*\}/);
  assert.match(form, /useSujo\(/);
  assert.match(fonte, /FormPlano\.salvar\s*=\s*new Map<number,\s*\(\)\s*=>\s*Promise<void>>\(\)/);
  assert.match(form, /FormPlano\.salvar\.set\(\s*api\.id/);
});

test("formPlano abre ui.folha com FormPlano e rodapé Cancelar/Salvar", () => {
  assert.ok(folhaPlano, "export function formPlano não encontrada");
  assert.match(folhaPlano, /ui\.folha\(/);
  assert.match(folhaPlano, /<FormPlano\b/);
  assert.match(folhaPlano, /Cancelar/);
  assert.match(folhaPlano, /FormPlano\.salvar\.get\(\s*api\.id\s*\)/);
  assert.match(folhaPlano, /^\s*sujo,/m);
});

test("salvar ok fecha a folha e só depois chama depoisDeMudar; validação de 100% mantida", () => {
  assert.match(form, /api\.fechar\(\)[\s\S]*depoisDeMudar\(/);
  assert.match(form, /ajuste para 100%/);
  assert.match(form, /FC\.db\.gravaPrefs\(\s*\{\s*plano/);
});

test("textos: Adicionar destino, renda recorrente, Título de renda fixa", () => {
  assert.match(fonte, />\s*Adicionar destino\s*<\/Botao>/);
  assert.doesNotMatch(fonte, />\s*Destino\s*<\/Botao>/);
  assert.match(fonte, /renda recorrente/);
  assert.doesNotMatch(fonte, /renda fixa mensal/);
  assert.match(fonte, /rotulo:\s*"Título de renda fixa"/);
  assert.doesNotMatch(fonte, /rotulo:\s*"Renda fixa"/);
});

test("exemplo usa pilaresLigados()[0]?.nome, não Real Estate fixo", () => {
  assert.match(fonte, /FC\.pilaresLigados\(\)\[0\]\?\.nome/);
  assert.doesNotMatch(fonte, /25% em Real Estate/);
});

test("dica Fixo + sobra fica sempre visível (fora de ramo condicional)", () => {
  const txt = "Fixo + sobra: um valor fixo todo mês e, no fechamento, o que sobrar da renda depois de impostos e despesas.";
  const i = form.indexOf(txt);
  assert.ok(i >= 0, "texto da dica não encontrado em FormPlano");
  const antes = form.slice(Math.max(0, i - 200), i);
  assert.doesNotMatch(antes, /modo\s*===\s*"fixo_mais_sobra"\s*(\?|&&)/);
});

test("dica de Pilar usa o nome de pilaresLigados() ou não cita exemplo fixo", () => {
  assert.match(form, /Pilar: um grupo inteiro/);
  assert.match(form, /você escolhe o ativo na hora de aportar\. Ativo\/Título: um investimento específico\./);
  assert.doesNotMatch(form, /ex\.: Ações/);
});

test("CartaoPlano não é remontado por key={JSON.stringify}", () => {
  assert.doesNotMatch(fonte, /<CartaoPlano[^>]*key=\{JSON\.stringify/);
});
