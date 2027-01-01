/** Confere a linha digitável (ou o código de barras) de boletos e guias a pagar. Não consulta banco nem paga nada. */
import { somarDias, diasEntre } from '../../supabase/functions/financeiro/dominio/datas.ts';
import type { Centavos } from '../../supabase/functions/financeiro/dominio/tipos.ts';

export type Conferido = {
  tipo: 'boleto' | 'guia';
  /** Os 44 dígitos do código de barras: o mesmo título dá o mesmo código, venha como linha ou barras. */
  codigo: string;
  banco: string | null;
  valor: Centavos | null;
  vencimento: string | null;
};

const mod10 = (n: string) => {
  let soma = 0;
  for (let i = 0; i < n.length; i++) {
    const v = Number(n[n.length - 1 - i]) * (i % 2 ? 1 : 2);
    soma += v > 9 ? v - 9 : v;
  }
  return (10 - (soma % 10)) % 10;
};
const resto11 = (n: string) => {
  let soma = 0;
  for (let i = 0; i < n.length; i++) soma += Number(n[n.length - 1 - i]) * (2 + (i % 8));
  return soma % 11;
};
const dvBoleto = (n: string) => { const d = 11 - resto11(n); return d > 9 ? 1 : d; };
const dvGuia11 = (n: string) => { const r = resto11(n); return r < 2 ? 0 : 11 - r; };

/**
 * O fator de vencimento voltou a 1000 em 22/02/2025, então o mesmo número serve a duas datas:
 * vale a mais próxima de hoje.
 */
function dataDoFator(fator: number, hoje: string): string | null {
  if (!fator) return null;
  const datas = [somarDias('1997-10-07', fator)];
  if (fator >= 1000) datas.push(somarDias('2025-02-22', fator - 1000));
  return datas.sort((a, b) => Math.abs(diasEntre(hoje, a)) - Math.abs(diasEntre(hoje, b)))[0];
}

const ERRADO = 'Os dígitos não conferem. Copie de novo do documento original.';

/** Lê um código. Lança erro com o motivo quando não dá para confiar nele. */
export function conferirCodigo(texto: string, hoje: string): Conferido {
  if (!/^[\d\s.\-]+$/.test(texto.trim())) throw new Error('Cole só o código: números, pontos, espaços e traços.');
  const d = texto.replace(/\D/g, '');
  const guia = d[0] === '8';
  let barras: string;
  if (guia && d.length === 48) {
    const blocos = [0, 12, 24, 36].map((i) => d.slice(i, i + 12));
    barras = blocos.map((b) => b.slice(0, 11)).join('');
    const dv = '67'.includes(barras[2]) ? mod10 : dvGuia11;
    if (blocos.some((b) => dv(b.slice(0, 11)) !== Number(b[11]))) throw new Error(ERRADO);
  } else if (!guia && d.length === 47) {
    const campos: [number, number][] = [[0, 9], [10, 20], [21, 31]];
    if (campos.some(([a, b]) => mod10(d.slice(a, b)) !== Number(d[b]))) throw new Error(ERRADO);
    barras = d.slice(0, 4) + d[32] + d.slice(33) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
  } else if (d.length === 44) {
    barras = d;
  } else {
    throw new Error(`São ${d.length} números. A linha digitável tem 47 (boleto) ou 48 (guia e conta de consumo).`);
  }
  if (guia) {
    if (!'6789'.includes(barras[2])) throw new Error(ERRADO);
    const dv = '67'.includes(barras[2]) ? mod10 : dvGuia11;
    if (dv(barras.slice(0, 3) + barras.slice(4)) !== Number(barras[3])) throw new Error(ERRADO);
    // 7 e 9: o campo é uma quantidade de referência, não um valor em reais.
    const valor = '68'.includes(barras[2]) ? Number(barras.slice(4, 15)) : 0;
    return { tipo: 'guia', codigo: barras, banco: null, valor: valor || null, vencimento: null };
  }
  if (dvBoleto(barras.slice(0, 4) + barras.slice(5)) !== Number(barras[4])) throw new Error(ERRADO);
  return { tipo: 'boleto', codigo: barras, banco: barras.slice(0, 3), valor: Number(barras.slice(9, 19)) || null, vencimento: dataDoFator(Number(barras.slice(5, 9)), hoje) };
}

export type Item = Partial<Conferido> & { linha: number; texto: string; erro?: string; repetido?: number };

/** Uma linha por código. Marca os repetidos e soma só os válidos, sem contar duas vezes. */
export function conferirLista(texto: string, hoje: string) {
  const vistos = new Map<string, number>();
  const itens: Item[] = [];
  texto.split('\n').forEach((bruto, i) => {
    const t = bruto.trim();
    if (!t) return;
    const item: Item = { linha: i + 1, texto: t };
    try {
      Object.assign(item, conferirCodigo(t, hoje));
      const antes = vistos.get(item.codigo!);
      if (antes) item.repetido = antes;
      else vistos.set(item.codigo!, item.linha);
    } catch (e) { item.erro = (e as Error).message; }
    itens.push(item);
  });
  const unicos = itens.filter((i) => !i.erro && !i.repetido);
  unicos.sort((a, b) => (a.vencimento ?? '9999').localeCompare(b.vencimento ?? '9999') || a.linha - b.linha);
  return {
    unicos,
    problemas: itens.filter((i) => i.erro || i.repetido),
    total: unicos.reduce((n, i) => n + (i.valor ?? 0), 0),
    semValor: unicos.filter((i) => i.valor === null).length,
  };
}

const BOLETO = /(?<!\d)\d{5}\.?\d{5}\s*\d{5}\.?\d{6}\s*\d{5}\.?\d{6}\s*\d\s*\d{14}(?!\d)/g;
const GUIA = /(?<!\d)8\d{10}[\s.-]*\d(?:\s*\d{11}[\s.-]*\d){3}(?!\d)/g;

/** Os códigos com dígitos certos dentro do texto de um documento, cada título uma vez só. */
export function acharCodigos(texto: string, hoje: string): string[] {
  const achados = new Map<string, string>();
  for (const trecho of [...(texto.match(BOLETO) ?? []), ...(texto.match(GUIA) ?? [])]) {
    const linha = trecho.replace(/\s+/g, ' ');
    try { achados.set(conferirCodigo(linha, hoje).codigo, linha); } catch { /* número parecido que não é um código */ }
  }
  return [...achados.values()];
}
