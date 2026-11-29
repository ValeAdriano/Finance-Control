/* U3 — bloqueio e cobertura acima das folhas (A-06). Folha é Modal nativo, que
 * fica por cima de qualquer View: no iOS o bloqueio vai num FullWindowOverlay
 * (apresentar Modal sobre outro já aberto falha); no Android, num Modal próprio.
 *
 *   node --test testes/bloqueio-folhas.test.js
 *
 * O .tsx não roda no Node sem node_modules: confere o fonte. A sobreposição em
 * si só se verifica em aparelho. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const le = (a) => fs.readFileSync(path.join(__dirname, "..", a), "utf8");
const fonte = le("src/plataforma/bloqueio.tsx");
const componente = fonte.split("export function Bloqueio()")[1];

test("iOS: bloqueio e cobertura vão num FullWindowOverlay", () => {
  assert.match(fonte, /import \{[^}]*\bFullWindowOverlay\b[^}]*\} from "react-native-screens"/);
  assert.match(componente, /Platform\.OS === "ios"/);
  assert.match(componente, /<FullWindowOverlay>[\s\S]*<\/FullWindowOverlay>/);
});

test("Android: Modal próprio, e o botão voltar não fecha nem destrava", () => {
  assert.match(fonte, /import \{[^}]*\bModal\b[^}]*\} from "react-native";/);
  const modal = componente.match(/<Modal\b[\s\S]*?onRequestClose=\{\(\) => (\{\}|undefined|null)\}[\s\S]*?>/);
  assert.ok(modal, "<Modal> com onRequestClose vazio");
  assert.match(modal[0], /\bvisible\b/);
});

test("continua montado depois das folhas, que não são desmontadas nem escondidas", () => {
  assert.match(le("app/_layout.tsx"), /<HostTelas \/>\s*<HostFolhas \/>\s*<Bloqueio \/>/);
  assert.doesNotMatch(le("src/ui/folha.tsx"), /useBloqueio|travado|coberto/);
});

test("web: nada é desenhado", () => {
  assert.match(componente, /if \(!BLOQUEIO_DISPONIVEL \|\|[^\n]*return null;/);
});
