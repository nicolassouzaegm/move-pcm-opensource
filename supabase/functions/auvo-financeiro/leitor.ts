// Leitura do financeiro no Auvo. Só GET (além do login): esta função não tem como gravar lá.
const BASE = 'https://api.auvo.com.br/v2';

export async function lerFinanceiro(apiKey: string, apiToken: string, buscar: typeof fetch = fetch) {
  const login = await buscar(`${BASE}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey, apiToken }), signal: AbortSignal.timeout(15_000) });
  if (!login.ok) throw new Error(`O Auvo recusou o acesso (HTTP ${login.status}).`);
  const chave = ((await login.json()) as any).result?.accessToken;
  if (!chave) throw new Error('O Auvo não devolveu a chave de acesso.');
  // Lê todas as páginas ou falha: lista incompleta faria a conferência mentir.
  async function listar(caminho: string, filtro: Record<string, string> = {}) {
    const itens: any[] = [];
    for (let pagina = 1; pagina <= 100; pagina++) {
      const busca = new URLSearchParams({ page: String(pagina), pageSize: '100', order: 'asc', paramFilter: JSON.stringify(filtro) });
      const r = await buscar(`${BASE}${caminho}?${busca}`, { headers: { Authorization: 'Bearer ' + chave }, signal: AbortSignal.timeout(20_000) });
      if (r.status === 404 && pagina > 1) return itens;
      if (!r.ok) throw new Error(`Consulta ao Auvo falhou em ${caminho} (HTTP ${r.status}).`);
      const resultado = ((await r.json()) as any).result;
      const lista = resultado?.entityList;
      if (!Array.isArray(lista)) throw new Error(`Formato desconhecido em ${caminho}.`);
      itens.push(...lista);
      const total = Number(resultado.pagedSearchReturnData?.totalItems);
      if (Number.isFinite(total) ? itens.length >= total : lista.length < 100) return itens;
      if (!lista.length) throw new Error(`Lista incompleta em ${caminho}.`);
    }
    throw new Error(`Registros demais em ${caminho}.`);
  }
  const periodo = { dueDateFrom: '2000-01-01', dueDateTo: '2100-12-31' };
  return {
    pagar: await listar('/payables', periodo), receber: await listar('/receivables', periodo), faturas: await listar('/invoices'),
    formas: await listar('/paymentmethods'), categorias: await listar('/financialcategories'), contas: await listar('/bankaccounts'), fornecedores: await listar('/suppliers'),
  };
}
