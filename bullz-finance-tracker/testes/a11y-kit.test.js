/* U8 — acessibilidade do kit (A-01, A-02, A-03, A-07, A-16). Na web (RNW 0.21)
 * accessibilityState e hitSlop não chegam ao DOM: precisa de aria-* e tamanho real.
 *
 *   node --test testes/a11y-kit.test.js
 *
 * O .tsx não roda no Node sem node_modules: confere o fonte. Leitor de tela e
 * medida na tela só se verificam no navegador. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const raiz = path.join(__dirname, "..");
const le = (a) => fs.readFileSync(path.join(raiz, a), "utf8");
const telas = ["src", "app"].flatMap((d) => fs.readdirSync(path.join(raiz, d), { recursive: true })
  .filter((f) => f.endsWith(".tsx")).map((f) => path.join(d, f)));
const kit = le("src/ui/kit.tsx"), campos = le("src/ui/campos.tsx");
/** do `function Nome` até a próxima declaração de topo */
const comp = (fonte, nome) => {
  const m = fonte.match(new RegExp(`function ${nome}\\b[\\s\\S]*?\\n\\}(?=\\n|$)`));
  assert.ok(m, `componente ${nome} não encontrado`);
  return m[0];
};
/** altura mínima de 44: fixa ou condicionada a `toque` */
const ALVO = /(minHeight|height):[^\n,}]*(\b44\b|\btoque\b)/;
const ALVO_TOQUE = /minHeight:[^\n,}]*\btoque\b[^\n,}]*\b44\b|minHeight: 44\b/;

test("A-01 · todo accessibilityState tem o aria-* equivalente ao lado", () => {
  const faltas = [];
  for (const f of telas) {
    const linhas = le(f).split("\n");
    linhas.forEach((l, i) => {
      const estado = l.match(/accessibilityState=\{\{(.*?)\}\}/);
      if (!estado) return;
      const perto = linhas.slice(Math.max(0, i - 2), i + 3).join("\n");
      for (const [, k] of estado[1].matchAll(/\b(checked|selected|expanded|busy)\b\s*:/g)) {
        // aria-selected não vale em role=button: ali o certo é aria-pressed
        const aria = k === "selected" ? /aria-(selected|pressed)=/ : new RegExp(`aria-${k}=`);
        if (!aria.test(perto)) faltas.push(`${f}:${i + 1} ${k}`);
      }
    });
  }
  assert.deepEqual(faltas, []);
});

test("A-02 · Interruptor aceita rotuloA11y e quem não tem rotulo visível passa", () => {
  assert.match(comp(campos, "Interruptor"), /(aria-label|accessibilityLabel)=\{[^}]*rotuloA11y/);
  const semNome = telas.flatMap((f) => [...le(f).matchAll(/<Interruptor\b[\s\S]*?\/>/g)]
    .filter(([tag]) => !/\b(rotulo|rotuloA11y)=/.test(tag))
    .map((m) => `${f}:${m.input.slice(0, m.index).split("\n").length}`));
  assert.deepEqual(semNome, []);
});

test("A-03 · Campo liga rótulo, dica e erro à entrada", () => {
  const c = comp(campos, "Campo");
  for (const re of [/useId\(/, /aria-labelledby/, /aria-describedby/, /aria-invalid/, /role="alert"|accessibilityRole="alert"/]) assert.match(c, re);
});

test("A-03 · <select> e <input type=date> da web repassam o vínculo do Campo", () => {
  for (const n of ["Seletor", "CampoData"]) assert.match(comp(campos, n), /"aria-labelledby":/, n);
});

test("A-07 · BotaoIcone, Botao pequeno e Ajuda têm 44 de verdade no toque", () => {
  for (const n of ["BotaoIcone", "Ajuda"]) {
    assert.match(comp(kit, n), ALVO_TOQUE, `${n}: altura`);
    assert.match(comp(kit, n), /minWidth:[^\n,}]*(\b44\b|\btoque\b)/, `${n}: largura`);
  }
  assert.match(comp(kit, "Botao"), /minHeight:[^\n,]*\btoque\b/);
});

test("A-07 · calendário, atualizar notícias e passos do onboarding não dependem de hitSlop", () => {
  assert.match(comp(campos, "Calendario").split("celulas.map")[0], /(minHeight|height):[^\n,}]*\b44\b/, "setas do calendário");
  const noticias = le("src/telas/noticias.tsx");
  const i = noticias.indexOf('"Atualizar notícias"');
  const bt = noticias.slice(noticias.lastIndexOf("<", i), noticias.indexOf("<Icone", i));
  assert.ok(/^<BotaoIcone/.test(noticias.slice(noticias.lastIndexOf("<", i))) || ALVO.test(bt), "atualizar notícias");
  // só a altura: 10 passos com 44 de largura não cabem em 343 px
  const passos = le("src/telas/onboarding.tsx").split("accessibilityLabel={`Passo ")[1].split("</Pressable>")[0].split("/>")[0];
  assert.match(passos, /(minHeight|height): 44\b/, "passos");
});

test("A-16 · Chip, Segmentado, Detalhes e X da folha alcançam 44", () => {
  assert.match(comp(kit, "Chip"), ALVO, "Chip");
  assert.match(comp(kit, "Detalhes"), ALVO, "Detalhes");
  assert.match(comp(campos, "Segmentado"), /minHeight:[^\n,}]*(\b44\b|\btoque\b)/, "Segmentado");
  const folha = le("src/ui/folha.tsx");
  const i = folha.indexOf('accessibilityLabel="Fechar"');
  assert.match(folha.slice(i, folha.indexOf("<Icone", i)), ALVO, "X da folha");
});

test("A-16 · um ChipSugestao único, com 44, no lugar das cópias", () => {
  assert.match(comp(kit, "ChipSugestao"), ALVO);
  for (const f of ["src/telas/aportes.tsx", "src/telas/agro/formularios.tsx"]) {
    assert.match(le(f), /<ChipSugestao\b/, f);
    assert.doesNotMatch(le(f), /paddingVertical: 4, paddingHorizontal: 10, borderRadius: 980/, f);
  }
});

test("A-01 · linha tocável da Tabela tem role button e rótulo com o texto das células", () => {
  const tag = comp(kit, "Tabela").match(/<Pressable key=\{i\} onPress=\{\(\) => onLinha[^>]*>/);
  assert.ok(tag, "Pressable da linha não encontrado");
  assert.match(tag[0], /accessibilityRole="button"/, "role");
  assert.match(tag[0], /accessibilityLabel=/, "rótulo");
});
