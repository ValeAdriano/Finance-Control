/* Os ativos do escopo, com o que cada um vale e rendeu desde o primeiro
 * aporte: lista no celular (ordem num Seletor), tabela acima disso (ordem no
 * cabeçalho). Tocar abre o ativo (ou o título, ou o agro). */
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { useTema } from "../../tema";
import { useMedidas } from "../../ui/medidas";
import { Cartao, Item, Lista, Rs, Secao, T, Tabela, Valores } from "../../ui/kit";
import { Seletor } from "../../ui/campos";
import { abreAtivo } from "./ativo";
import { formRendaFixa } from "./formularios";
import { ContagemResultados, Filtro } from "./investimentos";
import { ChipsPeriodo } from "./desempenho";
import { corPct, pctTxt } from "./rentab";
import type { Escopo } from "./blocos";
import FC from "../../nucleo";

type Chave = "ganho" | "periodo_pct" | "valor_atual" | "nome";
type Ordem = { chave: Chave; dir: "asc" | "desc" };
const ORDENS: Array<{ v: Chave; rotulo: string }> = [
  { v: "ganho", rotulo: "Ganho em R$" }, { v: "periodo_pct", rotulo: "Rendimento %" }, { v: "valor_atual", rotulo: "Valor" }, { v: "nome", rotulo: "Nome" },
];
const natural = (chave: Chave): Ordem => ({ chave, dir: chave === "nome" ? "asc" : "desc" });

const TIPOS = [{ v: "acoes", rotulo: "Ações" }, { v: "fiis", rotulo: "FIIs" }, { v: "etfs", rotulo: "ETFs" }, { v: "cripto", rotulo: "Cripto" },
  { v: "rf", rotulo: "Renda fixa" }, { v: "agro", rotulo: "Agro" }];
const tipoDe = (classe: string) => (classe.startsWith("acao") ? "acoes" : classe === "fii" ? "fiis" : classe.startsWith("etf") ? "etfs" : classe);

const reais = (v: number) => `${v >= 0 ? "+" : "−"}${FC.fmt.brlTexto(Math.abs(v))}`;

function linhasDoEscopo(d: any, escopo: Escopo): any[] {
  const rt = d.rentab;
  const ativos = rt.ativos.map((a: any) => ({ ...a, chaveLinha: a.ticker, nomeLinha: a.ticker, tipo: tipoDe(a.classe),
    classeRotulo: FC.CLASSES[a.classe] || a.classe, abre: () => abreAtivo(a.ticker) }));
  // rt.titulos sai de base.rendaFixa na mesma ordem
  const titulos = rt.titulos.map((x: any, i: number) => ({ ...x, chaveLinha: `rf:${i}`, nomeLinha: x.nome, tipo: "rf", classe: "rf",
    classeRotulo: "Renda fixa", abre: () => formRendaFixa(FC.estado.base.rendaFixa[i]) }));
  const agro = rt.classes.agro && FC.modulo("agro")
    ? [{ ...rt.classes.agro, chaveLinha: "agro", nomeLinha: "Agro", nome: "Agro", tipo: "agro", classe: "agro",
      classeRotulo: "Rebanho e caixa", abre: () => router.push("/agro" as any) }] : [];
  const todas = [...ativos, ...titulos, ...agro].filter((x) => escopo === "geral" || (escopo === "cripto") === (x.classe === "cripto"));
  const soma = todas.reduce((s, x) => s + (x.valor_atual || 0), 0);
  return todas.map((x) => {
    const semValor = x.sem_preco && !x.valor_atual;
    return { ...x,
      valorTxt: semValor ? "—" : FC.fmt.brlTexto(x.valor_atual),
      pesoTxt: semValor || !(soma > 0) ? "—" : `${FC.fmt.num((x.valor_atual / soma) * 100, 0)}%`,
      aviso: x.sem_custo ? "sem preço médio" : x.sem_preco ? "sem cotação ou venda sem preço" : x.dias != null && x.dias < 30 ? "novo" : "" };
  });
}

