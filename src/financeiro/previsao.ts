/** Caixa previsto para os próximos 30 dias: saldo do banco, mais boletos daqui a vencer, menos as contas do radar. Sem rede nem tela. */
import type { Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';
import type { ContaAPagar } from './radar.ts';

export type Faixa = { nome: string; ate: string; entra: number; sai: number; saldo: number | null };

export function preverCaixa(contas: ContaAPagar[], boletos: Boleto[], saldo: number | null, saldoEm: string | null, hoje: string) {
  const diaSaldo = saldoEm?.slice(0, 10) ?? null;
  const vivas = contas.filter((c) => !c.removido_em);
  // Paga depois do dia do saldo ainda não saiu dele.
  const aSair = vivas.filter((c) => !c.pago_em || (diaSaldo !== null && c.pago_em > diaSaldo));
  const aEntrar = boletos.filter((b) => b.estado === 'emitido' && b.situacao === 'A_RECEBER' && b.vencimento >= hoje);
  let acumulado = saldo, anterior = '';
  const faixas: Faixa[] = ([['Até 7 dias', 7], ['8 a 14 dias', 14], ['15 a 30 dias', 30]] as const).map(([nome, dias]) => {
    const ate = somarDias(hoje, dias), dentro = (d: string) => d > anterior && d <= ate;
    // A primeira faixa também leva o que já venceu e não foi pago.
    const sai = aSair.filter((c) => dentro(c.vencimento)).reduce((n, c) => n + Number(c.valor_centavos ?? 0), 0);
    const entra = aEntrar.filter((b) => dentro(b.vencimento)).reduce((n, b) => n + b.valor_centavos, 0);
    anterior = ate;
    if (acumulado !== null) acumulado += entra - sai;
    return { nome, ate, entra, sai, saldo: acumulado };
  });
  return {
    faixas,
    semValor: aSair.filter((c) => c.valor_centavos == null && c.vencimento <= anterior).length,
    atrasados: boletos.filter((b) => b.estado === 'emitido' && ['ATRASADO', 'PROTESTO'].includes(b.situacao ?? '')).reduce((n, b) => n + b.valor_centavos, 0),
  };
}
