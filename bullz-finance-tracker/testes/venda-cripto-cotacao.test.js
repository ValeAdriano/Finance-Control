/* Venda de cripto sem preço e sem valor (BTC gasto num Pix) sai pela cotação do dia.
 *
 *   node --test testes/venda-cripto-cotacao.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const dia = (n) => FC.datas.soma(FC.datas.hoje(), n);
const op = (ticker, n, quantidade, preco = null) => ({ tipo: "ativo", ticker, data: dia(n), quantidade, preco, valor: quantidade * (preco || 0), origem: "binance" });
// compra 10 a 100; gasta 5 (sem preço) num dia que fechou a 150; hoje vale 150
const SERIE = [[dia(-40), 100], [dia(-10), 150]];

function monta({ ticker = "BTC", classe = "cripto", historico = { precos: SERIE, dividendos: [] } } = {}) {
  const base = { ativos: [{ id: 1, ticker, classe, lista: "carteira" }], rendaFixa: [], agro: { movs: [], custos: [] }, parametros: [],
    aportes: [op(ticker, -40, 10, 100), op(ticker, -10, -5)] };
  const mercado = { universo: { acoes: {}, fiis: {} }, historicos: { [ticker]: historico }, spot: { [ticker]: { preco: 150 } } };
  const prefs = { regras: FC.PADRAO_REGRAS, alocacao_alvo: {}, agro: {}, proventos: {} };
  FC.estado = { base, mercado, prefs };            // o IR não recebe mercado: lê do estado, como os índices
  const dados = FC.carteira.monta(base, mercado, prefs);
  return { base, mercado, prefs, dados, ativo: dados.rentab.ativos[0] };
}
const apura = (base) => FC.ir.apura(base, { ano: Number(dia(-10).slice(0, 4)), temTabela: false }).meses.flatMap((m) => m.vendas);

test("ativo e escopo: a saída vale a cotação do dia", () => {
  const { dados, ativo } = monta();
  assert.equal(ativo.sem_preco, false);
  assert.equal(ativo.ganho, 500);                   // 750 que saíram + 750 em carteira - 1000
  assert.equal(ativo.realizados[0].preco_venda, 150);
  assert.equal(dados.rentab.escopos.cripto.ganho, 500);
  assert.deepEqual([...dados.rentab.sem_preco], []);
});

test("série/TWR: a saída é fluxo, não perda; posição mantém o preço médio", () => {
  const { base, mercado, prefs, dados } = monta();
  const { pontos } = FC.rentab.serieDiaria(base, mercado, null, prefs, dados.resumo.patrimonio);
  assert.ok(Math.abs(FC.rentab.twr(pontos) - 50) < 1e-9);
  assert.equal(dados.ativos[0].posicao.quantidade, 5);
  assert.equal(dados.ativos[0].posicao.preco_medio, 100);
});

test("sem histórico para a data continua sem preço", () => {
  for (const historico of [{ precos: [[dia(-5), 150]], dividendos: [] }, { erro: "falhou" }, { precos: [], dividendos: [] }, null]) {
    const { base, ativo } = monta({ historico });
    assert.equal(ativo.sem_preco, true);
    assert.equal(ativo.ganho, null);
    assert.equal(apura(base)[0].sem_preco, true);
  }
});

test("ação sem preço de venda não muda, mesmo com histórico", () => {
  const { base, ativo } = monta({ ticker: "PETR4", classe: "acao_br" });
  assert.equal(ativo.realizados[0].preco_venda, null);
  assert.equal(apura(base)[0].sem_preco, true);
});

test("IR (FC.ir.apura): venda de cripto usa a cotação do dia", () => {
  const [v] = apura(monta().base);
  assert.deepEqual([v.valor_venda, v.ganho, !!v.sem_preco], [750, 250, false]);
});

test("IR (FC.impostos.irpf): venda de cripto usa a cotação do dia", () => {
  const { base, dados } = monta();
  const r = FC.impostos.irpf(base, dados, Number(dia(-10).slice(0, 4)), { ix: null });
  assert.deepEqual([r.vendas[0].preco, r.vendas[0].total, r.vendas[0].ganho], [150, 750, 250]);
});

test("fechamento defasado em mais de 7 dias não serve para estimar", () => {
  assert.equal(monta({ historico: { precos: [[dia(-18), 150]], dividendos: [] } }).ativo.sem_preco, true);
  assert.equal(monta({ historico: { precos: [[dia(-17), 150]], dividendos: [] } }).ativo.realizados[0].preco_venda, 150);
});
