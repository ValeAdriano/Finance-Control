/* Venda sem preço e sem valor não vale zero no IR.
 *
 *   node --test testes/ir-venda-sem-preco.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const op = (data, quantidade, preco, valor = quantidade * (preco || 0)) => ({ tipo: "ativo", ticker: "PETR4", data, quantidade, preco, valor });
const base = (...aportes) => ({ ativos: [{ ticker: "PETR4", classe: "acao_br" }], aportes, parametros: [] });
const apura = (b) => FC.ir.apura(b, { ano: 2026, temTabela: false });

test("venda sem preço: sem ganho nem compensação, sinalizada com sem_preco", () => {
  const r = apura(base(op("2026-01-10", 50, 10), op("2026-02-10", -50, null)));
  const fev = r.meses.find((m) => m.mes === "2026-02");
  assert.equal(fev.vendas[0].sem_preco, true);
  assert.equal(fev.vendas[0].ganho, null);
  assert.equal(fev.ganho.acoes, 0);
  assert.equal(r.prejuizos.comum, 0);
});

test("venda sem preço baixa a quantidade; a venda válida seguinte apura certo", () => {
  // restam 25 a R$ 10 + 25 a R$ 20: preço médio 15
  const r = apura(base(op("2026-01-10", 50, 10), op("2026-02-10", -25, null), op("2026-03-10", 25, 20), op("2026-04-10", -50, 16)));
  const abr = r.meses.find((m) => m.mes === "2026-04");
  assert.equal(abr.ganho.acoes, 50);
  assert.equal(r.prejuizos.comum, 0);
});

test("venda com valor e sem preço deriva o preço", () => {
  const [v] = FC.ir.vendas(base(op("2026-01-10", 50, 10), op("2026-02-10", -50, null, -600)));
  assert.equal(v.ganho, 100);
  assert.ok(!v.sem_preco);
});

test("mês com venda sem preço sai marcado como incompleto, com aviso", () => {
  const r = apura(base(op("2026-01-10", 50, 10), op("2026-02-10", -25, null), op("2026-03-10", -25, 12)));
  const m = (x) => r.meses.find((y) => y.mes === x);
  assert.equal(m("2026-02").incompleto, true);
  assert.match(m("2026-02").aviso, /sem preço/);
  assert.equal(m("2026-02").vendas[0].valor_venda, null);
  assert.ok(!m("2026-03").incompleto);
});

test("tela de IR e CSV (impostos.irpf): venda sem preço fica nula e gera aviso", () => {
  const r = FC.impostos.irpf(base(op("2026-01-10", 50, 10), op("2026-02-10", -25, null), op("2026-03-10", -25, null, -300)), null, 2026, { ix: null });
  const [semPreco, comValor] = r.vendas;
  assert.deepEqual([semPreco.preco, semPreco.total, semPreco.ganho], [null, null, null]);
  assert.deepEqual([comValor.preco, comValor.ganho], [12, 50]);
  assert.ok(r.avisos.some((a) => /sem preço em 02\/2026/.test(a)));
  assert.ok(!r.avisos.some((a) => /sem preço em 03\/2026/.test(a)));
});
