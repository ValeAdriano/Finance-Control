/* Tudo o que fala com o Supabase passa por aqui: sessão, tabelas e a
 * Edge Function de mercado. As telas nunca montam consulta sozinhas. */
(function () {
  const FC = window.FC;

  const sb = window.supabase.createClient(FC.config.supabaseUrl, FC.config.supabaseChave, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "fc-sessao" },
  });
  FC.sb = sb;

  function checa({ data, error }) {
    if (error) throw error;
    return data;
  }

  // ------------------------------------------------------------------ acesso
  // Login, pedido de código por e-mail e confirmação passam pela Edge
  // Function "acesso", que limita tentativas por IP e por conta
  // (PLANO-SEGURANCA S1.3). O erro leva `espera` (segundos) quando bloqueado.
  async function acesso(corpo) {
    let r;
    try {
      r = await fetch(FC.config.supabaseUrl + "/functions/v1/acesso", { method: "POST",
        headers: { apikey: FC.config.supabaseChave, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    } catch (e) { throw new Error("Failed to fetch"); }
    // função ainda não publicada: segue pelo caminho direto do Supabase
    if (r.status === 404) return { semFuncao: true };
    let j = {};
    try { j = await r.json(); } catch (e) { /* sem corpo */ }
    if (!r.ok) {
      const err = new Error(j.erro || "Falha no acesso (" + r.status + ")");
      err.codigo = j.codigo || (r.status === 429 ? "bloqueado" : "");
      err.espera = r.status === 429 ? Number(j.espera) || 60 : 0;
      throw err;
    }
    return j;
  }
  async function abreSessao(s) { return checa(await sb.auth.setSession(s)); }

  // ------------------------------------------------------------------ sessão
  FC.auth = {
    async sessao() { return checa(await sb.auth.getSession()).session; },
    async entrar(email, senha) {
      const j = await acesso({ acao: "entrar", email, senha });
      if (j.semFuncao) return checa(await sb.auth.signInWithPassword({ email, password: senha }));
      return abreSessao(j.sessao);
    },
    // código de 6 dígitos por e-mail: tipo "senha" (esqueci a senha) ou
    // "cadastro" (confirmar o e-mail). A resposta é a mesma exista a conta ou não.
    async pedirCodigo(tipo, email) {
      const j = await acesso({ acao: "pedir_codigo", tipo, email });
      if (!j.semFuncao) return;
      if (tipo === "senha") checa(await sb.auth.resetPasswordForEmail(email));
      else checa(await sb.auth.resend({ type: "signup", email }));
    },
    async confirmarCodigo(tipo, email, codigo) {
      const j = await acesso({ acao: "confirmar_codigo", tipo, email, codigo });
      if (j.semFuncao) return checa(await sb.auth.verifyOtp({ type: tipo === "senha" ? "recovery" : "signup", email, token: codigo }));
      return abreSessao(j.sessao);
    },
    async cadastrar(email, senha, nome = "") {
      return checa(await sb.auth.signUp({ email, password: senha, options: { data: nome ? { nome } : {} } }));
    },
    async sair() { await sb.auth.signOut(); },
    async trocarSenha(nova) { return checa(await sb.auth.updateUser({ password: nova })); },
    // verificação em duas etapas (TOTP)
    async nivel() { return checa(await sb.auth.mfa.getAuthenticatorAssuranceLevel()); },
    async fatores() { return checa(await sb.auth.mfa.listFactors()); },
    async inscreverTotp(nome) {
      // um fator pendente de outra tentativa impede a nova inscrição
      const f = await FC.auth.fatores();
      for (const x of (f.all || []).filter((x) => x.status !== "verified")) {
        await sb.auth.mfa.unenroll({ factorId: x.id });
      }
      return checa(await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: (nome || "Autenticador") + " · " + new Date().toLocaleDateString("pt-BR") + " " + Date.now().toString(36).slice(-4) }));
    },
    // Confere a senha atual SEM trocar a sessão aberta: pede um token à
    // parte e o revoga em seguida.
    async confereSenha(email, senha) {
      const base = FC.config.supabaseUrl + "/auth/v1";
      const r = await fetch(base + "/token?grant_type=password", { method: "POST",
        headers: { apikey: FC.config.supabaseChave, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: senha }) });
      if (r.status === 429) throw new Error("Muitas tentativas. Espere um minuto e tente de novo.");
      if (!r.ok) return false;
      const j = await r.json();
      try { await fetch(base + "/logout?scope=local", { method: "POST", headers: { apikey: FC.config.supabaseChave, Authorization: "Bearer " + j.access_token } }); } catch (e) { /* expira sozinho */ }
      return true;
    },
    // Senha vazada? Consulta o Have I Been Pwned por k-anonimato: só os 5
    // primeiros caracteres do hash SHA-1 saem daqui. null = não deu para checar.
    async senhaVazada(senha) {
      try {
        const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(senha));
        const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
        const r = await fetch("https://api.pwnedpasswords.com/range/" + hex.slice(0, 5), { headers: { "Add-Padding": "true" } });
        if (!r.ok) return null;
        const linha = (await r.text()).split("\n").find((l) => l.startsWith(hex.slice(5)));
        return linha ? Number(linha.split(":")[1]) || 0 : 0;
      } catch (e) { return null; }
    },
    async sairDosOutros() { checa(await sb.auth.signOut({ scope: "others" })); },
    async verificarTotp(factorId, codigo) {
      const d = checa(await sb.auth.mfa.challenge({ factorId }));
      return checa(await sb.auth.mfa.verify({ factorId, challengeId: d.id, code: codigo }));
    },
    async removerTotp(factorId) { return checa(await sb.auth.mfa.unenroll({ factorId })); },
    usuario: null,
  };

  // ------------------------------------------------------------------ leitura em páginas
  async function tudo(tabela, ordem, asc = true) {
    const passo = 1000;
    let ini = 0, saida = [];
    for (;;) {
      let q = sb.from(tabela).select("*").range(ini, ini + passo - 1);
      if (ordem) q = q.order(ordem, { ascending: asc });
      const pag = checa(await q);
      saida = saida.concat(pag);
      if (pag.length < passo) return saida;
      ini += passo;
    }
  }

  // Tabela criada por migration que talvez ainda não esteja no banco de
  // produção (o app vai ao ar antes): sem ela, volta lista vazia e o app
  // segue como antes. Ver docs/decisoes.md (D-003).
  const TABELA_AUSENTE = /PGRST205|42P01|does not exist|Could not find the table/i;
  function tabelaAusente(e) { return !!e && (TABELA_AUSENTE.test(String(e.code || "")) || TABELA_AUSENTE.test(String(e.message || ""))); }
  const ausentes = new Set();
  async function opcional(tabela, ordem) {
    if (ausentes.has(tabela)) return [];
    try { return await tudo(tabela, ordem); } catch (e) {
      if (tabelaAusente(e)) { ausentes.add(tabela); return []; }
      throw e;
    }
  }

  const num = (v) => (v == null ? null : Number(v));
  function normAtivo(a) { return { ...a, quantidade: num(a.quantidade) || 0, preco_medio: num(a.preco_medio) }; }
  function normRF(r) { return { ...r, taxa: num(r.taxa), valor_aplicado: num(r.valor_aplicado) || 0, valor_atual: num(r.valor_atual) }; }
  function normAporte(a) { return { ...a, quantidade: num(a.quantidade), preco: num(a.preco), valor: num(a.valor), taxa: num(a.taxa), do_provento: num(a.do_provento) }; }
  function normMov(m) {
    return { ...m, cabecas: Number(m.cabecas), peso_medio_kg: num(m.peso_medio_kg), preco_arroba: num(m.preco_arroba),
             preco_cabeca: num(m.preco_cabeca), valor_total: num(m.valor_total) || 0, despesas: num(m.despesas) || 0, reinvestido: num(m.reinvestido),
             cabecas_saida: num(m.cabecas_saida), cabecas_entrada: num(m.cabecas_entrada),
             valor_referencia_saida: num(m.valor_referencia_saida), valor_referencia_entrada: num(m.valor_referencia_entrada) };
  }

  // ------------------------------------------------------------------ dados
  FC.db = {
    async carregaTudo() {
      const [ativos, rendaFixa, aportes, prefs, movs, custos, pesagens, historico, ganhos, potes, potesMovs, movsInternos, agroLotes, parametros, despesas, parcelamentos, eventosFuturos, planosMensais, planosLog, alertasPreco, revisoes, notificacoes] = await Promise.all([
        tudo("ativos", "id"), tudo("renda_fixa", "id"), tudo("aportes", "data"),
        sb.from("preferencias").select("*").maybeSingle().then(checa),
        tudo("agro_movimentos", "data"), tudo("agro_custos", "data"), tudo("agro_pesagens", "data"),
        tudo("patrimonio_historico", "data"), tudo("ganhos", "inicio"),
        // tabelas do plano de evolução: vazias se a migration ainda não foi aplicada
        opcional("potes", "criado_em"), opcional("potes_movimentos", "data"), opcional("movimentos_internos", "data"),
        opcional("agro_lotes", "criado_em"), opcional("parametros_fiscais", "chave"),
        opcional("despesas", "data"), opcional("parcelamentos", "inicio"), opcional("eventos_futuros", "data"), opcional("planos_mensais", "mes"), opcional("planos_mensais_log", "quando"),
        opcional("alertas_preco", "criado_em"), opcional("revisoes", "data"), opcional("notificacoes", "quando"),
      ]);
      return {
        ativos: ativos.map(normAtivo),
        rendaFixa: rendaFixa.map(normRF),
        aportes: aportes.map(normAporte),
        prefsBrutas: prefs || {},
        ganhos: ganhos.map((g) => ({ ...g, valor: num(g.valor), imposto_fixo_mensal: num(g.imposto_fixo_mensal), imposto_pct: num(g.imposto_pct) })),
        potes: potes.map((p) => ({ ...p, meta_valor: num(p.meta_valor) })),
        potesMovs: potesMovs.map((m) => ({ ...m, valor: num(m.valor) })),
        movimentosInternos: movsInternos,
        agroLotes: agroLotes.map((l) => ({ ...l, valor_estimado_cabeca: num(l.valor_estimado_cabeca), preco_esperado_cabeca: num(l.preco_esperado_cabeca),
          cabecas_previstas: num(l.cabecas_previstas) })),
        parametros: parametros.map((p) => ({ ...p, valor: num(p.valor) })),
        despesas: despesas.map((d) => ({ ...d, valor: num(d.valor) })),
        eventosFuturos, planosLog, revisoes, notificacoes,
        alertasPreco: alertasPreco.map((a) => ({ ...a, valor: num(a.valor) })),
        planosMensais: planosMensais.map((p) => ({ ...p, meta_total: num(p.meta_total), aportado_total: num(p.aportado_total), valor_fixo: num(p.valor_fixo),
          sobra_prevista: num(p.sobra_prevista), sobra_real: num(p.sobra_real), renda_real: num(p.renda_real), impostos_previstos: num(p.impostos_previstos),
          despesas_previstas: num(p.despesas_previstas), impostos_reais: num(p.impostos_reais), despesas_reais: num(p.despesas_reais) })),
        parcelamentos: parcelamentos.map((p) => ({ ...p, valor_total: num(p.valor_total), n_parcelas: Number(p.n_parcelas) })),
        historico: historico.map((h) => ({ ...h, patrimonio: num(h.patrimonio), renda_variavel: num(h.renda_variavel) || 0,
          cripto: num(h.cripto) || 0, renda_fixa: num(h.renda_fixa) || 0, agro: num(h.agro) || 0, investido: num(h.investido) })),
        // troca vira venda + compra para o rebanho e o caixa; os brutos ficam
        // em movsBrutos (o ciclo por lote e as listagens usam eles)
        agro: { movs: FC.lotes.expandeTrocas(movs.map(normMov)), movsBrutos: movs.map(normMov), custos: custos.map((c) => ({ ...c, valor: num(c.valor) })),
                pesagens: pesagens.map((p) => ({ ...p, peso_medio_kg: num(p.peso_medio_kg), cabecas: Number(p.cabecas) })) },
      };
    },

    opcional, tabelaAusente,
    // progresso do onboarding (Marco 14): uma linha por conta
    async salvaOnboarding(linha) {
      return checa(await sb.from("onboarding_estado").upsert({ user_id: FC.auth.usuario.id, ...linha }, { onConflict: "user_id" }).select().single());
    },
    // a tabela existe no banco? (false só depois de uma leitura que a achou ausente)
    temTabela(tabela) { return !ausentes.has(tabela); },

    // genéricos
    async inserir(tabela, linha) { return checa(await sb.from(tabela).insert(linha).select().single()); },
    async inserirVarios(tabela, linhas, conflito) {
      if (!linhas.length) return [];
      const saida = [];
      for (let i = 0; i < linhas.length; i += 500) {
        let q = conflito
          ? sb.from(tabela).upsert(linhas.slice(i, i + 500), { onConflict: conflito, ignoreDuplicates: true })
          : sb.from(tabela).insert(linhas.slice(i, i + 500));
        saida.push(...(checa(await q.select()) || []));
      }
      return saida;
    },
    async atualizar(tabela, id, campos) { return checa(await sb.from(tabela).update(campos).eq("id", id).select().single()); },
    async apagar(tabela, id) { checa(await sb.from(tabela).delete().eq("id", id)); },

    async gravaPrefs(campos) {
      const uid = FC.auth.usuario.id;
      return checa(await sb.from("preferencias").upsert({ user_id: uid, ...campos, atualizado_em: new Date().toISOString() }).select().single());
    },

    // foto do dia: no mesmo dia, a mais recente substitui a anterior
    async gravaRegistro(linha) {
      return checa(await sb.from("patrimonio_historico").upsert({ ...linha, user_id: FC.auth.usuario.id }, { onConflict: "user_id,data" }).select().single());
    },
    async log(evento, detalhe = {}) {
      try { await sb.from("log_sistema").insert({ user_id: FC.auth.usuario.id, origem: "app", evento, detalhe }); } catch (e) { /* log não pode travar o app */ }
    },
    async logs(limite = 60) {
      return checa(await sb.from("log_sistema").select("*").order("quando", { ascending: false }).limit(limite));
    },

    async apagaConta() {
      // apaga os dados de todas as tabelas; a conta continua existindo
      for (const t of ["aportes", "ativos", "renda_fixa", "agro_movimentos", "agro_custos", "agro_pesagens", "preferencias", "patrimonio_historico", "ganhos"]) {
        checa(await sb.from(t).delete().not("user_id", "is", null));
      }
    },
  };

  // ------------------------------------------------------------------ conexões com IA (MCP)
  // Um assistente de IA (Claude, ChatGPT…) entra pela Edge Function "mcp" com
  // um token OAuth desta conta. O que ele pode fazer é o que está em
  // mcp_acessos: sem linha, nada; com linha, lê; com escrita, edita. A linha
  // só nasce aqui, numa sessão do próprio app (ver o bloco do MCP no schema).
  FC.mcp = {
    url: FC.config.supabaseUrl + "/functions/v1/mcp",
    // o pedido de autorização que trouxe a pessoa à tela de consentimento;
    // se ela já autorizou esse cliente antes, vem só { redirect_url }
    async pedido(id) { return checa(await sb.auth.oauth.getAuthorizationDetails(id)); },
    // grava o alcance ANTES de aprovar: o token já nasce com a regra valendo
    async aprova(id, cliente, escrita) {
      const uid = FC.auth.usuario.id;
      checa(await sb.from("mcp_acessos").upsert({ user_id: uid, client_id: cliente.id, nome: String(cliente.name || "").slice(0, 120), escrita: !!escrita }));
      try {
        return checa(await sb.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })).redirect_url;
      } catch (e) {
        try { await sb.from("mcp_acessos").delete().eq("user_id", uid).eq("client_id", cliente.id); } catch (e2) { /* sem token, a linha não vale nada */ }
        throw e;
      }
    },
    async nega(id) { return checa(await sb.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true })).redirect_url; },
    // o que o Auth diz que está autorizado, com o alcance que o banco aplica
    async lista() {
      const [grants, linhas] = await Promise.all([
        sb.auth.oauth.listGrants().then(checa),
        sb.from("mcp_acessos").select("*").then(checa),
      ]);
      const porId = Object.fromEntries((linhas || []).map((l) => [l.client_id, l]));
      const saida = (grants || []).map((g) => {
        const l = porId[g.client.id];
        delete porId[g.client.id];
        return { id: g.client.id, nome: g.client.name || (l && l.nome) || "Cliente sem nome", site: g.client.uri || "", desde: g.granted_at, com_dados: !!l, escrita: !!(l && l.escrita) };
      });
      // linha sem autorização no Auth: não entra mais, mas aparece para limpar
      for (const l of Object.values(porId)) saida.push({ id: l.client_id, nome: l.nome || "Cliente sem nome", site: "", desde: l.criado_em, com_dados: true, escrita: !!l.escrita, orfa: true });
      return saida;
    },
    async mudaEscrita(clienteId, escrita) {
      return checa(await sb.from("mcp_acessos").update({ escrita: !!escrita }).eq("user_id", FC.auth.usuario.id).eq("client_id", clienteId).select().single());
    },
    // primeiro o banco (o token em uso para de ler na hora), depois o Auth
    // (apaga os tokens de renovação desse cliente)
    async revoga(clienteId) {
      checa(await sb.from("mcp_acessos").delete().eq("user_id", FC.auth.usuario.id).eq("client_id", clienteId));
      const { error } = await sb.auth.oauth.revokeGrant({ clientId: clienteId });
      if (error && !/not found/i.test(error.message || "")) throw error;
    },
  };

  // ------------------------------------------------------------------ perfil do investidor
  // Tudo opcional: se as tabelas ainda não existem no banco (schema não
  // aplicado), carrega() devolve { indisponivel: true } e o app segue sem perfil.
  FC.perfilDb = {
    async carrega() {
      try {
        const uid = FC.auth.usuario.id;
        const [atual, rascunho, adiados, modo, ativou] = await Promise.all([
          sb.from("perfil_atual").select("*").maybeSingle().then(checa),
          sb.from("perfil_rascunho").select("*").maybeSingle().then(checa),
          sb.from("onboarding_eventos").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("evento", "adiado").then((r) => { if (r.error) throw r.error; return r.count || 0; }),
          sb.rpc("modo_recomendacao").then((r) => (r.error ? "educativo" : r.data || "educativo")),
          sb.from("onboarding_eventos").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("evento", "ativacao").then((r) => (r.error ? 0 : r.count || 0)),
        ]);
        let plano = null;
        if (atual) {
          plano = checa(await sb.from("plano_investimento").select("*").eq("perfil_id", atual.id).order("criado_em", { ascending: false }).limit(1).maybeSingle());
        }
        return { indisponivel: false, atual: atual ? { ...atual, necessidade: num(atual.necessidade) } : null, rascunho, plano, adiamentos: adiados, modo, ativou: ativou > 0 };
      } catch (e) {
        console.warn("perfil indisponível:", e.message || e);
        return { indisponivel: true, atual: null, rascunho: null, plano: null, adiamentos: 0, modo: "educativo", ativou: false };
      }
    },
    async salvaRascunho(respostas, passo) {
      return checa(await sb.from("perfil_rascunho").upsert({ user_id: FC.auth.usuario.id, versao_modelo: FC.PERFIL.versao, respostas, passo, atualizado_em: new Date().toISOString() }).select().single());
    },
    async apagaRascunho() { try { await sb.from("perfil_rascunho").delete().eq("user_id", FC.auth.usuario.id); } catch (e) { /* segue */ } },
    // o banco recalcula T, C e score: valor adulterado é recusado
    async conclui({ respostas, calculo, origem, necessidade }) {
      return checa(await sb.from("perfil_investidor").insert({
        versao_modelo: calculo.versao, origem, respostas, tolerancia: calculo.tolerancia, capacidade: calculo.capacidade,
        necessidade: necessidade == null || !Number.isFinite(necessidade) ? null : Math.round(necessidade * 1e4) / 1e4,
        score: calculo.score, perfil: calculo.perfil, consistencia: calculo.consistencia,
      }).select().single());
    },
    async salvaPlano({ perfilId, plano, modo }) {
      return checa(await sb.from("plano_investimento").insert({ perfil_id: perfilId, versao_modelo: FC.PERFIL.versao, modo, plano }).select().single());
    },
    async decide(id, decisao, antes, depois) {
      return checa(await sb.from("plano_investimento").update({ decisao, metas_antes: antes || null, metas_depois: depois || null, decidido_em: new Date().toISOString() }).eq("id", id).select().single());
    },
    async historico() {
      return checa(await sb.from("perfil_investidor").select("*").order("criado_em", { ascending: false }).limit(50));
    },
    async planos() {
      return checa(await sb.from("plano_investimento").select("id,perfil_id,modo,decisao,criado_em,decidido_em,metas_antes,metas_depois").order("criado_em", { ascending: false }).limit(50));
    },
    // só o nome do passo e o tempo: nunca valor financeiro
    async evento(evento, passo = null, duracaoMs = null) {
      try {
        await sb.from("onboarding_eventos").insert({ user_id: FC.auth.usuario.id, evento, passo: passo ? String(passo).slice(0, 40) : null,
          duracao_ms: duracaoMs == null ? null : Math.max(0, Math.min(86400000, Math.round(duracaoMs))) });
      } catch (e) { /* telemetria não trava o app */ }
    },
    async funil(dias = 90) { return checa(await sb.rpc("admin_funil_onboarding", { dias })); },
    // direito do titular: perfil, planos e histórico em JSON
    async exporta() {
      const [perfis, planos, rascunho] = await Promise.all([FC.perfilDb.historico(), FC.perfilDb.planos(),
        sb.from("perfil_rascunho").select("*").maybeSingle().then(checa)]);
      return { perfis, planos, rascunho };
    },
  };

  // ------------------------------------------------------------------ mercado
  // Cache em memória + no navegador: dado público de mercado, guardado só
  // para a próxima abertura ser instantânea. A fonte da verdade é a Edge
  // Function, que tem o próprio cache no banco.
  const memoria = {};
  const VALIDADE = { universo: 60 * 60 * 1000, historicos: 60 * 60 * 1000, benchmarks: 6 * 60 * 60 * 1000 };

  async function chama(corpo) {
    const { data, error } = await sb.functions.invoke("mercado", { body: corpo });
    if (error) {
      let msg = error.message;
      try { const j = await error.context.json(); msg = j.erro || msg; } catch (e) { /* sem corpo */ }
      throw new Error("Mercado: " + msg);
    }
    return data;
  }

  function doNavegador(chave, validade) {
    const x = memoria[chave] || FC.local.ler("m:" + chave, null);
    if (x && Date.now() - x.t < validade) return x.d;
    return null;
  }
  function guarda(chave, d) {
    memoria[chave] = { t: Date.now(), d };
    // o universo inteiro passa de 500 KB; o navegador aguenta, mas se
    // faltar espaço simplesmente não guarda
    FC.local.gravar("m:" + chave, { t: Date.now(), d });
  }

  FC.mercado = {
    // exclui a conta de quem está logado (com 2FA, a sessão precisa ser aal2)
    async apagarConta() {
      const d = await chama({ acao: "apagar_conta", confirmacao: "APAGAR" });
      if (d?.erro || d?.ok !== true) throw new Error(d?.erro || "não foi possível excluir a conta");
      return d;
    },
    async universo(forcar = false) {
      if (!forcar) { const c = doNavegador("universo", VALIDADE.universo); if (c) return c; }
      const d = await chama({ acao: "universo", forcar });
      guarda("universo", d);
      return d;
    },
    async historicos(itens, anos = 3, forcar = false) {
      const saida = {}, faltam = [];
      for (const it of itens) {
        const k = `h:${it.ticker}:${anos}`;
        const c = !forcar && doNavegador(k, VALIDADE.historicos);
        if (c) saida[it.ticker] = c; else faltam.push(it);
      }
      for (let i = 0; i < faltam.length; i += 40) {
        const lote = faltam.slice(i, i + 40);
        const d = await chama({ acao: "historicos", itens: lote, anos, forcar });
        for (const [t, s] of Object.entries(d || {})) {
          saida[t] = s;
          if (!s.erro) guarda(`h:${t}:${anos}`, s);
        }
      }
      return saida;
    },
    async benchmarks(anos = 5, forcar = false) {
      const k = "bench:" + anos;
      if (!forcar) { const c = doNavegador(k, VALIDADE.benchmarks); if (c) return c; }
      const d = await chama({ acao: "benchmarks", anos, forcar });
      guarda(k, d);
      return d;
    },
    // dividendos/JCP/rendimentos com data com e de pagamento (cache de 6 h aqui, 12 h no servidor)
    async proventos(itens, forcar = false) {
      const saida = {}, faltam = [];
      for (const it of itens) {
        // "prov2": a versão anterior podia guardar a lista vazia de um FII pedido como ação
        const c = !forcar && doNavegador("prov2:" + it.ticker, 6 * 60 * 60 * 1000);
        if (c) saida[it.ticker] = c; else faltam.push(it);
      }
      if (faltam.length) {
        const d = (await chama({ acao: "proventos", itens: faltam })) || {};
        for (const [t, v] of Object.entries(d)) { saida[t] = v; if (!v.erro) guarda("prov2:" + t, v); }
      }
      return saida;
    },
    // raio-x de cada FII pelo informe trimestral da CVM (cache de 1 dia aqui, 7 no servidor)
    async fiisCvm(forcar = false) {
      if (!forcar) { const c = doNavegador("fiis_cvm", 24 * 60 * 60 * 1000); if (c) return c; }
      const d = await chama({ acao: "fiis_cvm", forcar });
      if (d && d.fundos) guarda("fiis_cvm", d);
      return d;
    },
    // títulos do Tesouro Direto: taxa e preço do último dia útil (cache de 1 h aqui, 6 h no servidor)
    async tesouro(forcar = false) {
      if (!forcar) { const c = doNavegador("tesouro", 60 * 60 * 1000); if (c) return c; }
      const d = await chama({ acao: "tesouro", forcar });
      if (d && d.titulos) guarda("tesouro", d);
      return d;
    },
    // CDI e Selic diários e IPCA mensal desde 2015, lidos direto da tabela
    // (dado público). Antes, pede à Edge Function que complete o que faltar.
    async indices(forcar = false) {
      // uma série vazia guardada (Edge Function fora do ar) não vale: tenta de novo
      if (!forcar) { const c = doNavegador("indices", 6 * 60 * 60 * 1000); if (c && c.cdi && c.cdi.length) return c; }
      try { await chama({ acao: "indices" }); } catch (e) { console.warn(e); /* lê o que já existe */ }
      const saida = { cdi: [], selic: [], ipca: [] };
      for (let de = 0; ; de += 1000) {
        const { data, error } = await sb.from("indices_diarios").select("indice,data,valor").order("indice").order("data").range(de, de + 999);
        if (error) throw error;
        for (const r of data) saida[r.indice].push([r.data, Number(r.valor)]);
        if (data.length < 1000) break;
      }
      if (saida.cdi.length) guarda("indices", saida);
      return saida;
    },
    // preço de agora: CoinGecko para cripto, Yahoo para bolsa (cache de 1 min no servidor)
    async cotacoes(itens) {
      if (!itens.length) return {};
      return (await chama({ acao: "cotacoes", itens })) || {};
    },
    // módulo Cripto: ranking (cache de 1 min no servidor), gráfico por período, ficha e busca
    async criptoMercado(simbolos = []) {
      return (await chama({ acao: "cripto_mercado", simbolos })) || { moedas: [] };
    },
    async criptoGrafico(id, dias) {
      const k = `cg:${id}:${dias}`;
      // o gráfico de 1 dia muda a cada minuto; os longos, em horas
      const c = doNavegador(k, dias === "1" ? 60 * 1000 : dias === "7" ? 5 * 60 * 1000 : 30 * 60 * 1000);
      if (c) return c;
      const d = await chama({ acao: "cripto_grafico", id, dias });
      if (d && d.precos && d.precos.length) { memoria[k] = { t: Date.now(), d }; }
      return d;
    },
    async criptoDetalhe(id) {
      const k = "cgd:" + id;
      const c = doNavegador(k, 5 * 60 * 1000);
      if (c) return c;
      const d = await chama({ acao: "cripto_detalhe", id });
      if (d && d.id) memoria[k] = { t: Date.now(), d };
      return d;
    },
    async criptoBusca(q) {
      return (await chama({ acao: "cripto_busca", q })) || [];
    },
    // manchetes por RSS (cache de 2 min no servidor)
    async noticias(tema = "mercado") {
      return (await chama({ acao: "noticias", tema })) || { itens: [] };
    },
    limpaCacheLocal() {
      for (const k of Object.keys(memoria)) delete memoria[k];
      try {
        Object.keys(localStorage).filter((k) => k.startsWith("fc:m:")).forEach((k) => localStorage.removeItem(k));
      } catch (e) { /* sem armazenamento */ }
    },
  };
})();
