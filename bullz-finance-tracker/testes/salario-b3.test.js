/* Salário B3 — sequência só com o selo e meses acessíveis (sequencia.tsx).
 *
 *   node --test testes/salario-b3.test.js
 *
 * O .tsx não roda no Node: confere o fonte. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const fonte = fs.readFileSync(path.join(__dirname, "..", "src/telas/comum/sequencia.tsx"), "utf8");

test("B3 · FraseSequencia não manda mais aportar nos meses em andamento/abaixo", () => {
  assert.doesNotMatch(fonte, /Faltam/);
  assert.doesNotMatch(fonte, /para acender o foguinho/);
  assert.doesNotMatch(fonte, /para manter a sequência/);
  const corpo = fonte.match(/export function FraseSequencia[\s\S]*?\n\}/);
  assert.ok(corpo, "FraseSequencia existe");
  assert.match(corpo[0], /return null/, "FraseSequencia devolve null nesses estados");
});

test("B3 · parágrafo da frase só existe quando há frase (sem marginTop vazio)", () => {
  assert.match(fonte, /\{frase && <T v="p"|frase \? <T v="p"/, "parágrafo condicionado à frase");
});

test("B3 · frases de batido e sem_meta continuam", () => {
  assert.match(fonte, /Meta de \{nome\} batida\. A sequência segue acesa!/);
  assert.match(fonte, /Sem renda cadastrada em \{nome\}/);
});

test("B3 · cada mês é uma imagem com rótulo do núcleo", () => {
  assert.ok(fonte.includes("FC.salario.rotuloMesStreak("), "usa rotuloMesStreak");
  for (const s of ["accessible", 'accessibilityRole="image"', 'role="img"', "aria-label={FC.salario.rotuloMesStreak(", "accessibilityLabel={FC.salario.rotuloMesStreak("])
    assert.ok(fonte.includes(s), s);
  assert.doesNotMatch(fonte, /const titulo = /, "titulo local removida");
});
