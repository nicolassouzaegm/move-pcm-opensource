import type { ConexaoInter, CredenciaisInter } from './inter.ts';
import { InterErro, mensagemInter, BASE, entrarNoInter } from './inter.ts';
import { lerCobranca, montarCobranca, type Boleto, type SituacaoInter } from './dominio/boleto.ts';
import { somarDias } from './dominio/datas.ts';

const CAMINHO = '/cobranca/v3/cobrancas';

export type Emissao = { estado: 'emitido' | 'incerto' | 'recusado'; codigo: string | null; erro: string | null };

/** Boletos no Inter: emitir, consultar, baixar o PDF e cancelar. */
export class Cobranca {
  private pedir: (caminho: string, corpo?: unknown) => Promise<Response>;
  private constructor(pedir: Cobranca['pedir']) { this.pedir = pedir; }

  /** Consultas entram sem a permissão de emitir. */
  static async entrar(conexao: ConexaoInter, credenciais: CredenciaisInter, uso: 'consultar' | 'emitir'): Promise<Cobranca> {
    const escopo = uso === 'emitir' ? 'boleto-cobranca.read boleto-cobranca.write' : 'boleto-cobranca.read';
    const cabecalhos = await entrarNoInter(conexao, credenciais, escopo, 'cobrança (boletos)');
    return new Cobranca((caminho, corpo) => conexao.fetch(`${BASE}${CAMINHO}${caminho}`, {
      method: corpo ? 'POST' : 'GET',
      headers: { ...cabecalhos, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(25_000),
    }));
  }

  /** Uma única tentativa. Sem resposta clara o boleto pode existir, então fica incerto. */
  async emitir(b: Boleto): Promise<Emissao> {
    let r: Response;
    try { r = await this.pedir('', montarCobranca(b)); } catch { return { estado: 'incerto', codigo: null, erro: 'O Inter não respondeu.' }; }
    if (r.ok) {
      const codigo = ((await r.json().catch(() => null)) as { codigoSolicitacao?: unknown } | null)?.codigoSolicitacao;
      if (typeof codigo === 'string' && codigo) return { estado: 'emitido', codigo, erro: null };
      return { estado: 'incerto', codigo: null, erro: 'O Inter respondeu sem o código do boleto.' };
    }
    const erro = await motivo(r);
    return { estado: [400, 401, 403, 404, 422, 429].includes(r.status) ? 'recusado' : 'incerto', codigo: null, erro };
  }

  async consultar(codigo: string): Promise<SituacaoInter> {
    const r = await this.pedir(`/${encodeURIComponent(codigo)}`);
    if (!r.ok) throw new InterErro(await motivo(r));
    return lerCobranca(await r.json());
  }

  /** Procura pelo nosso número um boleto de emissão incerta. Devolve null só se a lista veio inteira e ele não está nela. */
  async procurar(numero: string, dia: string): Promise<string | null> {
    const r = await this.pedir(`?${new URLSearchParams({
      dataInicial: somarDias(dia, -1), dataFinal: somarDias(dia, 1), filtrarDataPor: 'EMISSAO', seuNumero: numero,
    })}`);
    if (!r.ok) throw new InterErro(await motivo(r));
    const pagina = (await r.json()) as { totalPaginas?: number; cobrancas?: { cobranca?: { seuNumero?: string; codigoSolicitacao?: string } }[] };
    const achado = pagina.cobrancas?.find((c) => c.cobranca?.seuNumero === numero)?.cobranca?.codigoSolicitacao;
    if (achado) return achado;
    if (!Array.isArray(pagina.cobrancas) || !(Number(pagina.totalPaginas) <= 1)) throw new Error('A lista de boletos do Inter veio incompleta.');
    return null;
  }

  /** PDF em base64. */
  async pdf(codigo: string): Promise<string> {
    const r = await this.pedir(`/${encodeURIComponent(codigo)}/pdf`);
    if (!r.ok) throw new InterErro(await motivo(r));
    const { pdf } = (await r.json()) as { pdf?: unknown };
    if (typeof pdf !== 'string' || !pdf.startsWith('JVBERi')) throw new Error('O Inter não devolveu o PDF. Tente de novo em um minuto.');
    return pdf;
  }

  /** Devolve o motivo da recusa, ou null se o Inter aceitou o pedido. Repetir um cancelamento não tem efeito. */
  async cancelar(codigo: string, motivoCancelamento: string): Promise<string | null> {
    const r = await this.pedir(`/${encodeURIComponent(codigo)}/cancelar`, { motivoCancelamento });
    if (r.ok) return null;
    if (r.status >= 500) throw new InterErro(await motivo(r));
    return motivo(r);
  }
}

// Apenas nomes conhecidos. O banco pode ecoar credenciais ou dados pessoais.
async function motivo(r: Response): Promise<string> {
 const e=await r.json().catch(()=>null);
 const campos=['pagador.cep','pagador.cpfCnpj','pagador.nome','pagador.endereco','pagador.cidade','pagador.uf','valorNominal','dataVencimento'];
 const invalidos=campos.filter(c=>Array.isArray(e?.violacoes)&&e.violacoes.some((v:{propriedade?:string})=>v?.propriedade===c));
 return [mensagemInter(r.status),...invalidos.map(c=>c+': inválido')].join(' ');
}
