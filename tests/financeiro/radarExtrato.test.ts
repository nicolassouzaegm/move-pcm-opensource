import assert from 'node:assert/strict';
import { test } from 'node:test';
import { desdeQuandoProcurar, pistasDePagamento } from '../../src/financeiro/radarExtrato.ts';
import type { ContaAPagar } from '../../src/financeiro/radar.ts';

const conta = (id: number, x: Partial<ContaAPagar> = {}): ContaAPagar => ({
  id, codigo: '', beneficiario: 'Fornecedor Fictício Ltda', valor_centavos: 50_000, vencimento: '2026-12-10', observacao: '', pago_em: null, removido_em: null, ...x,
});
const saida = (id: string, data = '2026-12-09', nome = 'FORNECEDOR FICTICIO', valor = -50_000) => ({ id, data, valor_centavos: valor, descricao: `PIX ENVIADO - ${nome}` });

test('exige valor, nome e data; nunca só o valor', () => {
  assert.equal(pistasDePagamento([conta(1)], [saida('a')]).get(1)?.saida.id, 'a');
  for (const s of [saida('a', '2026-12-09', 'OUTRA EMPRESA'), saida('a', '2026-12-09', 'FORNECEDOR FICTICIOS'), saida('a', '2026-10-01'), saida('a', '2027-02-01'), saida('a', '2026-12-09', 'FORNECEDOR FICTICIO', -49_999), saida('a', '2026-12-09', 'FORNECEDOR FICTICIO', 50_000)])
    assert.equal(pistasDePagamento([conta(1)], [s]).size, 0, s.descricao + s.data);
  assert.equal(pistasDePagamento([conta(1, { beneficiario: 'ABC' })], [saida('a', '2026-12-09', 'ABC')]).size, 0, 'nome curto demais');
  assert.equal(pistasDePagamento([conta(1, { valor_centavos: null })], [saida('a')]).size, 0);
});
test('mais de uma possibilidade vira dúvida', () => {
  assert.equal(pistasDePagamento([conta(1)], [saida('a'), saida('b', '2026-12-01')]).get(1)?.duvida, true);
  const duas = pistasDePagamento([conta(1), conta(2, { vencimento: '2026-12-20' })], [saida('a')]);
  assert.deepEqual([duas.get(1)?.duvida, duas.get(2)?.duvida], [true, true]);
});
test('saída que já explica uma conta paga não volta, e conta removida não entra', () => {
  assert.equal(pistasDePagamento([conta(1, { pago_em: '2026-12-09' }), conta(2)], [saida('a')]).size, 0);
  assert.equal(pistasDePagamento([conta(1, { removido_em: '2026-12-01' })], [saida('a')]).size, 0);
});
test('procura a partir do vencimento em aberto mais antigo', () => {
  assert.equal(desdeQuandoProcurar([conta(1), conta(2, { vencimento: '2026-11-30' }), conta(3, { vencimento: '2026-01-01', pago_em: '2026-01-01' })]), '2026-10-31');
  assert.equal(desdeQuandoProcurar([]), null);
});
