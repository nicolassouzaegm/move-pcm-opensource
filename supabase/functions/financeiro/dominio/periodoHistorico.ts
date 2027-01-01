import { somarDias } from './datas.ts';

/** Até aqui o painel usa a cópia do extrato. Do dia seguinte em diante, usa a conciliação, que está completa desde então. */
export const FIM_HISTORICO = '2026-11-30';
export const INICIO_HISTORICO = '2025-12-01';

/** De dois em dois meses, do mais novo ao mais antigo: o Inter aceita até 90 dias por consulta. */
export function partesDoHistorico(jaTem: string | null): { inicio: string; fim: string }[] {
  const partes: { inicio: string; fim: string }[] = [];
  let fim = jaTem ? somarDias(jaTem, -1) : FIM_HISTORICO;
  while (fim >= INICIO_HISTORICO) {
    const mesDoFim = `${fim.slice(0, 7)}-01`;
    const inicio = `${somarDias(mesDoFim, -1).slice(0, 7)}-01`;
    partes.push({ inicio: inicio < INICIO_HISTORICO ? INICIO_HISTORICO : inicio, fim });
    fim = somarDias(partes.at(-1)!.inicio, -1);
  }
  return partes;
}
