# Bullz Finance Tracker

App de finanças pessoais em React Native + Expo (iOS, Android e web), com núcleo de cálculo em `nucleo/` e banco no Supabase. O código fica em `bullz-finance-tracker/`: rode todos os comandos de lá.

## Comandos
- Instalar: `npm ci` (sem isso, testes que importam `zod`, `typescript` ou `@zip.js/zip.js` falham por módulo ausente)
- Rodar: `npm run web` (ou `npm start` para iOS/Android)
- Testes, suíte completa (só no final): `npm run verifica` (lint + tipos + testes + build)
- Lint e tipos: `npm run lint && npm run typecheck`
- Banco (precisa de Postgres em 127.0.0.1:54399): `npm run teste:banco`

## Testes por setor
| Setor | Pastas | Comando |
| --- | --- | --- |
| rentabilidade e IR | `nucleo/` | `node --test testes/rentab-*.test.js testes/custo-zero.test.js testes/ir-*.test.js testes/venda-cripto-cotacao.test.js testes/ganhos-mes.test.js testes/caixa-proventos.test.js` |
| salário e plano | `nucleo/`, `src/` | `node --test testes/salario-b*.test.js testes/plano-*.test.js testes/excluir-plano.test.js` |
| módulos de dados (M1–M14) | `src/`, `nucleo/` | `node --test testes/*-m[0-9]*.test.js testes/agro.test.js testes/projecao.test.js testes/investimentos.test.js testes/importador.test.js` |
| telas e UX | `app/`, `src/` | `node --test testes/a11y-kit.test.js testes/contraste.test.js testes/erros-textos.test.js testes/*layout.test.js testes/sessao-offline.test.js testes/gravacao.test.js testes/bloqueio-folhas.test.js testes/promessas.test.js testes/editar-proteger.test.js testes/excluir-conta.test.js testes/icones.test.js testes/palco.test.js testes/paridade.test.js testes/desempenho.test.js testes/ao-vivo.test.js` |
| MCP | `supabase/functions/mcp` | `node --test testes/mcp*.test.js` |
| perfil | `src/` | `node --test testes/perfil.test.js` |
| SQL e migrations | `supabase/` | `npm run teste:banco` (Postgres local) |

## Branches
- Desenvolvimento: `dev` · Principal: `main`

## Docker
- Fica no ar: nenhum

## Pronto quer dizer
- Testes do setor passam; no fim, `npm run verifica` passa; tela conferida no navegador (`npm run web`) quando mexer em UI.

## Armadilhas
- O macOS ignora maiúsculas em caminhos; Linux e Vercel não. Dois arquivos que diferem só na caixa fazem o import resolver um aqui e outro lá; `testes/caixa-arquivos.test.js` barra isso.
- O site HTML original foi removido em 2026-10-19; `nucleo/` e `supabase/` vieram dele e são a fonte da verdade do cálculo.
- Migrations novas são aplicadas à mão no SQL Editor do Supabase (veja `docs/progresso.md`).

## Só com confirmação
- Deploy na Vercel (web) ou build/publicação de app (EAS, `npm run apk`).
- Qualquer coisa no Supabase real: migrations, SQL Editor, deploy de Edge Functions, escrita em dados.
- `npm run teste:seguranca`: testa a RLS contra o Supabase de verdade, com contas de teste do `.env.teste`.
