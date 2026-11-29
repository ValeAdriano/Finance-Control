/* U2 — gravação segura: folha única em Renda (F-01), erro visível no primeiro
 * acesso (F-03) e restauração de backup sem duplicar (F-08).
 *
 *   node --test testes/gravacao.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const js = (x) => JSON.parse(JSON.stringify(x)); // arrays do vm são de outro realm
const tela = (nome) => fs.readFileSync(path.join(__dirname, "..", "src", "telas", nome), "utf8");

// ---------------------------------------------------------------- F-01 (a tela não roda no Node: confere o fonte)
test("F-01 · Renda abre o detalhe num efeito, uma vez por visita, e não no render", () => {
  const s = tela("renda.tsx");
  assert.doesNotMatch(s, /^ {2}if \(ticker\) setTimeout/m, "setTimeout(detalhe) no corpo do render");
  const efeito = [...s.matchAll(/useEffect\(([\s\S]*?)\}, \[([^\]]*)\]\);/g)].find((m) => /\bdetalhe\(/.test(m[1]));
  assert.ok(efeito, "detalhe() é chamado dentro de um useEffect");
  assert.match(efeito[2], /ticker/);
  assert.match(efeito[2], /universo/);
  assert.match(efeito[2], /!!cfg/);
  assert.doesNotMatch(efeito[2], /linhas|campos/, "dependência que muda a cada repintura reabre a folha");
});

// ---------------------------------------------------------------- F-03
test("F-03 · protege: erro de gravação chega ao aviso e não vira rejeição solta", async () => {
  const erros = [];
  const falha = new Error("sem rede");
  await FC.configuracao.protege(async () => { throw falha; }, (e) => erros.push(e))();
  assert.deepEqual(erros, [falha]);
  let rodou = 0;
  await FC.configuracao.protege(async () => { rodou++; }, (e) => erros.push(e))();
  assert.equal(rodou, 1);
  assert.equal(erros.length, 1);
});

test("F-03 · Configurar usa protege com ui.erro e grava em lote (repetir não duplica)", () => {
  const s = tela("configurar.tsx");
  assert.match(s, /FC\.configuracao\.protege\([^;]*ui\.erro/);
  // todo botão que grava passa pelo helper
  for (const nome of ["salvar", "criar"]) assert.doesNotMatch(s, new RegExp(`onPress=\\{(\\(\\) => )?${nome}\\b`), `onPress chama ${nome} sem proteção`);
  assert.match(s, /inserirVarios\("ganhos"/);
  assert.doesNotMatch(s, /for \([^\n]*await FC\.db\.inserir\(/, "inserção em laço deixa gravação parcial");
});

// ---------------------------------------------------------------- F-08
const TABELAS = ["ativos", "renda_fixa", "aportes", "agro_movimentos", "agro_custos", "agro_pesagens", "ganhos"];
const vazia = () => ({ ativos: [], rendaFixa: [], aportes: [], ganhos: [], agro: { movs: [], custos: [], pesagens: [] }, prefsBrutas: {} });
const backup = () => ({
  app: "finance-control", versao: 1,
  ativos: [{ id: 1, user_id: "u", ticker: "ITSA4", classe: "acao", quantidade: 10 }],
  renda_fixa: [{ id: 2, nome: "CDB", valor_aplicado: 1000 }],
  aportes: [
    { id: 3, data: "2026-01-05", tipo: "ativo", ticker: "ITSA4", quantidade: 5, preco: 10, valor: 50, origem: null },
    // dois lançamentos idênticos e legítimos
    { id: 4, data: "2026-01-05", tipo: "ativo", ticker: "ITSA4", quantidade: 5, preco: 10, valor: 50, origem: null },
    { id: 5, data: "2026-02-05", tipo: "ativo", ticker: "ITSA4", quantidade: 1, preco: 11, valor: 11, origem: "b3:1" },
  ],
  agro_movimentos: [{ id: 6, data: "2026-01-10", tipo: "compra", cabecas: 10, valor_total: 20000 }],
  agro_custos: [{ id: 7, data: "2026-01-11", categoria: "sal", valor: 300 }],
  agro_pesagens: [{ id: 8, data: "2026-01-12", cabecas: 10, peso_medio_kg: 240 }],
  ganhos: [{ id: 9, nome: "Salário", categoria: "salario", valor: 5000, inicio: "2026-01-01", fim: null }],
  preferencias: { premissas: { horizonte_anos: 10 } },
});
/** o que o banco devolve depois de gravar: ids novos, carimbos e colunas em outra ordem */
function grava(base, inserir) {
  let n = 0;
  const linhas = (t) => js(inserir[t]).map((x) => ({ criado_em: "2026-11-29", user_id: "outro", ...Object.fromEntries(Object.entries(x).reverse()), id: "novo" + t + n++ }));
  return { ...base,
    ativos: base.ativos.concat(linhas("ativos")), rendaFixa: base.rendaFixa.concat(linhas("renda_fixa")),
    aportes: base.aportes.concat(linhas("aportes")), ganhos: base.ganhos.concat(linhas("ganhos")),
    agro: { movs: base.agro.movs.concat(linhas("agro_movimentos")), custos: base.agro.custos.concat(linhas("agro_custos")), pesagens: base.agro.pesagens.concat(linhas("agro_pesagens")) },
  };
}
const contagem = (p) => TABELAS.map((t) => p.inserir[t].length);

