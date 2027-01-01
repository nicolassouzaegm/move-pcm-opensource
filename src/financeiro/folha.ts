/** Recibos de pagamento da contabilidade, lidos linha a linha. Nada é gravado, pago ou enviado. */
import { lerDinheiro } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import type { Centavos } from '../../supabase/functions/financeiro/dominio/tipos.ts';

export interface Recibo {
  codigo: string; nome: string; cargo: string; competencia: string;
  bruto: Centavos; descontos: Centavos; liquido: Centavos; fgts: Centavos;
}
export interface Folha { recibos: Recibo[]; ilegiveis: number; }

const DINHEIRO = String.raw`\d{1,3}(?:\.\d{3})*,\d{2}`;
const MES = /(Janeiro|Fevereiro|Março|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro) de (\d{4})/i;
const INICIO = /Nome do Funcionário/;

export const ehFolha = (linhas: string[]) => linhas.some((l) => INICIO.test(l)) && linhas.some((l) => /Valor Líquido/.test(l));

/** Um recibo que não fecha (bruto − descontos ≠ líquido) ou sem algum campo conta como ilegível: nunca é chutado. */
export function lerFolha(linhas: string[]): Folha {
  const inicios = linhas.flatMap((l, i) => (INICIO.test(l) ? [i] : []));
  const vistos = new Map<string, Recibo>();
  let ilegiveis = 0;
  inicios.forEach((inicio, n) => {
    const bloco = linhas.slice(inicio, inicios[n + 1] ?? linhas.length);
    const depois = (rotulo: RegExp) => { const i = bloco.findIndex((l) => rotulo.test(l)); return i < 0 ? '' : bloco[i + 1] ?? ''; };
    const pessoa = /^(\d+)\s+(.+?)\s+\d{6}(?:\s|$)/.exec(bloco[1] ?? '');
    const totais = new RegExp(`(${DINHEIRO})\\s+(${DINHEIRO})\\s*$`).exec(depois(/Total de Vencimentos/));
    const liquido = new RegExp(`Valor Líquido\\D*(${DINHEIRO})`).exec(bloco.find((l) => /Valor Líquido/.test(l)) ?? '');
    const bases = depois(/F\.G\.T\.S do Mês/).match(new RegExp(DINHEIRO, 'g'));
    // A competência fica no cabeçalho, antes do nome do funcionário.
    const mes = MES.exec(linhas.slice(Math.max(0, inicio - 4), inicio).join(' '));
    if (!pessoa || !totais || !liquido || bases?.length !== 6 || !mes) { ilegiveis++; return; }
    const r: Recibo = {
      codigo: pessoa[1]!, nome: pessoa[2]!, cargo: (bloco[2] ?? '').replace(/\s*Admissão:.*$/, ''), competencia: `${mes[1]} de ${mes[2]}`,
      bruto: lerDinheiro(totais[1]!), descontos: lerDinheiro(totais[2]!), liquido: lerDinheiro(liquido[1]!), fgts: lerDinheiro(bases[3]!),
    };
    if (r.bruto - r.descontos !== r.liquido) { ilegiveis++; return; }
    // A contabilidade imprime duas vias: a repetida não soma duas vezes.
    vistos.set([r.competencia, r.codigo, r.nome, r.bruto, r.liquido].join('|'), r);
  });
  return { recibos: [...vistos.values()], ilegiveis };
}
