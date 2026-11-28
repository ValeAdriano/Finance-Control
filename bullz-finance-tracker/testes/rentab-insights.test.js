/* Insights e ordenação da Rentabilidade (B6).
 *
 * FC.rentab.insights(rentab, escopo, refs) -> [{ tipo, texto }], no máximo 3
 *   rentab: o retorno de FC.rentab.carteira; escopo: "geral" | "demais" | "cripto"
 *   refs: { cdi: (desde) => pct | null, btc?: (desde) => pct | null }
 *     (btc só vem se o BTC está na lista da pessoa; senão a cripto compara com o CDI)
 *   tipos, em prioridade: incompleto, referencia, resultado, concentracao, cdi;
 *   mais "curto" (escopo com < 30 dias) e "nada" (nenhum disparo)
 * FC.rentab.ordenaAtivos(lista, chave, direcao) -> cópia ordenada
 *   chave: "ganho" | "periodo_pct" | "valor_atual" | "nome"; direcao: "asc" | "desc"
 *
 *   node --test testes/rentab-insights.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const hoje = FC.datas.hoje();

// uma compra de 100 unidades a `custo`, valendo `preco` hoje
const pos = (ticker, preco, { custo = 10, classe = "acao", dias = 100 } = {}) => ({ ticker, classe, preco, custo, dias });
const monta = (...ps) => FC.rentab.carteira(
  { ativos: ps.map((p) => ({ ticker: p.ticker, classe: p.classe, preco: p.preco, posicao: true, item: { ticker: p.ticker, classe: p.classe } })), agro: { valorRebanho: 0 } },
  { aportes: ps.map((p) => ({ id: p.ticker, tipo: "ativo", ticker: p.ticker, data: FC.datas.soma(hoje, -p.dias), quantidade: 100, preco: p.custo, valor: p.custo == null ? 0 : 100 * p.custo })),
    rendaFixa: [], agro: { movs: [], custos: [] } }, null);

const refs = (cdi = null, btc) => ({ cdi: () => cdi, ...(btc === undefined ? {} : { btc: () => btc }) });
const SEM_REF = refs();
const roda = (r, escopo = "geral", rf = SEM_REF) => [...FC.rentab.insights(r, escopo, rf)];
const tipos = (l) => l.map((i) => i.tipo);
const acha = (l, tipo) => l.find((i) => i.tipo === tipo);

// iguais em valor e ganho: 5 ativos de 20% cada não disparam resultado nem concentração
const equilibrada = () => monta(...["AAA3", "BBB3", "CCC3", "DDD3", "EEE3"].map((t) => pos(t, 11)));

test("nada dispara: uma frase só, 'Nada fora do comum'", () => {
  const l = roda(equilibrada());
  assert.deepEqual(tipos(l), ["nada"]);
  assert.equal(l[0].texto, "Nada fora do comum neste período.");
});

test("incompleto: cita só os excluídos do escopo", () => {
  const r = monta(pos("AAA3", 11), pos("SEMC3", 11, { custo: null }), pos("SEMP3", null), pos("ETH", 11, { classe: "cripto" }));
  const i = acha(roda(r, "demais"), "incompleto");
  assert.match(i.texto, /^2 .*SEMC3.*SEMP3/);
  assert.equal(acha(roda(r, "cripto"), "incompleto"), undefined);
});

test("referência: cripto usa BTC quando há; senão CDI; Demais ignora o BTC", () => {
  const r = monta(pos("ETH", 11.24, { classe: "cripto" }), pos("AAA3", 11.24));
  assert.match(acha(roda(r, "cripto", refs(3, 9)), "referencia").texto, /12,4%.*Bitcoin.*9,0%/);
  for (const rf of [refs(3), refs(3, null)]) assert.match(acha(roda(r, "cripto", rf), "referencia").texto, /12,4%.*CDI.*3,0%/);
  const demais = acha(roda(r, "demais", refs(3, 9)), "referencia").texto;
  assert.match(demais, /CDI/);
  assert.doesNotMatch(demais, /Bitcoin/);
});

test("referência: menos de 0,5 p.p. é 'andou junto'; sem referência não dispara", () => {
  const r = monta(pos("AAA3", 11));
  assert.match(acha(roda(r, "geral", refs(9.7)), "referencia").texto, /andou junto/);
  assert.doesNotMatch(acha(roda(r, "geral", refs(9.4)), "referencia").texto, /andou junto/);
  assert.equal(acha(roda(r, "geral", SEM_REF), "referencia"), undefined);
});

test("quem fez o resultado: >= 50% dos ganhos, ou das perdas se o total é negativo", () => {
  // ganhos 700, 100, 100, 100
  const alta = monta(pos("AAA3", 17), pos("BBB3", 11), pos("CCC3", 11), pos("DDD3", 11));
  assert.match(acha(roda(alta), "resultado").texto, /AAA3.*70%/);
  // perdas 600, 100, 100 e um ganho de 100
  const baixa = monta(pos("AAA3", 4), pos("BBB3", 9), pos("CCC3", 9), pos("DDD3", 11));
  assert.match(acha(roda(baixa), "resultado").texto, /AAA3.*75%/);
  assert.equal(acha(roda(equilibrada()), "resultado"), undefined);
  assert.equal(acha(roda(monta(pos("AAA3", 17), pos("BBB3", 11))), "resultado"), undefined);
});

test("concentração: >= 25% do valor do escopo, com 3 ativos ou mais", () => {
  const r = monta(...["AAA3", "BBB3", "CCC3"].map((t) => pos(t, 10)), pos("DDD3", 20, { custo: 20 }));
  assert.match(acha(roda(r), "concentracao").texto, /DDD3.*40%/);
  assert.equal(acha(roda(equilibrada()), "concentracao"), undefined);
  assert.equal(acha(roda(monta(pos("AAA3", 10), pos("BBB3", 10))), "concentracao"), undefined);
});

test("abaixo do CDI: conta só ativos com 30 dias ou mais", () => {
  const r = monta(pos("AAA3", 10.1), pos("BBB3", 11), pos("CCC3", 11), pos("NOVO3", 10, { dias: 10 }));
  assert.match(acha(roda(r, "geral", refs(5)), "cdi").texto, /^1 de 3 .*CDI/);
  assert.equal(acha(roda(r, "geral", refs(0.5)), "cdi"), undefined);
  assert.equal(acha(roda(monta(pos("AAA3", 10.1), pos("BBB3", 11)), "geral", refs(5)), "cdi"), undefined);
});

// um excluído, um que fez o ganho e concentra o valor, os outros abaixo do CDI
const cheia = (dias) => monta(pos("AAA3", 20, { dias }), pos("BBB3", 10.1, { dias }), pos("CCC3", 10.1, { dias }), pos("SEMC3", 10, { custo: null, dias }));

test("no máximo 3, na ordem de prioridade", () => {
  assert.deepEqual(tipos(roda(cheia(100), "geral", refs(5))), ["incompleto", "referencia", "resultado"]);
});

test("histórico curto: sem referência nem CDI, e avisa", () => {
  const l = roda(monta(pos("AAA3", 11, { dias: 10 })), "geral", refs(1));
  assert.deepEqual(tipos(l), ["curto"]);
  assert.match(l[0].texto, /Ainda há poucos dias para comparar/);
  const t = tipos(roda(cheia(10), "geral", refs(5)));
  assert.ok(t.length <= 3 && !t.includes("referencia") && !t.includes("cdi"), String(t));
});

test("nenhum texto recomenda nada", () => {
  const r = cheia(100);
  const textos = [
    ...roda(r, "geral", refs(5)), ...roda(r, "demais", refs(50)), ...roda(cheia(10), "geral", refs(5)),
    ...roda(monta(pos("AAA3", 11), pos("BBB3", 11), pos("CCC3", 8)), "geral", refs(5)),
    ...roda(monta(pos("ETH", 11, { classe: "cripto" })), "cripto", refs(3, 10)), ...roda(equilibrada()),
  ].map((i) => i.texto);
  assert.ok(textos.length >= 8);
  for (const x of textos) assert.doesNotMatch(x, /deveria|considere|aproveite|risco/i);
});

test("ordenaAtivos: ausentes no fim nas duas direções, sem alterar a lista", () => {
  const r = monta(pos("SEMC3", 30, { custo: null }), pos("BBB3", 11), pos("SEMP3", null), pos("AAA3", 12));
  const lista = r.ativos, antes = lista.map((a) => a.ticker);
  const ordem = (chave, dir) => [...FC.rentab.ordenaAtivos(lista, chave, dir)].map((a) => a.ticker);
  for (const chave of ["ganho", "periodo_pct"]) {
    assert.deepEqual(ordem(chave, "desc").slice(0, 2), ["AAA3", "BBB3"]);
    assert.deepEqual(ordem(chave, "asc").slice(0, 2), ["BBB3", "AAA3"]);
    for (const dir of ["asc", "desc"]) assert.deepEqual(ordem(chave, dir).slice(2).sort(), ["SEMC3", "SEMP3"]);
  }
  // sem cotação o núcleo dá valor_atual 0: é ausente, não o menor valor
  assert.deepEqual(ordem("valor_atual", "asc"), ["BBB3", "AAA3", "SEMC3", "SEMP3"]);
  assert.deepEqual(ordem("valor_atual", "desc"), ["SEMC3", "AAA3", "BBB3", "SEMP3"]);
  assert.deepEqual(ordem("nome", "asc"), ["AAA3", "BBB3", "SEMC3", "SEMP3"]);
  assert.deepEqual(lista.map((a) => a.ticker), antes);
  // título não tem ticker: ordena pelo nome
  assert.deepEqual([...FC.rentab.ordenaAtivos([{ nome: "Tesouro" }, { ticker: "AAA3" }], "nome", "asc")].map((a) => a.ticker || a.nome), ["AAA3", "Tesouro"]);
});

test("resultado: diz a base e cala se o sinal diverge do total; sem -0,0%", () => {
  const r = monta(pos("AAA3", 17), pos("BBB3", 11), pos("CCC3", 11));
  assert.match(acha(roda(r), "resultado").texto, /dos ganhos entre ativos e títulos/);
  const diverge = { ...r, total: { ...r.total, ganho: -1 } };
  assert.equal(acha(roda(diverge), "resultado"), undefined);
  assert.doesNotMatch(acha(roda(r, "geral", refs(-0.04)), "referencia").texto, /-0,0%/);
});
