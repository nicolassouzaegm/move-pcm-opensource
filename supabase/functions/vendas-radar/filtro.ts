/** Compra como o PNCP devolve (só os campos usados). */
export type Compra = {
  numeroControlePNCP: string;
  objetoCompra?: string | null;
  situacaoCompraId?: number | null;
  modalidadeNome?: string | null;
  valorTotalEstimado?: number | null;
  dataEncerramentoProposta?: string | null;
  anoCompra: number;
  sequencialCompra: number;
  orgaoEntidade: { cnpj: string; razaoSocial: string };
  unidadeOrgao?: { municipioNome?: string | null; codigoIbge?: string | null } | null;
};

// Padrões aplicados ao texto sem acentos e em minúsculas. O mesmo filtro está no radar.py do projeto.
// Mão de obra (manutenção, instalação, execução) só interessa em elevadores. Nas outras áreas
// entram inspeção, vistoria, laudo, projeto e PMOC; edital que mistura os dois fica de fora.
const MAO_DE_OBRA = /\b(manutenc|(des)?instalacao\b|recarga|montagem|reparos?\b|reparac|consert|recuperac|reforma\b|limpeza|higienizac|substituic|troca d|moderniz|implantacao d|aquisic|compra d|pecas\b|aluguel|locac\w+ d\w+ (veicul|caminh|trator|maquina|equipament)|fornecimento (?!d\w+ (arts?|laudo|projeto|relatorio))|(execucao|executar) (e |(das? |as? )?obras?\b|d\w+ (?!objeto|contrato|servico|inspec|laudo|projeto|vistoria|plano)))|( e|[,\/]) ?execucao\b/.source;
const TECNICO = /((?<!caixa de )(?<!caixas de )(?<!poco de )(?<!pocos de )inspec\w+|\bvistori\w+|\blaudos?\b|\bprojetos?\b|\bpmoc\b|\bavcb\b|\bclcb\b|\bpscip\b|termografi\w+|estanqueidade|\bensaios?\b|\bmedic(ao|oes)\b|\bpericias?\b|\bparecer|\bdiagnostico|(analise|apreciacao|avaliacao) de riscos?|plano de rigging|\bprontuario)/.source;
const MAQUINAS = /(\bcaminh(ao|oes|onetes?)\b|\bcamionetes?\b|\b(micro|mini)?-?\s?trator(es)?\b|escavadeiras?\b|carregadeiras?\b|\bbobcats?\b|niveladoras?\b|\bpatrol(s|as?)?\b|\brolos? compactador(es)?\b|vibroacabadoras?\b|\bempilhadeiras?\b|\bguindastes?\b|\bguindautos?\b|\bmunck|\bcolheitadeiras?\b|\bcolhedoras?\b|\bplantadeiras?\b|\bcarretas?\b|\breboques?\b|\bsemirreboques?\b|\bimplementos? (agricola|rodoviario)|\bmaquinarios?\b|\bmaquinas? (pesada|agricola|rodoviaria|de terraplanagem|de terraplenagem|da linha amarela)|\bequipamentos? pesados?\b)/.source;
// Trechos que citam mão de obra ou projeto sem contratar o serviço: "conforme projetos",
// "plano de manutenção, operação e controle", "projeto para instalação de...".
const CITACAO = /\b(conforme|segundo|de acordo com)( os?)? projetos?|\bplanos? de manutenc\w+/g;
const FINALIDADE = new RegExp(`${TECNICO}((?!${MAO_DE_OBRA}|servico)[^,;.]){0,80}? (para|visando|d[aeo]s?|destinad\\w+ a)( as?| os?)?( futura| posterior)? (execucao|${MAO_DE_OBRA})`, 'g');

