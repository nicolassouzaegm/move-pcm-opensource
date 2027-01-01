import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ehFolha, lerFolha } from '../../src/financeiro/folha.ts';

// Dados fictícios, no desenho do recibo da contabilidade.
const via = (nome: string, liquido = '900,00') => [
  'EMPRESA FICTICIA', 'CNPJ: 00.000.000/0000-00 CC: GERAL Folha Mensal', 'Mensalista Setembro de 2026',
  'Código Nome do Funcionário CBO Departamento Filial', `7 ${nome} 514310 1 1`, 'AUXILIAR Admissão: 01/02/2026',
  'Código Descrição Referência Vencimentos Descontos', '8781 DIAS NORMAIS 30,00 1.000,00', '998 I.N.S.S. 7,50 100,00',
  'Total de Vencimentos Total de Descontos', '1.000,00 100,00', `Valor Líquido ${liquido}`,
  'Salário Base Sal. Contr. INSS Base Cálc. FGTS F.G.T.S do Mês Base Cálc. IRRF Faixa IRRF', '1.000,00 1.000,00 1.000,00 80,00 900,00 0,00',
];

test('lê o recibo e não soma a segunda via', () => {
  const linhas = [...via('PESSOA UM'), ...via('PESSOA UM'), ...via('PESSOA DOIS')];
  assert.equal(ehFolha(linhas), true);
  const { recibos, ilegiveis } = lerFolha(linhas);
  assert.equal(ilegiveis, 0);
  assert.deepEqual(recibos.map((r) => r.nome), ['PESSOA UM', 'PESSOA DOIS']);
  assert.deepEqual(recibos[0], { codigo: '7', nome: 'PESSOA UM', cargo: 'AUXILIAR', competencia: 'Setembro de 2026', bruto: 100000, descontos: 10000, liquido: 90000, fgts: 8000 });
});

test('recibo que não fecha não entra no total', () => {
  assert.deepEqual(lerFolha(via('PESSOA UM', '950,00')), { recibos: [], ilegiveis: 1 });
});

test('boleto não é folha', () => {
  assert.equal(ehFolha(['Beneficiário', '34191.79001 01043.510047 91020.150008 1 00000000010000']), false);
});
