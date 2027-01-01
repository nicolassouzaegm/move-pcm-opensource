import test from 'node:test';
import assert from 'node:assert/strict';
import { aConferir, FAIXAS, faixaDe, posicao } from '../../src/financeiro/posicao.ts';
import type { Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';

const hoje = '2027-01-05';
const b = (dias: number, situacao: string | null, valor = 1000, documento = 'a', x: Partial<Boleto> = {}) =>
  ({ estado: 'emitido', situacao, vencimento: somarDias(hoje, dias), valor_centavos: valor, recebido_centavos: null, pagador: { documento, nome: `Cliente ${documento}` }, ...x }) as Boleto;

test('cada prazo cai na sua faixa, inclusive nas bordas', () => {
  const esperado: [number, string, string][] = [
    [-1, 'ATRASADO', 'atraso_7'], [-7, 'ATRASADO', 'atraso_7'], [-8, 'ATRASADO', 'atraso_30'], [-30, 'PROTESTO', 'atraso_30'], [-31, 'ATRASADO', 'atraso_mais'],
    [-2, 'A_RECEBER', 'vence_7'], [0, 'A_RECEBER', 'vence_7'], [7, 'A_RECEBER', 'vence_7'], [8, 'A_RECEBER', 'vence_30'], [30, 'A_RECEBER', 'vence_30'], [31, 'A_RECEBER', 'vence_mais'],
    [-90, 'EXPIRADO', 'expirado'],
  ];
  for (const [dias, situacao, faixa] of esperado) assert.equal(faixaDe(b(dias, situacao), hoje), faixa, `${dias} ${situacao}`);
  for (const s of ['RECEBIDO', 'MARCADO_RECEBIDO', 'CANCELADO', 'EM_PROCESSAMENTO', 'FALHA_EMISSAO', null]) assert.equal(faixaDe(b(-3, s), hoje), null, String(s));
  // Sem emissão confirmada não há o que cobrar, mesmo com situação antiga guardada.
  for (const estado of ['preparado', 'emitindo', 'incerto', 'recusado'] as const) assert.equal(faixaDe(b(-3, null, 1000, 'a', { estado }), hoje), null, estado);
});

test('somas em centavos, clientes em atraso e previsto contra recebido', () => {
  const lista = [
    b(-3, 'ATRASADO', 1001, 'a'), b(-40, 'ATRASADO', 2002, 'a'), b(-10, 'ATRASADO', 9000, 'b'),
    b(3, 'A_RECEBER', 500, 'c'), b(-2, 'RECEBIDO', 700, 'c', { recebido_centavos: 714 }), b(-2, 'MARCADO_RECEBIDO', 300, 'c'),
    b(-60, 'EXPIRADO', 4000, 'b'), b(1, 'CANCELADO', 8000, 'b'),
  ];
  const p = posicao(lista, hoje);
  assert.deepEqual(p.faixas.atraso_7, { quantidade: 1, valor: 1001 });
  assert.deepEqual(p.faixas.atraso_mais, { quantidade: 1, valor: 2002 });
  assert.deepEqual(p.faixas.expirado, { quantidade: 1, valor: 4000 });
  assert.equal(FAIXAS.reduce((n, [id]) => n + p.faixas[id].quantidade, 0), 5);
  assert.deepEqual(p.devedores.map((d) => [d.documento, d.quantidade, d.valor, d.desde]), [['b', 1, 9000, somarDias(hoje, -10)], ['a', 2, 3003, somarDias(hoje, -40)]]);
  assert.deepEqual(p.meses.map((m) => m.mes), ['2027-01', '2026-12', '2026-11']);
  for (const m of p.meses.slice(1)) assert.equal(m.previsto, m.recebido + m.aberto + m.atrasado);
  assert.equal(p.meses.reduce((n, m) => n + m.previsto, 0), 1001 + 2002 + 9000 + 500 + 700 + 300);
  assert.equal(p.meses.reduce((n, m) => n + m.recebido, 0), 1014);
});

test('a conferir: só pagos com valor diferente ou marcados à mão', () => {
  const r = aConferir([
    b(-9, 'RECEBIDO', 1000, 'a', { id: 'igual', recebido_centavos: 1000 }), b(-8, 'RECEBIDO', 1000, 'a', { id: 'juros', recebido_centavos: 1025 }),
    b(-7, 'RECEBIDO', 1000, 'a', { id: 'menos', recebido_centavos: 900 }), b(-6, 'MARCADO_RECEBIDO', 1000, 'a', { id: 'mao' }),
    b(-5, 'RECEBIDO', 1000, 'a', { id: 'sem-valor' }), b(-4, 'ATRASADO', 1000, 'a', { id: 'aberto' }),
  ]);
  assert.deepEqual(r.map((c) => [c.boleto.id, c.diferenca, c.marcado]), [['mao', 0, true], ['menos', -100, false], ['juros', 25, false]]);
});
