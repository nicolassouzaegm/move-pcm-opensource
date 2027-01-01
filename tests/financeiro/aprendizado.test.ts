import test from 'node:test';
import assert from 'node:assert/strict';
import {
  agruparPorFornecedor, aprender, automaticas, chaveFornecedor, juntarExemplos, medir, palpitar, type Exemplo, type ExemploGuardado,
} from '../../supabase/functions/financeiro/dominio/aprendizado.ts';

import type { Categoria, Movimentacao, Regra } from '../../supabase/functions/financeiro/dominio/tipos.ts';

let dia = 10;
const ex = (descricao: string, categoria_id: string, extra: Partial<Exemplo> = {}): Exemplo =>
  ({ descricao, categoria_id, data: `2026-11-${dia++}`, manual: false, ...extra });
const vezes = (n: number, descricao: string, categoria: string) => Array.from({ length: n }, () => ex(descricao, categoria));
const palpite = (descricao: string, exemplos: Exemplo[]) => palpitar(descricao, aprender(exemplos));
test.beforeEach(() => { dia = 10; });

test('fornecedor: ignora prefixo do banco, filial e tipo de empresa', () => {
  for (const d of ['COMPRA CARTAO - No estabelecimento POSTO SILVA 02 BRA', 'Posto Silva Ltda', 'PIX ENVIADO - Cp :01559914-POSTO SILVA S/A']) {
    assert.equal(chaveFornecedor(d), 'posto silva');
  }
  for (const d of ['PIX ENVIADO - ', 'Pagamento', '123456', 'ME']) assert.equal(chaveFornecedor(d), '');
});

test('certeza exige três escolhas iguais do mesmo fornecedor', () => {
  assert.deepEqual(palpite('Posto Silva 7', vezes(3, 'Posto Silva', 'A')), { categoria_id: 'A', certa: true, vezes: 3, total: 3 });
  assert.equal(palpite('Posto Silva', vezes(2, 'Posto Silva', 'A'))!.certa, false);
  assert.equal(palpite('Posto Silva', [...vezes(4, 'Posto Silva', 'A'), ex('Posto Silva', 'B')])!.certa, false);
  assert.equal(palpite('Outro Lugar', vezes(3, 'Posto Silva', 'A')), null);
});

test('nome parecido só sugere', () => {
  const p = palpite('Restaurante Model', vezes(5, 'Restaurante Modelo Centro', 'A'))!;
  assert.deepEqual([p.categoria_id, p.certa], ['A', false]);
  assert.equal(palpite('Auto Posto Norte', vezes(5, 'Auto Posto Sul', 'A')), null);
  assert.equal(palpite('Mercado', vezes(5, 'Mercado Sul', 'A')), null);
});

test('uma correção vale já na próxima e, repetida, volta a ser certa', () => {
  const antigas = vezes(5, 'Posto Silva', 'A');
  const correcao = () => ex('Posto Silva', 'B', { manual: true });
  const uma = palpite('Posto Silva', [...antigas, correcao()])!;
  assert.deepEqual([uma.categoria_id, uma.certa], ['B', false]);
  const cinco = palpite('Posto Silva', [...antigas, correcao(), correcao(), correcao(), correcao(), correcao()])!;
  assert.deepEqual([cinco.categoria_id, cinco.certa], ['B', true]);
});

test('medição só usa o passado e conta os erros', () => {
  const e = [...vezes(4, 'Posto Silva', 'A'), ex('Posto Silva', 'B'), ex('Nunca Visto', 'C')];
  assert.deepEqual(medir(e, '2026-01-01'), { total: 6, certas: 2, certasErradas: 1, sugeridas: 2, sugeridasErradas: 0 });
  const mesmoDia = vezes(4, 'Posto Silva', 'A').map((x) => ({ ...x, data: '2026-11-01' }));
  assert.equal(medir(mesmoDia, '2026-01-01').certas, 0);
});

const mov = (id: string, descricao: string, m: Partial<Movimentacao> = {}): Movimentacao => ({
  id, id_inter: null, data: '2026-12-10', descricao, valor_centavos: -1000, categoria_id: null, origem_categoria: null, observacao: '', auvo_codigo: null, ...m,
});

test('automático: regra vence o histórico, conflito e escolha retirada ficam de fora', () => {
  const memoria = aprender(vezes(3, 'Posto Silva', 'A'));
  const regra = (categoria_id: string): Regra => ({ id: categoria_id, modo: 'contem', padrao: 'posto silva', valor_centavos: null, categoria_id });
  const m = [mov('1', 'Posto Silva'), mov('2', 'Posto Silva', { origem_categoria: 'manual' }), mov('3', 'Novo Lugar')];
  assert.deepEqual(automaticas(m, [], memoria), [{ ids: ['1'], categoria_id: 'A', origem: 'historico' }]);
  assert.deepEqual(automaticas(m, [regra('B')], memoria), [{ ids: ['1'], categoria_id: 'B', origem: 'regra' }]);
  assert.deepEqual(automaticas(m, [regra('B'), regra('C')], memoria), []);
});

test('mesma despesa no Auvo e aqui conta uma vez, com a categoria da tela', () => {
  const guardado = (e: Partial<ExemploGuardado>): ExemploGuardado => ({ ...ex('Loja Um', 'A'), movimentacao: null, codigo: null, ...e });
  const historico = [guardado({ codigo: 7 }), guardado({ codigo: 8 }), guardado({ movimentacao: 'm', manual: true }), guardado({ codigo: 9, categoria_id: 'X' })];
  const juntos = juntarExemplos(historico, [mov('m', 'Loja Um', { categoria_id: 'B', origem_categoria: 'manual', auvo_codigo: 7 })], new Set(['A', 'B']));
  assert.deepEqual(juntos.map((e) => e.categoria_id), ['B', 'A']);
});

test('grupos: um por fornecedor; sem nome não se misturam', () => {
  const g = agruparPorFornecedor([mov('1', 'Pagamento'), mov('2', 'Pagamento'), mov('3', 'Loja Um 01'), mov('4', 'Loja Um 02')], aprender([]));
  assert.deepEqual(g.map((x) => x.itens.length), [2, 1, 1]);
});

test('fornecedor novo: o ramo no nome sugere, e pistas que discordam não', () => {
  const categoria = (nome: string): Categoria => ({ id: nome, nome, orientacao: '', auvo_id: null, lancavel: true, ativa: true });
  const memoria = aprender([], ['Alimentação', 'Combustível'].map(categoria));
  assert.deepEqual(palpitar('COMPRA CARTAO - No estabelecimento MP *PADARIA NOVA', memoria), { categoria_id: 'Alimentação', certa: false, vezes: 0, total: 0 });
  assert.equal(palpitar('Posto e Lanchonete Nova', memoria), null);
  assert.equal(chaveFornecedor('PAGAMENTO DE TITULO - ALELO'), 'alelo');
});
