/* Abertura sem rede (F-02): só erro de autenticação limpa o cache e vai ao Login.
 *
 *   node --test testes/sessao-offline.test.js
 *
 * Roda o src/estado/app.ts de verdade num `vm`; zustand, React Native e o
 * núcleo (rede/armazenamento) são substituídos. Usa o stripTypeScriptTypes do
 * Node, então não precisa de node_modules. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { stripTypeScriptTypes } = require("node:module");

const RAIZ = path.join(__dirname, "..");
const le = (a) => fs.readFileSync(path.join(RAIZ, a), "utf8");
const JS = stripTypeScriptTypes(le("src/estado/app.ts"))
  .replace(/^import .*$/gm, "")
  .replace(/^export \{.*$/gm, "")
  .replace(/^export /gm, "");
// se o implementer extrair um módulo importado por app.ts, ajuste o carregamento aqui

const REDE = { message: "TypeError: Failed to fetch", code: "" };
const ERRO_500 = { message: "Internal Server Error", code: "XX000" };
const RENOVACAO_SEM_REDE = { name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 };
const JWT_VENCIDO = { message: "JWT expired", code: "PGRST301" };
const TOKEN_REVOGADO = { name: "AuthApiError", message: "Invalid Refresh Token: Refresh Token Not Found", status: 400, code: "refresh_token_not_found" };
const CACHE = { prefsBrutas: {}, ativos: [], historico: [] };

function monta({ cache = true, sessao, dados, nivel } = {}) {
  const local = new Map(cache ? [["ultimo-cache-base", CACHE]] : []);
  const rede = {
    sessao: sessao || (async () => ({ user: { id: "u" } })),
    dados: dados || (async () => CACHE),
    nivel: nivel || (async () => ({})),
    cargas: 0,
  };
  const FC = {
    local: { ler: (k, p) => (local.has(k) ? local.get(k) : p), gravar: (k, v) => local.set(k, v), apagar: (k) => local.delete(k) },
    base: { montaPrefs: () => ({ regras: {} }), itensDeMercado: () => [] },
    resolveModulos: () => ({}),
    carteira: { monta: () => ({ ativos: [], resumo: {} }) },
    auth: { sessao: () => rede.sessao(), nivel: () => rede.nivel(), sair: async () => {} },
    db: { carregaTudo: () => { rede.cargas++; return rede.dados(); } },
    sb: { rpc: async () => ({ data: false }), auth: { onAuthStateChange: (f) => { rede.evento = f; }, signOut: async () => {} } },
    mercado: { limpaCacheLocal: () => {}, universo: async () => ({}), historicos: async () => ({}), indices: async () => null,
      fiisCvm: async () => null, benchmarks: async () => ({}), cotacoes: async () => ({}), proventos: async () => ({}) },
    ui: { traduzErro: (m) => m },
    datas: { hoje: () => "2026-01-01" },
  };
  FC.base.juntaCvm = FC.base.aplicaIndices = () => {};
  const create = (init) => {
    let s = init();
    const store = () => s;
    store.getState = () => s;
    store.setState = (p) => { s = { ...s, ...(typeof p === "function" ? p(s) : p) }; };
    return store;
  };
  const guardado = new Map([["fc-sessao", "x"]]);
  const localStorage = { removeItem: (k) => guardado.delete(k) };
  const ctx = vm.createContext({ FC, create, localStorage, AppState: { currentState: "active", addEventListener: () => {} },
    console: { log() {}, warn() {}, error() {} }, setInterval: () => 0, clearInterval: () => {} });
  const app = vm.runInContext(JS + "\n;({ useApp, estado, inicia })", ctx);
  return { ...app, FC, local, rede, guardado, ui: () => app.useApp.getState() };
}
const falha = (e) => async () => { throw e; };

for (const [nome, opcoes] of [
  ["sem rede ao ler os dados", { dados: falha(REDE) }],
  ["erro 500", { dados: falha(ERRO_500) }],
  ["sem rede ao renovar a sessão", { sessao: falha(RENOVACAO_SEM_REDE) }],
]) {
  test(`${nome}, com cache: abre o app com o cache e o aviso`, async () => {
    const a = monta(opcoes);
    await a.FC.entrarNoApp();
    assert.equal(a.ui().fase, "app");
    assert.ok(a.ui().erroConexao);
    assert.equal(a.ui().carregandoDados, false);
    assert.ok(a.estado.base);
    assert.ok(a.local.has("ultimo-cache-base"));
  });
}

test("sem rede e sem cache: tela de erro, não Login", async () => {
  const a = monta({ cache: false, dados: falha(REDE) });
  await a.FC.entrarNoApp();
  assert.equal(a.ui().fase, "erro");
  assert.ok(a.ui().erroConexao);
  assert.equal(a.ui().carregandoDados, false);
});

test("inicia() sem rede (token vencido, renovação falha) não vai ao Login", async () => {
  const a = monta({ sessao: falha(RENOVACAO_SEM_REDE) });
  await a.inicia();
  await new Promise((r) => setImmediate(r)); // inicia() não espera o entrarNoApp
  assert.equal(a.ui().fase, "app");
  assert.ok(a.local.has("ultimo-cache-base"));
});

test("Tentar de novo (entrarNoApp) com a rede de volta apaga o aviso", async () => {
  const a = monta({ cache: false, dados: falha(REDE) });
  await a.FC.entrarNoApp();
  a.rede.dados = async () => CACHE;
  await a.FC.entrarNoApp();
  assert.equal(a.ui().fase, "app");
  assert.equal(a.ui().erroConexao, null);
});

for (const [nome, opcoes] of [
  ["JWT vencido", { dados: falha(JWT_VENCIDO) }],
  ["refresh token revogado", { sessao: falha(TOKEN_REVOGADO) }],
  ["sem sessão", { sessao: async () => null }],
]) {
  test(`${nome}: limpa o cache e vai ao Login`, async () => {
    const a = monta(opcoes);
    await a.FC.entrarNoApp();
    assert.equal(a.ui().fase, "login");
    assert.equal(a.estado.base, null);
    assert.equal(a.local.has("ultimo-cache-base"), false);
  });
}

test("SIGNED_OUT limpa mesmo sem base carregada", () => {
  const a = monta();
  a.rede.evento("SIGNED_OUT");
  assert.equal(a.local.has("ultimo-cache-base"), false);
  assert.equal(a.ui().fase, "login");
});

test("o cache leva o dono; cache de outro usuário é descartado", async () => {
  const a = monta();
  await a.FC.entrarNoApp();
  assert.equal(a.local.get("ultimo-cache-dono"), "u");
  const b = monta({ dados: falha(REDE) });
  b.local.set("ultimo-cache-dono", "outro");
  await b.FC.entrarNoApp();
  assert.equal(b.ui().fase, "erro");
  assert.equal(b.local.has("ultimo-cache-base"), false);
});

test("entrarNoApp depois de 7 dias sem uso encerra, mesmo sem rede", async () => {
  const a = monta({ sessao: falha(RENOVACAO_SEM_REDE) });
  a.local.set("ultimo-uso", Date.now() - 8 * 864e5);
  await a.FC.entrarNoApp();
  assert.equal(a.ui().fase, "login");
  assert.equal(a.local.has("ultimo-cache-base"), false);
  assert.equal(a.guardado.has("fc-sessao"), false);
});

test("nivel() falhando não carrega os dados", async () => {
  const a = monta({ cache: false, nivel: falha(REDE) });
  await a.FC.entrarNoApp();
  assert.equal(a.rede.cargas, 0);
  assert.equal(a.ui().fase, "erro");
});

test("2FA pendente: nunca mostra o cache", async () => {
  const a = monta({ nivel: async () => ({ nextLevel: "aal2", currentLevel: "aal1" }) });
  await a.FC.entrarNoApp();
  assert.equal(a.ui().fase, "mfa");
  assert.equal(a.estado.base, null);
});

test("inicia() com erro de auth vai direto ao Login, sem passar pelo cache", async () => {
  const a = monta({ sessao: falha(TOKEN_REVOGADO) });
  a.FC.entrarNoApp = () => assert.fail("não devia entrar");
  await a.inicia();
  assert.equal(a.ui().fase, "login");
  assert.equal(a.local.has("ultimo-cache-base"), false);
});

test("erro de auth em entrarNoApp não monta o cache", async () => {
  const a = monta({ sessao: falha(TOKEN_REVOGADO) });
  let montou = false;
  a.FC.carteira.monta = () => { montou = true; return { ativos: [], resumo: {} }; };
  await a.FC.entrarNoApp();
  assert.equal(montou, false);
  assert.equal(a.estado.base, null);
});

test("sair sem rede apaga a sessão guardada e o usuário", async () => {
  const a = monta();
  a.FC.auth.usuario = { id: "u" };
  a.FC.auth.sair = falha(REDE);
  await a.FC.sair();
  assert.equal(a.guardado.has("fc-sessao"), false);
  assert.equal(a.FC.auth.usuario, null);
  assert.equal(a.ui().fase, "login");
});

test("a tela Sem conexão deixa sair da conta", () => {
  const tela = le("src/casca/casca.tsx").split("export function SemConexao")[1].split("function AvisoConexao")[0];
  assert.match(tela, /FC\.sair\(\)/);
  assert.match(tela, /Sair da conta/);
});

test("a interface mostra o aviso e o \"Tentar de novo\"", () => {
  const telas = le("app/_layout.tsx") + le("src/casca/casca.tsx");
  assert.match(telas, /erroConexao/);
  assert.match(telas, /Tentar de novo/);
});
