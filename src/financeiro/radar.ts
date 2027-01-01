/** Totais do radar. Conta paga sai das contas em aberto; sem valor é contada à parte, nunca como zero pago. */
export type ContaAPagar = { id: number; codigo: string; beneficiario: string; valor_centavos: number | null; vencimento: string; observacao: string; pago_em: string | null; removido_em: string | null };

/**
 * Previsto e pago por mês de vencimento, só das contas anotadas no radar. "Pago" é o valor anotado das contas
 * marcadas como pagas, não a saída do banco. Conta sem valor é contada à parte.
 */
export function contasPorMes(contas: ContaAPagar[], hoje: string) {
  const meses = new Map<string, { mes: string; anotado: number; pago: number; aberto: number; vencido: number; semValor: number }>();
  for (const c of contas) {
    if (c.removido_em) continue;
    const mes = c.vencimento.slice(0, 7);
    const m = meses.get(mes) ?? { mes, anotado: 0, pago: 0, aberto: 0, vencido: 0, semValor: 0 };
    meses.set(mes, m);
    if (c.valor_centavos == null) { m.semValor++; continue; }
    const valor = Number(c.valor_centavos);
    m.anotado += valor;
    if (c.pago_em) m.pago += valor;
    else if (c.vencimento < hoje) m.vencido += valor;
    else m.aberto += valor;
  }
  return [...meses.values()].sort((a, b) => b.mes.localeCompare(a.mes));
}

export function resumoRadar(contas: ContaAPagar[], hoje: string, ate: string) {
  const vivas = contas.filter((c) => !c.removido_em);
  const abertas = vivas.filter((c) => !c.pago_em).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.id - b.id);
  const pagas = vivas.filter((c) => c.pago_em).sort((a, b) => b.pago_em!.localeCompare(a.pago_em!) || b.id - a.id);
  const somar = (l: ContaAPagar[]) => ({ quantidade: l.length, total: l.reduce((t, c) => t + Number(c.valor_centavos ?? 0), 0) });
  return {
    abertas, pagas,
    vencidas: somar(abertas.filter((c) => c.vencimento < hoje)),
    semana: somar(abertas.filter((c) => c.vencimento >= hoje && c.vencimento <= ate)),
    semValor: abertas.filter((c) => c.valor_centavos == null).length,
  };
}
