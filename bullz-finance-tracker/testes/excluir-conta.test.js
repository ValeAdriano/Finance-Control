/* U5 (F-06): excluir a conta pelo app. Sem rede: a função "mercado" é um dublê.
 *   node --test testes/excluir-conta.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { stripTypeScriptTypes } = require("node:module");

const le = (f) => fs.readFileSync(path.resolve(__dirname, "..", f), "utf8");
const ajustes = le("src/telas/ajustes.tsx");

// roda o src/estado/app.ts de verdade, como em sessao-offline.test.js
const DO_USUARIO = ["noticias_salvas", "bloqueio", "autenticador-app", "recap-mudo", "vibracao", "agro_ultimo", "onboarding-estado"];
function monta(apagarConta) {
  // um objeto como o localStorage: Object.keys devolve o que está guardado
  const localStorage = Object.defineProperty({ "fc-sessao": "x" }, "removeItem", { value(k) { delete this[k]; } });
  for (const k of ["ultimo-cache-base", "ultimo-cache-dono", ...DO_USUARIO]) localStorage["fc:" + k] = "1";
  const memoria = {};
  const loja = (nome) => ({ setState: (p) => { memoria[nome] = { ...memoria[nome], ...p }; } });
  const FC = {
    local: { ler: (k, p) => p, apagar: (k) => localStorage.removeItem("fc:" + k) },
    auth: { usuario: { id: "u" }, sair: async () => {} },
    sb: { auth: { onAuthStateChange: () => {} } },
    mercado: { apagarConta, limpaCacheLocal: () => {} },
    base: {},
    esqueceSalvas: () => loja("salvas").setState({ itens: [] }),
    esqueceBloqueio: () => loja("bloqueio").setState({ ligado: false }),
  };
  let s;
  const create = (ini) => {
    const store = () => s;
    s = ini(() => {}, () => s);
    store.getState = () => s;
    store.setState = (p) => { s = { ...s, ...(typeof p === "function" ? p(s) : p) }; };
    return store;
  };
  const js = stripTypeScriptTypes(le("src/estado/app.ts")).replace(/^import .*$/gm, "").replace(/^export \{.*$/gm, "").replace(/^export /gm, "");
  const ctx = vm.createContext({ FC, create, localStorage, AppState: { currentState: "active", addEventListener: () => {} },
    console: { log() {}, warn() {}, error() {} }, setInterval: () => 0, clearInterval: () => {} });
  const useApp = vm.runInContext(js + "\n;useApp", ctx);
  useApp.setState({ fase: "app" });
  return { FC, memoria, chaves: () => Object.keys(localStorage), fase: () => useApp.getState().fase };
}

test("sucesso: exclui, limpa sessão e cache e vai ao Login", async () => {
  let chamadas = 0;
  const a = monta(async () => { chamadas++; });
  await a.FC.excluirConta();
  assert.equal(chamadas, 1);
  assert.equal(a.fase(), "login");
  assert.deepEqual(a.chaves(), []);
  assert.equal(a.memoria.salvas.itens.length, 0);
  assert.equal(a.memoria.bloqueio.ligado, false);
  assert.equal(a.FC.auth.usuario, null);
});

test("erro: repassa a mensagem e não limpa nada", async () => {
  const a = monta(async () => { throw new Error("Mercado: falhou"); });
  await assert.rejects(a.FC.excluirConta(), /falhou/);
  assert.equal(a.fase(), "app");
  assert.equal(a.chaves().length, DO_USUARIO.length + 3);
  assert.deepEqual(a.memoria, {});
  assert.ok(a.FC.auth.usuario);
});

test("sair (sem excluir) mantém as preferências do aparelho", async () => {
  const a = monta(async () => {});
  await a.FC.sair();
  for (const k of DO_USUARIO) assert.ok(a.chaves().includes("fc:" + k), k);
});

// o nucleo/supa.js de verdade, com a função "mercado" de mentira
function mercadoReal(resposta) {
  const pedidos = [];
  const sb = { functions: { invoke: async (nome, { body }) => { pedidos.push([nome, { ...body }]); return resposta; } } };
  const ctx = vm.createContext({ window: null, FC: { config: {} }, supabase: { createClient: () => sb } });
  ctx.window = ctx;
  vm.runInContext(le("nucleo/supa.js"), ctx);
  return { apagar: () => ctx.FC.mercado.apagarConta(), pedidos };
}

test("só considera excluída com ok: true", async () => {
  const bom = mercadoReal({ data: { ok: true }, error: null });
  await bom.apagar();
  assert.deepEqual(bom.pedidos, [["mercado", { acao: "apagar_conta", confirmacao: "APAGAR" }]]);
  await assert.rejects(mercadoReal({ data: { erro: "deu ruim" }, error: null }).apagar(), /deu ruim/);
  for (const data of [null, {}, "<html>"]) await assert.rejects(mercadoReal({ data, error: null }).apagar(), /não foi possível excluir a conta/);
});

test("as cópias em memória se registram para a exclusão", () => {
  assert.match(le("src/estado/noticias-salvas.ts"), /FC\.esqueceSalvas = /);
  assert.match(le("src/plataforma/bloqueio.tsx"), /FC\.esqueceBloqueio = /);
});

test("o modo fixture não chama a rede", () => {
  assert.match(le("src/plataforma/fixture.ts"), /apagarConta: async/);
});

test("Ajustes: botão, confirmação APAGAR e código 2FA antes de excluir", () => {
  assert.match(ajustes, />Excluir conta</);
  const corpo = ajustes.slice(ajustes.indexOf("function CorpoExclui"), ajustes.indexOf("const excluiConta"));
  assert.match(corpo, /txt\.trim\(\) !== "APAGAR"/);
  assert.match(corpo, /verificarTotp\([\s\S]*FC\.excluirConta\(\)/);
  assert.match(corpo, /<Mensagem tipo="erro">\{erro\}/);
  assert.match(ajustes, /excluiConta = async[\s\S]{0,200}FC\.auth\.fatores\(\)/);
});

test("Apagar todos os dados diz o que não apaga", () => {
  assert.match(ajustes, /Não apaga a conta[^"\n]*perfil[^"\n]*potes[^"\n]*movimentações[^"\n]*lotes[^"\n]*despesas[^"\n]*parcelamentos[^"\n]*eventos futuros[^"\n]*planos[^"\n]*alertas[^"\n]*revisões/);
});
