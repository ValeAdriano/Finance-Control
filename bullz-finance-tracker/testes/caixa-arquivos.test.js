// macOS ignora maiúsculas em caminhos; Linux e Vercel não. Dois arquivos que
// diferem só na caixa (ex.: Palco.tsx e palco.ts) fazem o import resolver um no
// Mac e outro no build.
const { test } = require("node:test");
const assert = require("node:assert");
const { execFileSync } = require("node:child_process");
const path = require("node:path");

test("nenhum par de arquivos versionados difere só em maiúsculas (sem extensão)", () => {
  const arquivos = execFileSync("git", ["ls-files"], { cwd: path.join(__dirname, ".."), encoding: "utf8" })
    .split("\n").filter(Boolean);
  const vistos = new Map();
  const colisoes = [];
  for (const f of arquivos) {
    const chave = f.replace(/\.[jt]sx?$/, "").toLowerCase();
    const outro = vistos.get(chave);
    if (outro && outro !== f.replace(/\.[jt]sx?$/, "")) colisoes.push(`${vistos.get(chave)} × ${f}`);
    else vistos.set(chave, f.replace(/\.[jt]sx?$/, ""));
  }
  assert.deepStrictEqual(colisoes, []);
});
