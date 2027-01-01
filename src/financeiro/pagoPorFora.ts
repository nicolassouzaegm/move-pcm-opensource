/** Boleto em aberto que o cliente pode ter pago direto na conta (Pix ou transferência). Só aponta: não dá baixa. Sem rede nem tela. */
import type { Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { descricaoParaAuvo, normalizar } from '../../supabase/functions/financeiro/dominio/descricao.ts';
import type { Movimentacao } from '../../supabase/functions/financeiro/dominio/tipos.ts';

export type Credito = Pick<Movimentacao, 'id' | 'data' | 'descricao' | 'valor_centavos'>;
export type Achado = {
  boleto: Boleto; credito: Credito;
  /** O valor cobre o boleto, sem passar da multa e dos juros dele. */
  valorConfere: boolean;
  /** O mesmo crédito aparece em mais de um boleto: só uma pessoa sabe qual ele pagou. */
  disputado: boolean;
};

const semSufixo = (nome: string) => normalizar(nome).replace(/(?: (?:ltda|me|epp|eireli|s a|sa))+$/, '');

/** Nunca pelo valor sozinho: a descrição precisa trazer o CNPJ/CPF ou o nome do pagador. */
export function mesmoPagador(b: Boleto, descricao: string): boolean {
  const documento = b.pagador.documento;
  if ((descricao.replace(/(?<=\d)[./-](?=\d)/g, '').match(/\d+/g) ?? ([] as string[])).includes(documento)) return true;
  const nome = semSufixo(b.pagador.nome), outro = semSufixo(descricaoParaAuvo(descricao));
  if (nome.length < 8) return false;
  if (outro === nome) return true;
  // O banco corta nomes compridos; um começo longo e igual vale como o mesmo nome.
  return Math.min(nome.length, outro.length) >= 25 && (nome.startsWith(outro) || outro.startsWith(nome));
}

const emAberto = (b: Boleto) => b.estado === 'emitido' && ['A_RECEBER', 'ATRASADO', 'PROTESTO'].includes(b.situacao ?? '');

/** Dia em que o primeiro boleto em aberto foi criado: antes disso não há o que procurar. */
export function desdeQuando(boletos: Boleto[]): string | null {
  return boletos.filter(emAberto).map((b) => b.criado_em.slice(0, 10)).sort()[0] ?? null;
}

export function pagosPorFora(boletos: Boleto[], creditos: Credito[]): Achado[] {
  const achados = boletos.filter(emAberto).flatMap((boleto) => {
    const teto = Math.ceil(boleto.valor_centavos * (1 + (Number(boleto.multa_percentual) + Number(boleto.juros_mensal) * 2) / 100));
    return creditos
      .filter((c) => c.valor_centavos > 0 && c.data >= boleto.criado_em.slice(0, 10) && mesmoPagador(boleto, c.descricao))
      .map((credito) => ({ boleto, credito, valorConfere: credito.valor_centavos >= boleto.valor_centavos && credito.valor_centavos <= teto, disputado: false }));
  });
  for (const a of achados) a.disputado = achados.some((o) => o !== a && o.credito.id === a.credito.id);
  return achados.sort((a, b) => Number(b.valorConfere) - Number(a.valorConfere) || b.credito.data.localeCompare(a.credito.data) || a.boleto.numero.localeCompare(b.boleto.numero));
}

export type SomaExata = { credito: Credito; boletos: Boleto[]; /** Mais de um conjunto de boletos dá o mesmo valor: não dá para saber qual foi pago. */ outras: boolean };

/** Uma entrada só que é a soma exata (sem multa nem juros) de dois ou mais boletos em aberto do mesmo pagador. */
export function somasExatas(boletos: Boleto[], creditos: Credito[]): SomaExata[] {
  const abertos = boletos.filter(emAberto).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero.localeCompare(b.numero));
  return creditos.filter((c) => c.valor_centavos > 0).flatMap((credito) => {
    const doPagador = abertos.filter((b) => credito.data >= b.criado_em.slice(0, 10) && mesmoPagador(b, credito.descricao));
    // O nome que bate com dois CNPJ diferentes não diz quem pagou. Acima de 16 títulos a combinação não significa nada.
    if (doPagador.length < 2 || doPagador.length > 16 || new Set(doPagador.map((b) => b.pagador.documento)).size > 1) return [];
    const achadas: Boleto[][] = [];
    const procurar = (i: number, falta: number, usados: Boleto[]) => {
      if (achadas.length > 1) return;
      if (falta === 0) { if (usados.length > 1) achadas.push(usados); return; }
      for (let j = i; j < doPagador.length; j++) {
        if (doPagador[j].valor_centavos <= falta) procurar(j + 1, falta - doPagador[j].valor_centavos, [...usados, doPagador[j]]);
      }
    };
    procurar(0, credito.valor_centavos, []);
    return achadas.length ? [{ credito, boletos: achadas[0], outras: achadas.length > 1 }] : [];
  }).sort((a, b) => b.credito.data.localeCompare(a.credito.data) || a.credito.id.localeCompare(b.credito.id));
}
