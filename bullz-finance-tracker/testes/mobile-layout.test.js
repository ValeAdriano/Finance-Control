/* U6 (L-01 a L-05, L-07): layout em 390 px e nenhuma nota inventada.
 *   node --test testes/mobile-layout.test.js
 *
 * Gráficos: comportamento (desenha o SVG no núcleo). O .tsx não roda sem
 * node_modules: confere o fonte; o visual se confere no navegador a 390 px. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { carregaNucleo } = require("./nucleo.js");

const le = (f) => fs.readFileSync(path.resolve(__dirname, "..", f), "utf8");
const trecho = (fonte, de, ate) => {
  const a = fonte.indexOf(de), b = fonte.indexOf(ate, a + 1);
  assert.ok(a >= 0 && b > a, `trecho ${de} … ${ate}`);
  return fonte.slice(a, b);
};

const { FC } = carregaNucleo();

/** desenha o último gráfico pedido em 390 px e confere o eixo Y */
function confereEixo(pedir) {
  pedir();
  const reg = FC.graficos.registro;
  const geo = reg[Object.keys(reg).sort((a, b) => a.slice(1) - b.slice(1)).at(-1)].desenha(358);
  const rotulos = [...geo.svg.matchAll(/<text x="([\d.]+)"[^>]*text-anchor="end"([^>]*)>([^<]*)<\/text>/g)];
  assert.ok(rotulos.length > 1, "rótulos do eixo Y");
  for (const [, x, resto, texto] of rotulos) {
    // largura estimada por caractere: 6 px em 11 px; 5,4 px na fonte de 10 px
    const largura = texto.length * (/font-size:10px/.test(resto) ? 5.4 : 6);
    assert.ok(Number(x) >= largura, `"${texto}" cortado: ~${largura} px em ${x} px`);
  }
  // o hover usa geo.mE: tem de ser a mesma margem das linhas de grade, sem engolir o gráfico
  assert.equal(Number(geo.svg.match(/class="grade-l" x1="([\d.]+)"/)[1]), geo.mE);
  assert.ok(geo.mE <= 120, `margem de ${geo.mE} px`);
}
const serie = (a, b) => [{ nome: "x", pontos: [["2026-01-01", a], ["2026-06-01", b]] }];

test("L-03 · linhas: rótulo em R$ cabe na margem", () => {
  for (const [a, b] of [[0, 200000], [0, 1250000], [-40000, 140000]]) confereEixo(() => FC.graficos.linhas({ series: serie(a, b) }));
});

test("L-03 · linhas: variação pequena usa o valor inteiro e também cabe", () => {
  confereEixo(() => FC.graficos.linhas({ series: serie(1000000, 1000200) }));
});

test("L-03 · colunas: rótulo em R$ cabe na margem", () => {
  confereEixo(() => FC.graficos.colunas({ barras: [{ rotulo: "jan", valor: 180000 }, { rotulo: "fev", valor: 90000 }] }));
});

test("L-05 · todo ícone passado a Vazio existe", () => {
  const mapa = trecho(le("src/ui/kit.tsx"), "const ICONE_VAZIO", "export function Vazio");
  const emojis = Object.fromEntries([...mapa.matchAll(/"([^"]+)": "([\w-]+)"/g)].map((m) => [m[1], m[2]]));
  const nomes = new Set([...le("src/ui/icones.gen.ts").matchAll(/^\s*"?([\w-]+)"?:/gm)].map((m) => m[1]));
  const dir = path.resolve(__dirname, "..", "src/telas");
  const ruins = [];
  for (const f of fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".tsx"))) {
    for (const [, icone] of le(path.join("src/telas", f)).matchAll(/<Vazio\s+icone="([^"]+)"/g)) {
      if (!nomes.has(emojis[icone] || icone)) ruins.push(`${f}: ${icone}`);
    }
  }
  assert.deepEqual(ruins, []);
});

test("L-01 · a Pílula encolhe dentro da coluna", () => {
  const pilula = trecho(le("src/ui/kit.tsx"), "export function Pilula", "export function Ponto");
  for (const tag of ["<View style={{", "<T style={{"]) {
    const estilo = trecho(pilula, tag, "}}");
    assert.match(estilo, /flexShrink: 1/, tag);
    assert.match(estilo, /maxWidth: "100%"/, tag);
  }
});

test("L-02 · Minha lista: no celular nada de PM cortado nem texto longo na coluna de valores", () => {
  const lista = le("src/telas/minha-lista.tsx");
  const pm = trecho(lista, "<View style={{ gap: 2 }}>", "</T>");
  assert.match(pm, /PM /);
  assert.doesNotMatch(pm, /numberOfLines=\{1\}/);
  // renda fixa: além de esconder a pílula (`direita`), o layout estreito reposiciona aplicou/líquido
  const rf = trecho(lista, "function RendaFixa", "function Acompanhando")
    .replace(/const \{ estreito \}.*|direita=\{estreito.*/g, "");
  assert.match(rf, /\bestreito\b/);
});

test("L-04 · Simular: no celular é lista de Item, sem rolagem horizontal até as cotas", () => {
  const s = le("src/telas/simular.tsx");
  assert.doesNotMatch(s, /minimo=\{estreito/);
  assert.match(s, /<Item\b/);
  assert.match(s, /estreito \?/);
});

test("L-07 · sem dados, o velocímetro mostra “–” e arco vazio, não a nota", () => {
  // interface: Velocimetro aceita valor null
  assert.match(le("src/telas/inicio.tsx"), /<Velocimetro valor=\{des\.suficiente \? des\.score : null\}/);
  const v = trecho(le("src/ui/medidores.tsx"), "export function Velocimetro", "anel de meta");
  assert.match(v, /valor: number \| null/);
  assert.match(v, /["'>]–["'<]/);
  // o leitor de tela também não anuncia a nota
  assert.doesNotMatch(le("src/telas/inicio.tsx"), /\$\{Math\.round\(des\.score\)\}, \$\{des\.suficiente/);
});
