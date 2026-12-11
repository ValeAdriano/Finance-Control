/* Ganhos do mês e histórico por mês (núcleo, sem MCP).
 *   node --test testes/ganhos-mes.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const fixo = (extra) => ({ tipo: "recorrente", categoria: "salario", fim: null, dia_regra: "dia_fixo", dia_numero: 5, ...extra });
const GANHOS = [
  fixo({ id: "enc", nome: "Emprego antigo", valor: 1000, inicio: "2026-01-01", fim: "2026-03-31" }),
  fixo({ id: "ativo", nome: "Salário", valor: 3000, inicio: "2026-02-01" }),
  fixo({ id: "fut", nome: "Novo contrato", valor: 500, inicio: "2026-12-01" }),
  { id: "av", nome: "Freela", tipo: "avulso", categoria: "extra", valor: 700, inicio: "2026-02-10" },
];
// Array.from: array do realm do teste, não do vm (deepEqual compara protótipo)
const ids = (l) => Array.from(l, (x) => x.id).sort();
const vazio = (l) => assert.equal(l.length, 0);

test("ganhosDoMes: só fixos que valem no mês; encerrado e futuro ficam de fora", () => {
  const r = FC.salario.ganhosDoMes(GANHOS, "2026-06");
  assert.deepEqual(ids(r.fixos), ["ativo"]);
  vazio(r.extras);
});

test("ganhosDoMes: fixo encerrado vale no seu último mês; avulso só no mês da data", () => {
  const r = FC.salario.ganhosDoMes(GANHOS, "2026-02");
  assert.deepEqual(ids(r.fixos), ["ativo", "enc"]);
  assert.deepEqual(ids(r.extras), ["av"]);
  vazio(FC.salario.ganhosDoMes(GANHOS, "2026-03").extras);
});

test("ganhosDoMes: futuro aparece só a partir do início", () => {
  assert.ok(!ids(FC.salario.ganhosDoMes(GANHOS, "2026-11").fixos).includes("fut"));
  assert.ok(ids(FC.salario.ganhosDoMes(GANHOS, "2026-12").fixos).includes("fut"));
});

test("historicoGanhos: ordem decrescente, do mês `ate` ao primeiro com ganho", () => {
  const h = FC.salario.historicoGanhos(GANHOS, "2026-11");
  const meses = Array.from(h, (x) => x.mes);
  assert.deepEqual(meses, [...meses].sort().reverse());
  assert.equal(meses[0], "2026-11");
  assert.equal(meses[meses.length - 1], "2026-01");
  assert.equal(meses.length, 11);
});

test("historicoGanhos: encerrado só nos meses dele; futuro não entra antes de começar", () => {
  const h = FC.salario.historicoGanhos(GANHOS, "2026-12");
  const doMes = (m) => ids(Array.from(h.find((x) => x.mes === m).itens, (i) => i.ganho));
  assert.deepEqual(doMes("2026-01"), ["enc"]);
  assert.deepEqual(doMes("2026-02"), ["ativo", "av", "enc"]);
  assert.deepEqual(doMes("2026-04"), ["ativo"]);
  assert.deepEqual(doMes("2026-12"), ["ativo", "fut"]);
  assert.ok(!h.some((x) => x.mes === "2026-11" && x.itens.some((i) => i.ganho.id === "fut")));
});

test("historicoGanhos: mês sem ganho não aparece", () => {
  const g = [fixo({ id: "a", nome: "A", valor: 100, inicio: "2026-01-01", fim: "2026-01-31" }),
    { id: "b", nome: "B", tipo: "avulso", categoria: "extra", valor: 50, inicio: "2026-04-10" }];
  assert.deepEqual(Array.from(FC.salario.historicoGanhos(g, "2026-05"), (x) => x.mes), ["2026-04", "2026-01"]);
});

test("historicoGanhos: total do mês = soma dos itens = rendaDoMes.total (bruto, sem impostos)", () => {
  for (const m of FC.salario.historicoGanhos(GANHOS, "2026-12")) {
    const renda = FC.salario.rendaDoMes(GANHOS, m.mes, []);
    assert.equal(m.total, renda.total, m.mes);
    assert.equal(m.itens.reduce((s, i) => s + i.valor, 0), m.total, m.mes);
  }
});

test("historicoGanhos: item traz tipo, data de recebimento e valor do mês", () => {
  const h = FC.salario.historicoGanhos(GANHOS, "2026-02");
  const itens = h.find((x) => x.mes === "2026-02").itens;
  const por = (id) => itens.find((i) => i.ganho.id === id);
  assert.equal(por("ativo").tipo, "recorrente");
  assert.equal(por("ativo").data, "2026-02-05");
  assert.equal(por("ativo").valor, 3000);
  assert.equal(por("av").tipo, "avulso");
  assert.equal(por("av").data, "2026-02-10");
  assert.equal(por("av").valor, 700);
});

test("historicoGanhos: sem ganhos, lista vazia", () => {
  vazio(FC.salario.historicoGanhos([], "2026-11"));
});

// proporcional: 3100 desde 16/07 paga 16/31 do mês = 1600 em julho
const PROP = [fixo({ id: "prop", nome: "Estágio", valor: 3100, inicio: "2026-07-16", proporcional: true }),
  { id: "av", nome: "Freela", tipo: "avulso", categoria: "extra", valor: 700, inicio: "2026-07-20" }];

test("ganhosDoMes: itens trazem id e valor_mes igual ao de rendaDoMes (proporcional)", () => {
  const r = FC.salario.ganhosDoMes(PROP, "2026-07");
  const renda = FC.salario.rendaDoMes(PROP, "2026-07", []);
  const doMes = (id) => renda.itens.find((i) => i.id === id).valor_mes;
  assert.equal(r.fixos.length, 1);
  assert.equal(r.fixos[0].id, "prop");
  assert.equal(r.fixos[0].valor, 3100);
  assert.equal(r.fixos[0].valor_mes, 1600);
  assert.equal(r.fixos[0].valor_mes, doMes("prop"));
  assert.equal(r.extras.length, 1);
  assert.equal(r.extras[0].id, "av");
  assert.equal(r.extras[0].valor_mes, 700);
  assert.equal(r.extras[0].valor_mes, doMes("av"));
});

test("historicoGanhos: ganho sem id não quebra e item.ganho é o próprio ganho", () => {
  const g = fixo({ nome: "Sem id", valor: 800, inicio: "2026-01-01" });
  const h = FC.salario.historicoGanhos([g], "2026-02");
  assert.equal(h.length, 2);
  for (const m of h) {
    assert.equal(m.itens.length, 1);
    assert.equal(m.itens[0].ganho.nome, "Sem id");
    assert.equal(m.itens[0].valor, 800);
  }
});
