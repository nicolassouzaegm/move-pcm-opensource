import { classificar, simplificar } from './filtro.ts';
import { CIDADES_MG } from './cidades-mg.ts';

// Compras do Sesi, do Senai e da Fiemg. O mural é público e não pede cadastro para consultar.
const SITE = 'https://compras.fiemg.com.br/Portal';
const POR_PAGINA = 150;
const MAXIMO_DE_PAGINAS = 10;

/** Processo como o mural devolve (só os campos usados). */
export type Processo = {
  nCdProcesso: number;
  nCdModulo: number;
  sNrProcessoDisplay: string;
  sNmEmpresa: string;
  sNmModalidadeTipo: string;
  sDsSituacao: string;
  sDsObjeto: string;
  tDtFinal: string;
};

const instante = (data: string) => Number(/-?\d+/.exec(data)?.[0] ?? NaN); // vem como /Date(1798549200000)/

const chave = (nome: string) => simplificar(nome).replace(/[^a-z]+/g, ' ').trim();
const CIDADES = new Map(CIDADES_MG.split('\n').map((l) => [chave(l.slice(8)), { ibge: l.slice(0, 7), nome: l.slice(8) }]));
const NOMES = [...CIDADES.keys()].sort((a, b) => b.length - a.length).join('|');
// "Uberlândia - MG" ou "SESI Uberlândia" dizem a cidade. Nome solto pode ser de rua ou bairro.
const COM_ESTADO = new RegExp(`\\b(${NOMES}) (?:mg|minas gerais)\\b`, 'g');
const COM_UNIDADE = new RegExp(`\\b(?:sesi|senai)(?: (?:de|em))? (${NOMES})\\b`, 'g');
const SOLTO = new RegExp(`\\b(${NOMES})\\b`, 'g');

/** Cidade do serviço, lida do texto: o mural não tem esse campo. Na dúvida entre duas, devolve null. */
export function cidade(objeto: string) {
  const texto = chave(objeto);
  for (const padrao of [COM_ESTADO, COM_UNIDADE, SOLTO]) {
    const nomes = new Set([...texto.matchAll(padrao)].map((m) => m[1]));
    if (nomes.size) return nomes.size === 1 ? CIDADES.get([...nomes][0])! : null;
  }
  return null;
}

/** Devolve a licitação pronta para gravar, ou null se não é serviço da Move. */
export function licitacaoFiemg(p: Processo) {
  const objeto = (p.sDsObjeto ?? '').trim();
  const servicos = classificar(objeto);
  if (!servicos.length) return null;
  const onde = cidade(objeto);
  return {
    id: `FIEMG-${p.nCdProcesso}`,
    objeto,
    orgao: `${p.sNmEmpresa.split('/')[0].replace(/ - SEDE$/, '')} (Sistema Fiemg)`,
    municipio: onde?.nome ?? '',
    ibge: onde?.ibge ?? null,
    modalidade: p.sNmModalidadeTipo ?? '',
    valor: null, // o mural não informa
    encerra: new Date(instante(p.tDtFinal)).toISOString(),
    link: `${SITE}/Mural.aspx?nCdModulo=${p.nCdModulo}&sDsProcesso=${encodeURIComponent(p.sNrProcessoDisplay)}&nCdProcesso=${p.nCdProcesso}`,
    servicos,
    aberta: p.sDsSituacao === 'Em andamento',
  };
}

/** Lê os processos do prazo mais distante para o mais próximo e para quando chega aos vencidos. */
export async function lerFiemg(agora = new Date(), buscar: typeof fetch = fetch): Promise<Processo[]> {
  const lidos: Processo[] = [];
  for (let pagina = 0; pagina < MAXIMO_DE_PAGINAS; pagina++) {
    const filtro = {
      nAnoFinalizacao: 0, tmpTipoMuralProcesso: 4, nCdModulo: 0, nCdModalidade: 0, nCdModalidadeFase: 0, nCdTipoModalidade: 0,
      tmpTipoMuralVisao: 0, nCdSituacao: 0, nCdTipoProcesso: 0, nCdEmpresa: 0, sNrProcesso: '', nCdProcesso: 0, sDsObjeto: '',
      sDtPeriodoDe: '', sDtPeriodoAte: '', sOrdenarPor: 'TDTFINAL', sOrdenarPorDirecao: 'DESC',
      dtoPaginacao: { nPaginaDe: pagina * POR_PAGINA + 1, nPaginaAte: (pagina + 1) * POR_PAGINA }, dtoIdioma: { nCdIdioma: 1 },
    };
    const r = await buscar(`${SITE}/WebService/Servicos.asmx/PesquisarProcessosPorSituacoesAgrupadas`, {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ dtoProcesso: filtro }), signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error(`O portal da Fiemg respondeu ${r.status}`);
    const lista = (await r.json()).d;
    if (!Array.isArray(lista) || (!pagina && !lista.length)) throw new Error('Resposta inesperada do portal da Fiemg');
    const abertos = lista.filter((p: Processo) => instante(p.tDtFinal) > agora.getTime());
    lidos.push(...abertos);
    if (abertos.length < POR_PAGINA) return lidos;
  }
  throw new Error('O portal da Fiemg tem mais processos do que o esperado');
}
