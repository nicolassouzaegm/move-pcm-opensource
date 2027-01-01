/** Contas a pagar e a receber: filtros, totais, CSV e conta da baixa. Valores em centavos. */
import { lerDinheiro, formatarReais } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { formatarData } from '../../supabase/functions/financeiro/dominio/datas.ts';

export type Tipo = 'pagar' | 'receber';
export type SituacaoTitulo = 'previsto' | 'em_aberto' | 'vence_hoje' | 'vencido' | 'pago_em_parte' | 'pago' | 'cancelado';
/** Uma linha de fin_titulos_situacao: saldo, situação e atraso vêm calculados do banco. */
export type Titulo = {
  id: number; tipo: Tipo; versao: number; pessoa: string; cliente_id: string | null; fornecedor_id: string | null;
  codigo_barras: string; previsto: boolean;
  custo_cliente_id: string | null; custo_contrato_id: string | null; custo_equipamento_id: string | null; custo_visita_id: string | null;
  descricao: string; categoria_id: string | null;
  valor_centavos: number; dinheiro_centavos: number; saldo_centavos: number;
  emissao: string; competencia: string; vencimento: string; forma: string; observacao: string;
  situacao: SituacaoTitulo; dias_atraso: number; cancelado_motivo: string | null;
};

export const SITUACOES: Record<SituacaoTitulo, string> = {
  previsto: 'Previsto', em_aberto: 'Em aberto', vence_hoje: 'Vence hoje', vencido: 'Vencido', pago_em_parte: 'Pago em parte', pago: 'Pago', cancelado: 'Cancelado',
};
export const FORMAS: Record<string, string> = { '': 'Não informada', pix: 'Pix', boleto: 'Boleto', transferencia: 'Transferência', cartao: 'Cartão', dinheiro: 'Dinheiro', debito: 'Débito automático', outra: 'Outra' };

export type Filtro = { busca: string; situacao: 'abertos' | 'atrasados' | 'todos' | SituacaoTitulo; de: string; ate: string };

const simples = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const aberto = (t: Titulo) => t.situacao !== 'pago' && t.situacao !== 'cancelado';

/** Os do filtro, do que vence primeiro para o último. O período é o do vencimento. */
export function filtrar(titulos: Titulo[], tipo: Tipo, f: Filtro) {
  const busca = simples(f.busca.trim());
  return titulos.filter((t) => t.tipo === tipo
    && (f.situacao === 'todos' || (f.situacao === 'abertos' ? aberto(t) : f.situacao === 'atrasados' ? t.dias_atraso > 0 : t.situacao === f.situacao))
    && (!f.de || t.vencimento >= f.de) && (!f.ate || t.vencimento <= f.ate)
    && (!busca || simples(`${t.pessoa} ${t.descricao} ${t.observacao}`).includes(busca)))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.id - b.id);
}

/** Cancelado não soma. “Atrasado” é o saldo do que passou do vencimento, inclusive o pago em parte. */
export function totais(titulos: Titulo[]) {
  const r = { quantidade: 0, valor: 0, baixado: 0, saldo: 0, atrasado: 0 };
  for (const t of titulos) {
    if (t.situacao === 'cancelado') continue;
    r.quantidade++; r.valor += t.valor_centavos; r.baixado += t.dinheiro_centavos; r.saldo += t.saldo_centavos;
    if (t.dias_atraso > 0) r.atrasado += t.saldo_centavos;
  }
  return r;
}

export type Posicao = { id: string; pessoa: string; saldo: number; ate7: number; ate30: number; mais30: number };

/** Saldo de cada pessoa, com o atraso em faixas. Quem tem mais atrasado vem primeiro. */
export function posicaoPorPessoa(titulos: Titulo[]): Posicao[] {
  const r = new Map<string, Posicao>();
  for (const t of titulos) {
    if (t.situacao === 'cancelado' || t.saldo_centavos <= 0) continue;
    const id = (t.cliente_id ?? t.fornecedor_id)!;
    const p = r.get(id) ?? { id, pessoa: t.pessoa, saldo: 0, ate7: 0, ate30: 0, mais30: 0 };
    p.saldo += t.saldo_centavos;
    if (t.dias_atraso > 0) p[t.dias_atraso <= 7 ? 'ate7' : t.dias_atraso <= 30 ? 'ate30' : 'mais30'] += t.saldo_centavos;
    r.set(id, p);
  }
  const atraso = (p: Posicao) => p.ate7 + p.ate30 + p.mais30;
  return [...r.values()].sort((a, b) => atraso(b) - atraso(a) || b.saldo - a.saldo || a.pessoa.localeCompare(b.pessoa, 'pt-BR'));
}

export type Pessoa = { id: string; nome: string };
/** Centro de custo: no máximo um por título. */
export const CUSTOS = { cliente: 'Cliente', contrato: 'Contrato', equipamento: 'Equipamento', visita: 'Atendimento' } as const;
export type TipoCusto = keyof typeof CUSTOS;
export type Centros = Record<TipoCusto, Pessoa[]>;
export const SEM_CENTROS: Centros = { cliente: [], contrato: [], equipamento: [], visita: [] };
const tiposDeCusto = Object.keys(CUSTOS) as TipoCusto[];
type ColunasCusto = Pick<Titulo, `custo_${TipoCusto}_id`>;

