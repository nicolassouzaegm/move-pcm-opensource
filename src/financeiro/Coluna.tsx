import type { Ordem } from './ordem.ts';

/** Cabeçalho que ordena: o primeiro clique usa a ordem natural da coluna, o segundo inverte. */
export function Coluna<C extends string>({ id, nome, ordem, mudar, desc = false, numero = false }: {
  id: C; nome: string; ordem: Ordem<C> | null; mudar: (o: Ordem<C>) => void; desc?: boolean; numero?: boolean;
}) {
  const ativa = ordem?.coluna === id ? ordem : null;
  return (
    <th className={numero ? 'numero' : undefined} aria-sort={ativa ? (ativa.desc ? 'descending' : 'ascending') : undefined}>
      <button className="ordenar" title={`Ordenar por ${nome.toLowerCase()}`} onClick={() => mudar({ coluna: id, desc: ativa ? !ativa.desc : desc })}>
        {nome}<span aria-hidden="true">{ativa ? (ativa.desc ? '▼' : '▲') : '↕'}</span>
      </button>
    </th>
  );
}
