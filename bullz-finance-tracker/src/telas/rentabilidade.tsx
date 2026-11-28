/* Investimentos › Rentabilidade, por escopo (Geral, Demais, Cripto): quanto
 * vale e quanto ganhou, o que ficou fora da conta, o desempenho por período,
 * o crescimento do patrimônio e, fechadas, as medidas técnicas. */
import React, { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useTema } from "../tema";
import { atualizaCotacoes, useEstado } from "../estado/app";
import { Pagina } from "../casca/casca";
import { Botao, Cartao, Grade, Kpi, KpiValor, Kpis, Mensagem, Rs, T, Vazio } from "../ui/kit";
import { Segmentado } from "../ui/campos";
import { EstadoMercado } from "./comum/alertas";
import { CabecalhoInvestimentos } from "./comum/investimentos";
import { formAtivo, formRendaFixa } from "./comum/formularios";
import { corPct, pctTxt } from "./comum/rentab";
import { CRESC_PADRAO, Crescimento, DetalhesTecnicos, type Escopo, garanteIbov, Macro, resumoIR, serieDoPainel } from "./comum/blocos";
import { DesempenhoPorPeriodo } from "./comum/desempenho";
import FC from "../nucleo";

const ok = (v: any) => FC.ok(v);
const sinal = (v: number) => (v >= 0 ? "+" : "−");
const NOMES: Record<Escopo, string> = { geral: "Geral", demais: "Demais", cripto: "Cripto" };

function Esqueleto() {
  const t = useTema();
  const bloco = (altura: number, largura: any = "100%") => <View style={{ height: altura, width: largura, borderRadius: t.raios.sm, backgroundColor: t.cores.campo }} />;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Carregando a rentabilidade" style={{ gap: t.espaco.e3 }}>
      <View style={{ flexDirection: "row", gap: t.espaco.e4 }}>{bloco(56, "40%")}{bloco(56, "40%")}</View>
      {[0, 1, 2, 3].map((i) => <React.Fragment key={i}>{bloco(48)}</React.Fragment>)}
    </View>
  );
}

// o que ficou fora (ou incerto) da conta, no escopo; `linhaIncompleta` olha a série inteira
function Avisos({ d, escopo, linhaIncompleta }: { d: any; escopo: Escopo; linhaIncompleta: boolean }) {
  const t = useTema();
  const rt = d.rentab;
  const cripto = new Set(rt.ativos.filter((a: any) => a.classe === "cripto").map((a: any) => a.ticker));
  const doEscopo = (l: string[]) => l.filter((tk) => escopo === "geral" || cripto.has(tk) === (escopo === "cripto"));
  const linhas = ([
    ["sem_custo", "Fora da conta, sem preço médio"],
    ["sem_preco", "Fora da conta, sem cotação ou com venda sem preço"],
    ["sem_data_base", "Na conta, mas sem a data da posição inicial"],
  ] as const).map(([k, texto]) => [texto, doEscopo(rt.faltando[k])] as const).filter(([, l]) => l.length);
  if (!linhas.length && !linhaIncompleta) return null;
  return (
    <Mensagem tipo="alerta" icone="alerta" style={{ marginTop: t.espaco.e3 }}>
      {linhas.map(([texto, l]) => <T key={texto} style={{ fontSize: 14, lineHeight: 20 }}>{texto}: {l.join(", ")}.</T>)}
      {linhaIncompleta ? <T style={{ fontSize: 14, lineHeight: 20 }}>A linha do tempo está incompleta: em algum dia faltou o preço de um ativo, e o gráfico, a nota e o TWR podem não contar tudo.</T> : null}
      <Botao variante="sec" onPress={() => router.push("/ativos" as any)} style={{ marginTop: t.espaco.e1 }}>Revisar em Minha lista</Botao>
    </Mensagem>
  );
}