export function custoDoTitulo(t: ColunasCusto): { tipo: TipoCusto | ''; id: string } {
  const tipo = tiposDeCusto.find((k) => t[`custo_${k}_id`]);
  return tipo ? { tipo, id: t[`custo_${tipo}_id`]! } : { tipo: '', id: '' };
}
/** As quatro colunas sempre vão juntas, para trocar o centro limpar o anterior. */
export const colunasDoCusto = (tipo: TipoCusto | '', id: string) =>
  Object.fromEntries(tiposDeCusto.map((k) => [`custo_${k}_id`, k === tipo && id ? id : null])) as ColunasCusto;

export function nomeDoCusto(t: ColunasCusto, centros: Centros) {
  const { tipo, id } = custoDoTitulo(t);
  return tipo ? `${CUSTOS[tipo]}: ${centros[tipo].find((c) => c.id === id)?.nome ?? 'não encontrado'}` : '';
}

/** Nomes para escolher. Inativo continua na lista, marcado, porque o custo pode ser antigo. */
export function montarCentros(
  clientes: { id: string; name: string; active: boolean }[],
  equipamentos: { id: string; name: string; client_id: string | null; active: boolean }[],
  contratos: { id: string; client_id: string; equipment_id: string; starts_on: string; active: boolean }[],
  visitas: { id: string; client_id: string; equipment_id: string; started_at: string | null; created_at: string }[],
): Centros {
  const cliente = new Map(clientes.map((c) => [c.id, c.name.trim()]));
  const equipamento = new Map(equipamentos.map((e) => [e.id, e.name.trim()]));
  const juntar = (...partes: (string | undefined)[]) => partes.filter(Boolean).join(' · ');
  const inativo = (ativo: boolean) => (ativo ? '' : ' (inativo)');
  const emOrdem = (l: Pessoa[]) => l.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const dia = (instante: string) => new Date(instante).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  return {
    cliente: emOrdem(clientes.map((c) => ({ id: c.id, nome: c.name.trim() + inativo(c.active) }))),
    equipamento: emOrdem(equipamentos.map((e) => ({ id: e.id, nome: juntar(cliente.get(e.client_id ?? ''), e.name.trim()) + inativo(e.active) }))),
    contrato: emOrdem(contratos.map((c) => ({ id: c.id, nome: juntar(cliente.get(c.client_id), equipamento.get(c.equipment_id), `desde ${formatarData(c.starts_on)}`) + inativo(c.active) }))),
    // O atendimento mais recente vem primeiro.
    visita: visitas.map((v) => ({ id: v.id, quando: v.started_at ?? v.created_at, v })).sort((a, b) => Date.parse(b.quando) - Date.parse(a.quando))
      .map(({ id, quando, v }) => ({ id, nome: juntar(dia(quando), cliente.get(v.client_id), equipamento.get(v.equipment_id)) })),
  };
}

export function csv(titulos: Titulo[], categorias: Map<string, string>, centros: Centros = SEM_CENTROS) {
  // Texto que começa com sinal viraria fórmula na planilha.
  const campo = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  const valor = (c: number) => (c / 100).toFixed(2).replace('.', ',');
  const linhas = titulos.map((t) => [
    formatarData(t.vencimento), t.pessoa, t.descricao, categorias.get(t.categoria_id ?? '') ?? '', t.competencia.slice(0, 7).split('-').reverse().join('/'),
    SITUACOES[t.situacao], valor(t.valor_centavos), valor(t.dinheiro_centavos), valor(t.saldo_centavos), nomeDoCusto(t, centros), t.observacao,
  ].map(campo).join(';'));
  return '\ufeff' + ['Vencimento;Pessoa;Descrição;Categoria;Competência;Situação;Valor;Dinheiro baixado;Saldo;Centro de custo;Observação', ...linhas].join('\r\n');
}

export type TextosBaixa = { valor: string; juros: string; multa: string; desconto: string; retencao: string };

/** Mesma regra da função fin_baixar. “valor” é o dinheiro que passou pela conta, já com juros e multa. */
export function conferirBaixa(x: TextosBaixa, saldo: number): { erro: string } | { valor: number; juros: number; multa: number; desconto: number; retencao: number; resta: number } {
  const v = {} as Record<keyof TextosBaixa, number>;
  for (const k of ['valor', 'juros', 'multa', 'desconto', 'retencao'] as const) {
    try { v[k] = x[k].trim() ? lerDinheiro(x[k]) : 0; } catch { return { erro: 'Informe os valores como 1.234,56.' }; }
    if (v[k] < 0) return { erro: 'Não use valor negativo.' };
  }
  if (v.valor < v.juros + v.multa) return { erro: 'Juros e multa não podem passar do valor pago.' };
  const abate = v.valor - v.juros - v.multa + v.desconto + v.retencao;
  if (abate <= 0) return { erro: 'Informe o valor da baixa.' };
  if (abate > saldo) return { erro: `Passa do saldo em ${formatarReais(abate - saldo)}. Se pagou a mais, informe em juros ou multa.` };
  return { ...v, resta: saldo - abate };
}

/** Pode entrar numa baixa em grupo: tem saldo e não foi cancelado. */
export const baixavel = (t: Titulo) => t.situacao !== 'cancelado' && t.saldo_centavos > 0;

/** Baixa em grupo quita o saldo de cada um. Juros, desconto e parcial são lançados título a título. */
export const quitar = (titulos: Titulo[]) => titulos.map((t) => ({ titulo_id: t.id, versao: t.versao, valor: t.saldo_centavos, juros: 0, multa: 0, desconto: 0, retencao: 0 }));
