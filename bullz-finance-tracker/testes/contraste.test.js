/* U7 (L-06, L-26, A-08, A-20, A-21, A-28): contraste WCAG nos 4 temas.
 *   node --test testes/contraste.test.js
 *
 * Calcula sobre src/tema/tokens.ts, compondo alfa sobre bg/bg2. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { stripTypeScriptTypes } = require("module");

const raiz = path.resolve(__dirname, "..");
const le = (f) => fs.readFileSync(path.join(raiz, f), "utf8");

const T = new Function(
  stripTypeScriptTypes(le("src/tema/tokens.ts")).replace(/^export /gm, "") +
  "\nreturn { CLARO, ESCURO, CONTRASTE_CLARO, CONTRASTE_ESCURO };")();

const TEMAS = {
  claro: T.CLARO,
  escuro: T.ESCURO,
  "claro alto contraste": { ...T.CLARO, ...T.CONTRASTE_CLARO },
  "escuro alto contraste": { ...T.ESCURO, ...T.CONTRASTE_ESCURO },
};

/** corEstado real do kit (pares das pílulas): o texto pode vir de outro token */
const corEstado = (() => {
  const m = /export function (corEstado\([\s\S]*?\n\})/.exec(le("src/ui/kit.tsx"));
  return new Function(stripTypeScriptTypes("function " + m[1]) + "\nreturn corEstado;")();
})();

