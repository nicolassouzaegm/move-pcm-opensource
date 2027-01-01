import type { MovimentacaoNova } from './tipos.ts';
import { lerDinheiro, valorDeApi } from './dinheiro.ts';
import { lerData } from './datas.ts';

const SEM_ID = new Set(['', '0', 'none', 'null', 'nan']);

/** Resposta de GET /banking/v2/extrato. Nunca adivinha se é crédito ou débito. */
export function lerExtratoApi(corpo: unknown): MovimentacaoNova[] {
  const itens = (corpo as { transacoes?: unknown } | null)?.transacoes;
  if (!Array.isArray(itens)) throw new Error('O Inter devolveu um extrato em formato desconhecido.');
  return itens.map((tx: Record<string, unknown>, i) => {
    const n = i + 1;
    const descricao = String(tx?.descricao || tx?.titulo || '').trim();
    if (!descricao) throw new Error(`Transação ${n} sem descrição.`);
    const valor = valorDeApi(tx.valor);
    const tipo = String(tx.tipoOperacao ?? '').trim().toUpperCase();
    const debito = ['D', 'DEBITO', 'DÉBITO'].includes(tipo);
    if (!debito && !['C', 'CREDITO', 'CRÉDITO'].includes(tipo) && valor >= 0) {
      throw new Error(`Transação ${n} sem indicação de crédito ou débito.`);
    }
    const id = String(tx.idTransacao ?? '').trim();
    const negativo = debito || (!tipo.startsWith('C') && valor < 0);
    return {
      id_inter: SEM_ID.has(id.toLowerCase()) ? null : id,
      data: lerData(String(tx.dataEntrada || tx.dataTransacao || '').slice(0, 10)),
      descricao,
      valor_centavos: negativo ? -Math.abs(valor) : Math.abs(valor),
    };
  });
}

function separarCsv(linha: string): string[] {
  const campos: string[] = [];
  let atual = '';
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"' && aspas && linha[i + 1] === '"') { atual += '"'; i++; }
    else if (c === '"') aspas = !aspas;
    else if (c === ';' && !aspas) { campos.push(atual); atual = ''; }
    else atual += c;
  }
  return [...campos, atual].map((x) => x.trim());
}

/** Arquivo CSV baixado do Inter: reserva para quando a API estiver fora do ar. */
export function lerExtratoCsv(texto: string): MovimentacaoNova[] {
  const linhas = texto.replace(/^\ufeff/, '').split(/\r?\n/);
  const inicio = linhas.findIndex((l) => l.trim().startsWith('Data Lançamento;'));
  if (inicio < 0) throw new Error('Este arquivo não parece ser o extrato CSV do Banco Inter.');
  const titulos = separarCsv(linhas[inicio]);
  const coluna = (nome: string) => {
    const i = titulos.indexOf(nome);
    if (i < 0) throw new Error(`Coluna "${nome}" não encontrada no extrato.`);
    return i;
  };
  const [data, valor] = [coluna('Data Lançamento'), coluna('Valor')];
  const descricao = coluna('Descrição');
  const linhasUteis = linhas.slice(inicio + 1).filter((l) => l.trim()).map(separarCsv).filter((c) => c[data] && c[valor]);
  if (!linhasUteis.length) throw new Error('Nenhuma movimentação encontrada no arquivo.');
  return linhasUteis.map((c) => {
    if (!c[descricao]) throw new Error('Há uma movimentação sem descrição no arquivo.');
    return { id_inter: null, data: lerData(c[data]), descricao: c[descricao], valor_centavos: lerDinheiro(c[valor]) };
  });
}
