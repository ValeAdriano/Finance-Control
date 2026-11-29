/* Rentabilidade aporte a aporte.
 *
 * 1. Renda fixa: cada aporte rende da SUA data até hoje, pela taxa dele
 *    (ou a do título). Pós-fixado (CDI/Selic) compõe dia a dia com o
 *    índice publicado para cada dia útil; prefixado usa dias úteis/252;
 *    IPCA + X distribui o IPCA de cada mês pelos dias úteis do mês.
 * 2. Ações, FIIs e cripto: lotes por compra, vendas consumindo os lotes
 *    mais antigos (PEPS/FIFO), cada lote com o próprio resultado.
 * 3. Consolidação por ativo e pela carteira, ponderada por valor e tempo:
 *    - TIR (XIRR) ao ano: a taxa que o SEU dinheiro rendeu, contando quando
 *      cada real entrou e saiu. É a medida certa para quem decide os aportes.
 *    - Retorno no período (Modified Dietz): o ganho dividido pelo capital
 *      médio que ficou aplicado — o mesmo critério, sem anualizar (bom para
 *      prazos curtos, em que anualizar distorce).
 *    A TWR (que ignora o tamanho dos aportes) serve para comparar com o
 *    CDI e o Ibovespa e é calculada na série diária do gráfico.
 */
