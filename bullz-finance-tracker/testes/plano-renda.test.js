/* Atualizar a renda prevista de um plano mensal aberto (núcleo, sem MCP).
 *   node --test testes/plano-renda.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const MES = "2026-12";
const ganho = (valor) => ({ id: "g1", nome: "Salário", categoria: "salario", tipo: "recorrente", valor, inicio: "2026-01-01", fim: null,
  proporcional: false, pagamento_mes_seguinte: false, observacao: "", dia_regra: null, dia_numero: null });
const prefsPlano = { plano: { modo: "percentual", percentual: 50, destinos: [], destino_proventos: "mesmo_ativo" }, premissas: { objetivos: { custo_vida_mensal: 1500, meses_reserva: 6 } }, hierarquia: { modo_alocacao: "hierarquia" } };
const estadoCom = (valor) => ({ base: { ganhos: [ganho(valor)], despesas: [], parametros: [] }, prefs: prefsPlano, dados: {} });

/** plano aberto como foi gerado quando a renda era 5.388 */
function planoAberto(status = "ativo") {
  const pv = FC.planoMensal.previsto(estadoCom(5388), MES);
  const meta = pv.meta_total;
  const r2 = (v) => Math.round(v * 100) / 100;
  return { id: "p1", mes: MES, status, modo: pv.modo, valor_fixo: 0, renda_prevista: pv.renda_prevista, impostos_previstos: pv.impostos_previstos,
    despesas_previstas: pv.despesas_previstas, sobra_prevista: pv.sobra_prevista, meta_total: meta, regras_snapshot: { x: 1 }, ativado_em: "2026-12-01",
    contexto: { renda_total: pv.renda_total, despesas_origem: pv.despesas_origem, outro: "fica" },
    destinos: [{ tipo: "categoria", alvo: "rf", pct: 60, valor: r2(meta * 0.6) }, { tipo: "categoria", alvo: "acoes", pct: 40, valor: r2(meta * 0.4) },
      { tipo: "parcela", alvo: "Celular", pct: 0, valor: 120 }] };
}

test("renda mudou: meta e destinos recalculados, pct e ordem preservados, parcela intacta", () => {
  const p = planoAberto();
  assert.equal(p.meta_total, 2694);
  const r = FC.planoMensal.reprevisto(estadoCom(3280), p);
  assert.equal(r.meta_total, 1640);
  assert.equal(r.renda_prevista.reduce((s, g) => s + g.valor, 0), 3280);
  assert.deepEqual(r.destinos.map((d) => [d.tipo, d.alvo, d.pct]), p.destinos.map((d) => [d.tipo, d.alvo, d.pct]));
  assert.equal(r.destinos[0].valor, 984);
  assert.equal(r.destinos[1].valor, 656);
  assert.deepEqual(r.destinos[2], p.destinos[2]);
  assert.equal(r.contexto.renda_total, 3280);
  assert.equal(r.contexto.outro, "fica");
});

test("reprevisto devolve só os campos a gravar (status, snapshot e ativação intactos)", () => {
  const r = FC.planoMensal.reprevisto(estadoCom(3280), planoAberto());
  for (const k of ["status", "regras_snapshot", "ativado_em", "aportes", "id", "mes"]) assert.equal(r[k], undefined, k);
  for (const k of ["renda_prevista", "impostos_previstos", "despesas_previstas", "sobra_prevista", "meta_total", "destinos", "contexto"]) assert.ok(k in r, k);
});

test("reprevisto não altera o plano recebido", () => {
  const p = planoAberto(), antes = JSON.stringify(p);
  FC.planoMensal.reprevisto(estadoCom(3280), p);
  assert.equal(JSON.stringify(p), antes);
});

test("rendaMudou: verdadeiro quando a renda mudou, falso quando é a mesma", () => {
  const p = planoAberto();
  assert.equal(FC.planoMensal.rendaMudou(estadoCom(3280), p), true);
  assert.equal(FC.planoMensal.rendaMudou(estadoCom(5388), p), false);
});

test("rendaMudou: diferença dentro de 0,5 não conta", () => {
  assert.equal(FC.planoMensal.rendaMudou(estadoCom(5388.4), planoAberto()), false);
});

test("plano fechado não é recalculado", () => {
  const p = planoAberto("fechado");
  assert.equal(FC.planoMensal.rendaMudou(estadoCom(3280), p), false);
  assert.throws(() => FC.planoMensal.reprevisto(estadoCom(3280), p));
});

// ---- rodada 2: a regra é a do plano (congelada), não a das preferências de hoje
const estadoPrefs = (valor, plano) => { const e = estadoCom(valor); e.prefs = { ...prefsPlano, plano: { ...prefsPlano.plano, ...plano } }; return e; };

test("preferência alterada depois (50 -> 40) não muda a regra: reprevisto mantém a proporção do plano", () => {
  const p = planoAberto();
  const r = FC.planoMensal.reprevisto(estadoPrefs(3280, { percentual: 40 }), p);
  assert.equal(r.meta_total, 1640);
  assert.equal(r.destinos[0].valor, 984);
});

test("preferência alterada e renda igual: rendaMudou é falso", () => {
  assert.equal(FC.planoMensal.rendaMudou(estadoPrefs(5388, { percentual: 40 }), planoAberto()), false);
});

test("renda_total do plano zerada: a proporção cai para as preferências", () => {
  const p = { ...planoAberto(), meta_total: 0, contexto: { renda_total: 0 } };
  assert.equal(FC.planoMensal.reprevisto(estadoPrefs(3280, { percentual: 40 }), p).meta_total, 1312);
});

test("modo valor: renda muda, meta_total do plano fica; rendaMudou olha só a renda", () => {
  const p = { ...planoAberto(), modo: "valor", meta_total: 1000 };
  const est = (v) => estadoPrefs(v, { modo: "valor", valor: 800 });
  assert.equal(FC.planoMensal.reprevisto(est(3280), p).meta_total, 1000);
  assert.equal(FC.planoMensal.rendaMudou(est(3280), p), true);
  assert.equal(FC.planoMensal.rendaMudou(est(5388), p), false); // meta (1000) difere das prefs (800), renda não
});

test("plano em rascunho também é recalculado", () => {
  const p = planoAberto("rascunho");
  assert.equal(FC.planoMensal.rendaMudou(estadoCom(3280), p), true);
  assert.equal(FC.planoMensal.reprevisto(estadoCom(3280), p).meta_total, 1640);
});

test("paraBanco(reprevisto): só colunas, e o contexto não duplica o que já está nele", () => {
  const r = FC.planoMensal.paraBanco(FC.planoMensal.reprevisto(estadoCom(3280), planoAberto()));
  for (const k of Object.keys(r)) assert.ok(FC.planoMensal.COLUNAS.includes(k), k);
  assert.equal(r.renda_total, undefined);
  assert.equal(r.despesas_origem, undefined);
  assert.equal(r.contexto.renda_total, 3280);
  assert.equal(r.contexto.outro, "fica");
  assert.deepEqual(Object.keys(r.contexto).sort(), ["despesas_origem", "outro", "renda_total"]);
});
