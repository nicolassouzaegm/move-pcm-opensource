import type { Centavos } from './tipos.ts';

const LIMITE = 99_999_999_999;

/** Texto em formato brasileiro ("1.833,59") ou decimal ("1833.59") para centavos. Não usa ponto flutuante. */
export function lerDinheiro(texto: string): Centavos {
  const limpo = texto.replace(/R\$/gi, '').replace(/[\s\u00a0]/g, '');
  const partes = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpo) ?? /^(-?)(\d+)\.(\d{1,2})$/.exec(limpo);
  if (!partes) throw new Error(`Valor inválido: ${texto}`);
  const inteiro = Number(partes[2].replace(/\./g, ''));
  const centavos = inteiro * 100 + Number((partes[3] ?? '').padEnd(2, '0') || 0);
  if (centavos > LIMITE) throw new Error(`Valor acima do limite: ${texto}`);
  return partes[1] && centavos ? -centavos : centavos;
}

/** Número vindo de uma API (JSON) para centavos. Recusa mais de duas casas. */
export function numeroParaCentavos(valor: number): Centavos {
  const centavos = Math.round(valor * 100);
  if (!Number.isFinite(valor) || Math.abs(valor * 100 - centavos) > 0.001 || Math.abs(centavos) > LIMITE) {
    throw new Error(`Valor inválido: ${valor}`);
  }
  return centavos === 0 ? 0 : centavos;
}

export function valorDeApi(valor: unknown): Centavos {
  if (typeof valor === 'number') return numeroParaCentavos(valor);
  if (typeof valor === 'string' && valor.trim()) return lerDinheiro(valor);
  throw new Error('Valor ausente');
}

export const centavosParaNumero = (centavos: Centavos) => Number((centavos / 100).toFixed(2));

export const formatarReais = (centavos: Centavos) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