// quanto cada referência andou desde `de`, sem anualizar
function referencias(escopo: "demais" | "cripto", de: string): Array<[string, string]> {
  const e = FC.estado, ix = e.mercado.indices, hoje = FC.datas.hoje();
  const dias = FC.datas.dias(de, hoje);
  const indice = (nome: "cdi" | "ipca") => {
    if (!ix || ix.vazio || typeof ix.fator !== "function") return "sem histórico";
    const f = ix.fator(nome, nome === "cdi" ? 100 : 0, de, hoje).f;
    return f === 1 && dias >= 5 ? "sem histórico" : pctTxt((f - 1) * 100, 1);
  };
  const preco = (serie: any) => {
    const a = serie && serie.length && de >= serie[0][0] ? FC.carteira.precoEm(serie, de) : null;
    const b = a ? FC.carteira.precoEm(serie, hoje) : null;
    return a && b ? pctTxt((b / a - 1) * 100, 1) : "sem histórico";
  };
  if (escopo === "demais") {
    if (!e.bench) garanteIbov(Math.ceil(dias / 365) + 1);
    return [["CDI", indice("cdi")], ["IPCA", indice("ipca")], ["Ibovespa", e.bench ? preco(e.bench.ibov) : "carregando…"]];
  }
  // Bitcoin só quando a pessoa o acompanha (é de onde vem o histórico)
  const btc = (e.mercado.historicos || {}).BTC;
  return [...(btc && btc.precos ? [["Bitcoin", preco(btc.precos)] as [string, string]] : []), ["CDI", indice("cdi")]];
}

function CartaoEscopo({ escopo, r, aoVer }: { escopo: "demais" | "cripto"; r: any; aoVer: () => void }) {
  const t = useTema();
  return (
    <Cartao style={{ flexGrow: 1 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: t.espaco.e2 }}>
        <T v="h3" accessibilityRole="header">{NOMES[escopo]}</T>
        {r && ok(r.peso) ? <T v="peq">{FC.fmt.num(r.peso * 100, 0)}% de Demais + Cripto</T> : null}
      </View>
      {r ? (
        <>
          <View style={{ marginTop: t.espaco.e3 }}>
            <Kpis>
              <Kpi pequeno rotulo="Vale agora" dinheiro valor={FC.fmt.brlTexto(r.valor_atual)} />
              <Kpi pequeno rotulo="Rendeu no período" valor={pctTxt(r.periodo_pct)} cls={corPct(r.periodo_pct)} peq={`desde ${FC.datas.br(r.desde)}`} />
            </Kpis>
          </View>
          <T v="peq" style={{ marginTop: t.espaco.e2 }}>No mesmo intervalo: {referencias(escopo, r.desde).map(([n, v]) => `${n} ${v}`).join(" · ")}</T>
        </>
      ) : <T v="p" style={{ marginTop: t.espaco.e2 }}>Sem dados suficientes para calcular.</T>}
      <Botao variante="texto" onPress={aoVer} style={{ marginTop: t.espaco.e2 }}>{`Ver só ${NOMES[escopo]}`}</Botao>
    </Cartao>
  );
}

