export type Ordem<C extends string> = { coluna: C; desc: boolean };
export type Colunas<T, C extends string> = Record<C, (item: T) => string | number | null>;

const vazioComoNulo = (v: string | number | null) => (v === '' ? null : v);

/** Empates mantêm a ordem recebida. O que está vazio fica sempre no fim. */
export function ordenar<T, C extends string>(itens: T[], colunas: Colunas<T, C>, ordem: Ordem<C> | null): T[] {
  if (!ordem) return itens;
  const valor = colunas[ordem.coluna];
  const sentido = ordem.desc ? -1 : 1;
  return [...itens].sort((x, y) => {
    const a = vazioComoNulo(valor(x)), b = vazioComoNulo(valor(y));
    if (a === null || b === null) return Number(a === null) - Number(b === null);
    return sentido * (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR', { numeric: true }));
  });
}

/** Do primeiro ao último, na ordem da tela, em qualquer sentido. Se o primeiro saiu da tela, vale só o último. */
export function intervalo(ids: string[], primeiro: string | null, ultimo: string): string[] {
  const a = primeiro === null ? -1 : ids.indexOf(primeiro), b = ids.indexOf(ultimo);
  return a < 0 || b < 0 ? [ultimo] : ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}
