/* Excluir plano mensal: só rascunho ou ativo (núcleo, sem MCP).
 *   node --test testes/excluir-plano.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();

test("rascunho pode ser excluído", () => {
  assert.equal(FC.planoMensal.podeExcluir({ id: "p1", mes: "2026-02", status: "rascunho" }), true);
});

test("ativo pode ser excluído", () => {
  assert.equal(FC.planoMensal.podeExcluir({ id: "p1", mes: "2026-02", status: "ativo" }), true);
});

test("fechado é histórico e não pode ser excluído", () => {
  assert.equal(FC.planoMensal.podeExcluir({ id: "p1", mes: "2026-01", status: "fechado" }), false);
});

test("plano sem status ou ausente não pode ser excluído", () => {
  assert.equal(FC.planoMensal.podeExcluir({ id: "p1", mes: "2026-02" }), false);
  assert.equal(FC.planoMensal.podeExcluir(null), false);
});