export default function Rentabilidade() {
  const t = useTema();
  const e = useEstado();
  const [cresc, setCresc] = useState({ ...CRESC_PADRAO });
  const [salvo, setSalvo] = useState<Escopo>(() => FC.local.ler("rentab-escopo", "geral"));
  const d = e.dados;
  const cab = <CabecalhoInvestimentos aba="rentabilidade" sub="Quanto a carteira vale e quanto rendeu, contra CDI, inflação e Ibovespa." />;
  const semCotacao = !e.mercado.universo;
  if (!d || semCotacao && (e.carregandoMercado || e.erroMercado)) {
    return (
      <Pagina>
        {cab}
        {e.erroMercado && !e.carregandoMercado
          ? <Vazio icone="alerta" titulo="Não consegui carregar suas cotações" texto={e.erroMercado}
              acao={<Botao variante="sec" onPress={atualizaCotacoes}>Tentar de novo</Botao>} />
          : <Esqueleto />}
      </Pagina>
    );
  }
  const rt = d.rentab;
  const adicionar = (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: t.espaco.e2 }}>
      <Botao variante="sec" onPress={() => formAtivo()}>Adicionar ativo</Botao>
      <Botao variante="texto" onPress={() => formRendaFixa()}>Adicionar título</Botao>
    </View>
  );
  if (!rt) {
    return (
      <Pagina>
        {cab}
        <EstadoMercado />
        <Vazio icone="alerta" titulo="Não consegui calcular a rentabilidade" texto="Seus lançamentos continuam guardados. Atualize as cotações para calcular de novo."
          acao={<Botao variante="sec" onPress={atualizaCotacoes}>Tentar de novo</Botao>} />
        <Crescimento d={d} cresc={cresc} setCresc={setCresc} />
        <View style={{ marginTop: t.espaco.e4 }}><Macro m={d.macro} /></View>
      </Pagina>
    );
  }
  if (!rt.total && !rt.ativos.length && !rt.titulos.length) {
    return (
      <Pagina>
        {cab}
        <EstadoMercado />
        <Vazio icone="📈" titulo="Cadastre um ativo para ver a rentabilidade" acao={adicionar} />
        <Crescimento d={d} cresc={cresc} setCresc={setCresc} />
      </Pagina>
    );
  }
  const temCripto = FC.modulo("cripto") && rt.ativos.some((a: any) => a.classe === "cripto");
  const escopo: Escopo = temCripto && NOMES[salvo] ? salvo : "geral";
  const mudaEscopo = (v: Escopo) => { FC.local.gravar("rentab-escopo", v); setSalvo(v); };
  const r = escopo === "geral" ? rt.total : rt.escopos[escopo];
  const vazio = escopo === "demais" && !r && !rt.titulos.length && rt.ativos.every((a: any) => a.classe === "cripto");
  const linhaIncompleta = serieDoPainel(d).pontos.some((p: any) => p.incompleto);
  const caixa = d.caixa_proventos && d.caixa_proventos.ativo ? d.caixa_proventos.saldo : 0;
  const potes = d.potes ? d.potes.externo : 0;
  return (
    <Pagina>
      {cab}
      <EstadoMercado />
      {temCripto ? (
        <Segmentado rotuloA11y="O que analisar" valor={escopo} aoMudar={mudaEscopo}
          opcoes={(["geral", "demais", "cripto"] as Escopo[]).map((v) => ({ v, rotulo: NOMES[v] }))} />
      ) : null}
      <Avisos d={d} escopo={escopo} linhaIncompleta={linhaIncompleta} />
      {vazio ? <Vazio icone="📊" titulo="Nada cadastrado fora da cripto" acao={adicionar} /> : (
        <>
          <View style={{ marginTop: t.espaco.e4 }}>
            {r ? (
              <Kpis>
                <Kpi rotulo="Vale agora" dinheiro valor={FC.fmt.brlTexto(r.valor_atual)} />
                <Kpi rotulo="Ganho no período"
                  valor={<KpiValor dinheiro cls={corPct(r.ganho)}>{sinal(r.ganho)}{FC.fmt.brlTexto(Math.abs(r.ganho))}</KpiValor>}
                  peq={`${pctTxt(r.periodo_pct)}${r.desde ? " desde " + FC.datas.br(r.desde) : ""}`} />
              </Kpis>
            ) : <T v="p">Sem dados suficientes para calcular o ganho. Confira os lançamentos.</T>}
          </View>
          {caixa > 0.005 && escopo !== "cripto" ? (
            <T v="p" style={{ marginTop: t.espaco.e2 }}>
              Caixa de proventos: <Rs style={{ fontSize: 13 }}>{FC.fmt.brlTexto(caixa)}</Rs>. Entra no total e, no gráfico e na nota por período, como renda fixa{temCripto ? ", mas não nos valores e ganhos de Demais" : ""}.
            </T>
          ) : null}
          {potes > 0.005 && escopo === "geral" && temCripto ? (
            <T v="p" style={{ marginTop: t.espaco.e2 }}>
              O total também inclui o saldo dos potes (<Rs style={{ fontSize: 13 }}>{FC.fmt.brlTexto(potes)}</Rs>), que não entra em Demais nem em Cripto.
            </T>
          ) : null}
          {escopo === "geral" && temCripto ? (
            <Grade colunas={2} style={{ marginTop: t.espaco.e4 }}>
              <CartaoEscopo escopo="demais" r={rt.escopos.demais} aoVer={() => mudaEscopo("demais")} />
              <CartaoEscopo escopo="cripto" r={rt.escopos.cripto} aoVer={() => mudaEscopo("cripto")} />
            </Grade>
          ) : null}
          {escopo !== "geral" && r ? <T v="peq" style={{ marginTop: t.espaco.e2 }}>No mesmo intervalo: {referencias(escopo, r.desde).map(([n, v]) => `${n} ${v}`).join(" · ")}</T> : null}
          <DesempenhoPorPeriodo d={d} escopo={escopo} />
          <Crescimento d={d} cresc={cresc} setCresc={setCresc} escopo={escopo} />
          {r ? <DetalhesTecnicos key={escopo} d={d} imp={resumoIR(d)} escopo={escopo} /> : null}
        </>
      )}
    </Pagina>
  );
}
