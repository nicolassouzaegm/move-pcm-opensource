import test from 'node:test';
import assert from 'node:assert/strict';
import { lerDinheiro, numeroParaCentavos, valorDeApi } from '../../supabase/functions/financeiro/dominio/dinheiro.ts';
import { hojeEmBrasilia, lerData, somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { descricaoParaAuvo, normalizar } from '../../supabase/functions/financeiro/dominio/descricao.ts';
import { sugerirCategoria, validarPadrao } from '../../supabase/functions/financeiro/dominio/regras.ts';
import { conciliar } from '../../supabase/functions/financeiro/dominio/conciliacao.ts';
import { lerExtratoApi, lerExtratoCsv } from '../../supabase/functions/financeiro/dominio/extratoInter.ts';
import type { Categoria, Envio, Movimentacao, Regra } from '../../supabase/functions/financeiro/dominio/tipos.ts';

test('dinheiro: formatos brasileiro e decimal, sem multiplicar por dez', () => {
  assert.equal(lerDinheiro('R$ 1.833,59'), 183359);
  assert.equal(lerDinheiro('-1.833,59'), -183359);
  assert.equal(lerDinheiro('1833.59'), 183359);
  assert.equal(lerDinheiro('1234.5'), 123450);
  assert.equal(lerDinheiro('1.234'), 123400);
  assert.equal(lerDinheiro('14,9'), 1490);
  for (const ruim of ['', 'abc', '1,234.50', '12,345', '1.23.4']) assert.throws(() => lerDinheiro(ruim));
  assert.equal(numeroParaCentavos(0.29), 29);
  assert.equal(numeroParaCentavos(1.15), 115);
  assert.throws(() => numeroParaCentavos(1.005));
  assert.equal(valorDeApi('150.75'), 15075);
  assert.throws(() => valorDeApi(null));
});

test('datas: confere o calendário e usa o dia do Brasil', () => {
  assert.equal(lerData('22/12/2026'), '2026-12-22');
  assert.equal(lerData('2026-12-22T00:00:00'), '2026-12-22');
  assert.throws(() => lerData('31/02/2026'));
  assert.equal(somarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(hojeEmBrasilia(new Date('2026-12-23T01:00:00Z')), '2026-12-22');
});

test('descrição: tira só o prefixo técnico', () => {
  assert.equal(descricaoParaAuvo('PIX ENVIADO - Cp :01559914-Fornecedor Exemplo Ltda'), 'Fornecedor Exemplo Ltda');
  assert.equal(descricaoParaAuvo('PIX ENVIADO INTERNO - 00019 123456 Loja Teste'), 'Loja Teste');
  assert.equal(descricaoParaAuvo('COMPRA CARTAO - No estabelecimento POSTO - CENTRO'), 'POSTO - CENTRO');
  assert.equal(descricaoParaAuvo('Loja Um - Dois'), 'Loja Um - Dois');
  assert.equal(descricaoParaAuvo('PIX ENVIADO - '), 'PIX ENVIADO -');
  assert.equal(normalizar('Água & Pão, Ltda.'), 'agua pao ltda');
});

const regra = (r: Partial<Regra>): Regra => ({ id: 'r', modo: 'contem', padrao: 'mercado', valor_centavos: null, categoria_id: 'A', ...r });

test('regras: valor exato vence, texto maior vence, conflito não classifica', () => {
  const regras = [regra({}), regra({ padrao: 'mercado central', categoria_id: 'B' }), regra({ valor_centavos: 1000, categoria_id: 'C' })];
  assert.equal(sugerirCategoria('MERCADO SUL', -500, regras).categoria_id, 'A');
  assert.equal(sugerirCategoria('Mercado Central', -500, regras).categoria_id, 'B');
  assert.equal(sugerirCategoria('Mercado Central', -1000, regras).categoria_id, 'C');
  assert.equal(sugerirCategoria('Mercado', 1000, regras).categoria_id, null);
  assert.deepEqual(sugerirCategoria('mercado', -1, [regra({}), regra({ categoria_id: 'Z' })]), { categoria_id: null, conflito: true });
  assert.throws(() => validarPadrao('contem', 'pix'));
});

const cat: Categoria = { id: 'A', nome: 'A', orientacao: '', auvo_id: 'x', lancavel: true, ativa: true };
const mov = (id: string, m: Partial<Movimentacao> = {}): Movimentacao => ({
  id, id_inter: null, data: '2026-12-10', descricao: id, valor_centavos: -1000, categoria_id: 'A',
  origem_categoria: null, observacao: '', auvo_codigo: null, ...m,
});
const conta = (codigo: number) => ({ codigo, descricao: '', pago_centavos: 1000, data_pagamento: '2026-12-10', categoria_auvo: null });

test('conciliação: só associa um para um; iguais ficam ambíguas', () => {
  const s = (ms: Movimentacao[], cs = [conta(7)], es: Envio[] = []) => [...conciliar(ms, cs, es, [cat]).values()];
  assert.deepEqual(s([mov('a')]), [{ tipo: 'provavel', codigo: 7 }]);
  assert.deepEqual(s([mov('a'), mov('b')]).map((x) => x.tipo), ['ambigua', 'ambigua']);
  assert.deepEqual(s([mov('a')], [conta(7), conta(8)])[0], { tipo: 'ambigua', codigos: [7, 8] });
  assert.deepEqual(s([mov('a', { auvo_codigo: 7 }), mov('b')]).map((x) => x.tipo), ['no_auvo', 'pronta']);
  assert.equal(s([mov('a', { valor_centavos: 1000 })])[0].tipo, 'credito');
  assert.equal(s([mov('a', { categoria_id: null })], [])[0].tipo, 'sem_categoria');
  const envio = { id: 'e', lote: 'l', movimentacao_id: 'a', estado: 'incerto', auvo_codigo: null, erro: null, criado_em: '' } as Envio;
  assert.equal(s([mov('a')], [], [envio])[0].tipo, 'incerta');
  assert.equal(s([mov('a')], [], [{ ...envio, estado: 'recusado' }])[0].tipo, 'pronta');
});

test('extrato do Inter: API e CSV', () => {
  const [d, c] = lerExtratoApi({ transacoes: [
    { dataEntrada: '2026-12-10', descricao: 'Loja', valor: '10.50', tipoOperacao: 'D', idTransacao: 'x1' },
    { dataEntrada: '2026-12-10', titulo: 'Cliente', valor: 20, tipoOperacao: 'C', idTransacao: '0' },
  ] });
  assert.deepEqual(d, { id_inter: 'x1', data: '2026-12-10', descricao: 'Loja', valor_centavos: -1050 });
  assert.equal(c.valor_centavos, 2000);
  assert.equal(c.id_inter, null);
  assert.throws(() => lerExtratoApi({}));
  assert.throws(() => lerExtratoApi({ transacoes: [{ dataEntrada: '2026-12-10', descricao: 'x', valor: 1 }] }));
  const csv = 'Extrato\nConta;1\n\nData Lançamento;Histórico;Descrição;Valor;Saldo\n10/12/2026;Pix;"Loja; Filial";-1.050,00;5,00\n';
  assert.deepEqual(lerExtratoCsv(csv), [{ id_inter: null, data: '2026-12-10', descricao: 'Loja; Filial', valor_centavos: -105000 }]);
});