// Entram com qualquer serviço.
const LIVRES: Record<string, RegExp> = {
  'Elevadores': /\belevador(es)?\b|plataformas? (elevatoria|de acessibilidade)|cremalheira/,
};
// Entram só quando há trabalho técnico e nenhuma mão de obra.
const SO_TECNICO: Record<string, RegExp> = {
  'Gruas e içamento': /\bgruas?\b|plano de rigging|pontes? rolantes?/,
  'SPDA / para-raios': /\bspda\b|para-?\s?raios|descargas? atmosfericas?/,
  'Ar-condicionado / PMOC': /\bpmoc\b|\bar(es)?[- ]condicionado|climatizac|climatizador/,
  'Caldeiras e vasos (NR-13)': /\bnr[- ]?13\b|caldeiras?\b|vasos? (de|sob) pressao|autoclaves?/,
  'Máquinas (NR-12)': /\bnr[- ]?12\b/,
  'Elétrica (NR-10, termografia)': new RegExp(`termografi|subestac\\w+|cabine primaria|\\bnr[- ]?10\\b|\\baterramento|${TECNICO}.{0,80}\\beletric`),
  'Geradores': /grupos?[- ](moto)?[- ]?gerador|\bgeradores\b/,
  'Incêndio / AVCB': /\bavcb\b|\bclcb\b|\bpscip\b|\bincendios?\b|hidrante|sprinkler/,
  'Gás': /estanqueidade|(rede|central|tubulac\w+|instalac\w+) de (gas|glp)/,
  'Laudos e inspeções': new RegExp(`laudos? (tecnicos? )?(de inspec|estrutura|de engenharia|mecanic)|(inspec\\w+|vistorias?).{0,60}(veicul|transporte escolar|onibus|\\bvans?\\b)|(inspec\\w+|\\bvistori\\w+|\\blaudos?\\b).{0,100}${MAQUINAS}`),
};
// Contratação ampla de engenharia: não precisa citar o trabalho técnico, mas não pode ter mão de obra.
const ENGENHARIA: Record<string, RegExp> = {
  'Engenharia mecânica': /engenh\w+[^.]{0,80}\bmecanic|servicos? tecnicos?( profissiona\w+)?( especializad\w+)? (de|em) engenharia/,
};
const PADROES = { ...LIVRES, ...SO_TECNICO, ...ENGENHARIA };
export const SERVICOS = Object.keys(PADROES);

// Compras que citam o termo sem ser serviço da Move.
const EXCLUIR = /hemodialise|odontolog|laboratori|equipamentos? (medico|hospitalar)|medico perito|avaliac\w+ imobiliari|pavimenta|recapeamento|estradas? vicinais|unidades habitacionais|agrimensura|recursos hidricos|ar[- ]condicionado (automotivo|veicular)|servicos automotivos|(manutenc\w+|reparac\w+).{0,40}\bda frota|^\W*(\[[^\]]*\]\W*)?(registro de precos? (para )?)?(a )?(futura e eventual )?(aquisic\w+|compra|fornecimento) de /;

export const simplificar = (texto: string) => texto.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/\s+/g, ' ').toLowerCase();

export function classificar(objeto: string): string[] {
  const texto = simplificar(objeto);
  if (EXCLUIR.test(texto)) return [];
  const limpo = texto.replace(CITACAO, ' ').replace(FINALIDADE, '$1 ');
  const semMaoDeObra = !new RegExp(MAO_DE_OBRA).test(limpo);
  const tecnico = semMaoDeObra && new RegExp(TECNICO).test(limpo);
  return SERVICOS.filter((nome) => (nome in LIVRES || (nome in ENGENHARIA ? semMaoDeObra : tecnico)) && PADROES[nome as keyof typeof PADROES].test(texto));
}

/** Devolve a licitação pronta para gravar, ou null se não é serviço da Move. */
export function licitacao(c: Compra) {
  const objeto = (c.objetoCompra ?? '').trim();
  const servicos = classificar(objeto);
  if (!servicos.length) return null;
  const encerra = c.dataEncerramentoProposta;
  return {
    id: c.numeroControlePNCP,
    objeto,
    orgao: c.orgaoEntidade.razaoSocial,
    municipio: c.unidadeOrgao?.municipioNome ?? '',
    ibge: c.unidadeOrgao?.codigoIbge ?? null, // o banco calcula a distância
    modalidade: c.modalidadeNome ?? '',
    valor: c.valorTotalEstimado || null, // zero no portal quer dizer valor não informado ou sigiloso
    encerra: encerra ? encerra + (/(Z|[+-]\d\d:?\d\d)$/.test(encerra) ? '' : '-03:00') : null, // o portal informa a hora de Brasília
    link: `https://pncp.gov.br/app/editais/${c.orgaoEntidade.cnpj}/${c.anoCompra}/${c.sequencialCompra}`,
    servicos,
    aberta: (c.situacaoCompraId ?? 1) === 1, // as outras são revogada, anulada e suspensa
  };
}
