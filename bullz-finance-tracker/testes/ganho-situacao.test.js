/* Situação do ganho no mês: "encerrado", "futuro" ou null (núcleo, sem MCP).
 *   node --test testes/ganho-situacao.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const MES = "2026-12";
const ganho = (extra) => ({ id: "g1", nome: "Salário", categoria: "salario", tipo: "recorrente", valor: 1000, inicio: "2026-01-01", fim: null, ...extra });

test("ganho ativo: sem situação", () => {
  assert.equal(FC.salario.situacaoNoMes(ganho({}), MES), null);
});

test("fim em mês anterior: encerrado", () => {
  assert.equal(FC.salario.situacaoNoMes(ganho({ fim: "2026-06-30" }), MES), "encerrado");
});

test("início em mês futuro: futuro", () => {
  assert.equal(FC.salario.situacaoNoMes(ganho({ inicio: "2027-01-01" }), MES), "futuro");
});

test("fim no próprio mês: ainda vale, sem situação", () => {
  assert.equal(FC.salario.situacaoNoMes(ganho({ fim: "2026-12-05" }), MES), null);
});

test("avulso do mês, sem fim: sem situação", () => {
  assert.equal(FC.salario.situacaoNoMes(ganho({ tipo: "avulso", inicio: "2026-12-10" }), MES), null);
});

test("início no último dia do próprio mês (2026-12-31): sem situação", () => {
  assert.equal(FC.salario.situacaoNoMes(ganho({ inicio: "2026-12-31" }), MES), null);
});

test("fim no mês anterior (2026-11-30): encerrado", () => {
  assert.equal(FC.salario.situacaoNoMes(ganho({ fim: "2026-11-30" }), MES), "encerrado");
});

test("data_ultimo_pagamento ganha de fim: encerrado mesmo com fim futuro", () => {
  assert.equal(FC.salario.situacaoNoMes(ganho({ data_ultimo_pagamento: "2026-11-15", fim: "2027-06-30" }), MES), "encerrado");
});

test("recorrente: valeNoMes === (situacaoNoMes === null) em vários meses", () => {
  const ganhos = [
    ganho({}),
    ganho({ inicio: "2026-12-31" }),
    ganho({ inicio: "2027-01-01" }),
    ganho({ fim: "2026-11-30" }),
    ganho({ fim: "2026-12-05" }),
    ganho({ data_ultimo_pagamento: "2026-11-15", fim: "2027-06-30" }),
    ganho({ inicio: "2026-03-10", fim: "2026-09-30" }),
  ];
  const meses = ["2025-12", "2026-01", "2026-03", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-06", "2027-07"];
  for (const g of ganhos) for (const m of meses) {
    assert.equal(FC.salario.valeNoMes(g, m), FC.salario.situacaoNoMes(g, m) === null, `${JSON.stringify(g)} em ${m}`);
  }
});
