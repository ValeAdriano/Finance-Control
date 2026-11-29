/* Alertas (Marco 9): alertas de preço com o preço de empate, revisões
 * programadas e os avisos da carteira. */
import React, { useState } from "react";
import { View } from "react-native";
import { useTema } from "../tema";
import { useEstado } from "../estado/app";
import { Pagina } from "../casca/casca";
import { Botao, BotaoIcone, Cabecalho, Item, Lista, Pilula, Rs, Secao, T, Vazio } from "../ui/kit";
import { Campo, Entrada, Form, Segmentado } from "../ui/campos";
import { folhaForm, sujo, ui, useSujo, type ApiFolha } from "../ui/folha";
import { depoisDeMudar } from "./comum/dados";
import FC from "../nucleo";

const NIVEL: Record<string, string> = { alto: "vermelho", medio: "amarelo", info: "azul" };
const NOME_NIVEL: Record<string, string> = { alto: "Urgente", medio: "Atenção", info: "Informação" };

function FormAlerta({ api, defineSalvar }: { api: ApiFolha; defineSalvar: (fn: () => any) => void }) {
  const [ticker, setTicker] = useState("");
  const [condicao, setCondicao] = useState("acima");
  const [valor, setValor] = useState("");
  useSujo(api, [ticker, condicao, valor]);
  defineSalvar(async () => {
    try {
      await FC.db.inserir("alertas_preco", FC.alertasPreco.novo({ ticker, condicao, valor: FC.lerNum(valor) }));
      api.fechar();
      await depoisDeMudar("Alerta criado");
    } catch (e) { ui.erro(e); }
  });
  return (
    <Form>
      <Campo rotulo="Ativo"><Entrada valor={ticker} aoMudar={setTicker} maiusculas placeholder="ITSA4" accessibilityLabel="Ativo" /></Campo>
      <Campo rotulo="Avisar quando" dica={condicao === "empate" ? "quando o preço voltar ao seu preço médio" : undefined}>
        <Segmentado valor={condicao} aoMudar={setCondicao} rotuloA11y="Avisar quando"
          opcoes={[{ v: "acima", rotulo: "Acima de" }, { v: "abaixo", rotulo: "Abaixo de" }, { v: "empate", rotulo: "Empate" }]} />
      </Campo>
      {condicao === "empate" ? null : <Campo rotulo="Preço (R$)"><Entrada valor={valor} aoMudar={setValor} decimal placeholder="0,00" accessibilityLabel="Preço do alerta" /></Campo>}
    </Form>
  );
}
const novoAlerta = () => folhaForm({ titulo: "Novo alerta de preço", salvar: "Criar", sujo, corpo: (api, d) => <FormAlerta api={api} defineSalvar={d} /> });

async function apaga(al: any) {
  if (!(await ui.confirma(`Apagar o alerta de ${al.ticker}?`, { botao: "Apagar", perigo: true }))) return;
  try { await FC.db.apagar("alertas_preco", al.id); await depoisDeMudar("Alerta apagado"); } catch (e) { ui.erro(e); }
}

export default function Alertas() {
  const t = useTema();
  const e = useEstado();
  if (!e.dados || !e.base) return <Pagina>{null}</Pagina>;
  const avisos = FC.alertas.calcula(e.dados, e.base, e.prefs);
  const avaliados = FC.alertasPreco.avalia(e.base.alertasPreco || [], e.dados);
  // os desligados não são avaliados, mas aparecem para poder apagar
  const precos = (e.base.alertasPreco || []).map((al: any) => avaliados.find((x: any) => x.alerta === al) || { alerta: al });
  const revisoes = (e.base.revisoes || []).filter((r: any) => !r.feita).sort((a: any, b: any) => a.data.localeCompare(b.data));
  const hoje = FC.datas.hoje();
  return (
    <Pagina>
      <Cabecalho titulo="Alertas" sub="Aparecem quando você abre o Bullz: preço, empate com o preço médio e as revisões que você marcou."
        direita={<Botao variante="sec" onPress={novoAlerta}>Novo alerta</Botao>} />
      <Secao titulo="Alertas de preço">
        {precos.length ? (
          <Lista>
            {precos.map((x: any, i: number) => (
              <Item key={i}
                titulo={<View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <T style={{ fontWeight: "600", fontSize: 15 }}>{x.alerta.ticker}</T>
                  <Pilula cor={x.dispara ? "verde" : "cinza"}>{x.alerta.ligado === false ? "desligado" : x.dispara ? "disparou" : x.alerta.condicao === "empate" ? "empate" : x.alerta.condicao}</Pilula>
                </View>}
                detalhe={x.alerta.condicao === "empate" ? `avisa quando voltar ao preço médio${x.alvo ? " de " + FC.fmt.brlTexto(x.alvo) : ""}` : `avisa ${x.alerta.condicao} de ${FC.fmt.brlTexto(x.alvo ?? x.alerta.valor)}`}
                valores={<View style={{ alignItems: "flex-end" }}>
                  <Rs style={{ fontWeight: "600" }}>{x.preco ? FC.fmt.brlTexto(x.preco) : "—"}</Rs>
                  {x.alvo && x.preco && x.preco < x.alvo ? <T style={{ fontSize: 12.5, color: t.cores.ink2 }}>{`falta subir ${FC.fmt.num((x.alvo / x.preco - 1) * 100, 1)}%`}</T> : null}
                </View>}
                direita={<BotaoIcone nome="lixo" tam={17} rotulo={`Apagar alerta de ${x.alerta.ticker}`} onPress={() => apaga(x.alerta)} />} />
            ))}
          </Lista>
        ) : <Lista><Vazio icone="🔔" titulo="Nenhum alerta de preço" texto="Crie um alerta de empate para as posições no prejuízo: o Bullz avisa quando o preço voltar ao seu preço médio." acao={<Botao onPress={novoAlerta}>Novo alerta</Botao>} /></Lista>}
      </Secao>
      <Secao titulo="Revisões programadas">
        <Lista>
          {revisoes.length ? revisoes.map((r: any) => (
            <Item key={r.id} titulo={<View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <T style={{ fontWeight: "600", fontSize: 15 }}>{r.ticker || r.tema}</T>{r.data <= hoje ? <Pilula cor="amarelo">hoje</Pilula> : <Pilula cor="cinza" semPonto>{FC.datas.br(r.data)}</Pilula>}</View>}
              detalhe={r.pergunta} />
          )) : <Vazio icone="🗓️" titulo="Nenhuma revisão marcada" />}
        </Lista>
      </Secao>
      <Secao titulo="Avisos da carteira">
        <Lista>
          {avisos.map((a: any, i: number) => <Item key={i} titulo={<View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}><Pilula cor={NIVEL[a.nivel] || "cinza"}>{NOME_NIVEL[a.nivel] || "Informação"}</Pilula><T style={{ fontWeight: "600" }}>{a.titulo}</T></View>} detalhe={a.texto} detalheLinhas={3} />)}
        </Lista>
      </Secao>
    </Pagina>
  );
}
