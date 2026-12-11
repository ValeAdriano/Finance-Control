/* Ordem das seções no JSX de retorno de Salario (lê o fonte).
 *   node --test testes/salario-b7.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "../src/telas/salario.tsx"), "utf8");
const corpo = src.slice(src.indexOf("export default function Salario"));
const jsx = corpo.slice(corpo.indexOf("return (\n    <Pagina>"));

test("seções de Salario seguem a ordem do brief", () => {
  const marcas = ["Próximo recebimento", 'titulo="Guia do mês"', 'titulo="Sequência de aportes"', 'titulo="Ganhos"', "<CartaoPlano", "<PlanosMensais", "<OrdemCerta", 'titulo="Últimos 6 meses"'];
  const idx = marcas.map((m) => jsx.indexOf(m));
  marcas.forEach((m, i) => assert.ok(idx[i] >= 0, `falta ${m} no JSX de Salario`));
  for (let i = 1; i < marcas.length; i++) assert.ok(idx[i - 1] < idx[i], `${marcas[i - 1]} deve vir antes de ${marcas[i]}`);
});
