/* Salário UI/UX, B1: funções puras do núcleo (sem MCP).
 *   node --test testes/salario-b1.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const sit = (desvio, fechado) => FC.planoMensal.situacao({ desvio }, fechado);

test("situacao: falta em plano aberto é cinza, em fechado é vermelho", () => {
  let r = sit(-100, false);
  assert.equal(r.texto, "faltam R$ 100,00"); assert.equal(r.cor, "cinza");
  r = sit(-100, true);
  assert.equal(r.texto, "faltou R$ 100,00"); assert.equal(r.cor, "vermelho");
});

test("situacao: acima e no alvo (limite de 0,5)", () => {
  let r = sit(25.5, false);
  assert.equal(r.texto, "+R$ 25,50 acima"); assert.equal(r.cor, "cinza");
  for (const d of [0, 0.5, -0.5]) { r = sit(d, true); assert.equal(r.texto, "no alvo"); assert.equal(r.cor, "verde"); }
});

test("ROTULO_STATUS", () => {
  const R = FC.planoMensal.ROTULO_STATUS;
  assert.equal(R.rascunho, "não ativado"); assert.equal(R.ativo, "em andamento"); assert.equal(R.fechado, "encerrado");
});

test("ativoDoMes: só status ativo do mês, senão null", () => {
  const ps = [{ id: 1, mes: "2026-12", status: "rascunho" }, { id: 2, mes: "2026-11", status: "ativo" }, { id: 3, mes: "2026-12", status: "ativo" }, { id: 4, mes: "2026-10", status: "fechado" }];
  assert.equal(FC.planoMensal.ativoDoMes(ps, "2026-12").id, 3);
  assert.equal(FC.planoMensal.ativoDoMes(ps, "2026-10"), null);
  assert.equal(FC.planoMensal.ativoDoMes([], "2026-12"), null);
});

test("acaoAportar: sem ação quando não falta, fora do mês corrente, pote ou parcela", () => {
  assert.equal(FC.salario.acaoAportar({ tipo: "ativo", alvo: "PETR4" }, 0.5, true), null);
  assert.equal(FC.salario.acaoAportar({ tipo: "ativo", alvo: "PETR4" }, 0, true), null);
  assert.equal(FC.salario.acaoAportar({ tipo: "ativo", alvo: "PETR4" }, 100, false), null);
  assert.equal(FC.salario.acaoAportar({ tipo: "pote", alvo: "Viagem" }, 100, true), null);
  assert.equal(FC.salario.acaoAportar({ tipo: "parcela", alvo: "Celular" }, 100, true), null);
});

test("acaoAportar: pilar e categoria mandam escolher ativo", () => {
  for (const tipo of ["pilar", "categoria"]) {
    const a = FC.salario.acaoAportar({ tipo, alvo: "rf" }, 100, true);
    assert.equal(a.rotulo, "Escolher ativo"); assert.equal(a.rota, "/aportes"); assert.equal(a.rapido, undefined);
  }
});

test("acaoAportar: ativo vira aporte rápido de ativo", () => {
  const a = FC.salario.acaoAportar({ tipo: "ativo", alvo: "PETR4" }, 321.5, true);
  assert.equal(a.rotulo, "Aportar");
  assert.equal(a.rapido.tipo, "ativo"); assert.equal(a.rapido.nome, "PETR4"); assert.equal(a.rapido.valor, 321.5);
});

test("acaoAportar: renda_fixa e titulo_rf viram aporte rápido de caixa", () => {
  for (const tipo of ["renda_fixa", "titulo_rf"]) {
    const a = FC.salario.acaoAportar({ tipo, alvo: "CDB X" }, 200, true);
    assert.equal(a.rotulo, "Aportar");
    assert.equal(a.rapido.tipo, "caixa"); assert.equal(a.rapido.nome, "CDB X"); assert.equal(a.rapido.valor, 200);
  }
});

test("resumoPlano: percentual com destinos e reinvestimento", () => {
  const d = [1, 2, 3, 4, 5].map((i) => ({ tipo: "categoria", alvo: "c" + i }));
  assert.equal(FC.salario.resumoPlano({ modo: "percentual", percentual: 50, destinos: d, reinvestir_dividendos: true }), "50% da renda · 5 destinos · reinveste dividendos");
});

test("resumoPlano: valor, fixo_mais_sobra, singular e sem reinvestir", () => {
  const d2 = [{ alvo: "a" }, { alvo: "b" }];
  assert.equal(FC.salario.resumoPlano({ modo: "valor", valor: 1000, destinos: d2, reinvestir_dividendos: false }), "R$ 1.000 por mês · 2 destinos");
  assert.equal(FC.salario.resumoPlano({ modo: "fixo_mais_sobra", valor_fixo: 1000, destinos: d2, reinvestir_dividendos: false }), "R$ 1.000 + sobra · 2 destinos");
  assert.equal(FC.salario.resumoPlano({ modo: "valor", valor: 1000, destinos: [{ alvo: "a" }], reinvestir_dividendos: false }), "R$ 1.000 por mês · 1 destino");
});

test("resumoPlano: sem destinos", () => {
  const r = FC.salario.resumoPlano({ modo: "percentual", percentual: 30, destinos: [], reinvestir_dividendos: false });
  assert.equal(r, "30% da renda · nenhum destino definido");
  assert.ok(!r.includes("reinveste"));
});

test("rotuloMesStreak: um texto por estado", () => {
  const f = (estado, investido, meta) => FC.salario.rotuloMesStreak({ mes: "2026-01", estado, investido, meta });
  assert.equal(f("batido", 1000, 1000), "janeiro: meta batida, R$ 1.000 de R$ 1.000");
  assert.equal(f("abaixo", 400, 1000), "janeiro: abaixo da meta, R$ 400 de R$ 1.000");
  assert.equal(f("andamento", 400, 1000), "janeiro: em andamento, R$ 400 de R$ 1.000");
  assert.equal(f("sem_meta", 0, 0), "janeiro: sem meta");
});

const proximo = (data, extra = {}) => ({ ganho: { nome: "Vaga do Carro", tipo: "recorrente", dia_regra: "dia_fixo", dia_numero: 16, ...extra }, valor: 280, data });

test("fraseProximo: em N dias com a regra do dia", () => {
  assert.equal(FC.salario.fraseProximo(proximo("2026-12-16"), "2026-12-11", false),
    "Próximo recebimento: Vaga do Carro de R$ 280,00 em 16/12/2026 (em 5 dias, todo dia 16).");
});

test("fraseProximo: hoje e amanhã", () => {
  assert.match(FC.salario.fraseProximo(proximo("2026-12-11"), "2026-12-11", false), /\(hoje, todo dia 16\)\.$/);
  assert.match(FC.salario.fraseProximo(proximo("2026-12-12"), "2026-12-11", false), /\(amanhã, todo dia 16\)\.$/);
});

test("fraseProximo: avulso sem regra e valor oculto", () => {
  assert.match(FC.salario.fraseProximo(proximo("2026-12-16", { tipo: "avulso" }), "2026-12-11", false), /\(em 5 dias\)\.$/);
  const o = FC.salario.fraseProximo(proximo("2026-12-16"), "2026-12-11", true);
  assert.ok(o.includes("valor oculto")); assert.ok(!o.includes("280"));
});

test("resumoPlano: campos ausentes não geram undefined nem NaN", () => {
  for (const modo of ["percentual", "valor", "fixo_mais_sobra"]) {
    const r = FC.salario.resumoPlano({ modo, destinos: [], reinvestir_dividendos: false });
    assert.doesNotMatch(r, /undefined|NaN/, `${modo}: ${r}`);
  }
});
