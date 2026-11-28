/* Rentabilidade por escopo (B4): `rentab.escopos.{demais,cripto}` e `rentab.faltando`.
 *
 *   node --test testes/rentab-escopos.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const hoje = FC.datas.hoje();
const dia = (n) => FC.datas.soma(hoje, n);
const perto = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

const compra = (ticker, data, quantidade, preco) =>
  ({ id: `${ticker}${data}`, tipo: "ativo", ticker, data, quantidade, preco, valor: preco == null ? 0 : quantidade * preco });
const ativo = (ticker, classe, preco, item = {}) => ({ ticker, classe, preco, posicao: true, item: { ticker, classe, ...item } });
const monta = (ativos, aportes, { rendaFixa = [], movs = [], valorRebanho = 0 } = {}) =>
  FC.rentab.carteira({ ativos, agro: { valorRebanho } }, { aportes, rendaFixa, agro: { movs, custos: [] } }, null);

// bolsa 1000 → 1200, RF 500 parada, agro 2000 → 2600, cripto 1000 → 2000
const completa = () => monta(
  [ativo("PETR4", "acao", 12), ativo("BTC", "cripto", 200)],
  [compra("PETR4", dia(-400), 100, 10), compra("BTC", dia(-200), 10, 100),
    { id: "rf1", tipo: "caixa", titulo: "CDB", data: dia(-300), valor: 500 }],
  {
    rendaFixa: [{ nome: "CDB", tipo: "prefixado", taxa: 0, valor_aplicado: 0 }],
    movs: [{ id: "m1", data: dia(-100), tipo: "compra", categoria: "bezerro", cabecas: 2, valor_total: 2000, despesas: 0 }],
    valorRebanho: 2600,
  });

test("Demais = bolsa + renda fixa + agro; cripto = classe cripto", () => {
  const r = completa();
  const { demais, cripto } = r.escopos;
  const { bolsa, renda_fixa, agro } = r.classes;
  for (const campo of ["aplicado", "valor_atual", "ganho"]) {
    perto(demais[campo], bolsa[campo] + renda_fixa[campo] + agro[campo]);
    perto(cripto[campo], r.classes.cripto[campo]);
  }
  perto(demais.aplicado, 3500);
  perto(demais.valor_atual, 4300);
  perto(demais.ganho, 800);
  perto(cripto.ganho, 1000);
  perto(demais.peso, 4300 / 6300, 1e-9);
  perto(cripto.peso, 2000 / 6300, 1e-9);
});

test("Dietz e TIR do escopo saem dos fluxos juntos, não da média das classes", () => {
  const { demais, cripto } = completa().escopos;
  const fluxos = [{ data: dia(-400), valor: -1000 }, { data: dia(-300), valor: -500 }, { data: dia(-100), valor: -2000 }];
  perto(demais.periodo_pct, FC.rentab.dietz(fluxos, 4300, hoje), 1e-6);
  perto(demais.xirr, FC.rentab.xirr([...fluxos, { data: hoje, valor: 4300 }]), 1e-6);
  const fc = [{ data: dia(-200), valor: -1000 }];
  perto(cripto.periodo_pct, FC.rentab.dietz(fc, 2000, hoje), 1e-6);
  perto(cripto.xirr, FC.rentab.xirr([...fc, { data: hoje, valor: 2000 }]), 1e-6);
});

test("sem cripto: escopo cripto é null e Demais pesa 100%", () => {
  const r = monta([ativo("PETR4", "acao", 12)], [compra("PETR4", dia(-400), 100, 10)]);
  assert.equal(r.escopos.cripto, null);
  assert.equal(r.escopos.demais.peso, 1);
});

test("faltando: sem custo, sem preço e posição inicial sem data_base; excluídos fora do escopo", () => {
  const inicial = { quantidade: 10, preco_medio: 5, criado_em: dia(-100) };
  const r = monta(
    [ativo("PETR4", "acao", 10), ativo("SEMC3", "acao", 10), ativo("SEMP3", "acao", null),
      ativo("ETH", "cripto", 10, inicial), ativo("ITSA4", "acao", 10, { ...inicial, data_base: dia(-200) })],
    [compra("PETR4", dia(-40), 100, 10), compra("SEMC3", dia(-40), 10, null), compra("SEMP3", dia(-40), 10, 10)]);
  assert.deepEqual([...r.faltando.sem_custo], ["SEMC3"]);
  assert.deepEqual([...r.faltando.sem_preco], ["SEMP3"]);
  assert.deepEqual([...r.faltando.sem_data_base], ["ETH"]);
  perto(r.escopos.demais.aplicado, 1050);
  // sem data_base é só aviso: o ativo continua na conta
  perto(r.escopos.cripto.aplicado, 50);
});
