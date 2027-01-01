/** Saída do extrato que parece ser o pagamento de uma conta do radar. Só aponta: quem dá a baixa é a pessoa. Sem rede nem tela. */
import { somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { normalizar } from '../../supabase/functions/financeiro/dominio/descricao.ts';
import type { Movimentacao } from '../../supabase/functions/financeiro/dominio/tipos.ts';
import type { ContaAPagar } from './radar.ts';

export type Saida = Pick<Movimentacao, 'id' | 'data' | 'descricao' | 'valor_centavos'>;
export type Pista = {
  saida: Saida;
  /** A mesma saída serve para mais de uma conta, ou há várias para esta: a pessoa precisa escolher. */
  duvida: boolean;
};

/** Quanto antes e depois do vencimento um pagamento ainda é procurado. */
export const DIAS_ANTES = 30, DIAS_DEPOIS = 30;

const semSufixo = (nome: string) => normalizar(nome).replace(/(?: (?:ltda|me|epp|eireli|s a|sa))+$/, '');
/** O nome inteiro, como palavra. Nome curto demais combinaria com qualquer coisa. */
const temNome = (descricao: string, nome: string) => nome.length >= 4 && ` ${normalizar(descricao)} `.includes(` ${nome} `);

export function desdeQuandoProcurar(contas: ContaAPagar[]): string | null {
  const v = contas.filter((c) => !c.removido_em && !c.pago_em && c.valor_centavos != null).map((c) => c.vencimento).sort()[0];
  return v ? somarDias(v, -DIAS_ANTES) : null;
}

/** Nunca pelo valor sozinho: exige o mesmo valor, o nome de quem recebe na descrição e data perto do vencimento. */
export function pistasDePagamento(contas: ContaAPagar[], saidas: Saida[]): Map<number, Pista> {
  const vivas = contas.filter((c) => !c.removido_em);
  const serve = (c: ContaAPagar, s: Saida) => c.valor_centavos != null && s.valor_centavos === -Number(c.valor_centavos) && temNome(s.descricao, semSufixo(c.beneficiario));
  // Saída que já explica uma conta marcada como paga naquele dia não é oferecida de novo.
  const usadas = new Set<string>();
  for (const c of vivas.filter((c) => c.pago_em)) {
    const s = saidas.find((s) => !usadas.has(s.id) && s.data === c.pago_em && serve(c, s));
    if (s) usadas.add(s.id);
  }
  const candidatas = vivas.filter((c) => !c.pago_em).map((c) => ({
    id: c.id,
    saidas: saidas.filter((s) => !usadas.has(s.id) && serve(c, s) && s.data >= somarDias(c.vencimento, -DIAS_ANTES) && s.data <= somarDias(c.vencimento, DIAS_DEPOIS))
      .map((s) => ({ s, longe: Math.abs(Date.parse(s.data) - Date.parse(c.vencimento)) }))
      .sort((a, b) => a.longe - b.longe || a.s.id.localeCompare(b.s.id)).map((x) => x.s),
  })).filter((c) => c.saidas.length);
  return new Map(candidatas.map((c) => {
    const saida = c.saidas[0];
    const duvida = c.saidas.length > 1 || candidatas.some((o) => o.id !== c.id && o.saidas.some((s) => s.id === saida.id));
    return [c.id, { saida, duvida }];
  }));
}
