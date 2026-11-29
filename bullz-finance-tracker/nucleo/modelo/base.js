/* Do banco ao retrato da carteira, sem interface: preferências com os
 * padrões, o que pedir ao mercado, como juntar o que volta e a montagem.
 *
 * Dois chamadores passam por aqui para calcularem igual:
 *   - o app (src/estado/app.ts), que cuida do que é de tela (cache local,
 *     repintar, relógio de cotações) e usa as peças soltas;
 *   - a Edge Function do MCP (supabase/functions/mcp), que usa `carrega()`
 *     inteiro, uma vez por chamada de ferramenta. */
(function () {
  const FC = window.FC;

  // ---------------------------------------------------------------- preferências
  function montaPrefs(brutas) {
    const p = {
      alocacao_alvo: { ...FC.PADRAO_ALOCACAO, ...(brutas.alocacao_alvo || {}) },
      premissas: FC.mescla(FC.PADRAO_PREMISSAS, brutas.premissas),
      // objetivos e dados dos títulos moram no mesmo jsonb, mas não são premissas da projeção
      premissas_salvas: !!brutas.premissas && Object.keys(brutas.premissas).some((k) => k !== "objetivos" && k !== "titulos"),
      regras: brutas.regras ? FC.mescla(FC.PADRAO_REGRAS, brutas.regras) : JSON.parse(JSON.stringify(FC.PADRAO_REGRAS)),
      renda: brutas.renda || JSON.parse(JSON.stringify(FC.PADRAO_RENDA)),
      agro: FC.mescla(FC.PADRAO_AGRO, brutas.agro),
      plano: FC.mescla(FC.PADRAO_PLANO, brutas.plano),
      proventos: FC.mescla(FC.PADRAO_PROVENTOS, brutas.proventos),
      layout: brutas.layout || null,
      hierarquia: FC.mescla(FC.PADRAO_HIERARQUIA || {}, brutas.hierarquia),
    };
    // proventos: o destino é a fonte; o booleano do plano sai dele
    p.plano.destino_proventos = FC.salario.destinoProventos(p.plano, p.proventos);
    p.plano.reinvestir_dividendos = FC.salario.reinvesteProventos(p.plano.destino_proventos, p.proventos);
    // aporte mensal: com plano configurado, ele é a fonte e a premissa vira
    // derivada (a projeção usa o plano; ver FC.projecao.projeta)
    const comPlano = !!(p.plano.destinos && p.plano.destinos.length);
    p.premissas.aporte_mensal_fonte = comPlano ? "plano" : "premissa";
    return p;
  }

  // ---------------------------------------------------------------- mercado
  // tickers cujo histórico interessa: carteira, watchlist e o que aparece
  // nos aportes (para o gráfico de crescimento do patrimônio)
  function itensDeMercado(base) {
    const m = new Map();
    for (const a of base.ativos) m.set(a.ticker, { ticker: a.ticker, classe: a.classe });
    for (const a of base.aportes) {
      if (a.tipo === "ativo" && a.ticker && !m.has(a.ticker)) m.set(a.ticker, { ticker: a.ticker, classe: "acao_br" });
    }
    return [...m.values()];
  }

  // o raio-x da CVM entra em cada FII do universo (e serve de par para os outros)
  function juntaCvm(universo, cvm) {
    if (!(cvm && cvm.fundos && universo && universo.fiis)) return;
    for (const [t, v] of Object.entries(cvm.fundos)) {
      const f = universo.fiis[t];
      if (!f) continue;
      f.cvm = { ...v, fonte: cvm.fonte };
      f.vacancia_financeira = v.vacancia_financeira ?? null;
      f.concentracao = v.tipo === "papel" ? (v.cri || {}).maior : v.tipo === "fof" ? (v.fii || {}).maior
        : v.tipo === "hibrido" ? v.maior_imovel ?? (v.cri || {}).maior ?? null : v.maior_imovel ?? null;
    }
  }

  // sem a série diária (ou com ela incompleta), a renda fixa rende pela
  // taxa anual do Banco Central em vez de ficar parada no valor aplicado
  function aplicaIndices(mercado, indices) {
    const reserva = (mercado.universo && mercado.universo.macro) || {};
    if (indices || (reserva.cdi != null && !(mercado.indices && mercado.indices.tem))) {
      mercado.indices = FC.rentab.preparaIndices(indices || {}, reserva);
    }
  }

  // ---------------------------------------------------------------- tudo de uma vez
  // Lê as tabelas, busca o mercado (se pedido) e monta `FC.estado.dados`.
  // Não grava nada e não guarda dado de usuário em lugar nenhum além do
  // próprio `FC.estado`. Falha de mercado não derruba a leitura: volta em
  // `erroMercado` e as posições saem sem preço.
  async function carrega({ comMercado = true, comProventos = false } = {}) {
    const estado = (FC.estado = FC.estado || {});
    estado.mercado = estado.mercado || { universo: null, historicos: {}, spot: {} };
    estado.erroMercado = null;
    estado.base = await FC.db.carregaTudo();
    estado.prefs = montaPrefs(estado.base.prefsBrutas);
    estado.prefs.modulos = FC.resolveModulos(estado.base.prefsBrutas.modulos, estado.base);

    if (comMercado) {
      try {
        const anos = estado.prefs.regras.janela_historico_anos || 3;
        const itens = itensDeMercado(estado.base);
        const naCarteira = estado.base.ativos.map((a) => ({ ticker: a.ticker, classe: a.classe }));
        const quieto = (p) => p.catch((e) => { console.error(e); return null; });
        const [universo, historicos, indices, cvm, spot] = await Promise.all([
          FC.mercado.universo(),
          FC.mercado.historicos(itens, anos),
          quieto(FC.mercado.indices()),
          quieto(FC.mercado.fiisCvm()),
          quieto(FC.mercado.cotacoes(naCarteira)),
        ]);
        estado.mercado.universo = universo;
        estado.mercado.historicos = { ...estado.mercado.historicos, ...historicos };
        juntaCvm(universo, cvm);
        aplicaIndices(estado.mercado, indices);
        for (const [t, v] of Object.entries(spot || {})) if (v && !v.erro) estado.mercado.spot[t] = v;
        if (comProventos) {
          const pagam = naCarteira.filter((a) => a.classe !== "cripto");
          estado.proventos = pagam.length ? await quieto(FC.mercado.proventos(pagam)) : {};
        }
      } catch (e) {
        console.error(e);
        estado.erroMercado = e.message || String(e);
      }
    }
    estado.dados = FC.carteira.monta(estado.base, estado.mercado, estado.prefs);
    return estado;
  }

  // ---------------------------------------------------------------- restaurar backup
  const DO_BANCO = ["id", "user_id", "criado_em", "seq"];
  const limpa = (linha) => Object.fromEntries(Object.entries(linha).filter(([k]) => !DO_BANCO.includes(k)));
  // vazio, nulo e false contam como coluna ausente (backup antigo x default do banco)
  const conteudo = (linha) => JSON.stringify(Object.entries(limpa(linha)).filter(([, v]) => v != null && v !== "" && v !== false).sort(([a], [b]) => (a < b ? -1 : 1)));

  /** o que do backup ainda não está na base: mesmo id é a mesma linha (mesmo editada);
   *  sem id igual, cada linha existente cobre uma de mesmo conteúdo */
  function faltam(doBackup = [], daBase = [], chave) {
    const ids = (linhas) => new Set(linhas.filter((l) => l.id != null).map((l) => String(l.id)));
    const naBase = ids(daBase), noBackup = ids(doBackup);
    const tem = new Map();
    for (const l of daBase.filter((x) => !noBackup.has(String(x.id)))) tem.set(chave(l), (tem.get(chave(l)) || 0) + 1);
    return doBackup.filter((l) => !naBase.has(String(l.id))).filter((l) => {
      const k = chave(l), n = tem.get(k) || 0;
      if (n) tem.set(k, n - 1);
      return !n;
    }).map(limpa);
  }

  function planoRestauracao(backup, base) {
    const agro = base.agro || {};
    // backup antigo guardava a troca já expandida (venda + compra), que o banco não aceita
    const movs = (backup.agro_movimentos || []).filter((m) => !m.origem_troca);
    const noBanco = new Set((agro.movsBrutos || agro.movs || []).map((m) => String(m.id)));
    const trocas = new Set((backup.agro_movimentos || []).map((m) => m.origem_troca).filter((id) => id && !noBanco.has(String(id)))).size;
    const inserir = {
      ativos: faltam(backup.ativos, base.ativos, (a) => a.ticker),
      renda_fixa: faltam(backup.renda_fixa, base.rendaFixa, (r) => r.nome),
      // origem é única no banco
      aportes: faltam(backup.aportes, base.aportes, (a) => a.origem || conteudo(a)),
      agro_movimentos: faltam(movs, agro.movsBrutos || agro.movs, conteudo),
      agro_custos: faltam(backup.agro_custos, agro.custos, conteudo),
      agro_pesagens: faltam(backup.agro_pesagens, agro.pesagens, conteudo),
      ganhos: faltam(backup.ganhos, base.ganhos, conteudo),
    };
    const { atualizado_em, user_id, ...prefs } = backup.preferencias || {};
    const preferencias = Object.keys(prefs).length ? prefs : null;
    const NOMES = { ativos: "ativo(s)", renda_fixa: "título(s) de renda fixa", aportes: "aporte(s)", agro_movimentos: "movimento(s) do gado",
      agro_custos: "custo(s) do agro", agro_pesagens: "pesagem(ns)", ganhos: "ganho(s)" };
    const resumo = [
      "Criar: " + Object.entries(NOMES).map(([t, nome]) => `${inserir[t].length} ${nome}`).join(", ") + ". O que já existe fica.",
      preferencias ? "As preferências atuais serão substituídas pelas do backup." : "",
      trocas ? `${trocas} troca(s) de gado deste backup antigo não serão restauradas: relance-as no Agro.` : "",
    ].filter(Boolean).join(" ");
    return { inserir, preferencias, resumo };
  }

  FC.base = { montaPrefs, itensDeMercado, juntaCvm, aplicaIndices, carrega, planoRestauracao };
})();
