import { descricaoParaAuvo, normalizar } from './descricao.ts';
import { categoriaPeloNome } from './palavras.ts';
import { sugerirCategoria } from './regras.ts';
import type { Categoria, Movimentacao, Regra } from './tipos.ts';

/** Uma escolha de categoria já feita: uma conta do Auvo ou uma classificação manual aqui. */
export type Exemplo = { descricao: string; categoria_id: string; data: string; manual: boolean };

/** `certa`: o histórico é claro e a despesa pode ser categorizada sozinha. Senão, é só sugestão. Total zero: veio do nome. */
export type Palpite = { categoria_id: string; certa: boolean; vezes: number; total: number };

export type Memoria = {
  escolhas: Map<string, Exemplo[]>; // por fornecedor, da mais nova para a mais antiga
  categorias: Map<string, string>; // nome normalizado → id
};

const SUFIXOS = new Set(['ltda', 'me', 'epp', 'eireli', 'mei', 'bra', 'br']);
// Descrições do banco que não dizem quem recebeu.
const GENERICAS = new Set(['pix enviado', 'pix enviado interno', 'compra cartao', 'pagamento', 'transferencia', 'debito', 'boleto', 'despesa']);
// Quem só processa o pagamento não é o fornecedor.
const INTERMEDIARIO = /^(?:pagamento de titulo\s*[-–—:]\s*|[a-z]{2,10}\s*\*\s*)/i;
const RECENTES = 5;
const MINIMO_CERTEZA = 3;
const MINIMO_PARECIDO = 10;

/** Nome do fornecedor sem número de filial e sem tipo de empresa. Vazio quando não dá para saber quem é. */
export function chaveFornecedor(descricao: string): string {
  const completo = normalizar(descricaoParaAuvo(descricao).replace(INTERMEDIARIO, '')).replace(/ s a$/, '');
  const chave = completo.split(' ').filter((p) => !/^\d+$/.test(p) && !SUFIXOS.has(p)).join(' ');
  return chave.length < 3 || GENERICAS.has(chave) ? '' : chave;
}

const maisNovoPrimeiro = (a: Exemplo, b: Exemplo) => b.data.localeCompare(a.data) || Number(b.manual) - Number(a.manual);

const memoriaVazia = (categorias: Categoria[]): Memoria => ({
  escolhas: new Map(), categorias: new Map(categorias.filter((c) => c.ativa).map((c) => [normalizar(c.nome), c.id])),
});

export function aprender(exemplos: Exemplo[], categorias: Categoria[] = []): Memoria {
  const memoria = memoriaVazia(categorias);
  for (const e of [...exemplos].sort(maisNovoPrimeiro)) {
    const chave = chaveFornecedor(e.descricao);
    if (!chave) continue;
    const lista = memoria.escolhas.get(chave);
    if (lista) lista.push(e);
    else memoria.escolhas.set(chave, [e]);
  }
  return memoria;
}

/** O cartão corta nomes longos: "restaurante model" e "restaurante modelo centro" são parecidos. */
function parecidos(chave: string, memoria: Memoria): Exemplo[] {
  const achados: Exemplo[] = [];
  for (const [outra, exemplos] of memoria.escolhas) {
    const [curta, longa] = outra.length < chave.length ? [outra, chave] : [chave, outra];
    if (curta.length >= MINIMO_PARECIDO && curta.includes(' ') && longa.startsWith(curta)) achados.push(...exemplos);
  }
  return achados.sort(maisNovoPrimeiro);
}

/**
 * Só olha as escolhas mais recentes, para que uma correção valha logo. É certa quando o
 * mesmo fornecedor teve ao menos três escolhas e as últimas cinco foram todas iguais.
 * Nome apenas parecido nunca é certo.
 */
export function palpitar(descricao: string, memoria: Memoria): Palpite | null {
  const chave = chaveFornecedor(descricao);
  if (!chave) return null;
  const exatos = memoria.escolhas.get(chave);
  const recentes = (exatos ?? parecidos(chave, memoria)).slice(0, RECENTES);
  if (!recentes.length) {
    const peloNome = memoria.categorias.get(categoriaPeloNome(chave) ?? '');
    return peloNome ? { categoria_id: peloNome, certa: false, vezes: 0, total: 0 } : null;
  }
  const contagem = new Map<string, number>();
  for (const e of recentes) contagem.set(e.categoria_id, (contagem.get(e.categoria_id) ?? 0) + 1);
  const maisUsada = [...contagem].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const categoria_id = recentes.find((e) => e.manual)?.categoria_id ?? maisUsada;
  return {
    categoria_id, vezes: contagem.get(categoria_id)!, total: recentes.length,
    certa: exatos !== undefined && contagem.size === 1 && recentes.length >= MINIMO_CERTEZA,
  };
}

