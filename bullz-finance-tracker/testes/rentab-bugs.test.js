/* Bugs da rentabilidade (fase 1).
 *
 *   node --test testes/rentab-bugs.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const hoje = FC.datas.hoje();
const dia = (n) => FC.datas.soma(hoje, n);
const perto = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

// 100 ações compradas a R$ 10 + R$ 500 que entraram de fora num pote
function serieComPote(precoHoje) {
  const base = {
    ativos: [{ ticker: "PETR4", classe: "acao" }],
    aportes: [{ id: "a1", tipo: "ativo", ticker: "PETR4", data: dia(-40), quantidade: 100, preco: 10, valor: 1000 }],
    rendaFixa: [], agro: { movs: [], custos: [] },
    potes: [{ id: "p1", nome: "Livre", tipo: "livre" }],
    potesMovs: [{ pote_id: "p1", data: dia(-20), valor: 500 }],
  };
  const prefs = { agro: FC.PADRAO_AGRO, proventos: FC.PADRAO_PROVENTOS };
  // valorHoje = patrimônio do topo, que inclui o saldo externo do pote
  const patrimonio = 100 * precoHoje + 500;
  // fechamentos parados em R$ 10; o preço de agora chega por valorHoje
  const mercado = { historicos: { PETR4: { precos: [[dia(-40), 10]] } } };
  return FC.rentab.serieDiaria(base, mercado, null, prefs, patrimonio, []).pontos;
}
const twrRv = (pontos) => FC.rentab.twr(pontos.map((p) => p.partes.rv));

test("pote não conta como rendimento no TWR", () => {
  const p = serieComPote(10);
  perto(twrRv(p), 0);
  perto(FC.rentab.twr(p), 0);
});

test("com pote, a variação de cotação de hoje continua na renda variável", () => {
  perto(twrRv(serieComPote(11)), 10);
});

// 100 ações compradas a R$ 10, cotação parada; devolve os pontos da série
function serie({ aportes = [], potesMovs, patrimonio }) {
  const base = {
    ativos: [{ ticker: "PETR4", classe: "acao" }],
    aportes: [{ id: "a1", tipo: "ativo", ticker: "PETR4", data: dia(-40), quantidade: 100, preco: 10, valor: 1000 }, ...aportes],
    rendaFixa: [], agro: { movs: [], custos: [] },
    potes: [{ id: "p1", nome: "Livre", tipo: "livre" }, { id: "p2", nome: "Reserva", tipo: "reserva_emergencia" }],
    potesMovs,
  };
  const prefs = { agro: FC.PADRAO_AGRO, proventos: FC.PADRAO_PROVENTOS };
  const mercado = { historicos: { PETR4: { precos: [[dia(-40), 10]] } } };
  return FC.rentab.serieDiaria(base, mercado, null, prefs, patrimonio, []).pontos;
}
const semRendimento = (p) => {
  perto(twrRv(p), 0);
  perto(FC.rentab.twr(p), 0);
};
// venda de 50 ações indo para o pote
const vendaParaPote = (data) => serie({
  aportes: [{ id: "v1", tipo: "ativo", ticker: "PETR4", data, quantidade: -50, preco: 10, valor: -500, movimento_interno_id: "m1" }],
  potesMovs: [{ pote_id: "p1", data, valor: 500, movimento_interno_id: "m1" }],
  patrimonio: 1000,
});

test("movimento de pote com data futura não vira rendimento", () => {
  semRendimento(serie({ potesMovs: [{ pote_id: "p1", data: dia(5), valor: 500 }], patrimonio: 1500 }));
});

test("venda de ativo para o pote não rende nem conta duas vezes", () => {
  const p = vendaParaPote(dia(-10));
  semRendimento(p);
  perto(p.at(-1).valor, 1000);
  perto(p.at(-1).fluxo, 1000);
});

test("venda para o pote com data futura: as duas pernas entram hoje", () => {
  const p = vendaParaPote(dia(5));
  semRendimento(p);
  perto(p.at(-1).partes.rv.valor, 500);
  perto(p.at(-1).fluxo, 1000);
});

test("transferência entre potes não rende", () => {
  const p = serie({
    potesMovs: [
      { pote_id: "p1", data: dia(-20), valor: 500 },
      { pote_id: "p1", data: dia(-10), valor: -200, transferencia_id: "t1" },
      { pote_id: "p2", data: dia(-10), valor: 200, transferencia_id: "t1" },
    ],
    patrimonio: 1500,
  });
  semRendimento(p);
  perto(p.at(-1).valor, 1500);
  perto(p.at(-1).fluxo, 1500);
});

// PETR4 com preço + compra de R$ 1.000 em XPTO3, sem histórico nem spot
function serieSemPreco(precoPetr) {
  const base = {
    ativos: [{ ticker: "PETR4", classe: "acao" }, { ticker: "XPTO3", classe: "acao" }],
    aportes: [
      { id: "a1", tipo: "ativo", ticker: "PETR4", data: dia(-40), quantidade: 100, preco: 10, valor: 1000 },
      { id: "a2", tipo: "ativo", ticker: "XPTO3", data: dia(-20), quantidade: 100, preco: 10, valor: 1000 },
    ],
    rendaFixa: [], agro: { movs: [], custos: [] },
  };
  const prefs = { agro: FC.PADRAO_AGRO, proventos: FC.PADRAO_PROVENTOS };
  const mercado = { historicos: { PETR4: { precos: [[dia(-40), 10], [dia(-10), precoPetr]] } } };
  // o patrimônio do topo não tem como somar o ativo sem preço
  return FC.rentab.serieDiaria(base, mercado, null, prefs, 100 * precoPetr, []).pontos;
}

test("ativo sem preço não derruba o TWR e marca a série como incompleta", () => {
  const p = serieSemPreco(10);
  perto(twrRv(p), 0);
  perto(FC.rentab.twr(p), 0);
  assert.equal(p.at(-1).incompleto, true);
});

test("com um ativo sem preço, os outros continuam rendendo certo", () => {
  const p = serieSemPreco(11);
  perto(twrRv(p), 10);
  perto(FC.rentab.twr(p), 10);
  assert.equal(p.at(-1).incompleto, true);
});

test("spot zerado em ativo com histórico: sai da série, não vira -100%", () => {
  const base = {
    ativos: [{ ticker: "PETR4", classe: "acao" }],
    aportes: [{ id: "a1", tipo: "ativo", ticker: "PETR4", data: dia(-40), quantidade: 100, preco: 10, valor: 1000 }],
    rendaFixa: [], agro: { movs: [], custos: [] },
  };
  const prefs = { agro: FC.PADRAO_AGRO, proventos: FC.PADRAO_PROVENTOS };
  const mercado = { historicos: { PETR4: { precos: [[dia(-40), 10]] } }, spot: { PETR4: { preco: 0 } } };
  // o topo exclui a cotação quebrada
  const p = FC.rentab.serieDiaria(base, mercado, null, prefs, 0, []).pontos;
  perto(twrRv(p), 0);
  perto(FC.rentab.twr(p), 0);
  assert.equal(p.at(-1).incompleto, true);
});

// compra de R$ 500 e venda total sem preço nem valor informados
const vendaSemPreco = () => ({
  ativos: [{ ticker: "PETR4", classe: "acao" }],
  aportes: [
    { id: "a1", tipo: "ativo", ticker: "PETR4", data: dia(-40), quantidade: 50, preco: 10, valor: 500 },
    { id: "v1", tipo: "ativo", ticker: "PETR4", data: dia(-10), quantidade: -50, preco: null, valor: 0 },
  ],
  rendaFixa: [], agro: { movs: [], custos: [] },
});

test("venda sem preço não vale zero: sem ganho de -500, ativo excluído como sem_preco", () => {
  const base = vendaSemPreco();
  const dados = { ativos: [{ ticker: "PETR4", classe: "acao", preco: 10, item: base.ativos[0] }], agro: { valorRebanho: 0 } };
  const r = FC.rentab.carteira(dados, base, null);
  const a = r.ativos[0];
  assert.deepEqual([...a.realizados.map((x) => x.ganho)], [null]);
  assert.equal(a.sem_preco, true);
  assert.equal(a.aplicado, null);
  assert.equal(a.ganho, null);
  assert.deepEqual([...r.sem_preco], ["PETR4"]);
  assert.equal(r.total, null);
});

test("venda sem preço não vira queda no TWR", () => {
  const prefs = { agro: FC.PADRAO_AGRO, proventos: FC.PADRAO_PROVENTOS };
  const mercado = { historicos: { PETR4: { precos: [[dia(-40), 10]] } } };
  const p = FC.rentab.serieDiaria(vendaSemPreco(), mercado, null, prefs, 0, []).pontos;
  perto(twrRv(p), 0);
  perto(FC.rentab.twr(p), 0);
});
