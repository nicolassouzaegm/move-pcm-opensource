import { normalizar } from './descricao.ts';

/** Ramo do fornecedor pelo nome. Serve só de sugestão: quem usa confirma. As chaves são nomes de categorias. */
const PALAVRAS: Record<string, string> = {
  'Alimentação': 'supermercado supermercados mercado mercearia armazem hortifruti sacolao acougue padaria panificadora confeitaria pao paes lanchonete lanches restaurante restauran churrascaria churrasco espetinho pizzaria pizza pastelaria hamburgueria burger marmita marmitaria marmitex cafeteria sorveteria sabor delicia ifood',
  'Combustível': 'posto petrol petroleo combustivel combustiveis gasolina etanol diesel',
  'Materiais e peças': 'material materiais eletrica eletricos hidraulica tubos parafusos rolamentos tintas siderurgicos',
  'Equipamentos e ferramentas': 'ferragens ferramentas maquinas',
  'Impostos e tributos': 'simples darf receita tributos',
  'Pedágio / mobilidade': 'pedagio estacionamento veloe conectcar uber concessionaria',
  'Tarifas bancárias': 'tarifa iof',
  'Taxas profissionais': 'crea conselho anuidade',
  'Administrativo': 'energia saneamento telecom internet contabilidade correios papelaria limpeza higiene descartaveis',
  'Investimentos/Fundos': 'firf consorcio consorcios',
  'Veículos': 'borracharia oficina locadora pneus',
};
const CATEGORIA_DE = new Map(Object.entries(PALAVRAS).flatMap(([categoria, palavras]) => palavras.split(' ').map((p) => [p, normalizar(categoria)] as const)));

/** Nome normalizado da categoria, ou nulo se não houver pista ou se as pistas discordarem. */
export function categoriaPeloNome(chave: string): string | null {
  const achadas = new Set(chave.split(' ').map((p) => CATEGORIA_DE.get(p)).filter((c) => c !== undefined));
  return achadas.size === 1 ? [...achadas][0] : null;
}
