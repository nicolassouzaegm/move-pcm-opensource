import type { Categoria, ContaAuvo, Envio, Movimentacao } from './tipos.ts';

export type Situacao =
  | { tipo: 'credito' }
  | { tipo: 'no_auvo'; codigo: number } // vínculo comprovado: lançado por aqui ou conferido por uma pessoa
  | { tipo: 'provavel'; codigo: number } // mesma data e valor, um para um
  | { tipo: 'ambigua'; codigos: number[] }
  | { tipo: 'em_envio' }
  | { tipo: 'incerta' }
  | { tipo: 'fora_do_auvo' } // categoria que não vira conta a pagar (empréstimo, aplicação)
  | { tipo: 'sem_categoria' }
  | { tipo: 'pronta' };

const chave = (data: string, centavos: number) => `${data}|${Math.abs(centavos)}`;

function agrupar<T>(itens: T[], de: (item: T) => string): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const item of itens) grupos.set(de(item), [...(grupos.get(de(item)) ?? []), item]);
  return grupos;
}

/** Diz a situação de cada movimentação. Data + valor é só indício; nunca vira confirmação sozinho. */
export function conciliar(
  movimentacoes: Movimentacao[],
  contas: ContaAuvo[],
  envios: Envio[],
  categorias: Categoria[],
): Map<string, Situacao> {
  const vinculados = new Set(movimentacoes.map((m) => m.auvo_codigo).filter((c) => c !== null));
  const livres = agrupar(contas.filter((c) => !vinculados.has(c.codigo)), (c) => chave(c.data_pagamento, c.pago_centavos));
  const semVinculo = agrupar(
    movimentacoes.filter((m) => m.valor_centavos < 0 && m.auvo_codigo === null),
    (m) => chave(m.data, m.valor_centavos),
  );
  const envioDe = new Map(
    envios.filter((e) => e.estado !== 'recusado' && e.estado !== 'cancelado').map((e) => [e.movimentacao_id, e]),
  );
  const categoriaDe = new Map(categorias.map((c) => [c.id, c]));

  const situacao = (m: Movimentacao): Situacao => {
    if (m.valor_centavos >= 0) return { tipo: 'credito' };
    if (m.auvo_codigo !== null) return { tipo: 'no_auvo', codigo: m.auvo_codigo };
    const envio = envioDe.get(m.id);
    if (envio) return { tipo: envio.estado === 'na_fila' || envio.estado === 'enviando' ? 'em_envio' : 'incerta' };
    const k = chave(m.data, m.valor_centavos);
    const candidatas = livres.get(k) ?? [];
    if (candidatas.length === 1 && semVinculo.get(k)?.length === 1) return { tipo: 'provavel', codigo: candidatas[0].codigo };
    if (candidatas.length) return { tipo: 'ambigua', codigos: candidatas.map((c) => c.codigo) };
    const categoria = m.categoria_id ? categoriaDe.get(m.categoria_id) : undefined;
    if (!categoria) return { tipo: 'sem_categoria' };
    return { tipo: categoria.lancavel ? 'pronta' : 'fora_do_auvo' };
  };
  return new Map(movimentacoes.map((m) => [m.id, situacao(m)]));
}

/** O que pede uma decisão de quem está usando. */
export const precisaResolver = (s: Situacao) => ['sem_categoria', 'ambigua', 'incerta'].includes(s.tipo);
