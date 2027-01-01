import type { Centavos } from './tipos.ts';
import { centavosParaNumero, valorDeApi } from './dinheiro.ts';
import { lerData } from './datas.ts';

export type Pagador = {
  documento: string; nome: string; endereco: string; numero: string; complemento: string;
  bairro: string; cidade: string; uf: string; cep: string;
};

export type DadosBoleto = {
  pagador: Pagador;
  valor_centavos: Centavos;
  vencimento: string;
  /** Por quantos dias ainda pode ser pago depois de vencer. */
  dias_apos_vencimento: number;
  multa_percentual: number;
  juros_mensal: number;
  mensagem: string;
};

export type EstadoBoleto = 'preparado' | 'emitindo' | 'emitido' | 'incerto' | 'recusado';

export type Boleto = DadosBoleto & {
  id: string;
  numero: string;
  estado: EstadoBoleto;
  codigo_inter: string | null;
  situacao: string | null;
  situacao_em: string | null;
  recebido_centavos: Centavos | null;
  linha_digitavel: string | null;
  pix_copia_cola: string | null;
  cancelar_motivo: string | null;
  erro: string | null;
  criado_em: string;
  iniciado_em: string | null;
  consultado_em: string | null;
};

export type SituacaoInter = Pick<Boleto, 'situacao' | 'situacao_em' | 'recebido_centavos' | 'linha_digitavel' | 'pix_copia_cola'>;

/** Só o que identifica: o CNPJ novo também tem letras. */
export const limparDocumento = (texto: string) => texto.toUpperCase().replace(/[^0-9A-Z]/g, '');

