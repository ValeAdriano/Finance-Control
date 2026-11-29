/* U10 — nenhum erro cru nem chave interna na tela (F-31, T-14 a T-18, L-23).
 *
 *   node --test testes/erros-textos.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { carregaNucleo } = require("./nucleo.js");

const { FC, contexto } = carregaNucleo();
const RAIZ = path.resolve(__dirname, "..");
const le = (f) => fs.readFileSync(path.join(RAIZ, f), "utf8");
const FALLBACK = "Não deu para concluir. Tente de novo.";

test("T-14 · erro técnico vira texto genérico e o original vai para o log", () => {
  const logs = [];
  contexto.console = { ...console, error: (...a) => logs.push(a.join(" ")) };
  for (const cru of [
    'new row violates row-level security policy for table "potes"',
    'duplicate key value violates unique constraint "x" Key (nome)=(Reserva é)',
    "Cannot read properties of undefined (reading 'x')",
    "TypeError: x is not a function",
    'relation "public.potes" does not exist',
    "Mercado: Edge Function returned a non-2xx status code",
    "Do not do that", "Aborted", "[object Object]", "",
  ]) assert.equal(FC.ui.traduzErro(cru), FALLBACK, cru);
  assert.ok(logs.some((l) => l.includes("row-level security")));
  contexto.console = console;
});

test("T-14 · mensagens conhecidas e as escritas pelo app continuam chegando", () => {
  assert.equal(FC.ui.traduzErro("Invalid login credentials"), "E-mail ou senha incorretos.");
  const arquivos = fs.readdirSync(RAIZ + "/src", { recursive: true }).map((f) => "src/" + f)
    .concat(fs.readdirSync(RAIZ + "/nucleo", { recursive: true }).map((f) => "nucleo/" + f))
    .filter((f) => /\.(js|tsx?)$/.test(f) && !/\.gen\.|fixture|adaptacoes|motor/.test(f));
  let n = 0;
  for (const f of arquivos) {
    for (const m of le(f).matchAll(/new Error\((["`])((?:(?!\1).)+)\1/g)) {
      const msg = m[2].replace(/\$\{[^}]*\}/g, "X").trim();
      // erro de rede traduzido, erro interno em inglês e prefixo concatenado
      if (/(origem|destino)_/.test(msg)) continue; // parâmetros do MCP, não vão para a tela
      if (msg === "Failed to fetch" || msg === "Mercado:" || msg.startsWith("falta a chave")) continue; // a última é só interna do JSON
      n++;
      assert.equal(FC.ui.traduzErro(msg), msg, `${f}: ${msg}`);
    }
  }
  assert.ok(n > 50);
});

test("revisão · mensagens do Supabase Auth têm texto próprio", () => {
  const t = FC.ui.traduzErro;
  assert.match(t("For security purposes, you can only request this after 42 seconds."), /^Muitas tentativas/);
  assert.match(t("New password should be different from the old password."), /diferente da atual/);
  assert.match(t("User not found"), /Não achei essa conta/);
  assert.match(t("Auth session missing!"), /Entre de novo/);
  assert.match(t("MFA factor not found"), /autenticador/);
});

test("revisão · técnico com cara de português não vaza", () => {
  contexto.console = { ...console, error() {} };
  for (const cru of [
    `Unexpected token 'd', "de tudo" is not valid JSON`,
    "Mercado: 404 em dados.cvm.gov.br", "origem_tipo inválido.", "destino_tipo inválido.",
    "Sem preço para ITSA4: informe origem_preco.", "Cannot find native module 'ExpoPrint' de teste",
  ]) assert.equal(FC.ui.traduzErro(cru), FALLBACK, cru);
  contexto.console = console;
});

test("revisão · restaurar arquivo que não é JSON diz que não é um backup", () => {
  assert.match(le("src/telas/ajustes.tsx"), /try \{ b = JSON\.parse\(texto\); \} catch[^\n]*não é um backup do Bullz/);
});

test("F-31/T-15 · telas não interpolam o erro cru", () => {
  const proibido = {
    "src/casca/casca.tsx": /erro\.message/,
    "src/telas/cripto.tsx": /texto=\{erro\}|\(\$\{erro\}\)/,
    "src/telas/comum/tesouro.tsx": /\{tesouroMem\.erro\}/,
    "src/telas/rentabilidade.tsx": /texto=\{e\.erroMercado\}/,
    "src/telas/comum/alertas.tsx": /\$\{e\.erroMercado\}/,
    "src/telas/noticias.tsx": /texto=\{f\.erro\}|\$\{f\.erro\}/,
    "src/telas/cripto-moeda.tsx": /texto=\{erro\}/,
    "src/telas/renda.tsx": />\{erro\}</,
    "src/telas/admin.tsx": /\{estado\.erro\}|: \{erro\}|schema\.sql/,
    "src/telas/minha-lista.tsx": /detalhe=\{a\.erro\}/,
    "src/telas/comum/ativo.tsx": />\{a\.erro\}</,
    "src/telas/ajustes.tsx": /\+ err\.message/,
  };
  for (const [f, re] of Object.entries(proibido)) assert.doesNotMatch(le(f), re, f);
  assert.match(le("src/casca/casca.tsx"), /setState\(\{ erro: null \}\)[\s\S]*Tentar de novo/);
});

test("T-16 · erro com como repetir oferece Tentar de novo", () => {
  for (const f of ["irpf", "comum/pagadoras", "perfil/resultado", "comum/conexoes-ia", "cripto-moeda", "renda"])
    assert.match(le(`src/telas/${f}.tsx`), /Tentar de novo/, f);
});

test("T-17/L-23/T-18 · sem jargão de banco nem chave interna como rótulo", () => {
  assert.doesNotMatch(le("src/telas/perfil/resultado.tsx"), /schema\.sql|Supabase\./);
  assert.doesNotMatch(le("src/telas/potes.tsx"), /tabela de potes/);
  const alertas = le("src/telas/alertas.tsx");
  assert.doesNotMatch(alertas, />\{a\.nivel\}</);
  for (const r of ["Urgente", "Atenção", "Informação"]) assert.ok(alertas.includes(r), r);
});

test("login · links de trocar de modo mantêm a área de toque", () => {
  assert.doesNotMatch(le("src/telas/login.tsx"), /<Botao[^>]*minHeight: 0/);
});