function rgba(cor) {
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(cor);
  if (m) {
    const h = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);
  }
  m = /^rgba?\(([^)]+)\)$/.exec(cor);
  assert.ok(m, `cor não reconhecida: ${cor}`);
  const v = m[1].split(",").map(Number);
  return [v[0], v[1], v[2], v[3] ?? 1];
}
const sobre = (cima, baixo) => cima.slice(0, 3).map((v, i) => v * cima[3] + baixo[i] * (1 - cima[3])).concat(1);
const lum = (c) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** razão de `frente` sobre as camadas `fundos` (de baixo para cima) */
function razao(frente, ...fundos) {
  const fundo = fundos.map(rgba).reduce((a, c) => sobre(c, a), [0, 0, 0, 1]);
  const [a, b] = [lum(sobre(rgba(frente), fundo)), lum(fundo)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

/** junta todas as falhas de um tema numa mensagem só */
function exige(c, minimo, pares) {
  const falhas = [];
  for (const [nome, frente, ...fundos] of pares) {
    if (!frente || fundos.some((f) => !f)) { falhas.push(`${nome}: token ausente`); continue; }
    const r = razao(frente, ...fundos);
    if (r < minimo) falhas.push(`${nome}: ${r.toFixed(2)}`);
  }
  assert.deepEqual(falhas, [], `abaixo de ${minimo}:1`);
}

test("a conta de contraste confere (preto/branco e alfa)", () => {
  assert.equal(razao("#000", "#fff").toFixed(0), "21");
  assert.equal(razao("#fff", "#0a84ff").toFixed(2), "3.65");
  assert.equal(razao("rgba(0, 0, 0, 0)", "#fff").toFixed(0), "1");
});

for (const [tema, c] of Object.entries(TEMAS)) {
  const fundos = [["bg", c.bg], ["bg2", c.bg2]];

  test(`${tema}: texto 4,5:1`, () => {
    const pares = [];
    for (const [nf, f] of fundos) {
      for (const k of ["ink", "ink2", "ink3", "acento", "verde", "amarelo", "vermelho", "terra", "roxo"]) pares.push([`${k}/${nf}`, c[k], f]);
      for (const k of ["ink", "ink2", "ink3"]) pares.push([`${k}/campo/${nf}`, c[k], f, c.campo]);
      for (const k of ["verde", "amarelo", "vermelho", "azul", "terra", "cinza"]) {
        const [fg, bg] = corEstado({ cores: c, esquema: tema.split(" ")[0] }, k);
        pares.push([`pílula ${k}/${nf}`, fg, f, bg]);
      }
      pares.push([`ink/acentoSuave/${nf}`, c.ink, f, c.acentoSuave], [`ink/amareloSuave/${nf}`, c.ink, f, c.amareloSuave]);
      pares.push([`roxo/roxoSuave/${nf}`, c.roxo, f, c.roxoSuave]);
    }
    exige(c, 4.5, pares);
  });

  test(`${tema}: texto sobre fundo colorido 4,5:1`, () => {
    exige(c, 4.5, [
      // acentoFundo é opcional: botão primário com fundo próprio (L-06)
      ["sobreAcento/acento", c.sobreAcento, c.acentoFundo || c.acento],
      ["sobreVerde/verde", c.sobreVerde, c.verde],
      ["sobreVermelho/vermelho", c.sobreVermelho, c.vermelho],
      ["sobreAlerta/amarelo", c.sobreAlerta, c.amarelo],
      ["sobreAlerta/vermelho", c.sobreAlerta, c.vermelho],
    ]);
  });

  test(`${tema}: gráfico, legenda e interruptor 3:1`, () => {
    const pares = ["s1", "s2", "s3", "s4", "s5", "sref"].map((k) => [`${k}/bg2`, c[k], c.bg2]);
    pares.push(["interruptor ligado (verde)/bg2", c.verde, c.bg2], ["interruptor ligado (verde)/bg", c.verde, c.bg]);
    exige(c, 3, pares);
  });

  if (tema.includes("alto contraste")) {
    test(`${tema}: borda de campo e de caixinha 3:1`, () => {
      exige(c, 3, [["linha2/bg2", c.linha2, c.bg2], ["bordaCampo/bg2", c.bordaCampo, c.bg2]]);
    });
  }
}

const fontes = ["src/ui", "src/telas", "src/casca"].flatMap((d) =>
  fs.readdirSync(path.join(raiz, d), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${d}/${f}`));

/** linhas que casam, como "arquivo:linha" */
const achados = (arquivos, re, menos) => arquivos.flatMap((f) =>
  le(f).split("\n").flatMap((l, i) => (re.test(l) && !(menos && menos.test(l)) ? [`${f}:${i + 1}`] : [])));

test("L-26/A-28: cores fixas citadas viram tokens", () => {
  const src = (...f) => f.map((x) => `src/${x}.tsx`);
  assert.deepEqual([
    ...achados(src("telas/inicio", "telas/perfil/fluxo", "telas/perfil/relatorio", "telas/comum/perfil", "telas/onboarding"), /#0a84ff/i),
    ...achados(src("telas/comum/sequencia"), /#9333ea|#c084fc|rgba\(168/i),
    ...achados(src("telas/comum/blocos"), /rgba\(175|cores\.s4, t\.cores\.s4/),
    ...achados(src("ui/campos"), /#34c759/i),
    ...achados(src("ui/folha"), /rgba\(0,\s*0,\s*0,\s*0?\.32\)/),
  ], []);
  assert.match(le("src/ui/folha.tsx"), /cores\.veu\b/);
  assert.match(le("src/ui/campos.tsx"), /cores\.bordaCampo\b/);
  for (const [tema, c] of Object.entries(TEMAS)) assert.ok(c.veu, `veu em ${tema}`);
});

test("A-08/L-06: branco fixo só em botão deslizante e fundo do QR", () => {
  // pino do interruptor, pino do player e papel do QR são brancos em qualquer tema
  const livres = /width: 27, height: 27|width: 18, height: 18|<QrCode/;
  assert.deepEqual(achados(fontes, /["']#fff(fff)?["']/i, livres), []);
});

test("tokens sobre* são usados onde há fundo colorido", () => {
  const usa = (f, token) => assert.match(le(`src/${f}.tsx`), new RegExp(`cores\\.${token}\\b`), `${f} usa ${token}`);
  usa("ui/kit", "sobreAcento");
  usa("ui/desliza", "sobreVermelho");
  usa("ui/desliza", "sobreAcento");
  usa("casca/casca", "sobreAlerta");
  usa("telas/comum/pagadoras", "sobreVerde");
  usa("telas/comum/baralho-noticias", "sobreVerde");
  if (T.CLARO.acentoFundo) usa("ui/kit", "acentoFundo");
});
