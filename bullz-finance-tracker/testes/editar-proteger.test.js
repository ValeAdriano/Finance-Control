/* U9 — editar lançamento (F-04), criar e apagar alerta (F-05), não perder
 * formulário alterado (F-09) e fechar as folhas ao sair.
 *
 *   node --test testes/editar-proteger.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { stripTypeScriptTypes } = require("node:module");
const { carregaNucleo } = require("./nucleo.js");

const { FC } = carregaNucleo();
const js = (x) => JSON.parse(JSON.stringify(x)); // objetos do vm são de outro realm
const le = (f) => fs.readFileSync(path.resolve(__dirname, "..", f), "utf8");

// ---------------------------------------------------------------- F-04
const base = { id: "1", tipo: "ativo", data: "2026-01-10", ticker: "ITSA4", quantidade: 100, preco: 10, valor: 1000, observacao: "", origem: "b3:abc", historico: true, venda: false };
const campos = { data: "2026-01-12", valor: 1200, quantidade: 100, observacao: "corrigido" };

test("F-04 · editar importado recalcula o preço e não toca em origem/historico", () => {
  assert.deepEqual(js(FC.movimentos.editaAporte(base, campos)), { data: "2026-01-12", valor: 1200, quantidade: 100, preco: 12, observacao: "corrigido" });
});

test("F-04 · venda e resgate continuam negativos; provento e caixa não ganham quantidade", () => {
  const venda = js(FC.movimentos.editaAporte({ ...base, venda: true, quantidade: -100, valor: -1000 }, campos));
  assert.deepEqual([venda.quantidade, venda.valor, venda.preco], [-100, -1200, 12]);
  const resgate = { ...base, tipo: "caixa", ticker: null, titulo: "CDB", quantidade: null, preco: null, valor: -500 };
  assert.deepEqual(js(FC.movimentos.editaAporte(resgate, { ...campos, quantidade: null })), { data: "2026-01-12", valor: -1200, observacao: "corrigido" });
});

test("F-04 · recusa valor/quantidade/data inválidos e lançamento de movimento interno", () => {
  assert.equal(typeof FC.movimentos.editaAporte, "function");
  for (const ruim of [{ valor: 0 }, { valor: null }, { quantidade: 0 }, { data: "" }])
    assert.throws(() => FC.movimentos.editaAporte(base, { ...campos, ...ruim }), JSON.stringify(ruim));
  // o par do movimento ficaria divergente
  assert.throws(() => FC.movimentos.editaAporte({ ...base, movimento_interno_id: "m1" }, campos), /movimento/i);
});

test("F-04 · bonificação (valor 0) segue editável; do_provento não passa do valor", () => {
  const bonus = { ...base, valor: 0, preco: 0 };
  assert.deepEqual([FC.movimentos.editaAporte(bonus, { ...campos, valor: 0 }).valor, FC.movimentos.editaAporte(bonus, { ...campos, valor: 0 }).preco], [0, 0]);
  assert.throws(() => FC.movimentos.editaAporte(bonus, { ...campos, valor: null }));
  assert.equal(FC.movimentos.editaAporte({ ...base, do_provento: 900 }, { ...campos, valor: 500 }).do_provento, 500);
  assert.equal("do_provento" in FC.movimentos.editaAporte({ ...base, do_provento: 900 }, campos), false);
});

test("F-04 · venda editada acima da posição pede confirmação", () => {
  const s = le("src/telas/aportes.tsx");
  const form = s.slice(s.indexOf("function FormEditar"), s.indexOf("function edita("));
  assert.match(form, /posicao[^\n]*a\.quantidade/);
  assert.match(form, /ui\.confirma\([^\n]*Registrar mesmo assim/);
});

test("F-04 · Aportes grava a edição com atualizar", () => {
  const s = le("src/telas/aportes.tsx");
  assert.match(s, /FC\.movimentos\.editaAporte\(/);
  assert.match(s, /FC\.db\.atualizar\("aportes"/);
});

// ---------------------------------------------------------------- F-05
test("F-05 · novo alerta respeita as restrições da tabela", () => {
  const novo = (x) => FC.alertasPreco.novo(x);
  assert.deepEqual(js(novo({ ticker: " itsa4 ", condicao: "acima", valor: 12 })), { ticker: "ITSA4", condicao: "acima", valor: 12, ligado: true });
  assert.equal(novo({ ticker: "ITSA4", condicao: "empate", valor: 12 }).valor, null);
  for (const ruim of [{ ticker: "" }, { condicao: "x" }, { valor: null }, { valor: 0 }])
    assert.throws(() => novo({ ticker: "ITSA4", condicao: "abaixo", valor: 12, ...ruim }), JSON.stringify(ruim));
});

test("F-05 · Alertas cria (também no vazio) e apaga", () => {
  const s = le("src/telas/alertas.tsx");
  assert.match(s, /FC\.alertasPreco\.novo\(/);
  assert.match(s, /FC\.db\.inserir\("alertas_preco"/);
  assert.match(s, /FC\.db\.apagar\("alertas_preco"/);
  assert.match(s, /<Vazio[^\n]*Nenhum alerta de preço[^\n]*acao=/);
});

// ---------------------------------------------------------------- F-09
// roda a function folha() de verdade (o trecho sem JSX de folha.tsx)
function montaFolha(resposta) {
  const s = le("src/ui/folha.tsx");
  const trecho = s.slice(s.indexOf("const useFolhas"), s.indexOf("function remove("));
  let estado;
  const perguntas = [];
  const create = (ini) => {
    estado = ini();
    return { getState: () => estado, setState: (p) => { estado = { ...estado, ...(typeof p === "function" ? p(estado) : p) }; } };
  };
  const ctx = vm.createContext({ create, ocupado: { folhas: 0 }, confirma: async (t) => { perguntas.push(String(t)); return resposta; } });
  const folha = vm.runInContext(stripTypeScriptTypes(trecho) + "\n;folha", ctx);
  return { folha, perguntas, fechando: (api) => estado.folhas.find((f) => f.id === api.id).fechando };
}

test("F-09 · formulário alterado pergunta antes de fechar; recusar mantém aberto", async () => {
  for (const resposta of [false, true]) {
    const m = montaFolha(resposta);
    const api = m.folha({ corpo: null, sujo: () => true });
    await api.tentaFechar();
    assert.equal(m.perguntas.length, 1);
    assert.match(m.perguntas[0], /Descartar/);
    assert.equal(m.fechando(api), resposta);
  }
});

test("F-09 · sem alteração fecha direto; fechar() (salvar) nunca pergunta", async () => {
  const m = montaFolha(false);
  const limpa = m.folha({ corpo: null, sujo: () => false });
  await limpa.tentaFechar();
  const salva = m.folha({ corpo: null, sujo: () => true });
  salva.fechar();
  assert.deepEqual([m.fechando(limpa), m.fechando(salva), m.perguntas.length], [true, true, 0]);
});

test("F-09 · fundo, arrastar, Esc, X e voltar passam por tentaFechar", () => {
  const s = le("src/ui/folha.tsx");
  const host = s.slice(s.indexOf("function UmaFolha"), s.indexOf("function UmAviso"));
  assert.doesNotMatch(host, /api\.fechar\b/);
  assert.equal(host.match(/api\.tentaFechar\b/g)?.length, 5);
});

test("F-09 · formulários de ativo/título, ganho e agro informam sujo", () => {
  for (const f of ["src/telas/comum/formularios.tsx", "src/telas/agro/formularios.tsx"]) assert.match(le(f), /\bsujo\b/, f);
});

// ---------------------------------------------------------------- sair
test("sair fecha as folhas abertas", async () => {
  let fechou = 0, s;
  const FC = {
    local: { ler: (k, p) => p, apagar: () => {} }, auth: { usuario: { id: "u" }, sair: async () => {} },
    sb: { auth: { onAuthStateChange: () => {} } }, mercado: { limpaCacheLocal: () => {} }, base: {},
    ui: { fechaFolhas: () => { fechou++; } },
  };
  const create = (ini) => {
    const store = () => s;
    s = ini(() => {}, () => s);
    store.getState = () => s;
    store.setState = (p) => { s = { ...s, ...(typeof p === "function" ? p(s) : p) }; };
    return store;
  };
  const app = stripTypeScriptTypes(le("src/estado/app.ts")).replace(/^import .*$/gm, "").replace(/^export \{.*$/gm, "").replace(/^export /gm, "");
  vm.runInContext(app, vm.createContext({ FC, create, AppState: { currentState: "active", addEventListener: () => {} },
    console: { log() {}, warn() {}, error() {} }, setInterval: () => 0, clearInterval: () => {} }));
  await FC.sair();
  assert.equal(fechou, 1);
  assert.match(le("src/ui/folha.tsx"), /Object\.assign\(FC\.ui,[^)]*fechaFolhas/);
});
