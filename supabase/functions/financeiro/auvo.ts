import type { ContaAuvo } from './dominio/tipos.ts';
import { centavosParaNumero, valorDeApi } from './dominio/dinheiro.ts';
import { lerData } from './dominio/datas.ts';
import { descricaoParaAuvo, normalizar } from './dominio/descricao.ts';

const BASE = 'https://api.auvo.com.br/v2';
const POR_PAGINA = 100;
const MAX_PAGINAS = 50;

export type EnvioReservado = {
  envio: string;
  descricao: string;
  data: string;
  valor_centavos: number;
  observacao: string;
  categoria_auvo: string;
  fornecedor_auvo: string;
  conta_auvo: string;
};

export type ResultadoEnvio = { estado: 'confirmado' | 'incerto' | 'recusado'; codigo: number | null; erro: string | null };

type Item = Record<string, any>;
type Buscar = typeof fetch;

export async function entrar(apiKey: string, apiToken: string, buscar: Buscar = fetch) {
  const r = await buscar(`${BASE}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey, apiToken }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`O Auvo recusou o acesso (HTTP ${r.status}).`);
  const corpo = (await r.json()) as Item;
  const token = corpo.result?.accessToken ?? corpo.accessToken;
  if (typeof token !== 'string' || !token) throw new Error('O Auvo não devolveu a chave de acesso.');
  return new Auvo(token, buscar);
}

export class Auvo {
  private token: string;
  private buscar: Buscar;

  constructor(token: string, buscar: Buscar) {
    this.token = token;
    this.buscar = buscar;
  }

  private cabecalhos() {
    return { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' };
  }

  /** Lê todas as páginas ou falha. Uma lista incompleta poderia liberar um lançamento repetido. */
  private async listar(caminho: string, filtro: Item = {}): Promise<Item[]> {
    const itens: Item[] = [];
    for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
      const busca = new URLSearchParams({
        page: String(pagina), pageSize: String(POR_PAGINA), order: 'asc', paramFilter: JSON.stringify(filtro),
      });
      const r = await this.buscar(`${BASE}${caminho}?${busca}`, { headers: this.cabecalhos(), signal: AbortSignal.timeout(20_000) });
      if (r.status === 404 && pagina > 1) return itens;
      if (!r.ok) throw new Error(`Consulta ao Auvo falhou em ${caminho} (HTTP ${r.status}).`);
      const resultado = ((await r.json()) as Item).result;
      const lista = resultado?.entityList;
      if (!Array.isArray(lista)) throw new Error(`O Auvo devolveu um formato desconhecido em ${caminho}.`);
      itens.push(...lista);
      const total = Number(resultado.pagedSearchReturnData?.totalItems);
      if (Number.isFinite(total) ? itens.length >= total : lista.length < POR_PAGINA) return itens;
      if (!lista.length) throw new Error(`O Auvo devolveu uma lista incompleta em ${caminho}.`);
    }
    throw new Error(`Há registros demais em ${caminho}. Consulte um período menor.`);
  }

  /** Contas com pagamento, pelo vencimento. Pendentes não interessam à conciliação. */
  async contasPagas(vencimentoDe: string, vencimentoAte: string): Promise<ContaAuvo[]> {
    const itens = await this.listar('/payables', { dueDateFrom: vencimentoDe, dueDateTo: vencimentoAte });
    return itens.filter((c) => c.paidDate && c.paidValue != null).map((c) => ({
      codigo: Number(c.publicId),
      descricao: String(c.description ?? ''),
      pago_centavos: valorDeApi(c.paidValue),
      data_pagamento: lerData(String(c.paidDate)),
      categoria_auvo: c.financialCategoryId ? String(c.financialCategoryId) : null,
    }));
  }

  async cadastros() {
    const nome = (x: Item) => String(x.name ?? x.description ?? '');
    const unico = (itens: Item[], procurado: string, rotulo: string) => {
      const achados = itens.filter((x) => normalizar(nome(x)) === procurado && x.active !== false);
      if (achados.length !== 1) throw new Error(`Esperava um único cadastro de ${rotulo} no Auvo e encontrei ${achados.length}.`);
      return String(achados[0].id);
    };
    const categorias = await this.listar('/financialcategories');
    return {
      categorias: categorias.map((c) => ({ id: String(c.id), nome: nome(c) })),
      fornecedor: unico(await this.listar('/suppliers'), 'despesa', 'fornecedor "Despesa"'),
      conta: unico(await this.listar('/bankaccounts'), 'banco inter', 'conta "Banco inter"'),
    };
  }

  /**
   * Cria UMA conta já paga e nunca repete a chamada. Só é "recusado" quando o Auvo
   * respondeu que não aceitou; qualquer dúvida vira "incerto" e fica travada.
   */
  async lancar(e: EnvioReservado): Promise<ResultadoEnvio> {
    const valor = centavosParaNumero(e.valor_centavos);
    let r: Response;
    try {
      r = await this.buscar(`${BASE}/payables`, {
        method: 'POST',
        headers: this.cabecalhos(),
        redirect: 'manual',
        signal: AbortSignal.timeout(25_000),
        body: JSON.stringify({
          supplierId: e.fornecedor_auvo,
          bankAccountId: e.conta_auvo,
          financialCategoryId: e.categoria_auvo,
          description: descricaoParaAuvo(e.descricao).slice(0, 500),
          ...(e.observacao ? { observations: e.observacao } : {}),
          value: valor,
          dueDate: e.data,
          competencyDate: e.data,
          paid: true,
          paidDate: e.data,
          paidValue: valor,
        }),
      });
    } catch {
      return { estado: 'incerto', codigo: null, erro: 'O Auvo não respondeu a tempo.' };
    }
    if ([400, 401, 403, 422, 429].includes(r.status)) {
      const motivo = (await r.text().catch(() => '')).slice(0, 200);
      return { estado: 'recusado', codigo: null, erro: `O Auvo não aceitou (HTTP ${r.status}). ${motivo}`.trim() };
    }
    const corpo = (await r.json().catch(() => null)) as Item | null;
    const conta = corpo?.result ?? corpo;
    const codigo = Number(conta?.publicId);
    if (r.status !== 201 || !Number.isSafeInteger(codigo) || codigo <= 0) {
      return { estado: 'incerto', codigo: null, erro: `Resposta inesperada do Auvo (HTTP ${r.status}).` };
    }
    let confere = false;
    try {
      confere = valorDeApi(conta!.paidValue) === e.valor_centavos && lerData(String(conta!.paidDate)) === e.data;
    } catch { /* campo ausente: não confere */ }
    return confere
      ? { estado: 'confirmado', codigo, erro: null }
      : { estado: 'incerto', codigo: null, erro: `Conta #${codigo} criada com dados diferentes. Confira no Auvo.` };
  }
}
