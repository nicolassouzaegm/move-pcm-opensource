/** Posição dos boletos emitidos por aqui: o que está em atraso, o que vence e o previsto contra o recebido. Sem rede nem tela. */
import type { Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { diasEntre } from '../../supabase/functions/financeiro/dominio/datas.ts';
import type { Centavos } from '../../supabase/functions/financeiro/dominio/tipos.ts';

export const FAIXAS = [
  ['atraso_7', 'Atrasado até 7 dias'], ['atraso_30', 'Atrasado de 8 a 30 dias'], ['atraso_mais', 'Atrasado há mais de 30 dias'],
  ['vence_7', 'Vence em até 7 dias'], ['vence_30', 'Vence de 8 a 30 dias'], ['vence_mais', 'Vence depois de 30 dias'],
  ['expirado', 'Expirado sem pagamento'],
] as const;
export type Faixa = (typeof FAIXAS)[number][0];

const situacaoDe = (b: Boleto) => (b.estado === 'emitido' ? b.situacao ?? '' : b.estado);
const atrasado = (b: Boleto) => ['ATRASADO', 'PROTESTO'].includes(situacaoDe(b));
const recebido = (b: Boleto) => ['RECEBIDO', 'MARCADO_RECEBIDO'].includes(situacaoDe(b));

/**
 * A faixa de um boleto, ou null se não há o que cobrar. Quem decide se está atrasado é o Inter:
 * o que venceu no fim de semana e ainda está "a receber" não conta como atraso.
 */
export function faixaDe(b: Boleto, hoje: string): Faixa | null {
  if (situacaoDe(b) === 'EXPIRADO') return 'expirado';
  const dias = diasEntre(b.vencimento, hoje);
  if (atrasado(b)) return dias <= 7 ? 'atraso_7' : dias <= 30 ? 'atraso_30' : 'atraso_mais';
  if (situacaoDe(b) !== 'A_RECEBER') return null;
  return dias >= -7 ? 'vence_7' : dias >= -30 ? 'vence_30' : 'vence_mais';
}

/** Texto para a pessoa revisar e mandar; o app não envia. */
export function lembreteDeCobranca(b: Boleto): string {
  const [ano, mes, dia] = b.vencimento.split('-');
  const valor = (b.valor_centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  return `Olá! Consta em aberto o boleto ${b.numero}, de ${valor}, vencido em ${dia}/${mes}/${ano}, em nome de ${b.pagador.nome}.`
    + (b.linha_digitavel ? ` Linha digitável: ${b.linha_digitavel}` : '')
    + ' Se o pagamento já foi feito, por favor desconsidere e, se puder, envie o comprovante. Acme Elevadores.';
}

export type Soma = { quantidade: number; valor: Centavos };
const somar = (s: Soma, valor: Centavos) => { s.quantidade++; s.valor += valor; };
const zero = (): Soma => ({ quantidade: 0, valor: 0 });

export function posicao(boletos: Boleto[], hoje: string) {
  const faixas = Object.fromEntries(FAIXAS.map(([id]) => [id, zero()])) as Record<Faixa, Soma>;
  const devedores = new Map<string, Soma & { documento: string; nome: string; desde: string }>();
  const meses = new Map<string, { mes: string; previsto: Centavos; recebido: Centavos; aberto: Centavos; atrasado: Centavos }>();
  for (const b of boletos) {
    const faixa = faixaDe(b, hoje);
    if (faixa) somar(faixas[faixa], b.valor_centavos);
    if (atrasado(b)) {
      const d = devedores.get(b.pagador.documento) ?? { documento: b.pagador.documento, nome: b.pagador.nome, desde: b.vencimento, ...zero() };
      somar(d, b.valor_centavos);
      if (b.vencimento < d.desde) d.desde = b.vencimento;
      devedores.set(d.documento, d);
    }
    // Cancelado, recusado e expirado ficam fora do previsto: o que foi emitido de novo não conta duas vezes.
    const emAberto = situacaoDe(b) === 'A_RECEBER';
    if (!recebido(b) && !atrasado(b) && !emAberto) continue;
    const mes = b.vencimento.slice(0, 7);
    const m = meses.get(mes) ?? { mes, previsto: 0, recebido: 0, aberto: 0, atrasado: 0 };
    m.previsto += b.valor_centavos;
    if (recebido(b)) m.recebido += b.recebido_centavos ?? b.valor_centavos;
    else if (emAberto) m.aberto += b.valor_centavos;
    else m.atrasado += b.valor_centavos;
    meses.set(mes, m);
  }
  return {
    faixas,
    devedores: [...devedores.values()].sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome)),
    meses: [...meses.values()].sort((a, b) => b.mes.localeCompare(a.mes)),
  };
}

/**
 * Previsto contra realizado, boleto a boleto, só para conferência:
 * pagos com valor diferente do título e baixas marcadas à mão, sem pagamento pelo boleto.
 */
export function aConferir(boletos: Boleto[]) {
  return boletos.filter(recebido)
    .map((b) => ({ boleto: b, marcado: situacaoDe(b) === 'MARCADO_RECEBIDO', diferenca: b.recebido_centavos == null ? 0 : b.recebido_centavos - b.valor_centavos }))
    .filter((c) => c.marcado || c.diferenca !== 0)
    .sort((a, b) => b.boleto.vencimento.localeCompare(a.boleto.vencimento) || a.boleto.numero.localeCompare(b.boleto.numero));
}
