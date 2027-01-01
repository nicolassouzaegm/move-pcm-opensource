import type { DadosPainel } from './api.ts';
import { aprender, chaveFornecedor, juntarExemplos, palpitar } from '../../supabase/functions/financeiro/dominio/aprendizado.ts';
import { diasEntre, somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { descricaoParaAuvo, normalizar } from '../../supabase/functions/financeiro/dominio/descricao.ts';
import { FIM_HISTORICO } from '../../supabase/functions/financeiro/dominio/periodoHistorico.ts';
import { sugerirCategoria } from '../../supabase/functions/financeiro/dominio/regras.ts';

/** Contas do painel. Tudo pelo dia em que o dinheiro entrou ou saiu do banco, em centavos. */

/** Variável cresce com os serviços. Fixo vem mesmo num mês parado. Sócios e fora não são custo da operação. */
export type Tipo = 'variavel' | 'imposto' | 'equipe' | 'estrutura' | 'socios' | 'fora';
const TIPOS: Record<string, Tipo> = {
  'materiais e pecas': 'variavel', 'servicos terceirizados': 'variavel', combustivel: 'variavel', 'pedagio mobilidade': 'variavel', alimentacao: 'variavel',
  'impostos e tributos': 'imposto',
  'folha de pagamento': 'equipe', 'beneficios saude': 'equipe',
  'retirada socios': 'socios',
  'investimentos fundos': 'fora', 'emprestimo concedido': 'fora',
};
/** Categoria nova ou despesa sem categoria conta como estrutura: na dúvida, é custo. */
export const tipoDaCategoria = (nome: string): Tipo => TIPOS[normalizar(nome)] ?? 'estrutura';
export const ehCusto = (t: Tipo) => t !== 'socios' && t !== 'fora';

/** De onde o lançamento veio: cópia antiga do extrato ou extrato que passa pela conciliação. */
export type Origem = 'historico' | 'conciliacao';
export type Saida = { data: string; chave: string; nome: string; valor: number; categoria: string | null; tipo: Tipo; estimada: boolean; origem: Origem };
export type Entrada = { data: string; chave: string; nome: string; valor: number; origem: Origem; cliente: boolean; /** Dinheiro que um sócio devolveu: abate das retiradas. */ socio: boolean };
export type Livro = { saidas: Saida[]; entradas: Entrada[]; meses: string[] };

const NAO_E_VENDA = /^(?:credito resgate|resgate|pix devolucao|devolucao|estorno|est compra|rendimento|credito rendimento|aplicacao)\b/;
const BOLETO = 'boletos sem nome';
const CARTAO = 'maquininha de cartao';

function pagador(descricao: string): { chave: string; nome: string } {
  const texto = normalizar(descricao);
  if (texto.startsWith('recebimento titulo')) return { chave: BOLETO, nome: 'Boletos (o banco não informa quem pagou)' };
  if (texto.startsWith('recebimento vendas de cartao')) return { chave: CARTAO, nome: 'Maquininha de cartão' };
  return { chave: chaveFornecedor(descricao) || texto, nome: descricaoParaAuvo(descricao) };
}

/** Nome de quem recebeu, sem o tipo de pagamento que o banco põe na frente. */
const recebedor = (descricao: string) => descricaoParaAuvo(descricao).replace(/^pagamento (?:de titulo(?: inter)?|simples nacional|darf numerado)\s*-\s*/i, '');

const igual = (m: { data: string; descricao: string; valor_centavos: number }) => `${m.data}|${m.valor_centavos}|${m.descricao}`;

/** O Inter só devolve os últimos meses, então a cópia pode começar no meio de um. Contado como inteiro, esse mês estragaria as médias. */
function semMesPelaMetade<T extends { data: string }>(linhas: T[]): T[] {
  const inicio = linhas[0]?.data;
  if (!inicio || inicio.slice(8) <= '07') return linhas;
  const depois = linhas.filter((l) => l.data.slice(0, 7) > inicio.slice(0, 7));
  return depois.length ? depois : linhas;
}

/** Junta a cópia antiga com a conciliação e diz o que é cada valor. */
export function montarLivro(d: DadosPainel): Livro {
  const conciliadas = new Map(d.movimentacoes.filter((m) => m.categoria_id).map((m) => [igual(m), m.categoria_id]));
  const linhas = semMesPelaMetade([
    ...d.historico.filter((h) => h.data <= FIM_HISTORICO).map((h) => ({ ...h, categoria_id: conciliadas.get(igual(h)) ?? null, origem: 'historico' as Origem })),
    ...d.movimentacoes.filter((m) => m.data > FIM_HISTORICO).map((m) => ({ ...m, origem: 'conciliacao' as Origem })),
  ].sort((a, b) => a.data.localeCompare(b.data)));
  const nomes = new Map(d.categorias.map((c) => [c.id, c.nome]));
  const memoria = aprender(juntarExemplos(d.exemplos, d.movimentacoes, new Set(d.categorias.filter((c) => c.ativa).map((c) => c.id))), d.categorias);
  const ensinado = new Map(d.nomes.map((n) => [`${n.lado}|${n.chave}`, n]));

  const saidas = linhas.filter((l) => l.valor_centavos < 0).map((l): Saida => {
    const chave = chaveFornecedor(l.descricao) || normalizar(l.descricao);
    const certa = l.categoria_id ?? ensinado.get(`saida|${chave}`)?.categoria_id ?? sugerirCategoria(l.descricao, l.valor_centavos, d.regras).categoria_id;
    const id = certa ?? palpitar(l.descricao, memoria)?.categoria_id ?? null;
    const categoria = id ? nomes.get(id) ?? null : null;
    return { data: l.data, chave, nome: recebedor(l.descricao), valor: -l.valor_centavos, categoria, tipo: categoria ? tipoDaCategoria(categoria) : 'estrutura', estimada: !certa, origem: l.origem };
  });
  // Dinheiro que volta de sócio, funcionário ou parceiro não é venda.
  const socios = new Set(saidas.filter((s) => s.tipo === 'socios').map((s) => s.chave));
  const daCasa = new Set(saidas.filter((s) => s.tipo === 'socios' || s.tipo === 'equipe' || normalizar(s.categoria ?? '') === 'servicos terceirizados').map((s) => s.chave));
  const entradas = linhas.filter((l) => l.valor_centavos > 0).map((l): Entrada => {
    const quem = pagador(l.descricao);
    const cliente = ensinado.get(`entrada|${quem.chave}`)?.cliente ?? (!NAO_E_VENDA.test(normalizar(l.descricao)) && !daCasa.has(quem.chave));
    return { data: l.data, ...quem, valor: l.valor_centavos, origem: l.origem, cliente, socio: !cliente && socios.has(quem.chave) };
  });
  return { saidas, entradas, meses: [...new Set(linhas.map((l) => l.data.slice(0, 7)))].sort() };
}

export const somar = <T,>(itens: T[], valor: (i: T) => number) => itens.reduce((s, i) => s + valor(i), 0);

export type Intervalo = { inicio: string; fim: string };
const dentro = (p: Intervalo) => (l: { data: string }) => l.data >= p.inicio && l.data <= p.fim;
export const recortar = (l: Livro, p: Intervalo): Livro => ({ saidas: l.saidas.filter(dentro(p)), entradas: l.entradas.filter(dentro(p)), meses: l.meses });

export type Resultado = {
  recebido: number; custos: number; variavel: number; imposto: number; equipe: number; estrutura: number; /** Retiradas menos o que os sócios devolveram. */ socios: number;
  /** O que ficou depois dos custos, antes das retiradas dos sócios. */
  sobra: number;
};
export function resultado(l: Livro): Resultado {
  const de = (t: Tipo) => somar(l.saidas.filter((s) => s.tipo === t), (s) => s.valor);
  const recebido = somar(l.entradas.filter((e) => e.cliente), (e) => e.valor);
  const [variavel, imposto, equipe, estrutura] = [de('variavel'), de('imposto'), de('equipe'), de('estrutura')];
  const custos = variavel + imposto + equipe + estrutura;
  const socios = de('socios') - somar(l.entradas.filter((e) => e.socio), (e) => e.valor);
  return { recebido, custos, variavel, imposto, equipe, estrutura, socios, sobra: recebido - custos };
}

/** Nulo quando não há base para a conta. */
export const parte = (valor: number, total: number) => (total > 0 ? valor / total : null);

export const ultimoDia = (mes: string) => {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};
export const inteiro = (mes: string): Intervalo => ({ inicio: `${mes}-01`, fim: ultimoDia(mes) });
/** Meses que já acabaram, do mais antigo ao mais novo. */
export const fechados = (l: Livro, hoje: string) => l.meses.filter((m) => m < hoje.slice(0, 7));

export type Escolha = string; // 'AAAA-MM' ou 'ultimos-3' ou 'ultimos-12'
export type Recorte = { nome: string; atual: Intervalo; /** Mês em andamento: compara só até o mesmo dia. */ aberto: boolean; referencia: Intervalo[]; meses: number };

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeDoMes = (mes: string) => `${NOMES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`;
export const mesCurto = (mes: string) => `${NOMES[Number(mes.slice(5)) - 1].slice(0, 3)}/${mes.slice(2, 4)}`;

export function recorte(l: Livro, escolha: Escolha, hoje: string): Recorte {
  const prontos = fechados(l, hoje);
  if (escolha.startsWith('ultimos-')) {
    const n = Number(escolha.slice(8));
    const usados = prontos.slice(-n), antes = prontos.slice(0, -n).slice(-n);
    return {
      nome: `últimos ${usados.length} meses fechados`, aberto: false, meses: usados.length,
      atual: { inicio: `${usados[0]}-01`, fim: ultimoDia(usados.at(-1)!) },
      referencia: antes.length === n ? [{ inicio: `${antes[0]}-01`, fim: ultimoDia(antes.at(-1)!) }] : [],
    };
  }
  const aberto = escolha === hoje.slice(0, 7);
  const dia = hoje.slice(8);
  const fimDe = (m: string) => { const f = ultimoDia(m); return aberto && `${m}-${dia}` < f ? `${m}-${dia}` : f; };
  return {
    nome: nomeDoMes(escolha), aberto, meses: 1, atual: { inicio: `${escolha}-01`, fim: fimDe(escolha) },
    referencia: prontos.filter((m) => m < escolha).slice(-3).map((m) => ({ inicio: `${m}-01`, fim: fimDe(m) })),
  };
}

/** Média da mesma conta nos períodos de comparação. Nulo se não houver nenhum. */
export const media = (l: Livro, r: Intervalo[], conta: (l: Livro) => number) => (r.length ? somar(r, (p) => conta(recortar(l, p))) / r.length : null);

export type Equilibrio = { minimo: number; comSocios: number; meses: number };
/**
 * Quanto precisa entrar por mês para não ter prejuízo, pela média dos últimos três meses fechados:
 * custos fixos divididos pelo que sobra de cada real depois dos custos que variam.
 */
export function equilibrio(l: Livro, hoje: string): Equilibrio | null {
  const meses = fechados(l, hoje).slice(-3);
  if (!meses.length) return null;
  const r = resultado(recortar(l, { inicio: `${meses[0]}-01`, fim: ultimoDia(meses.at(-1)!) }));
  const livre = r.recebido > 0 ? 1 - (r.variavel + r.imposto) / r.recebido : 0;
  if (livre <= 0) return null;
  const fixo = (r.equipe + r.estrutura) / meses.length;
  return { minimo: Math.round(fixo / livre), comSocios: Math.round((fixo + r.socios / meses.length) / livre), meses: meses.length };
}

/** Período usado no fôlego: os últimos 90 dias, ou desde o primeiro mês que houver. */
export function janelaFolego(l: Livro, hoje: string): Intervalo {
  const primeiro = `${l.meses[0]}-01`, noventa = somarDias(hoje, -90);
  return { inicio: primeiro > noventa ? primeiro : noventa, fim: hoje };
}

/** Por quantos dias o saldo paga os custos se nada entrar. Usa os últimos 90 dias, ou o que houver a partir de 20. */
export function folego(l: Livro, saldo: number | null, hoje: string): number | null {
  if (saldo === null || !l.meses.length) return null;
  const janela = janelaFolego(l, hoje);
  const dias = diasEntre(janela.inicio, hoje) + 1;
  const gasto = resultado(recortar(l, janela)).custos;
  return dias < 20 || gasto <= 0 ? null : Math.max(0, Math.floor(saldo / (gasto / dias)));
}

export type LinhaCategoria = { nome: string; tipo: Tipo; valor: number; parte: number; antes: number | null; diferenca: number | null; fornecedores: { nome: string; valor: number; vezes: number }[] };
export const SEM_CATEGORIA = 'Sem categoria';

export function porCategoria(l: Livro, r: Recorte): LinhaCategoria[] {
  const custos = (x: Livro) => x.saidas.filter((s) => ehCusto(s.tipo));
  const atuais = custos(recortar(l, r.atual));
  const total = somar(atuais, (s) => s.valor);
  const nome = (s: Saida) => s.categoria ?? SEM_CATEGORIA;
  const antigas = r.referencia.flatMap((p) => custos(recortar(l, p)));
  return [...new Set([...atuais, ...antigas].map(nome))].map((n) => {
    const itens = atuais.filter((s) => nome(s) === n);
    const valor = somar(itens, (s) => s.valor);
    const antes = r.referencia.length ? Math.round(somar(antigas.filter((s) => nome(s) === n), (s) => s.valor) / r.referencia.length) : null;
    return { nome: n, tipo: n === SEM_CATEGORIA ? 'estrutura' as Tipo : tipoDaCategoria(n), valor, parte: parte(valor, total) ?? 0, antes, diferenca: antes === null ? null : valor - antes, fornecedores: porNome(itens) };
  }).sort((a, b) => b.valor - a.valor);
}

function porNome(itens: { chave: string; nome: string; valor: number }[]) {
  const nomes = new Map<string, { chave: string; nome: string; valor: number; vezes: number }>();
  for (const i of itens) {
    const n = nomes.get(i.chave) ?? { chave: i.chave, nome: i.nome, valor: 0, vezes: 0 };
    n.valor += i.valor; n.vezes++;
    nomes.set(i.chave, n);
  }
  return [...nomes.values()].sort((a, b) => b.valor - a.valor);
}

export type Cliente = { chave: string; nome: string; valor: number; vezes: number; parte: number; identificado: boolean };
export function porCliente(l: Livro): Cliente[] {
  const itens = l.entradas.filter((e) => e.cliente);
  const total = somar(itens, (e) => e.valor);
  return porNome(itens).map((c) => ({ ...c, parte: parte(c.valor, total) ?? 0, identificado: c.chave !== BOLETO && c.chave !== CARTAO }));
}
export const foraDasVendas = (l: Livro) => porNome(l.entradas.filter((e) => !e.cliente));
/** Nomes que o painel não soube categorizar, para o gestor ensinar uma vez só. */
export const semCategoria = (l: Livro) => porNome(l.saidas.filter((s) => s.categoria === null));

export type Recorrente = { nome: string; categoria: string; media: number; ultimo: number; variacao: number | null; pagoEm: string | null };
/** Fornecedores que cobraram em pelo menos três dos últimos quatro meses fechados, no máximo duas vezes em cada um. */
export function recorrentes(l: Livro, hoje: string): Recorrente[] {
  const meses = fechados(l, hoje).slice(-4), atual = hoje.slice(0, 7);
  if (meses.length < 3) return [];
  const grupos = new Map<string, Saida[]>();
  for (const s of l.saidas) if (ehCusto(s.tipo)) grupos.set(s.chave, [...(grupos.get(s.chave) ?? []), s]);
  return [...grupos.values()].flatMap((itens) => {
    const porMes = meses.map((m) => itens.filter((s) => s.data.startsWith(m)));
    const com = porMes.filter((x) => x.length);
    if (com.length < 3 || com.some((x) => x.length > 2)) return [];
    const totais = com.map((x) => somar(x, (s) => s.valor));
    const deste = itens.filter((s) => s.data.startsWith(atual));
    const ultimo = deste.length ? somar(deste, (s) => s.valor) : totais.at(-1)!;
    const antes = deste.length ? totais : totais.slice(0, -1);
    const base = somar(antes, (v) => v) / antes.length;
    return [{
      nome: itens.at(-1)!.nome, categoria: itens.at(-1)!.categoria ?? SEM_CATEGORIA, media: Math.round(somar(totais, (v) => v) / totais.length),
      ultimo, variacao: parte(ultimo - base, base), pagoEm: deste.at(-1)?.data ?? null,
    }];
  }).sort((a, b) => b.media - a.media);
}

export const PEQUENO = 50_00;
export function pequenos(l: Livro) {
  const itens = l.saidas.filter((s) => ehCusto(s.tipo) && s.valor <= PEQUENO);
  return { quantos: itens.length, total: somar(itens, (s) => s.valor) };
}

export type Sinal = 'bom' | 'atencao' | 'ruim';
/** Faixas de referência geral para prestadores de serviço. Ajudam a olhar; não são regra. */
export const sinais = {
  margem: (m: number): Sinal => (m >= 0.15 ? 'bom' : m >= 0.05 ? 'atencao' : 'ruim'),
  folego: (dias: number): Sinal => (dias >= 60 ? 'bom' : dias >= 30 ? 'atencao' : 'ruim'),
  equipe: (p: number): Sinal => (p <= 0.35 ? 'bom' : p <= 0.45 ? 'atencao' : 'ruim'),
  cliente: (p: number): Sinal => (p <= 0.15 ? 'bom' : p <= 0.3 ? 'atencao' : 'ruim'),
  socios: (p: number): Sinal => (p <= 0.7 ? 'bom' : p <= 1 ? 'atencao' : 'ruim'),
};

export type IdIndicador = 'recebido' | 'custos' | 'sobra' | 'saldo' | 'minimo' | 'socios' | 'equipe' | 'imposto' | 'cliente' | 'pequenos' | 'categoria' | 'pagador' | 'tipo';
export type Lancamento = { data: string; nome: string; /** Com o sinal que ele tem dentro da conta do grupo. */ valor: number; categoria: string | null; origem: Origem };
export type Grupo = { nome: string; itens: Lancamento[]; total: number };
export type Composicao = { periodo: Intervalo; grupos: Grupo[] };

const NOME_GRUPO: Record<string, string> = { variavel: 'Custos que variam com os serviços', imposto: 'Impostos pagos', equipe: 'Salários e benefícios', estrutura: 'Custos fixos' };

/**
 * Os lançamentos que formam cada indicador, com o mesmo filtro da conta.
 * Nos indicadores que são divisão, o primeiro grupo é o de cima e o segundo o de baixo.
 */
export function composicao(l: Livro, periodo: Intervalo, id: IdIndicador, hoje: string, /** Nome da categoria ou chave de quem pagou. */ alvo = ''): Composicao {
  const item = (x: Saida | Entrada, sinal = 1): Lancamento => ({ data: x.data, nome: x.nome, valor: sinal * x.valor, categoria: 'categoria' in x ? x.categoria : null, origem: x.origem });
  const grupo = (nome: string, itens: Lancamento[]): Grupo => ({ nome, itens: itens.sort((a, b) => b.data.localeCompare(a.data)), total: somar(itens, (i) => i.valor) });
  const janela = (p: Intervalo) => {
    const r = recortar(l, p);
    return {
      vendas: r.entradas.filter((e) => e.cliente),
      custos: (...tipos: Tipo[]) => r.saidas.filter((s) => (tipos.length ? tipos.includes(s.tipo) : ehCusto(s.tipo))),
      devolvido: r.entradas.filter((e) => e.socio),
    };
  };
  const de = (p: Intervalo, grupos: (j: ReturnType<typeof janela>) => Grupo[]): Composicao => ({ periodo: p, grupos: grupos(janela(p)) });
  const vendas = (j: ReturnType<typeof janela>) => grupo('Entrou de clientes', j.vendas.map((e) => item(e)));
  const custos = (j: ReturnType<typeof janela>, sinal = 1) => grupo('Custos da empresa', j.custos().map((s) => item(s, sinal)));

  if (id === 'saldo') return l.meses.length ? de(janelaFolego(l, hoje), (j) => [custos(j)]) : { periodo, grupos: [] };
  if (id === 'minimo') {
    const meses = fechados(l, hoje).slice(-3);
    if (!meses.length) return { periodo, grupos: [] };
    return de({ inicio: `${meses[0]}-01`, fim: ultimoDia(meses.at(-1)!) }, (j) => [
      vendas(j),
      grupo('Custos que variam com os serviços e impostos', j.custos('variavel', 'imposto').map((s) => item(s))),
      grupo('Custos fixos e equipe', j.custos('equipe', 'estrutura').map((s) => item(s))),
      grupo('Retiradas dos sócios, menos o que devolveram', [...j.custos('socios').map((s) => item(s)), ...j.devolvido.map((e) => item(e, -1))]),
    ]);
  }
  return de(periodo, (j) => {
    switch (id) {
      case 'recebido': return [vendas(j)];
      case 'custos': return [custos(j)];
      case 'sobra': return [vendas(j), custos(j, -1)];
      case 'socios': return [grupo('Retiradas, menos o que os sócios devolveram', [...j.custos('socios').map((s) => item(s)), ...j.devolvido.map((e) => item(e, -1))])];
      case 'equipe': return [grupo('Salários e benefícios', j.custos('equipe').map((s) => item(s))), vendas(j)];
      case 'imposto': return [grupo('Impostos pagos', j.custos('imposto').map((s) => item(s))), vendas(j)];
      case 'cliente': {
        const maior = porCliente(recortar(l, periodo)).find((c) => c.identificado);
        return [grupo(maior?.nome ?? 'Nenhum cliente identificado', j.vendas.filter((e) => e.chave === maior?.chave).map((e) => item(e))), vendas(j)];
      }
      case 'categoria': return [grupo(alvo, j.custos().filter((s) => (s.categoria ?? SEM_CATEGORIA) === alvo).map((s) => item(s)))];
      case 'pagador': {
        const dele = j.vendas.filter((e) => e.chave === alvo);
        return [grupo(dele[0]?.nome ?? 'Cliente', dele.map((e) => item(e)))];
      }
      case 'tipo': return [grupo(NOME_GRUPO[alvo] ?? alvo, j.custos(alvo as Tipo).map((s) => item(s)))];
      case 'pequenos': return [grupo('Despesas de até R$ 50', j.custos().filter((s) => s.valor <= PEQUENO).map((s) => item(s)))];
    }
  });
}