(function () {
  const FC = window.FC;
  const D = () => FC.datas;
  const INICIO = "2015-01-01";

  // ---------------------------------------------------------------- índices
  // { cdi: [[data, %dia]], selic: [...], ipca: [[AAAA-MM-01, %mês]] } →
  // calendário de dias úteis (o do CDI publicado; depois dele, o do app)
  // e fatores acumulados por indexador e taxa, para consultar em O(1).
  // "reserva" é a foto anual do Banco Central (macro: cdi, selic_meta,
  // ipca_12m): sem a série diária, o título rende por ela (como estimativa)
  // em vez de ficar parado no valor aplicado.
  const aoDia = (anual) => (FC.ok(anual) ? (Math.pow(1 + anual / 100, 1 / 252) - 1) * 100 : null);
  const aoMes = (anual) => (FC.ok(anual) ? (Math.pow(1 + anual / 100, 1 / 12) - 1) * 100 : null);
  function preparaIndices(bruto, reserva) {
    bruto = bruto || {}; reserva = reserva || {};
    const cdi = bruto.cdi || [], selic = bruto.selic || [], ipca = bruto.ipca || [];
    const resCdi = aoDia(reserva.cdi), resSelic = aoDia(reserva.selic_meta) ?? resCdi, resIpca = aoMes(reserva.ipca_12m);
    const mCdi = new Map(cdi), mSelic = new Map(selic), mIpca = new Map(ipca.map(([d, v]) => [d.slice(0, 7), v]));
    const priCal = cdi.length ? cdi[0][0] : null, ultCal = cdi.length ? cdi.at(-1)[0] : null;
    const ultCdi = cdi.length ? cdi.at(-1)[1] : null, priCdi = cdi.length ? cdi[0][1] : null;
    const ultIpca = ipca.length ? ipca.at(-1)[1] : resIpca;
    const hoje = D().hoje();
    // todos os dias corridos de INICIO a hoje (+1, para "até hoje" incluir hoje)
    const dias = [], pos = new Map();
    for (let d = INICIO, i = 0; d <= D().soma(hoje, 1); d = D().soma(d, 1), i++) { dias.push(d); pos.set(d, i); }
    const util = dias.map((d) => (ultCal && d >= priCal && d <= ultCal ? mCdi.has(d) : D().ehUtil(d)));
    const porMes = {};
    dias.forEach((d, i) => { if (util[i]) porMes[d.slice(0, 7)] = (porMes[d.slice(0, 7)] || 0) + 1; });
    // o mês corrente conta todos os dias úteis dele, não só os que já passaram:
    // senão o IPCA do mês inteiro entraria em poucos dias
    const mesFim = dias.at(-1).slice(0, 7);
    for (let d = D().soma(dias.at(-1), 1); d.slice(0, 7) === mesFim; d = D().soma(d, 1)) if (D().ehUtil(d)) porMes[mesFim] = (porMes[mesFim] || 0) + 1;
    const cache = new Map();

    // valor do índice num dia útil e se foi medido ou estimado
    function taxaDia(indexador, d) {
      if (indexador === "selic") {
        if (mSelic.has(d)) return [mSelic.get(d), false];
        if (mCdi.has(d)) return [mCdi.get(d), true];        // Selic ausente: o CDI do dia
      } else if (mCdi.has(d)) return [mCdi.get(d), false];
      if (ultCdi == null) return [indexador === "selic" ? resSelic : resCdi, true];
      return [d > ultCal ? ultCdi : priCdi, true];
    }

    // fatores acumulados: acum[i] = produto dos fatores diários antes do dia i
    function serie(indexador, taxa) {
      const chave = indexador + ":" + taxa;
      if (cache.has(chave)) return cache.get(chave);
      const acum = new Float64Array(dias.length + 1), est = new Uint8Array(dias.length + 1);
      acum[0] = 1;
      for (let i = 0; i < dias.length; i++) {
        let g = 1, e = 0;
        if (util[i]) {
          const d = dias[i];
          if (indexador === "cdi" || indexador === "selic") {
            const [v, estimado] = taxaDia(indexador, d);
            g = v == null ? 1 : 1 + (v / 100) * (taxa / 100); e = estimado ? 1 : 0;
          } else if (indexador === "prefixado") {
            g = Math.pow(1 + taxa / 100, 1 / 252);
          } else if (indexador === "ipca") {
            const m = d.slice(0, 7), v = mIpca.has(m) ? mIpca.get(m) : ultIpca;
            e = mIpca.has(m) ? 0 : 1;
            g = Math.pow(1 + (v || 0) / 100, 1 / (porMes[m] || 21)) * Math.pow(1 + taxa / 100, 1 / 252);
          }
        }
        acum[i + 1] = acum[i] * g;
        est[i + 1] = est[i] + e;
      }
      const s = { acum, est };
      cache.set(chave, s);
      return s;
    }

    // fator de "de" até "ate" (o dia "ate" não rende ainda) e se houve estimativa
    function fator(indexador, taxa, de, ate) {
      if (!(de < ate)) return { f: 1, estimado: false };
      const i = pos.get(de < INICIO ? INICIO : de), j = pos.get(ate > dias.at(-1) ? dias.at(-1) : ate);
      if (i == null || j == null) return { f: 1, estimado: true };
      const s = serie(indexador, Number(taxa) || 0);
      return { f: s.acum[j] / s.acum[i], estimado: s.est[j] - s.est[i] > 0 || de < INICIO };
    }
    return { fator, ultimo: { cdi: ultCal, ipca: ipca.length ? ipca.at(-1)[0] : null, selic: selic.length ? selic.at(-1)[0] : null },
      tem: cdi.length > 0, so_reserva: !cdi.length && resCdi != null, vazio: !cdi.length && resCdi == null };
  }

  // ---------------------------------------------------------------- consolidação
  const anos = (de, ate) => D().dias(de, ate) / 365;

  // TIR com datas (XIRR). fluxos: [{data, valor}], valor < 0 = dinheiro que
  // saiu do bolso (aporte), > 0 = que voltou (resgate, provento, saldo final).
  function xirr(fluxos) {
    const fs = fluxos.filter((f) => Math.abs(f.valor) > 1e-9).sort((a, b) => a.data.localeCompare(b.data));
    if (fs.length < 2 || !fs.some((f) => f.valor < 0) || !fs.some((f) => f.valor > 0)) return null;
    const t0 = fs[0].data, ts = fs.map((f) => anos(t0, f.data));
    const npv = (r) => fs.reduce((s, f, k) => s + f.valor / Math.pow(1 + r, ts[k]), 0);
    const der = (r) => fs.reduce((s, f, k) => s - (ts[k] * f.valor) / Math.pow(1 + r, ts[k] + 1), 0);
    let r = 0.1;
    for (let k = 0; k < 60; k++) {
      const v = npv(r), dv = der(r);
      if (!isFinite(v) || !isFinite(dv) || dv === 0) break;
      const n = r - v / dv;
      if (!isFinite(n) || n <= -0.9999) break;
      if (Math.abs(n - r) < 1e-10) return n * 100;
      r = n;
    }
    // Newton não convergiu: bisseção
    let lo = -0.9999, hi = 10, flo = npv(lo), fhi = npv(hi);
    if (flo * fhi > 0) { hi = 1e4; fhi = npv(hi); if (flo * fhi > 0) return null; }
    for (let k = 0; k < 200; k++) {
      const m = (lo + hi) / 2, fm = npv(m);
      if (Math.abs(fm) < 1e-9) return m * 100;
      if (flo * fm < 0) { hi = m; fhi = fm; } else { lo = m; flo = fm; }
    }
    return ((lo + hi) / 2) * 100;
  }

  // Modified Dietz: ganho ÷ capital médio ponderado pelo tempo que ficou aplicado.
  // Quando o capital médio fica pequeno perto do que foi aplicado (vendeu
  // quase tudo cedo, ou aportou na véspera), o quociente explode e o número
  // perde o sentido: aí volta null com o motivo, em vez de um −97%.
  const DIETZ_BASE_MINIMA = 0.1;   // capital médio ≥ 10% do total aplicado
  function dietzDetalhe(fluxos, valorFinal, fim) {
    const fs = fluxos.filter((f) => Math.abs(f.valor) > 1e-9);
    if (!fs.length) return { pct: null, motivo: "sem fluxos" };
    const ini = fs.reduce((m, f) => (f.data < m ? f.data : m), fs[0].data);
    const T = Math.max(1, D().dias(ini, fim));
    // aqui o fluxo entra com o sinal do bolso para a carteira: aporte +, saída −
    const entra = fs.map((f) => ({ data: f.data, v: -f.valor }));
    const liquido = entra.reduce((s, f) => s + f.v, 0);
    const aplicado = entra.reduce((s, f) => s + Math.max(0, f.v), 0);
    const base = entra.reduce((s, f) => s + f.v * (D().dias(f.data, fim) / T), 0);
    if (!(base > 1e-9)) return { pct: null, motivo: "capital médio nulo ou negativo no período" };
    if (aplicado > 0 && base < aplicado * DIETZ_BASE_MINIMA) {
      return { pct: null, motivo: "capital médio pequeno demais perto do aplicado (vendas ou aportes concentrados): o percentual não teria sentido" };
    }
    return { pct: ((valorFinal - liquido) / base) * 100, motivo: null, capital_medio: base };
  }
  function dietz(fluxos, valorFinal, fim) { return dietzDetalhe(fluxos, valorFinal, fim).pct; }

  // retorno de um lote e o equivalente ao ano (só a partir de 30 dias: abaixo
  // disso, anualizar transforma ruído em número gigante)
  function anualiza(pct, dias) {
    if (pct == null || dias < 30) return null;
    return (Math.pow(1 + pct / 100, 365 / dias) - 1) * 100;
  }

  function resumoFluxos(fluxos, valorFinal, hoje, extra = {}) {
    const aplicado = -fluxos.filter((f) => f.valor < 0).reduce((s, f) => s + f.valor, 0) || 0;
    const devolvido = fluxos.filter((f) => f.valor > 0).reduce((s, f) => s + f.valor, 0);
    const comFinal = fluxos.concat(valorFinal > 0 ? [{ data: hoje, valor: valorFinal }] : []);
    const inicio = fluxos.length ? fluxos.reduce((m, f) => (f.data < m ? f.data : m), fluxos[0].data) : hoje;
    const dias = D().dias(inicio, hoje);
    const dz = dietzDetalhe(fluxos, valorFinal, hoje);
    return {
      aplicado, devolvido, valor_atual: valorFinal,
      ganho: valorFinal + devolvido - aplicado,
      periodo_pct: dz.pct, ...(dz.motivo ? { periodo_motivo: dz.motivo } : {}),
      // a TIR anual só aparece com 90 dias de história
      xirr: dias >= 90 ? xirr(comFinal) : null,
      desde: inicio, dias, ...extra,
    };
  }

  // ---------------------------------------------------------------- renda fixa
  const PADRAO_TAXA = { cdi: 100, selic: 100, prefixado: 0, ipca: 0 };
  function lotesDoTitulo(titulo, aportes) {
    const ind = titulo.tipo, taxa = titulo.taxa != null ? Number(titulo.taxa) : PADRAO_TAXA[ind];
    const lotes = [];
    if (Number(titulo.valor_aplicado) > 0) {
      lotes.push({ id: "inicial", origem: "saldo inicial", data: titulo.data_inicio || String(titulo.criado_em || D().hoje()).slice(0, 10),
        valor: Number(titulo.valor_aplicado), indexador: ind, taxa });
    }
    for (const a of aportes) {
      // os de extrato importado já estão no saldo inicial
      if (a.tipo !== "caixa" || a.historico || a.origem || a.titulo !== titulo.nome) continue;
      lotes.push({ id: a.id, origem: a.valor < 0 ? "resgate" : "aporte", data: a.data, valor: Number(a.valor),
        indexador: a.indexador || ind, taxa: a.taxa != null ? Number(a.taxa) : taxa, proprio: !!(a.indexador || a.taxa != null),
        interno: !!a.movimento_interno_id });
    }
    lotes.sort((a, b) => a.data.localeCompare(b.data));
    // valor atual informado à mão: vale na data dele; o que entrou depois
    // rende pela taxa a partir dali
    if (titulo.valor_atual != null && titulo.valor_atual !== "" && Number.isFinite(Number(titulo.valor_atual))) {
      lotes.manual = { valor: Number(titulo.valor_atual), data: titulo.valor_atual_em || D().hoje() };
    }
    return lotes;
  }

  function rotuloTaxa(indexador, taxa) {
    const n = (v) => FC.fmt.num(v, v % 1 ? 2 : 0);
    return indexador === "cdi" ? `${n(taxa)}% do CDI` : indexador === "selic" ? `${n(taxa)}% da Selic`
      : indexador === "ipca" ? `IPCA + ${n(taxa)}%` : `${n(taxa)}% a.a. pré`;
  }

  // valor de um título num dia (para o gráfico) e a análise completa (para hoje)
  function valorCalculadoEm(lotes, ix, dia) {
    let v = 0;
    const temFator = ix && typeof ix.fator === "function";
    for (const l of lotes) if (l.data <= dia) v += l.valor * (temFator ? ix.fator(l.indexador, l.taxa, l.data, dia).f : 1);
    return v;
  }
  // Com valor informado, a diferença para o calculado é rendimento: antes
  // da data ela entra aos poucos (do primeiro lote até lá), sem virar
  // aporte; depois, o valor informado segue e os lotes novos rendem.
  function valorTituloEm(lotes, ix, dia) {
    const m = lotes.manual;
    if (!m) return valorCalculadoEm(lotes, ix, dia);
    if (dia >= m.data) {
      let v = m.valor;
      const temFator = ix && typeof ix.fator === "function";
      for (const l of lotes) if (l.data > m.data && l.data <= dia) v += l.valor * (temFator ? ix.fator(l.indexador, l.taxa, l.data, dia).f : 1);
      return v;
    }
    const ini = lotes.length ? lotes[0].data : m.data;
    if (dia < ini) return 0;
    const ajuste = m.valor - valorCalculadoEm(lotes, ix, m.data);
    const f = Math.min(1, D().dias(ini, dia) / Math.max(1, D().dias(ini, m.data)));
    return valorCalculadoEm(lotes, ix, dia) + ajuste * f;
  }

  function avaliaTitulo(titulo, aportes, ix, hoje = D().hoje()) {
    const temFator = ix && typeof ix.fator === "function";
    const lotes = lotesDoTitulo(titulo, aportes).map((l) => {
      // o rendimento de um dia útil entra no dia seguinte: hoje vale o acumulado até ontem
      const { f, estimado } = temFator ? ix.fator(l.indexador, l.taxa, l.data, hoje) : { f: 1, estimado: true };
      const atual = l.valor * f, dias = D().dias(l.data, hoje), pct = (f - 1) * 100;
      return { ...l, rotulo_taxa: rotuloTaxa(l.indexador, l.taxa), valor_atual: atual, rendimento: atual - l.valor,
        pct: l.valor > 0 ? pct : null, pct_aa: l.valor > 0 ? anualiza(pct, dias) : null, dias, estimado };
    });
    const calculado = lotes.reduce((s, l) => s + l.valor_atual, 0);
    const brutos = lotesDoTitulo(titulo, aportes);
    const valor = brutos.manual ? valorTituloEm(brutos, ix, hoje) : calculado;
    const manual = brutos.manual ? { ...brutos.manual, ajuste: valor - calculado } : null;
    const fluxos = lotes.map((l) => ({ data: l.data, valor: -l.valor }));
    return { lotes, manual, ...resumoFluxos(fluxos, valor, hoje, { estimado: lotes.some((l) => l.estimado), sem_indices: !temFator || ix.vazio, so_reserva: !!(ix && ix.so_reserva) }) };
  }

  // ---------------------------------------------------------------- ações, FIIs, cripto
  function eventosDoAtivo(item, aportes) {
    const ev = [];
    const importado = aportes.some((a) => a.tipo === "ativo" && a.ticker === item.ticker && a.origem);
    if (!importado && Number(item.quantidade) > 0) {
      ev.push({ id: "inicial", origem: "posição inicial", data: item.data_base || String(item.criado_em || D().hoje()).slice(0, 10),
        q: Number(item.quantidade), preco: item.preco_medio != null ? Number(item.preco_medio) : null });
    }
    for (const a of aportes) {
      if (a.tipo !== "ativo" || a.ticker !== item.ticker || !a.data) continue;
      ev.push({ id: a.id, origem: a.quantidade < 0 ? "venda" : "compra", data: a.data, q: Number(a.quantidade), preco: FC.carteira.precoPreenchido(a, item.classe).preco,
        interno: !!a.movimento_interno_id });
    }
    return ev.sort((a, b) => a.data.localeCompare(b.data) || (a.q < 0) - (b.q < 0));
  }

  function avaliaAtivo(item, aportes, preco, proventosPagos = [], hoje = D().hoje()) {
    const ev = eventosDoAtivo(item, aportes);
    const abertos = [], realizados = [], fluxos = [];
    for (const e of ev) {
      if (e.q > 0) {
        abertos.push({ ...e, q_rest: e.q });
        if (e.preco != null) fluxos.push({ data: e.data, valor: -e.q * e.preco, ...(e.interno ? { interno: true } : {}) });
      } else {
        // venda: consome os lotes mais antigos (PEPS)
        let falta = -e.q;
        if (e.preco != null) fluxos.push({ data: e.data, valor: falta * e.preco, ...(e.interno ? { interno: true } : {}) });
        for (const l of abertos) {
          if (falta <= 1e-12) break;
          const usa = Math.min(l.q_rest, falta);
          if (usa <= 0) continue;
          l.q_rest -= usa; falta -= usa;
          realizados.push({ data_compra: l.data, data_venda: e.data, q: usa, preco_compra: l.preco, preco_venda: e.preco,
            ganho: l.preco != null && e.preco != null ? usa * (e.preco - l.preco) : null, pct: l.preco && e.preco != null ? (e.preco / l.preco - 1) * 100 : null });
        }
      }
    }
    for (const p of proventosPagos) fluxos.push({ data: p.pagamento || p.data_com, valor: p.valor });
    const lotes = abertos.filter((l) => l.q_rest > 1e-12).map((l) => {
      const custo = l.preco != null ? l.q_rest * l.preco : null, atual = preco != null ? l.q_rest * preco : null;
      const pct = l.preco && preco != null ? (preco / l.preco - 1) * 100 : null, dias = D().dias(l.data, hoje);
      return { ...l, quantidade: l.q_rest, custo, valor_atual: atual, rendimento: custo != null && atual != null ? atual - custo : null,
        pct, pct_aa: anualiza(pct, dias), dias };
    });
    const q = lotes.reduce((s, l) => s + l.quantidade, 0);
    // sem o custo de alguma compra (mesmo já vendida) não há como medir o
    // retorno do ativo inteiro; sem o preço de agora ou o de uma venda, também não
    const semCusto = ev.some((e) => e.q > 0 && e.preco == null);
    const semPreco = (preco == null && q > 1e-12) || ev.some((e) => e.q < 0 && e.preco == null);
    const valor = preco != null ? q * preco : 0;
    const r = semCusto || semPreco ? { aplicado: null, valor_atual: valor, ganho: null, periodo_pct: null, xirr: null, desde: ev[0] && ev[0].data, dias: null }
      : resumoFluxos(fluxos, valor, hoje);
    return { lotes, realizados, quantidade: q, sem_custo: semCusto, sem_preco: semPreco,
      proventos: proventosPagos.reduce((s, p) => s + p.valor, 0), fluxos, ...r };
  }

  // ---------------------------------------------------------------- carteira
  // tudo junto: ativos, renda fixa e agro, cada um com seus fluxos datados
  function carteira(dados, base, ix, pagamentos = []) {
    const hoje = D().hoje();
    const porTicker = {};
    for (const p of pagamentos) if (p.status === "pago") (porTicker[p.ticker] = porTicker[p.ticker] || []).push(p);
    const ativos = dados.ativos.filter((a) => a.posicao || base.aportes.some((x) => x.tipo === "ativo" && x.ticker === a.ticker))
      .map((a) => ({ ticker: a.ticker, classe: a.classe, ...avaliaAtivo(a.item, base.aportes, a.preco, porTicker[a.ticker] || [], hoje) }));
    const titulos = base.rendaFixa.map((t) => ({ nome: t.nome, ...avaliaTitulo(t, base.aportes, ix, hoje) }));
    // agro: só o que passa do caixa da atividade sai do bolso (aporte) e só
    // o que não é reinvestido volta (saque) — ver FC.agro.caixa
    const cxAgro = FC.agro.caixa(base.agro.movs, base.agro.custos);
    const fAgro = [];
    // venda do agro que virou movimento interno (foi para um pote): o saque
    // não volta ao bolso, fica no pote (que está no valor final)
    const internas = new Set((base.agro.movs || []).filter((m) => m.movimento_interno_id).map((m) => m.id));
    for (const f of cxAgro.fluxos) {
      if (f.aporte > 0) fAgro.push({ data: f.data, valor: -f.aporte });
      if (f.saque > 0) fAgro.push({ data: f.data, valor: f.saque, ...(internas.has(f.id) ? { interno: true } : {}) });
    }
    const valorAgroHoje = (dados.agro.valorRebanho || 0) + cxAgro.saldo;
    const agro = fAgro.length ? resumoFluxos(fAgro, valorAgroHoje, hoje) : null;

    const grupo = (lista, filtro) => {
      const ok = lista.filter(filtro).filter((x) => x.aplicado != null);
      if (!ok.length) return null;
      const fl = ok.flatMap((x) => x.fluxos || x.lotes.map((l) => ({ data: l.data, valor: -l.valor })));
      return resumoFluxos(fl, ok.reduce((s, x) => s + (x.valor_atual || 0), 0), hoje, { n: ok.length });
    };
    const classes = {
      bolsa: grupo(ativos, (a) => a.classe !== "cripto"),
      cripto: grupo(ativos, (a) => a.classe === "cripto"),
      renda_fixa: grupo(titulos, () => true),
      agro,
    };
    // escopos da tela: os fluxos são somados antes de medir (Dietz e TIR não são média das classes)
    const escopos = {
      demais: grupo([...ativos.filter((a) => a.classe !== "cripto"), ...titulos,
        ...(agro ? [{ aplicado: agro.aplicado, valor_atual: valorAgroHoje, fluxos: fAgro }] : [])], () => true),
      cripto: classes.cripto && { ...classes.cripto },
    };
    const comValor = Object.values(escopos).filter(Boolean);
    const somaEscopos = comValor.reduce((s, e) => s + e.valor_atual, 0);
    for (const e of comValor) e.peso = somaEscopos > 0 ? e.valor_atual / somaEscopos : null;
    // caixa de proventos: o provento que fica guardado não volta ao bolso e a
    // parte da compra paga com ele não sai do bolso — ver FC.caixaProventos
    const cx = dados.caixa_proventos && dados.caixa_proventos.ativo ? dados.caixa_proventos : null;
    const fCx = [];
    if (cx) {
      const medidos = new Set(ativos.filter((a) => a.aplicado != null).map((a) => a.ticker));
      for (const e of cx.entradas) if (e.fluxo && medidos.has(e.ticker)) fCx.push({ data: e.data, valor: -e.valor });
      for (const s of cx.saidas) if (s.usado > 0) fCx.push({ data: s.data, valor: s.usado });
    }
    // movimentos internos (Marco 3) não são dinheiro novo nem devolvido: ficam
    // fora do total (entram no resultado do ativo e da classe). Dinheiro que
    // entrou de fora num pote é aporte; o saldo dos potes fora de títulos
    // entra no valor final.
    const pts = dados.potes;
    const fPotes = pts ? (base.potesMovs || []).filter((m) => !m.movimento_interno_id && !m.transferencia_id && Math.abs(Number(m.valor)) > 1e-9)
      .map((m) => ({ data: m.data, valor: -Number(m.valor) })) : [];
    const fl = [
      ...ativos.filter((a) => a.aplicado != null).flatMap((a) => a.fluxos),
      ...titulos.flatMap((t) => t.lotes.map((l) => ({ data: l.data, valor: -l.valor, ...(l.interno ? { interno: true } : {}) }))),
      ...fAgro, ...fPotes,
    ].filter((f) => !f.interno).map((f) => ({ ...f }));
    // o ajuste abate o fluxo do mesmo dia (a compra, o provento) em vez de
    // virar um resgate ou aporte à parte; sem par, entra sozinho
    for (const a of fCx) {
      const par = fl.find((f) => f.data === a.data && Math.sign(f.valor) === -Math.sign(a.valor) && Math.abs(f.valor) >= Math.abs(a.valor) - 1e-9);
      if (par) par.valor += a.valor; else fl.push(a);
    }
    const final = ativos.filter((a) => a.aplicado != null).reduce((s, a) => s + a.valor_atual, 0)
      + titulos.reduce((s, t) => s + t.valor_atual, 0) + (agro ? valorAgroHoje : 0) + (cx ? cx.saldo : 0) + (pts ? pts.externo : 0);
    const sem_custo = ativos.filter((a) => a.sem_custo).map((a) => a.ticker);
    const sem_preco = ativos.filter((a) => a.sem_preco && !a.sem_custo).map((a) => a.ticker);
    // posição inicial sem data_base: só aviso, o ativo continua na conta
    const sem_data_base = dados.ativos.filter((a) => a.item && !a.item.data_base && eventosDoAtivo(a.item, base.aportes).some((e) => e.id === "inicial"))
      .map((a) => a.ticker);
    return { ativos, titulos, classes, escopos, total: fl.length ? resumoFluxos(fl, final, hoje) : null,
      sem_custo, sem_preco, faltando: { sem_custo, sem_preco, sem_data_base } };
  }

  // ---------------------------------------------------------------- rebanho no tempo
  // As cabeças entram em lotes por categoria (compra, nascimento, outra
  // entrada), mudam de categoria com o lote (reclassificação) e saem na
  // ordem em que entraram (venda, morte, outra saída) — da própria
  // categoria e, se faltar, de onde o animal veio, como em FC.agro.analisa.
  // Cada pedaço de lote vira um segmento {de, ate, n, v0, v1}: valor por
  // cabeça na entrada e na saída, com uma reta entre os dois.
  // "ag" é o resultado de FC.agro.analisa (valor de hoje por categoria).
  // Avaliado pelo custo (ag.pelo_custo), a cabeça vale o que custou até sair.
  function segmentosDoRebanho(movs, ag, hoje) {
    const peloCusto = !!(ag && ag.pelo_custo);
    const ordem = { compra: 0, nascimento: 0, entrada: 0, reclassificacao: 1, venda: 2, morte: 2, saida: 2 };
    const ms = (movs || []).filter((m) => m.tipo in ordem && m.cabecas > 0)
      .sort((a, b) => a.data.localeCompare(b.data) || ordem[a.tipo] - ordem[b.tipo] || String(a.criado_em || "").localeCompare(String(b.criado_em || "")));
    const ORIGEM = FC.agro.ORIGEM || {};
    const abertos = {}, segs = [];
    const lotes = (c) => (abertos[c] = abertos[c] || []);
    const tem = (c) => (abertos[c] || []).reduce((s, l) => s + l.n, 0);
    // tira n cabeças de uma categoria, dos lotes mais antigos primeiro
    const tira = (c, n, fecha) => {
      const ls = lotes(c);
      while (n > 0 && ls.length) {
        const l = ls[0], q = Math.min(n, l.n);
        fecha(l, q);
        l.n -= q; n -= q;
        if (l.n <= 0) ls.shift();
      }
    };
    for (const m of ms) {
      if (ordem[m.tipo] === 0) {
        const vt = m.valor_total || m.valor_estimado;
        const v0 = m.tipo === "compra" ? (m.valor_total + m.despesas) / m.cabecas
          : m.tipo === "nascimento" ? 0 : vt ? vt / m.cabecas : null;
        lotes(m.categoria).push({ de: m.data, n: m.cabecas, v0 });
        continue;
      }
      if (m.tipo === "reclassificacao") {
        // o lote leva a data e o valor de entrada para a categoria nova
        const dest = lotes(m.categoria_destino);
        tira(m.categoria, Math.min(m.cabecas, tem(m.categoria)), (l, q) => dest.push({ de: l.de, n: q, v0: l.v0 }));
        dest.sort((a, b) => a.de.localeCompare(b.de));
        continue;
      }
      // morte e saída sem valor: a cabeça some pelo valor que tinha (perda no dia)
      const v1 = m.tipo === "venda" ? Math.max(0, m.valor_total - m.despesas) / m.cabecas
        : m.tipo === "saida" && m.valor_total ? m.valor_total / m.cabecas : null;
      // pelo custo, a cabeça vale o que custou até o dia da venda
      const fecha = (l, q) => segs.push({ de: l.de, ate: m.data, n: q, v0: l.v0, v1: peloCusto && l.v0 != null ? l.v0 : v1, venda: m.tipo === "venda" ? v1 : null });
      const antes = (ORIGEM[m.categoria] || []).slice().reverse();
      const cats = [m.categoria, ...antes, ...Object.keys(abertos).filter((c) => c !== m.categoria && !antes.includes(c))];
      let falta = m.cabecas;
      for (const c of cats) {
        const q = Math.min(falta, tem(c));
        if (q > 0) { tira(c, q, fecha); falta -= q; }
        if (falta <= 0) break;
      }
    }
    // quem ainda está no pasto termina hoje no valor pela arroba da sua categoria
    const valorHoje = typeof ag === "number" ? ag : (ag && ag.valorRebanho) || 0;
    const porCatHoje = {};
    for (const c of (ag && ag.porCategoria) || []) if (c.cabecas > 0) porCatHoje[c.categoria] = c.valor / c.cabecas;
    const cab = Object.keys(abertos).reduce((s, c) => s + tem(c), 0);
    const porCabHoje = cab ? valorHoje / cab : 0;
    for (const [c, ls] of Object.entries(abertos)) {
      for (const l of ls) if (l.n > 0) segs.push({ de: l.de, ate: hoje, n: l.n, v0: l.v0, v1: peloCusto && l.v0 != null ? l.v0 : porCatHoje[c] ?? porCabHoje, aberto: true });
    }
    for (const g of segs) {
      if (g.v0 == null && g.v1 == null) g.v0 = g.v1 = porCabHoje;
      else if (g.v0 == null) g.v0 = g.v1;
      else if (g.v1 == null) g.v1 = g.v0;
      g.dias = Math.max(1, D().dias(g.de, g.ate));
    }
    return segs;
  }

  function curvaDoRebanho(movs, ag, hoje) {
    const segs = segmentosDoRebanho(movs, ag, hoje);
    return (d) => {
      let v = 0;
      for (const g of segs) {
        if (d < g.de || (!g.aberto && d >= g.ate)) continue;
        const f = Math.min(1, D().dias(g.de, d) / g.dias);
        v += g.n * (g.v0 + (g.v1 - g.v0) * f);
      }
      return v;
    };
  }

  // ---------------------------------------------------------------- ciclos do rebanho
  // O gado não rende enquanto está no pasto: o resultado aparece na venda.
  // Cada venda fecha os lotes que saíram (os mais antigos primeiro), com o
  // custo de entrada deles e a parte dos custos da atividade (nutrição,
  // sanidade, mão de obra…) que coube a essas cabeças: cada custo é rateado
  // pelas cabeças que estavam no pasto na data dele.
  function ciclosDoRebanho(movs, custos, ag, hoje) {
    const segs = segmentosDoRebanho(movs, ag, hoje).filter((g) => g.n > 0);
    const extra = segs.map(() => 0);
    for (const c of custos || []) {
      if (!(c.valor > 0) || !c.data) continue;
      const vivos = segs.map((g, i) => (g.de <= c.data && (g.aberto || c.data < g.ate) ? i : -1)).filter((i) => i >= 0);
      const cab = vivos.reduce((s, i) => s + segs[i].n, 0);
      if (cab > 0) for (const i of vivos) extra[i] += (c.valor * segs[i].n) / cab;
    }
    const out = [];
    segs.forEach((g, i) => {
      if (g.aberto || g.venda == null) return;
      const custo = g.n * (g.v0 || 0) + extra[i];
      if (!(custo > 0)) return;
      out.push({ de: g.de, ate: g.ate, cabecas: g.n, custo, venda: g.n * g.venda, dias: g.dias });
    });
    return out.sort((a, b) => a.ate.localeCompare(b.ate));
  }

  // ---------------------------------------------------------------- série diária
  // O patrimônio reconstruído dia a dia: posições × preço de cada dia +
  // renda fixa rendendo + o rebanho no valor do app. "fluxo" acumula o
  // dinheiro que entrou, para separar aporte de rendimento. Proventos pagos
  // (FC.dividendos.analisa(...).pagamentos) saem do fluxo na data de
  // pagamento — o dinheiro voltou ao bolso e conta como rendimento (com
  // caixa de proventos, ficam no saldo dele em vez de sair);
  // "proventos" acumula só eles. "partes" separa valor e fluxo em renda
  // variável (rv: ações, FIIs, ETFs e cripto), renda fixa (rf: títulos e o
  // caixa de proventos) e agro, para medir cada uma contra a sua referência.
  // "rv_cripto" e "rv_demais" são a divisão de rv (somam rv).
  function serieDiaria(base, mercado, ix, prefs, valorHoje, pagamentos = []) {
    const hoje = D().hoje(), hist = (mercado && mercado.historicos) || {}, spot = (mercado && mercado.spot) || {};
    // o saldo de hoje já inclui o movimento interno datado no futuro: as pernas dele entram hoje
    const ateHoje = (x) => (x.movimento_interno_id && x.data > hoje ? { ...x, data: hoje } : x);
    base = { ...base, aportes: base.aportes.map(ateHoje), agro: { ...base.agro, movs: (base.agro.movs || []).map(ateHoje) } };
    const eventos = [];       // {data, ticker, q, custo}
    for (const a of base.ativos) for (const e of eventosDoAtivo(a, base.aportes)) eventos.push({ ...e, ticker: a.ticker });
    const titulos = base.rendaFixa.map((t) => lotesDoTitulo(t, base.aportes));
    const movsAgro = base.agro.movs || [];
    const datas = [...eventos.map((e) => e.data), ...titulos.flat().map((l) => l.data), ...movsAgro.map((m) => m.data), ...(base.agro.custos || []).map((c) => c.data)].filter(Boolean);
    if (!datas.length) return { pontos: [], inicio: null, ciclos: [] };
    const inicio = datas.sort()[0];

    // preço de um ativo num dia: o fechamento daquele dia (ou o anterior);
    // antes do começo da série, o primeiro preço conhecido; sem série, o de agora
    // (spot ou, como no patrimônio do topo, a cotação do universo)
    const precoDia = (t, d) => {
      if (spot[t] && spot[t].preco <= 0 && typeof spot[t].preco === "number") return null; // cotação quebrada, como no topo
      const h = hist[t];
      if (h && !h.erro && h.precos && h.precos.length) return FC.carteira.precoEm(h.precos, d) ?? h.precos[0][1];
      const s = spot[t];
      if (s && s.preco > 0) return s.preco;
      const u = (mercado && mercado.universo) || {}, f = (u.acoes || {})[t] || (u.fiis || {})[t];
      return f && f.cotacao > 0 ? f.cotacao : null;
    };
    // ativo sem preço nenhum sai da série inteiro: valor, fluxo e proventos
    const semPreco = new Set(eventos.map((e) => e.ticker).filter((t) => precoDia(t, hoje) == null));
    // rebanho: cada cabeça vale, em cada dia, uma reta entre os dois preços
    // reais que se conhecem dela — o que custou ao entrar e o que rendeu ao
    // sair (ou, se ainda está no pasto, o valor de hoje pela arroba).
    // Avaliar o passado pela arroba de hoje inventaria saltos na venda.
    const analiseAgro = FC.agro.analisa(base.agro, prefs.agro);
    const valorRebanho = curvaDoRebanho(movsAgro, analiseAgro, hoje);
    let ciclos = [];
    try { ciclos = ciclosDoRebanho(movsAgro, base.agro.custos || [], analiseAgro, hoje); } catch (e) { console.error(e); }
    // + o dinheiro de vendas reinvestido que ainda não virou gado
    const cxAgro = FC.agro.caixa(movsAgro, base.agro.custos || []);
    const valorAgro = (d) => valorRebanho(d) + cxAgro.saldoEm(d);

    // dinheiro que entrou até cada dia (aporte +, resgate/venda −)
    const fluxos = [];
    // compra e venda entram pelo preço do negócio; a posição inicial entra
    // pelo preço de mercado do dia em que aparece (o preço médio dela é de
    // compras anteriores — usá-lo aqui criaria um ganho ou perda que não
    // aconteceu dentro do gráfico)
    for (const e of eventos) {
      if (semPreco.has(e.ticker)) continue;
      const p = e.id === "inicial" ? precoDia(e.ticker, e.data) ?? e.preco : e.preco ?? precoDia(e.ticker, e.data);
      if (p != null) fluxos.push([e.data, e.q * p, 0, "rv", e.ticker]);
    }
    for (const ls of titulos) for (const l of ls) fluxos.push([l.data, l.valor, 0, "rf"]);
    // caixa de proventos ligado: o provento que vai para ele não sai do
    // fluxo (o dinheiro continua na carteira, no saldo do caixa) e a parte da
    // compra paga com o caixa não é dinheiro novo
    let cxProv = null;
    try { if (FC.caixaProventos) cxProv = FC.caixaProventos.analisa(base, pagamentos, prefs && prefs.proventos, ix, hoje); } catch (e) { console.error(e); }
    if (cxProv && !cxProv.ativo) cxProv = null;
    const noCaixa = new Set(cxProv ? cxProv.entradas.filter((e) => e.fluxo).map((e) => e.origem) : []);
    for (const p of pagamentos || []) {
      if (!(p.status === "pago" && p.valor && (p.pagamento || p.data_com)) || noCaixa.has(p.origem) || semPreco.has(p.ticker)) continue;
      fluxos.push([p.pagamento || p.data_com, -p.valor, -p.valor, "rv", p.ticker]);
    }
    if (cxProv) {
      // o provento sai da renda variável (rendimento dela) e entra no caixa
      // (de ativo fora da série, entra no caixa como dinheiro novo)
      for (const e of cxProv.entradas) {
        if (!semPreco.has(e.ticker)) fluxos.push([e.data, -e.valor, -e.valor, "rv", e.ticker]);
        fluxos.push([e.data, e.valor, 0, "rf"]);
      }
      for (const s of cxProv.saidas) if (s.usado > 0) fluxos.push([s.data, -s.usado, 0, "rf"]);
    }
    for (const f of cxAgro.fluxos) if (f.aporte || f.saque) fluxos.push([f.data, f.aporte - f.saque, 0, "agro"]);
    // saldo dos potes fora de títulos: está no patrimônio, mas não rende nem é
    // de nenhuma parte; todo movimento é fluxo (o interno compensa o da venda)
    if (FC.potes && base.potes && base.potes.length) for (const m of base.potesMovs || []) fluxos.push([m.data > hoje ? hoje : m.data, Number(m.valor) || 0, 0, "pote"]);
    fluxos.sort((a, b) => a[0].localeCompare(b[0]));

    const cripto = new Set(base.ativos.filter((a) => a.classe === "cripto").map((a) => a.ticker));
    const pontos = [];
    const pos = {};
    let ie = 0, ifl = 0, acum = 0, prov = 0, flCripto = 0;
    const flParte = { rv: 0, rf: 0, agro: 0, pote: 0 };
    const evs = eventos.slice().sort((a, b) => a.data.localeCompare(b.data));
    for (let d = inicio; d <= hoje; d = D().soma(d, 1)) {
      while (ie < evs.length && evs[ie].data <= d) { pos[evs[ie].ticker] = (pos[evs[ie].ticker] || 0) + evs[ie].q; ie++; }
      while (ifl < fluxos.length && fluxos[ifl][0] <= d) {
        const f = fluxos[ifl];
        acum += f[1]; if (f[2]) prov -= f[2]; if (f[3]) flParte[f[3]] += f[1]; if (cripto.has(f[4])) flCripto += f[1]; ifl++;
      }
      let rv = 0, vCripto = 0, rf = 0, faltou = false;
      for (const [t, q] of Object.entries(pos)) {
        if (q <= 1e-12) continue;
        const p = precoDia(t, d);
        if (p == null) { faltou = true; continue; }
        rv += q * p;
        if (cripto.has(t)) vCripto += q * p;
      }
      for (const ls of titulos) rf += valorTituloEm(ls, ix, d);
      if (cxProv) rf += cxProv.saldoEm(d);
      const ag = valorAgro(d);
      pontos.push({ data: d, valor: rv + rf + ag + flParte.pote, fluxo: acum, proventos: prov, incompleto: faltou,
        partes: { rv: { valor: rv, fluxo: flParte.rv }, rf: { valor: rf, fluxo: flParte.rf }, agro: { valor: ag, fluxo: flParte.agro },
          rv_cripto: { valor: vCripto, fluxo: flCripto }, rv_demais: { valor: rv - vCripto, fluxo: flParte.rv - flCripto } } });
    }
    // o ponto de hoje usa os preços de agora, igual ao patrimônio do topo
    // (a diferença é de cotação: vai para a renda variável)
    if (valorHoje != null && pontos.length) {
      const u = pontos.at(-1);
      const { rv, rv_cripto: c, rv_demais: dm } = u.partes;
      const dif = valorHoje - u.valor;
      // a cripto leva o que o preço de agora dela explica; o resto é dos demais (se houver)
      let doSpot = 0;
      for (const t of cripto) if (pos[t] > 1e-12 && spot[t] && spot[t].preco > 0) doSpot += pos[t] * (spot[t].preco - precoDia(t, hoje));
      rv.valor = Math.max(0, rv.valor + dif);
      c.valor = dm.valor > 1e-9 ? Math.min(rv.valor, Math.max(0, c.valor + doSpot)) : c.valor > 1e-9 ? rv.valor : 0;
      dm.valor = rv.valor - c.valor;
      u.valor = valorHoje;
    }
    return { pontos, inicio, ciclos };
  }

  // a série a partir do primeiro dia em que alguma das `chaves` de partes existe
  function desdeAsPartes(pontos, chaves) {
    const i = pontos.findIndex((p) => chaves.some((k) => p.partes[k].valor || p.partes[k].fluxo));
    return i < 0 ? [] : pontos.slice(i);
  }

  // TWR da série: encadeia o retorno de cada dia descontando o fluxo do dia
  function twr(pontos) {
    let f = 1;
    for (let i = 1; i < pontos.length; i++) {
      const ant = pontos[i - 1].valor, fl = pontos[i].fluxo - pontos[i - 1].fluxo;
      if (ant > 1e-9) f *= (pontos[i].valor - fl) / ant;
    }
    return (f - 1) * 100;
  }

  // ---------------------------------------------------------------- comparação
  // "E se cada aporte tivesse ido para a Selic (ou o Ibovespa) no mesmo dia?"
  // Cada fluxo cresce pelo índice da data dele até hoje; vendas, resgates e
  // proventos saem da conta simulada na mesma data, pelo mesmo valor.
  function crescimentoIndice(indice, de, ate, ix, ibov) {
    if (indice === "selic") return (ix && typeof ix.fator === "function") ? ix.fator("selic", 100, de, ate).f : null;
    if (!ibov || !ibov.length || de < ibov[0][0]) return null;      // antes da série: sem comparação
    const a = FC.carteira.precoEm(ibov, de), b = FC.carteira.precoEm(ibov, ate);
    return a && b ? b / a : null;
  }
  function comparaIndices(fluxos, hoje, ix, ibov) {
    const out = {};
    for (const indice of ["selic", "ibov"]) {
      let v = 0, ok = true;
      for (const f of fluxos) {
        const g = crescimentoIndice(indice, f.data, hoje, ix, ibov);
        if (g == null) { ok = false; break; }
        v += -f.valor * g;
      }
      out[indice] = ok && fluxos.length ? v : null;
    }
    return out;
  }

  // ---------------------------------------------------------------- insights e ordenação
  // só fatos sobre o escopo, nunca recomendação; no máximo MAX_INSIGHTS, por prioridade
  const MAX_INSIGHTS = 3, DIAS_MINIMOS = 30, EMPATE_PP = 0.5, FATIA_RESULTADO = 0.5, FATIA_CONCENTRACAO = 0.25, MIN_ATIVOS = 3;

  function insights(rentab, escopo, refs) {
    const doEscopo = (a) => escopo === "geral" || (escopo === "cripto") === (a.classe === "cripto");
    const s = escopo === "geral" ? rentab.total : rentab.escopos[escopo];
    const todos = [...rentab.ativos, ...rentab.titulos].filter(doEscopo);
    const itens = todos.filter((a) => a.ganho != null);
    const nome = (a) => a.ticker || a.nome;
    const pct = (v) => FC.fmt.num(Math.abs(v) < 0.05 ? 0 : v, 1) + "%";
    const sujeito = { geral: "a carteira", demais: "o grupo Demais", cripto: "a cripto" }[escopo];
    const curto = !!s && s.dias < DIAS_MINIMOS;
    const out = [];
    const diz = (tipo, texto) => out.push({ tipo, texto });

    const semCusto = todos.filter((a) => a.sem_custo).map(nome);
    const semPreco = todos.filter((a) => a.sem_preco && !a.sem_custo).map(nome);
    const fora = semCusto.length + semPreco.length;
    if (fora) {
      const motivos = [semCusto.length && `sem preço médio (${semCusto.join(", ")})`, semPreco.length && `sem preço (${semPreco.join(", ")})`];
      diz("incompleto", `${fora} ${fora > 1 ? "ativos estão" : "ativo está"} fora da conta: ${motivos.filter(Boolean).join("; ")}.`);
    }

    if (curto) diz("curto", "Ainda há poucos dias para comparar.");
    else if (s && s.periodo_pct != null) {
      const btc = escopo === "cripto" && refs.btc ? refs.btc(s.desde) : null;
      const ref = btc != null ? btc : refs.cdi(s.desde), rotulo = btc != null ? "o Bitcoin" : "o CDI";
      if (ref != null) {
        const meu = `${sujeito[0].toUpperCase()}${sujeito.slice(1)} rendeu ${pct(s.periodo_pct)}`;
        diz("referencia", Math.abs(s.periodo_pct - ref) < EMPATE_PP
          ? `${meu} no período e andou junto com ${rotulo} (${pct(ref)}).`
          : `${meu} e ${rotulo} ${pct(ref)} no período.`);
      }
    }

    if (s && itens.length >= MIN_ATIVOS) {
      const sinal = itens.reduce((t, a) => t + a.ganho, 0) < 0 ? -1 : 1;
      const lado = itens.filter((a) => a.ganho * sinal > 0);
      const soma = lado.reduce((t, a) => t + a.ganho * sinal, 0);
      const maior = lado.sort((a, b) => (b.ganho - a.ganho) * sinal)[0];
      const fatia = maior ? (maior.ganho * sinal) / soma : 0;
      // agro, potes e caixa não são itens: se viram o sinal do total, a frase seria falsa
      if (fatia >= FATIA_RESULTADO && s.ganho * sinal > 0) diz("resultado", `${nome(maior)} respondeu por ${FC.fmt.num(fatia * 100, 0)}% ${sinal > 0 ? "dos ganhos" : "das perdas"} entre ativos e títulos.`);
    }

    const comValor = itens.filter((a) => a.valor_atual > 0);
    if (s && s.valor_atual > 0 && comValor.length >= MIN_ATIVOS) {
      const maior = comValor.reduce((m, a) => (a.valor_atual > m.valor_atual ? a : m));
      const fatia = maior.valor_atual / s.valor_atual;
      if (fatia >= FATIA_CONCENTRACAO) diz("concentracao", `${nome(maior)} é ${FC.fmt.num(fatia * 100, 0)}% do que você tem ${{ geral: "na carteira", demais: "em Demais", cripto: "em cripto" }[escopo]}.`);
    }

    if (!curto) {
      const comparaveis = itens.filter((a) => a.dias >= DIAS_MINIMOS && a.periodo_pct != null)
        .map((a) => ({ meu: a.periodo_pct, cdi: refs.cdi(a.desde) })).filter((x) => x.cdi != null);
      const abaixo = comparaveis.filter((x) => x.meu < x.cdi).length;
      if (comparaveis.length >= MIN_ATIVOS && abaixo) diz("cdi", `${abaixo} de ${comparaveis.length} ativos ${abaixo > 1 ? "renderam" : "rendeu"} menos que o CDI desde a compra.`);
    }

    if (!out.length) diz("nada", "Nada fora do comum neste período.");
    return out.slice(0, MAX_INSIGHTS);
  }

  // ausentes sempre no fim, nas duas direções (sem cotação o valor_atual vem 0)
  function ordenaAtivos(lista, chave, direcao) {
    const valor = (a) => (chave === "nome" ? a.ticker || a.nome : chave === "valor_atual" && a.sem_preco && !a.valor_atual ? null : a[chave]);
    const sinal = direcao === "desc" ? -1 : 1;
    return [...lista].sort((a, b) => {
      const x = valor(a), y = valor(b);
      if (x == null || y == null) return (x == null) - (y == null);
      return sinal * (chave === "nome" ? x.localeCompare(y, "pt-BR") : x - y);
    });
  }

  FC.rentab = { insights, ordenaAtivos, dietzDetalhe, crescimentoIndice, comparaIndices, preparaIndices, xirr, dietz, anualiza, avaliaTitulo, avaliaAtivo, carteira, desdeAsPartes, serieDiaria, twr,
    lotesDoTitulo, valorTituloEm, rotuloTaxa, PADRAO_TAXA, ciclosDoRebanho };
})();
