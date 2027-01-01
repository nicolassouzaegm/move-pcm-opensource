import type { Compra } from './filtro.ts';

const API = 'https://pncp.gov.br/api/consulta/v1/contratacoes/proposta';

/** Lê uma página das contratações de um estado com proposta em aberto no portal nacional de compras. */
export async function lerPagina(uf: string, modalidade: number, pagina: number, agora = new Date(), buscar: typeof fetch = fetch): Promise<{ compras: Compra[]; paginas: number }> {
  const fim = new Date(agora.getTime() + 3650 * 86400000).toISOString().slice(0, 10).replaceAll('-', '');
  const url = `${API}?dataFinal=${fim}&codigoModalidadeContratacao=${modalidade}&uf=${uf}&pagina=${pagina}&tamanhoPagina=50`;
  const r = await buscar(url, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`O portal respondeu ${r.status}`);
  const corpo = await r.text();
  if (!corpo.trim()) return { compras: [], paginas: 0 }; // sem resultado, o portal devolve corpo vazio
  const dados = JSON.parse(corpo);
  if (!Array.isArray(dados.data)) throw new Error('Resposta inesperada do portal');
  return { compras: dados.data, paginas: dados.totalPaginas ?? 0 };
}
