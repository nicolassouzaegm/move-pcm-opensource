import type { Centavos, Regra } from './tipos.ts';
import { normalizar } from './descricao.ts';

export type Sugestao = { categoria_id: string | null; conflito: boolean };

/**
 * Regra com valor exato vence regra só por descrição; "exata" vence "contém"; entre
 * as de "contém" vence o texto mais longo. Empate entre categorias fica para revisão.
 */
export function sugerirCategoria(descricao: string, valor: Centavos, regras: Regra[]): Sugestao {
  if (valor >= 0) return { categoria_id: null, conflito: false };
  const texto = normalizar(descricao);
  const grupos = [
    regras.filter((r) => r.valor_centavos !== null && r.valor_centavos === Math.abs(valor)),
    regras.filter((r) => r.valor_centavos === null),
  ];
  for (const grupo of grupos) {
    let achadas = grupo.filter((r) => r.modo === 'exata' && r.padrao === texto);
    if (!achadas.length) {
      achadas = grupo.filter((r) => r.modo === 'contem' && texto.includes(r.padrao));
      const maior = Math.max(0, ...achadas.map((r) => r.padrao.length));
      achadas = achadas.filter((r) => r.padrao.length === maior);
    }
    const categorias = new Set(achadas.map((r) => r.categoria_id));
    if (categorias.size === 1) return { categoria_id: achadas[0].categoria_id, conflito: false };
    if (categorias.size > 1) return { categoria_id: null, conflito: true };
  }
  return { categoria_id: null, conflito: false };
}

export function validarPadrao(modo: Regra['modo'], padrao: string): string {
  const texto = normalizar(padrao);
  if (texto.length < (modo === 'contem' ? 5 : 3)) throw new Error('Texto curto demais para uma regra segura.');
  return texto;
}
