import type { MovimentacaoNova } from './dominio/tipos.ts';
import { lerExtratoApi } from './dominio/extratoInter.ts';
import { diasEntre } from './dominio/datas.ts';
import { valorDeApi } from './dominio/dinheiro.ts';

export class InterErro extends Error {}
export function mensagemInter(status:number,permissao='cobrança (boletos)'){
 const dica=status===401?'Confira as credenciais OAuth, certificado e chave do Inter.':
 status===403?'Confira o certificado e a permissão de '+permissao+' na conta vinculada.':
 status===422?'Confira CPF/CNPJ, endereço, CEP, valor e vencimento.':'Confira os dados antes de tentar novamente.';
 return 'O Inter recusou (HTTP '+status+'). '+dica;
}

export const BASE = 'https://cdpj.partners.bancointer.com.br';

/** Conexão com certificado de cliente, guardado nos segredos do servidor. */
export type ConexaoInter = { fetch: typeof fetch };
export type CredenciaisInter = { clientId: string; clientSecret: string; conta?: string };

/** Pede acesso só ao que será usado e devolve os cabeçalhos das próximas chamadas. */
export async function entrarNoInter(conexao: ConexaoInter, credenciais: CredenciaisInter, escopo: string, permissao: string): Promise<Record<string, string>> {
  const acesso = await conexao.fetch(`${BASE}/oauth/v2/token`, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: credenciais.clientId,
      client_secret: credenciais.clientSecret,
      grant_type: 'client_credentials',
      scope: escopo,
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!acesso.ok) throw new InterErro(mensagemInter(acesso.status,permissao));
  const token=(await acesso.json().catch(()=>null))?.access_token;
  if(typeof token!=='string'||!token) throw new InterErro('O Inter não devolveu a chave de acesso.');
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    ...(credenciais.conta ? { 'x-conta-corrente': credenciais.conta } : {}),
  };
}

/** Só consulta o extrato. A permissão pedida (extrato.read) não permite pagar nem transferir. */
export async function buscarExtrato(
  conexao: ConexaoInter, credenciais: CredenciaisInter, inicio: string, fim: string,
): Promise<MovimentacaoNova[]> {
  const dias = diasEntre(inicio, fim);
  if (!(dias >= 0 && dias <= 90)) throw new Error('O período do extrato deve ter até 90 dias.');
  const headers = await entrarNoInter(conexao, credenciais, 'extrato.read', 'extrato');
  const r = await conexao.fetch(`${BASE}/banking/v2/extrato?${new URLSearchParams({ dataInicio: inicio, dataFim: fim })}`, {
    headers,
    signal: AbortSignal.timeout(25_000),
  });
  if (!r.ok) throw new Error(`O Inter recusou a consulta do extrato (HTTP ${r.status}).`);
  return lerExtratoApi(await r.json());
}

/** Saldo disponível agora, com a mesma permissão do extrato. */
export async function buscarSaldo(conexao: ConexaoInter, credenciais: CredenciaisInter): Promise<number> {
  const headers = await entrarNoInter(conexao, credenciais, 'extrato.read', 'extrato');
  const r = await conexao.fetch(`${BASE}/banking/v2/saldo`, { headers, signal: AbortSignal.timeout(25_000) });
  if (!r.ok) throw new Error(`O Inter recusou a consulta do saldo (HTTP ${r.status}).`);
  return valorDeApi(((await r.json()) as { disponivel?: unknown }).disponivel);
}
