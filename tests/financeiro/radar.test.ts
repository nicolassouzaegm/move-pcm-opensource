import test from 'node:test';
import assert from 'node:assert/strict';
import { contasPorMes, type ContaAPagar } from '../../src/financeiro/radar.ts';

const conta = (vencimento: string, valor_centavos: number | null, x: Partial<ContaAPagar> = {}) =>
  ({ id: 1, codigo: '', beneficiario: 'Fictício', valor_centavos, vencimento, observacao: '', pago_em: null, removido_em: null, ...x });

test('soma por mês de vencimento, sem contar a removida e sem tratar falta de valor como zero', () => {
  assert.deepEqual(contasPorMes([
    conta('2027-01-05', 1000, { pago_em: '2027-01-04' }), conta('2027-01-09', 200), conta('2027-01-20', 30),
    conta('2027-01-25', null), conta('2027-01-28', 9999, { removido_em: '2027-01-01T00:00:00Z' }), conta('2027-02-01', 7),
  ], '2027-01-10'), [
    { mes: '2027-02', anotado: 7, pago: 0, aberto: 7, vencido: 0, semValor: 0 },
    { mes: '2027-01', anotado: 1230, pago: 1000, aberto: 30, vencido: 200, semValor: 1 },
  ]);
});