export type Medida = { total: number; certas: number; certasErradas: number; sugeridas: number; sugeridasErradas: number };

/** Refaz o passado em ordem: cada escolha é adivinhada só com o que veio em dias anteriores. */
export function medir(exemplos: Exemplo[], desde: string, categorias: Categoria[] = []): Medida {
  const m: Medida = { total: 0, certas: 0, certasErradas: 0, sugeridas: 0, sugeridasErradas: 0 };
  const memoria = memoriaVazia(categorias);
  const antigosPrimeiro = [...exemplos].sort((a, b) => maisNovoPrimeiro(b, a));
  for (let i = 0; i < antigosPrimeiro.length;) {
    let fim = i;
    while (antigosPrimeiro[fim]?.data === antigosPrimeiro[i].data) fim++;
    const dia = antigosPrimeiro.slice(i, fim);
    i = fim;
    if (dia[0].data >= desde) {
      for (const e of dia) {
        m.total++;
        const p = palpitar(e.descricao, memoria);
        if (!p) continue;
        const errou = Number(p.categoria_id !== e.categoria_id);
        if (p.certa) { m.certas++; m.certasErradas += errou; } else { m.sugeridas++; m.sugeridasErradas += errou; }
      }
    }
    for (const e of dia) {
      const chave = chaveFornecedor(e.descricao);
      if (chave) memoria.escolhas.set(chave, [e, ...(memoria.escolhas.get(chave) ?? [])]);
    }
  }
  return m;
}

export type ExemploGuardado = Exemplo & { movimentacao: string | null; codigo: number | null };

/** Junta o histórico guardado com o que está na tela, sem contar duas vezes a mesma despesa. */
export function juntarExemplos(historico: ExemploGuardado[], movimentacoes: Movimentacao[], ativas: Set<string>): Exemplo[] {
  const naTela = new Set(movimentacoes.map((m) => m.id));
  const manuais: ExemploGuardado[] = [
    ...historico.filter((e) => e.movimentacao !== null && !naTela.has(e.movimentacao)),
    ...movimentacoes.filter((m) => m.origem_categoria === 'manual' && m.categoria_id).map((m) => ({
      descricao: m.descricao, categoria_id: m.categoria_id!, data: m.data, manual: true, movimentacao: m.id, codigo: m.auvo_codigo,
    })),
  ];
  const jaContadas = new Set(manuais.map((e) => e.codigo));
  return [...manuais, ...historico.filter((e) => e.movimentacao === null && !jaContadas.has(e.codigo))].filter((e) => ativas.has(e.categoria_id));
}

export type Automatica = { ids: string[]; categoria_id: string; origem: 'regra' | 'historico' };

/** O que pode ser categorizado sozinho. Regra vem primeiro; regras em conflito ficam para uma pessoa. */
export function automaticas(semCategoria: Movimentacao[], regras: Regra[], memoria: Memoria): Automatica[] {
  const lotes = new Map<string, Automatica>();
  for (const m of semCategoria) {
    if (m.origem_categoria) continue;
    const regra = sugerirCategoria(m.descricao, m.valor_centavos, regras);
    if (regra.conflito) continue;
    const palpite = regra.categoria_id ? null : palpitar(m.descricao, memoria);
    const categoria_id = regra.categoria_id ?? (palpite?.certa ? palpite.categoria_id : null);
    if (!categoria_id) continue;
    const origem = regra.categoria_id ? 'regra' : 'historico';
    const lote = lotes.get(origem + categoria_id) ?? { ids: [], categoria_id, origem };
    lote.ids.push(m.id);
    lotes.set(origem + categoria_id, lote);
  }
  return [...lotes.values()];
}

export type Grupo = { chave: string; nome: string; itens: Movimentacao[]; palpite: Palpite | null };

/** Uma decisão por fornecedor: os que têm mais despesas aparecem primeiro. */
export function agruparPorFornecedor(movimentacoes: Movimentacao[], memoria: Memoria): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const m of movimentacoes) {
    const chave = chaveFornecedor(m.descricao) || `sem nome ${m.id}`;
    const grupo = grupos.get(chave);
    if (grupo) grupo.itens.push(m);
    else grupos.set(chave, { chave, nome: descricaoParaAuvo(m.descricao), itens: [m], palpite: palpitar(m.descricao, memoria) });
  }
  return [...grupos.values()].sort((a, b) => b.itens.length - a.itens.length || a.chave.localeCompare(b.chave));
}
