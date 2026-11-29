/* U4 (T-01 a T-06): a copy não promete o que o app não faz.
 *   node --test testes/promessas.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const le = (f) => fs.readFileSync(path.resolve(__dirname, "..", f), "utf8");
const home = le("content/home.pt-BR.ts");
const tour = le("content/tour.ts") + le("public/video/tour.vtt");
const ajustes = le("src/telas/ajustes.tsx");

test("T-01 · 2FA é opcional", () => {
  assert.doesNotMatch(home, /2FA exigido/);
  assert.match(home, /2FA opcional/);
});

test("T-02 · o backup diz o que leva e o que fica de fora", () => {
  assert.doesNotMatch(home, /Tudo o que é seu|Backup completo|saem com você/);
  assert.doesNotMatch(ajustes, /Backup completo|tudo em um arquivo|levar tudo/i);
  const frases = [...home.split("\n"), ...ajustes.split("\n")].filter((l) => /[Ff]icam de fora/.test(l));
  assert.equal(frases.length, 3);
  for (const l of frases) for (const re of [/carteira/i, /renda fixa/, /aportes/, /agro|gado/, /ganhos/, /preferências/, /perfil[^.]*não é restaurado/, /despesas/, /parcelamentos/, /eventos futuros/, /histórico de patrimônio/, /movimentações/, /[Pp]otes/, /planos/, /alertas/, /revisões/, /lotes/]) assert.match(l, re);
});

test("T-03 · alerta aparece quando o app abre, não na hora", () => {
  for (const s of [home, tour, le("src/telas/alertas.tsx")]) {
    assert.doesNotMatch(s, /avisa na hora/i);
    assert.match(s, /abre o Bullz|abrir o Bullz/i);
  }
});

test("T-04 · Funrural da venda é pela IA conectada", () => {
  const l = home.split("\n").find((x) => x.includes('etiqueta: "Agro por lote"'));
  assert.match(l, /IA conectada[^."]*Funrural/);
});

test("T-05 e T-06 · sem IR rural nem “quatro pilares” na landing", () => {
  assert.doesNotMatch(home, /IR rural do ano/);
  assert.doesNotMatch(home, /Quatro pilares/);
});