export function documentoValido(documento: string): boolean {
  if (/^(.)\1+$/.test(documento)) return false;
  const cpf = /^\d{11}$/.test(documento);
  if (!cpf && !/^[0-9A-Z]{12}\d{2}$/.test(documento)) return false;
  const digito = (corpo: string) => {
    let soma = 0;
    for (let i = 0; i < corpo.length; i++) {
      const distancia = corpo.length - 1 - i;
      soma += (corpo.charCodeAt(i) - 48) * (cpf ? distancia + 2 : (distancia % 8) + 2);
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const corpo = documento.slice(0, -2);
  const primeiro = digito(corpo);
  return documento.endsWith(`${primeiro}${digito(corpo + primeiro)}`);
}

export function formatarDocumento(d: string): string {
  if (d.length === 11) return d.replace(/^(.{3})(.{3})(.{3})(.{2})$/, '$1.$2.$3-$4');
  return d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
}

/** Devolve o primeiro problema, ou null se o boleto pode ser emitido. */
export function problemaNoBoleto(b: DadosBoleto, hoje: string): string | null {
  const p = b.pagador;
  const textos: [string, string, number][] = [
    ['o nome', p.nome, 100], ['o endereço', p.endereco, 100], ['o bairro', p.bairro, 60], ['a cidade', p.cidade, 60],
  ];
  if (!documentoValido(p.documento)) return 'O CPF ou CNPJ não é válido.';
  for (const [nome, valor, limite] of textos) {
    if (!valor.trim()) return `Preencha ${nome} do cliente.`;
    if (valor.length > limite) return `Encurte ${nome} do cliente para até ${limite} letras.`;
  }
  if (p.numero.length > 10) return 'O número do endereço deve ter até 10 caracteres.';
  if (p.complemento.length > 30) return 'O complemento deve ter até 30 caracteres.';
  if (!/^[A-Z]{2}$/.test(p.uf)) return 'Informe o estado com duas letras.';
  if (!/^\d{8}$/.test(p.cep)) return 'O CEP deve ter 8 números.';
  if (!Number.isSafeInteger(b.valor_centavos) || b.valor_centavos < 250) return 'O valor mínimo é R$ 2,50.';
  try { lerData(b.vencimento); } catch { return 'Informe o vencimento.'; }
  if (b.vencimento < hoje) return 'O vencimento já passou.';
  if (!Number.isInteger(b.dias_apos_vencimento) || b.dias_apos_vencimento < 0 || b.dias_apos_vencimento > 60) return 'O prazo depois do vencimento vai de 0 a 60 dias.';
  if (!(b.multa_percentual >= 0 && b.multa_percentual <= 10)) return 'A multa vai de 0 a 10%.';
  if (!(b.juros_mensal >= 0 && b.juros_mensal <= 10)) return 'Os juros vão de 0 a 10% ao mês.';
  if (quebrarLinhas(b.mensagem).length > LINHAS) return 'A mensagem é longa demais para o boleto.';
  return null;
}

const LINHAS = 5;
const COLUNAS = 78;

/** O Inter aceita cinco linhas de 78 letras. Quebra entre palavras. */
export function quebrarLinhas(texto: string): string[] {
  const linhas: string[] = [];
  for (const paragrafo of texto.split('\n')) {
    let linha = '';
    for (let palavra of paragrafo.split(/\s+/).filter(Boolean)) {
      if (linha && linha.length + 1 + palavra.length > COLUNAS) { linhas.push(linha); linha = ''; }
      for (; palavra.length > COLUNAS; palavra = palavra.slice(COLUNAS)) linhas.push(palavra.slice(0, COLUNAS));
      linha = linha ? `${linha} ${palavra}` : palavra;
    }
    if (linha) linhas.push(linha);
  }
  return linhas;
}

/** Corpo do pedido de emissão. O Inter recusa campos nulos, então o que não se usa fica de fora. */
export function montarCobranca(b: DadosBoleto & { numero: string }) {
  const p = b.pagador;
  const linhas = quebrarLinhas(b.mensagem);
  return {
    seuNumero: b.numero,
    valorNominal: centavosParaNumero(b.valor_centavos),
    dataVencimento: b.vencimento,
    numDiasAgenda: b.dias_apos_vencimento,
    pagador: {
      cpfCnpj: p.documento, tipoPessoa: p.documento.length === 11 ? 'FISICA' : 'JURIDICA', nome: p.nome,
      endereco: p.endereco, bairro: p.bairro, cidade: p.cidade, uf: p.uf, cep: p.cep,
      ...(p.numero && { numero: p.numero }), ...(p.complemento && { complemento: p.complemento }),
    },
    ...(b.multa_percentual > 0 && { multa: { codigo: 'PERCENTUAL', taxa: b.multa_percentual } }),
    ...(b.juros_mensal > 0 && { mora: { codigo: 'TAXAMENSAL', taxa: b.juros_mensal } }),
    ...(linhas.length > 0 && { mensagem: Object.fromEntries(linhas.map((l, i) => [`linha${i + 1}`, l])) }),
  };
}

type Resposta = { cobranca?: Record<string, unknown>; boleto?: Record<string, unknown>; pix?: Record<string, unknown> };

/** Lê a consulta de uma cobrança. Sem situação, a resposta não serve. */
export function lerCobranca(resposta: unknown): SituacaoInter {
  const { cobranca, boleto, pix } = (resposta ?? {}) as Resposta;
  if (typeof cobranca?.situacao !== 'string') throw new Error('O Inter devolveu uma resposta sem a situação do boleto.');
  const texto = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const recebido = cobranca.valorTotalRecebido;
  return {
    situacao: cobranca.situacao,
    situacao_em: texto(cobranca.dataSituacao) && lerData(String(cobranca.dataSituacao)),
    recebido_centavos: recebido == null || recebido === '' ? null : valorDeApi(recebido),
    linha_digitavel: texto(boleto?.linhaDigitavel),
    pix_copia_cola: texto(pix?.pixCopiaECola),
  };
}

const estados = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const nomes = 'Acre|Alagoas|Amapá|Amazonas|Bahia|Ceará|Distrito Federal|Espírito Santo|Goiás|Maranhão|Mato Grosso|Mato Grosso do Sul|Minas Gerais|Pará|Paraíba|Paraná|Pernambuco|Piauí|Rio de Janeiro|Rio Grande do Norte|Rio Grande do Sul|Rondônia|Roraima|Santa Catarina|São Paulo|Sergipe|Tocantins'.split('|');
const normalizar = (s: string) => s.trim().normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
function sigla(s: string) {
  const valor = normalizar(s).replace(/^.*\(([A-Z]{2})\)$/, '$1');
  return estados.includes(valor) ? valor : estados[nomes.findIndex(n => normalizar(n) === valor)] ?? '';
}

export function separarEndereco(texto: string, municipio = '') {
  const padrao = /\b(?:CEP\s*:?\s*)?(\d{2})\.?(\d{3})-?(\d{3})\b/i;
  const cep = padrao.exec(texto);
  const partes = texto.replace(padrao, '').replace(/,?\s*Brasil\s*$/i, '').split(',')
    .map(s => s.trim().replace(/\s+-$/, '')).filter(Boolean);
  const endereco = partes.shift() ?? '';
  const numero = /^(?:\d[\w-]*|s\/?n[º°]?)$/i.test(partes[0] ?? '') ? partes.shift()! : '';
  let cidade = '', uf = '';
  const fim = partes.at(-1) ?? '';
  const junto = /^(.+?)\s*[-/]\s*([a-z]{2})$/i.exec(fim);
  if (junto && sigla(junto[2])) {
    cidade = junto[1]; uf = sigla(junto[2]); partes.pop();
  } else if (partes.length >= 2 && sigla(fim) && !(municipio && normalizar(fim) === normalizar(municipio) && partes.length === 2)) {
    uf = sigla(partes.pop()!); cidade = partes.pop()!;
  } else if (municipio && normalizar(fim) === normalizar(municipio)) {
    cidade = partes.pop() ?? '';
  }
  const bairro = partes.pop() ?? '';
  return { endereco, numero, complemento: partes.join(', '), bairro, cidade, uf, cep: cep ? cep.slice(1).join('') : '' };
}

type Cadastro = { name: string; tax_document: string | null; address: string | null; postal_code: string | null; city: string | null; state: string | null };
export function pagadorDoCadastro(c: Cadastro): Pagador {
  const e = separarEndereco(c.address ?? '', c.city ?? '');
  const cep = (c.postal_code ?? '').replace(/\D/g, '');
  return { ...e, nome: c.name.trim(), documento: limparDocumento(c.tax_document ?? ''),
    cidade: c.city?.trim() || e.cidade, uf: sigla(c.state ?? '') || e.uf, cep: cep.length === 8 ? cep : e.cep };
}
