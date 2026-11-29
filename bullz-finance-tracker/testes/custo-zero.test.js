/* Cripto recebida de graça (rendimento, airdrop) tem custo zero, não custo pendente.
 *
 *   node --test testes/custo-zero.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const dia = (n) => FC.datas.soma(FC.datas.hoje(), n);
const op = (n, quantidade, preco, valor) => ({ tipo: "ativo", ticker: "BTC", data: dia(n), quantidade, preco, valor });
const item = { ticker: "BTC", classe: "cripto" };
const compra = op(-40, 10, 100, 1000);
// formato do importador (Binance · rendimentos): preco 0, sem valor
const premio = op(-30, 10, 0, 0);
const avalia = (...aportes) => FC.rentab.avaliaAtivo(item, aportes, 100);

test("compra com preço 0 é custo zero: ativo fica na rentabilidade", () => {
  const r = avalia(compra, premio);
  assert.equal(r.sem_custo, false);
  assert.equal(r.aplicado, 1000);
  assert.equal(r.ganho, 1000);
});

test("compra sem preço e sem valor continua sem custo", () => {
  for (const preco of [null, ""]) {
    const r = avalia(compra, op(-30, 10, preco, 0));
    assert.equal(r.sem_custo, true);
    assert.equal(r.aplicado, null);
  }
});

test("venda com preço 0 e valor 0 continua sem preço", () => {
  assert.equal(avalia(compra, op(-10, -5, 0, 0)).sem_preco, true);
});

test("posição: recompensa dilui o preço médio, sem custo estimado", () => {
  const reg = FC.carteira.consolidadoPorTicker([compra, premio]).BTC;
  const p = FC.carteira.posicao(item, 100, reg);
  assert.equal(p.preco_medio, 50);
  assert.equal(p.custo, 1000);
  assert.equal(p.custo_estimado, false);
});

test("IR: venda após recompensa usa o preço médio diluído", () => {
  const [v] = FC.ir.vendas({ ativos: [item], aportes: [compra, premio, op(-10, -20, 100, -2000)] });
  assert.equal(v.ganho, 1000);
});

test("100% grátis: custo é zero, não pendente (posição, rentabilidade, venda)", () => {
  const p = FC.carteira.posicao(item, 100, FC.carteira.consolidadoPorTicker([premio]).BTC);
  assert.equal(p.custo, 0);
  assert.equal(p.preco_medio, 0);
  assert.equal(p.resultado, 1000);
  assert.equal(p.variacao, null);

  const r = avalia(premio);
  assert.equal(r.sem_custo, false);
  assert.ok(Object.is(r.aplicado, 0), "sem -0");
  assert.equal(r.ganho, 1000);

  const [v] = FC.ir.vendas({ ativos: [item], aportes: [premio, op(-10, -10, 100, -1000)] });
  assert.equal(v.sem_custo, false);
  assert.equal(v.ganho, 1000);
});

test("IR: venda de compra sem preço continua sem custo", () => {
  const [v] = FC.ir.vendas({ ativos: [item], aportes: [op(-30, 10, null, 0), op(-10, -10, 100, -1000)] });
  assert.equal(v.sem_custo, true);
});
