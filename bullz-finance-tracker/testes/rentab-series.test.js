/* Série separada em cripto e demais (B5) e a opção `partes` do desempenho.
 *
 *   node --test testes/rentab-series.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const hoje = FC.datas.hoje();
const dia = (n) => FC.datas.soma(hoje, n);
const perto = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

const aporte = (id, ticker, data, quantidade, preco) => ({ id, tipo: "ativo", ticker, data, quantidade, preco, valor: quantidade * preco });
const PETR = { ticker: "PETR4", classe: "acao" }, BTC = { ticker: "BTC", classe: "cripto" };
function serie({ ativos, aportes, spot = {}, valorHoje = null, pagamentos = [] }) {
  const base = { ativos, aportes, rendaFixa: [], agro: { movs: [], custos: [] } };
  const prefs = { agro: FC.PADRAO_AGRO, proventos: FC.PADRAO_PROVENTOS };
  const historicos = { PETR4: { precos: [[dia(-40), 10]] }, BTC: { precos: [[dia(-40), 100], [dia(-10), 120]] } };
  return FC.rentab.serieDiaria(base, { historicos, spot }, null, prefs, valorHoje, pagamentos).pontos;
}
const somaRv = (pontos) => {
  for (const p of pontos) {
    const { rv, rv_cripto, rv_demais } = p.partes;
    perto(rv_cripto.valor + rv_demais.valor, rv.valor, 1e-6);
    perto(rv_cripto.fluxo + rv_demais.fluxo, rv.fluxo, 1e-6);
  }
};
const mista = (extra) => serie({
  ativos: [PETR, BTC],
  aportes: [aporte("a1", "PETR4", dia(-40), 100, 10), aporte("a2", "BTC", dia(-30), 2, 100), aporte("v1", "BTC", dia(-5), -1, 120)],
  pagamentos: [{ ticker: "PETR4", status: "pago", valor: 50, pagamento: dia(-15), origem: "p1" }],
  ...extra,
});

test("cripto + demais == rv em cada ponto, com venda e provento", () => {
  const p = mista();
  somaRv(p);
  perto(p.at(-1).partes.rv_cripto.valor, 120);
  perto(p.at(-1).partes.rv_cripto.fluxo, 80);
  perto(p.at(-1).partes.rv_demais.valor, 1000);
  perto(p.at(-1).partes.rv_demais.fluxo, 950);
});

test("preço de agora da cripto não vaza para os demais no ponto de hoje", () => {
  const p = mista({ spot: { BTC: { preco: 150 } }, valorHoje: 1150 });
  somaRv(p);
  perto(p.at(-1).partes.rv_cripto.valor, 150);
  perto(p.at(-1).partes.rv_demais.valor, 1000);
});

test("só cripto: o ajuste do ponto de hoje fica todo na cripto", () => {
  const p = serie({ ativos: [BTC], aportes: [aporte("a2", "BTC", dia(-30), 2, 100)], valorHoje: 300 });
  somaRv(p);
  perto(p.at(-1).partes.rv_cripto.valor, 300);
  perto(p.at(-1).partes.rv_demais.valor, 0);
});

// ---------------------------------------------------------------- desempenho
const ix = { fator: (ind, taxa, de, ate) => ({ f: de < ate ? Math.pow(1.0004, FC.datas.dias(de, ate)) : 1 }) };
const ibov = Array.from({ length: 46 }, (_, i) => [dia(i - 45), 100000 * Math.pow(1.001, i)]);
// cripto sobe 0,5% ao dia, demais parado, sem aportes no meio
const pontos = Array.from({ length: 41 }, (_, k) => {
  const c = 1000 * Math.pow(1.005, k);
  return { data: dia(k - 40), partes: { rv: { valor: c + 1000, fluxo: 2000 }, rv_cripto: { valor: c, fluxo: 1000 },
    rv_demais: { valor: 1000, fluxo: 1000 }, rf: { valor: 500, fluxo: 500 }, agro: { valor: 0, fluxo: 0 } } };
});
const ciclos = [{ de: dia(-200), ate: dia(-5), cabecas: 10, custo: 30000, venda: 40000, dias: 195 }];
const calcula = (extra) => FC.desempenho.calcula({ pontos, ciclos, ix, ibov, periodo: "mes", ...extra });

test("sem `partes`, resultado idêntico: as chaves novas da série são ignoradas", () => {
  const antigos = pontos.map((p) => {
    const { rv, rf, agro } = p.partes;
    return { data: p.data, partes: { rv, rf, agro } };
  });
  const r = calcula();
  assert.equal(JSON.stringify(r), JSON.stringify(calcula({ pontos: antigos })));
  assert.equal(r.partes.map((p) => p.chave).sort().join(), "agro,rf,rv");
  assert.equal(JSON.stringify(r), JSON.stringify(calcula({ partes: FC.desempenho.PARTES })));
});

test("com `partes`, só elas entram na nota, cada uma com a sua referência", () => {
  const r = calcula({ partes: [{ chave: "rv_cripto", nome: "Cripto", ref: "cdi", nome_ref: "CDI" }] });
  assert.equal(r.suficiente, true, r.motivo);
  // o agro também fica de fora quando não é pedido, mesmo com venda no período
  assert.equal(r.partes.map((p) => p.chave).join(), "rv_cripto");
  assert.equal(r.partes[0].nome_ref, "CDI");
  assert.equal(r.partes[0].peso, 1);
  perto(r.partes[0].retorno, (Math.pow(1.005, 30) - 1) * 100, 1e-6);
});

test("desdeAsPartes: o escopo começa no seu primeiro dia, não no da carteira", () => {
  const p = mista(); // PETR4 em -40, BTC só em -30
  assert.equal(FC.rentab.desdeAsPartes(p, ["rv_cripto"])[0].data, dia(-30));
  assert.equal(FC.rentab.desdeAsPartes(p, ["rv_demais", "rf"])[0].data, dia(-40));
  assert.equal(FC.rentab.desdeAsPartes(p, ["agro"]).length, 0);
});