test("F-08 · conta vazia recebe tudo (idênticos preservados); a segunda restauração não cria nada", () => {
  const um = FC.base.planoRestauracao(backup(), vazia());
  assert.deepEqual(contagem(um), [1, 1, 3, 1, 1, 1, 1]);
  for (const t of TABELAS) for (const l of um.inserir[t]) for (const c of ["id", "user_id", "criado_em", "seq"]) assert.ok(!(c in l), `${t}.${c}`);
  const dois = FC.base.planoRestauracao(backup(), grava(vazia(), um.inserir));
  assert.deepEqual(contagem(dois), [0, 0, 0, 0, 0, 0, 0]);
});

test("F-08 · dedup por contagem: com um dos dois idênticos já gravado, entra só o outro", () => {
  const base = vazia();
  base.aportes = [{ ...backup().aportes[0], id: "x" }];
  const p = FC.base.planoRestauracao(backup(), base);
  assert.deepEqual(js(p.inserir.aportes.map((a) => [a.quantidade, a.origem])), [[5, null], [1, "b3:1"]]);
});

test("F-08 · linha editada depois do backup não é recriada (mesmo id)", () => {
  const base = vazia();
  const [a, b] = backup().aportes;
  base.aportes = [{ ...a, valor: 999 }];
  base.rendaFixa = [{ ...backup().renda_fixa[0], nome: "CDB renomeado" }];
  const p = FC.base.planoRestauracao(backup(), base);
  assert.deepEqual(js(p.inserir.aportes.map((x) => x.origem)), [null, "b3:1"]);
  assert.equal(p.inserir.renda_fixa.length, 0);
  // a linha casada por id não cobre de novo, por conteúdo, outra igual do backup
  base.aportes = [{ ...b }];
  assert.equal(FC.base.planoRestauracao({ aportes: [a, b] }, base).inserir.aportes.length, 1);
});

test("F-08 · troca de gado: compara com os brutos do banco, não com o expandido", () => {
  const troca = { data: "2026-03-01", tipo: "troca", categoria: "bezerro", categoria_destino: "garrote", cabecas: 5, cabecas_saida: 5, cabecas_entrada: 3, valor_referencia_saida: 9000, valor_referencia_entrada: 9000 };
  const movsBrutos = [{ ...troca, id: "t1" }];
  const base = { ...vazia(), agro: { movs: FC.lotes.expandeTrocas(movsBrutos), movsBrutos, custos: [], pesagens: [] } };
  assert.equal(FC.base.planoRestauracao({ agro_movimentos: [troca] }, base).inserir.agro_movimentos.length, 0);
  // backup antigo com a troca expandida: nada inválido vai para o banco, e o aviso diz
  const antigo = FC.base.planoRestauracao({ agro_movimentos: js(base.agro.movs) }, base);
  assert.equal(antigo.inserir.agro_movimentos.length, 0);
  assert.doesNotMatch(antigo.resumo, /troca/i, "a troca já está no banco: não alarma");
  const sumiu = FC.base.planoRestauracao({ agro_movimentos: js(base.agro.movs) }, vazia());
  assert.equal(sumiu.inserir.agro_movimentos.length, 0);
  assert.match(sumiu.resumo, /1 troca\(s\)[^.]*relance/i);
  assert.match(tela("ajustes.tsx"), /agro_movimentos: limpa\(b\.agro\.movsBrutos/);
});

test("F-08 · confirmação lista o que será criado e o que será sobrescrito", () => {
  const { resumo } = FC.base.planoRestauracao(backup(), vazia());
  for (const re of [/1 ativo/, /1 (título|renda fixa)/i, /3 (aporte|lançamento)/, /1 movimento/, /1 custo/, /1 pesage/, /1 ganho/, /preferências[^.]*(substitu|sobrescri)/i]) assert.match(resumo, re);
  // backup sem preferências nem ganhos (formato antigo) não promete sobrescrever
  const { ganhos, preferencias, ...antigo } = backup();
  const p = FC.base.planoRestauracao(antigo, vazia());
  assert.equal(p.inserir.ganhos.length, 0);
  assert.equal(p.preferencias, null);
  assert.doesNotMatch(p.resumo, /preferências/i);
});

test("F-08 · Ajustes restaura pelo plano e confirma com o resumo", () => {
  const s = tela("ajustes.tsx");
  assert.match(s, /FC\.base\.planoRestauracao\(/);
  assert.match(s, /ui\.confirma\([^\n]*resumo/);
});
