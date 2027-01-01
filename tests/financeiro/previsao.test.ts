import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preverCaixa } from '../../src/financeiro/previsao.ts';
import type { ContaAPagar } from '../../src/financeiro/radar.ts';
import type { Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';

const conta = (vencimento: string, valor_centavos: number | null, x: Partial<ContaAPagar> = {}): ContaAPagar =>
  ({ id: 1, codigo: '', beneficiario: 'x', valor_centavos, vencimento, observacao: '', pago_em: null, removido_em: null, ...x });
const boleto = (vencimento: string, valor_centavos: number, situacao = 'A_RECEBER') => ({ vencimento, valor_centavos, estado: 'emitido', situacao }) as Boleto;

test('soma por faixa, sem contar duas vezes, e leva o vencido em aberto para a primeira', () => {
  const r = preverCaixa(
    [conta('2026-11-01', 100), conta('2026-12-17', 200), conta('2026-12-18', 300), conta('2027-01-09', 400), conta('2027-01-10', 999),
      conta('2026-12-12', 50, { pago_em: '2026-12-10' }), conta('2026-12-12', 7, { pago_em: '2026-12-09' }), conta('2026-12-12', 8, { removido_em: 'x' }), conta('2026-12-12', null)],
    [boleto('2026-12-10', 1000), boleto('2026-12-24', 20), boleto('2026-12-09', 5000, 'ATRASADO'), boleto('2027-02-01', 9)],
    500, '2026-12-09T15:00:00Z', '2026-12-10');
  assert.deepEqual(r.faixas.map((f) => [f.entra, f.sai, f.saldo]), [[1000, 350, 1150], [20, 300, 870], [0, 400, 470]]);
  assert.equal(r.semValor, 1);
  assert.equal(r.atrasados, 5000);
});
test('sem saldo não inventa saldo', () => {
  assert.equal(preverCaixa([], [], null, null, '2026-12-10').faixas[0].saldo, null);
});
