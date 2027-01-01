import type { ExemploGuardado } from '../../supabase/functions/financeiro/dominio/aprendizado.ts';
import type { Categoria, ContaAuvo, Envio, Movimentacao, MovimentacaoNova, OrigemCategoria, Regra } from '../../supabase/functions/financeiro/dominio/tipos.ts';
import type { Boleto, DadosBoleto, Pagador } from '../../supabase/functions/financeiro/dominio/boleto.ts';

import type { Saida } from './radarExtrato.ts';
import type { ContaAPagar } from './radar.ts';
import type { Centros, Pessoa, Titulo } from './contas.ts';
export type { Pessoa };

export type Fonte = 'inter' | 'auvo';
export type Sincronizacao = { fonte: Fonte; ultimo_ok: string | null; quantidade: number; erro: string | null };

export type Dados = {
  movimentacoes: Movimentacao[];
  contas: ContaAuvo[];
  envios: Envio[];
  categorias: Categoria[];
  regras: Regra[];
  sincronizacoes: Sincronizacao[];
  envioLiberado: boolean;
};

export type Periodo = { inicio: string; fim: string };

export type RelatorioAuvo = { encontrados: number; novos: number; ja_existentes: number; atualizados: number; divergencias: { chave: string; motivo: string }[]; ignorados: { chave: string; motivo: string }[] };

/** Quando o lembrete foi copiado ou o PDF compartilhado. Não diz se chegou. */
export type EnvioBoleto = { quando: string; boleto: string; tipo: 'lembrete' | 'pdf' };

export interface ApiBoletos {
  envios(): Promise<EnvioBoleto[]>;
  anotarEnvio(id: string, tipo: EnvioBoleto['tipo']): Promise<void>;
  listar(): Promise<Boleto[]>;
  /** Entradas do extrato já guardado, a partir do dia informado. */
  creditos(desde: string): Promise<Pick<Movimentacao, 'id' | 'data' | 'descricao' | 'valor_centavos'>[]>;
  /** Clientes do cadastro, com o que houver do endereço. */
  clientes(): Promise<Pagador[]>;
  /** Confere a permissão no Inter sem emitir nada. */
  testar(): Promise<void>;
  /** Consulta no Inter a situação dos boletos em aberto. Devolve quantos falharam. */
  atualizar(): Promise<number>;
  criar(id: string, dados: DadosBoleto): Promise<void>;
  emitir(id: string): Promise<void>;
  descartar(id: string): Promise<void>;
  cancelar(id: string, motivo: string): Promise<void>;
  /** PDF em base64. */
  pdf(id: string): Promise<string>;
}

export type NomeEnsinado = { lado: 'entrada' | 'saida'; chave: string; categoria_id: string | null; cliente: boolean | null; /** O que é, de verdade, uma entrada que não é venda. */ justificativa?: string | null };
export type DadosPainel = {
  movimentacoes: Movimentacao[];
  historico: { data: string; descricao: string; valor_centavos: number }[];
  exemplos: ExemploGuardado[];
  categorias: Categoria[];
  regras: Regra[];
  nomes: NomeEnsinado[];
  estado: { saldo_centavos: number | null; saldo_em: string | null; historico_inicio: string | null; erro: string | null };
};

export interface ApiPainel {
  carregar(): Promise<DadosPainel>;
  /** Busca no Inter o saldo, os últimos dias e, na primeira vez, um ano de extrato. */
  atualizar(): Promise<void>;
  ensinar(n: NomeEnsinado): Promise<void>;
}

export type BasePrevisao = { saldo: number | null; saldoEm: string | null; boletos: Boleto[] };

export interface ApiAPagar {
  basePrevisao(): Promise<BasePrevisao>;
  /** Nulo quando o banco ainda não tem a tabela. */
  listar(): Promise<ContaAPagar[] | null>;
  /** Saídas do extrato a partir do dia. */
  saidas(desde: string): Promise<Saida[]>;
  guardar(c: { codigo: string; beneficiario: string; valor: number | null; vencimento: string; observacao: string }): Promise<void>;
  marcar(id: number, acao: 'pago' | 'reabrir' | 'remover', pagoEm?: string): Promise<void>;
}

export type Baixa = {
  id: number; titulo_id: number; data: string; valor_centavos: number; juros_centavos: number; multa_centavos: number;
  desconto_centavos: number; retencao_centavos: number; estornado_motivo: string | null;
};
export type Anexo = { id: number; titulo_id: number; path: string };
/** “anexos” é null enquanto o banco não tem a tabela. */
export type BaseContas = { anexos: Anexo[] | null; centros: Centros; titulos: Titulo[]; baixas: Baixa[]; clientes: Pessoa[]; fornecedores: Pessoa[]; categorias: Categoria[] };
/** Um item de fin_baixar, em centavos. */
export type BaixaTitulo = { titulo_id: number; versao: number; valor: number; juros: number; multa: number; desconto: number; retencao: number };

export interface ApiContas {
  notaMedicao?(titulo:number):Promise<import('./NotaMedicao').Documentos|null>;
  carregar(): Promise<BaseContas>;
  criar(dados: Record<string, unknown>): Promise<void>;
  /** “dados” é o título inteiro: o que faltar é apagado. */
  alterar(id: number, versao: number, dados: Record<string, unknown>): Promise<void>;
  /** Devolve o código do fornecedor. */
  guardarFornecedor(dados: { nome: string; documento: string; confirmar_repetido: boolean }): Promise<string>;
  /** Vários itens formam um só grupo: ou todos são baixados ou nenhum. */
  baixar(itens: BaixaTitulo[], data: string, observacao: string): Promise<void>;
  estornar(baixa: number, motivo: string): Promise<void>;
  cancelar(id: number, versao: number, motivo: string): Promise<void>;
  /** PDF até 5 MB ou foto, que é reduzida. Não se apaga. */
  anexar(titulo: number, arquivo: File): Promise<void>;
  /** Endereço que vale dois minutos. */
  abrirAnexo(caminho: string): Promise<string>;
}

export interface Api {
  contas: ApiContas;
  aPagar: ApiAPagar;
  boletos: ApiBoletos;
  painel: ApiPainel;
  carregar(p: Periodo): Promise<Dados>;
  /** Escolhas de categoria já feitas, no Auvo e aqui. */
  exemplos(): Promise<ExemploGuardado[]>;
  sincronizar(fonte: Fonte, p: Periodo): Promise<void>;
  importarArquivo(itens: MovimentacaoNova[]): Promise<number>;
  classificar(ids: string[], categoria: string | null, observacao?: string, origem?: OrigemCategoria): Promise<void>;
  salvarCategoria(c: Omit<Categoria, 'id' | 'auvo_id'> & { id: string | null }): Promise<void>;
  criarRegra(r: Omit<Regra, 'id'>): Promise<void>;
  excluirRegra(id: string): Promise<void>;
  vincular(movimentacao: string, codigo: number): Promise<void>;
  lancar(ids: string[], total: number): Promise<void>;
  /** Envia mais alguns da fila. Devolve quantos foram processados. */
  processar(): Promise<number>;
  cancelarFila(): Promise<void>;
  resolverIncerto(envio: string, codigo: number | null, justificativa: string): Promise<void>;
  liberarEnvio(liberado: boolean): Promise<void>;
  /** Compara o financeiro do Auvo com o livro de contas; com simular, não grava nada. */
  importarAuvo(simular: boolean): Promise<RelatorioAuvo>;
}