export function ListaRentab({ d, escopo }: { d: any; escopo: Escopo }) {
  const t = useTema();
  const { estreito } = useMedidas();
  const [ordem, setOrdem] = useState<Ordem>(() => {
    const o = FC.local.ler("rentab-ordem", null);
    return o && ORDENS.some((x) => x.v === o.chave) ? o : natural("ganho");
  });
  const [filtro, setFiltro] = useState("todos");
  const muda = (o: Ordem) => { FC.local.gravar("rentab-ordem", o); setOrdem(o); };

  const todas = linhasDoEscopo(d, escopo);
  if (!todas.length) return null;
  // só os tipos que existem viram chip: nenhum filtro leva a uma lista vazia
  const tipos = escopo === "cripto" ? [] : TIPOS.filter((x) => todas.some((l) => l.tipo === x.v));
  const ativo = tipos.some((x) => x.v === filtro) ? filtro : "todos";
  const linhas: any[] = FC.rentab.ordenaAtivos(todas.filter((l) => ativo === "todos" || l.tipo === ativo), ordem.chave, ordem.dir);

  const cabeca = (titulo: string, chave: Chave, largura: number, n = true) => ({ t: titulo, n, largura,
    seta: ordem.chave === chave ? ordem.dir : null,
    onPress: () => muda(ordem.chave === chave ? { chave, dir: ordem.dir === "asc" ? "desc" : "asc" } : natural(chave)) });

  return (
    <Secao titulo="Ativos" sub="desde o primeiro aporte de cada um">
      {tipos.length > 1 ? (
        <View style={{ marginBottom: t.espaco.e3 }}>
          <ChipsPeriodo rotulo="Tipo de ativo" opcoes={[{ v: "todos", rotulo: "Todos" }, ...tipos]} valor={ativo} aoMudar={setFiltro} centro={false} />
        </View>
      ) : null}
      {estreito ? (
        <View style={{ flexDirection: "row", marginBottom: t.espaco.e2 }}>
          <Filtro rotulo="Ordenar por">
            <Seletor rotuloA11y="Ordenar por" valor={ordem.chave} opcoes={ORDENS} aoMudar={(v) => muda(natural(v as Chave))} />
          </Filtro>
        </View>
      ) : null}
      <ContagemResultados>{linhas.length} {linhas.length === 1 ? "item" : "itens"}</ContagemResultados>
      {estreito ? (
        <Lista>
          {linhas.map((l) => (
            <Item key={l.chaveLinha} onPress={l.abre} titulo={l.nomeLinha}
              detalhe={(
                <View>
                  <T v="peq">{l.classeRotulo}{l.aviso ? ` · ${l.aviso}` : ""}</T>
                  <T v="peq"><Rs style={{ fontSize: 12.5, color: t.cores.ink2 }}>{l.valorTxt}</Rs> · peso {l.pesoTxt}</T>
                </View>
              )}
              valores={l.ganho != null ? <Valores cls={corPct(l.ganho)} b={reais(l.ganho)} small={pctTxt(l.periodo_pct)} /> : <T v="peq">—</T>} />
          ))}
        </Lista>
      ) : (
        <Cartao semPad>
          <Tabela minimo={700}
            cabecas={[cabeca("Ativo", "nome", 190, false), { t: "Tipo", largura: 140 }, cabeca("Valor", "valor_atual", 130),
              { t: "Peso", n: true, largura: 80 }, cabeca("Ganho R$", "ganho", 130), cabeca("Rendeu", "periodo_pct", 100)]}
            linhas={linhas.map((l) => [
              // o botão fica só no nome: a linha inteira clicável aninharia o valor oculto (modo privado)
              <Pressable key="nome" onPress={l.abre} accessibilityRole="button" accessibilityLabel={`Abrir ${l.nomeLinha}`}
                style={({ pressed, hovered }: any) => ({ minHeight: 44, alignSelf: "stretch", justifyContent: "center", opacity: pressed || hovered ? 0.7 : 1 })}>
                <T style={{ fontSize: 14, fontWeight: "600", color: t.cores.acento }}>{l.nomeLinha}</T>
                {l.aviso ? <T v="peq">{l.aviso}</T> : null}
              </Pressable>,
              l.classeRotulo,
              { v: l.valorTxt, dinheiro: true },
              l.pesoTxt,
              l.ganho != null ? { v: reais(l.ganho), dinheiro: true, cls: corPct(l.ganho) } : "—",
              { v: pctTxt(l.periodo_pct), cls: corPct(l.periodo_pct) },
            ])} />
        </Cartao>
      )}
    </Secao>
  );
}
