/* "O que aconteceu": os fatos de FC.rentab.insights sobre o escopo, desde o
 * primeiro aporte, e as referências usadas neles. O núcleo já devolve no
 * máximo 3, então não há "ver mais". Os textos não trazem valores em reais. */
import React from "react";
import { Cartao, Secao, T } from "../../ui/kit";
import type { Escopo } from "./blocos";
import FC from "../../nucleo";

// quanto o CDI rendeu de `desde` até hoje (%); null sem histórico
export function refCdi(desde: string): number | null {
  const ix = FC.estado.mercado.indices, hoje = FC.datas.hoje();
  if (!ix || ix.vazio || typeof ix.fator !== "function") return null;
  const f = ix.fator("cdi", 100, desde, hoje).f;
  return f === 1 && FC.datas.dias(desde, hoje) >= 5 ? null : (f - 1) * 100;
}

export const temBtc = (d: any) => d.ativos.some((a: any) => a.ticker === "BTC" && a.classe === "cripto");

// o mesmo para o Bitcoin; null se a série começa depois de `desde` (não encurta o período)
export function refBtc(desde: string): number | null {
  const m = FC.estado.mercado, serie = ((m.historicos || {}).BTC || {}).precos;
  if (!serie || !serie.length || desde < serie[0][0]) return null;
  const a = FC.carteira.precoEm(serie, desde), spot = ((m.spot || {}).BTC || {}).preco;
  const b = spot > 0 ? spot : FC.carteira.precoEm(serie, FC.datas.hoje());
  return a && b ? (b / a - 1) * 100 : null;
}

export function OQueAconteceu({ d, escopo }: { d: any; escopo: Escopo }) {
  const lista: Array<{ tipo: string; texto: string }> = FC.rentab.insights(d.rentab, escopo, { cdi: refCdi, btc: temBtc(d) ? refBtc : undefined });
  return (
    <Secao titulo="O que aconteceu" sub="desde o primeiro aporte">
      <Cartao style={{ gap: 12 }}>
        {lista.map((i) => <T key={i.tipo}>{i.texto}</T>)}
      </Cartao>
    </Secao>
  );
}
