import test from 'node:test';
import assert from 'node:assert/strict';
import { montarImportacao, type FontesAuvo } from '../../supabase/functions/financeiro/dominio/importacaoAuvo.ts';

const conta = (publicId: number, d = {}) => ({ publicId, customerId: 9, supplierId: 'f1', description: 'Serviço', totalValue: 100.5, dueDate: '2026-05-01T00:00:00', competencyDate: '2026-05-01T00:00:00', paidDate: '2026-05-02T00:00:00', paidValue: 100.5, status: { id: 2 }, paymentMethodId: 'm1', ...d });
const fontes = (d: Partial<FontesAuvo>): FontesAuvo => ({ pagar: [], receber: [], faturas: [], formas: [{ id: 'm1', description: 'Cartão de Crédito' }], categorias: [], contas: [], fornecedores: [{ id: 'f1', name: 'Despesa', cpfCnpj: '11222333000181' }], ...d });

test('janela de 60 dias, abertos antigos, futuros e já importados', () => {
  const r = montarImportacao(fontes({ receber: [
    conta(1), // antigo e pago: fora
    conta(2, { paidDate: null, paidValue: null, status: { id: 1 } }), // vencido antigo: entra
    conta(3, { paidDate: '2026-10-31T10:00:00' }), // pago no 60º dia: entra
    conta(4, { dueDate: '2027-03-01T00:00:00', paidDate: null, status: { id: 0 } }), // futuro
    conta(5, { paidDate: '2026-10-30T00:00:00' }), // um dia antes: fora
    conta(6),
  ] }), '2026-12-30', new Set(['receber:6']));
  assert.equal(r.corte, '2026-10-31');
  assert.equal(r.encontrados, 6);
  assert.deepEqual(r.itens.map((i) => i.chave), ['receber:2', 'receber:3', 'receber:4', 'receber:6']);
});
test('valores em centavos, parcela da fatura, forma e fornecedor', () => {
  const r = montarImportacao(fontes({
    pagar: [conta(7, { dueDate: '2026-12-01T00:00:00', creditorType: 'supplier' })],
    receber: [conta(8, { dueDate: '2026-12-10T00:00:00', paidDate: null, paidValue: null, status: { id: 0 } })],
    faturas: [{ publicId: 50, issueDate: '2026-12-02T00:00:00', services: [{ name: 'Preventiva' }], payment: { installmentsCount: 3, installments: [{ number: 2, receivableId: 8 }] } }],
  }), '2026-12-30');
  const [p, c] = r.itens;
  assert.deepEqual([p.valor_centavos, p.pago_centavos, p.fornecedor_nome, p.auvo_cliente, p.forma, p.quitado], [10050, 10050, 'Despesa', '', 'cartao', true]);
  assert.deepEqual([c.auvo_cliente, c.emissao, c.detalhe.fatura.parcela, c.detalhe.fatura.parcelas, c.data_pagamento], ['9', '2026-12-02', 2, 3, null]);
});
test('situação desconhecida ou dado inválido é apontado, não importado', () => {
  const r = montarImportacao(fontes({ receber: [conta(1, { dueDate: '2026-12-01', status: { id: 3 } }), conta(2, { dueDate: 'ontem' }), conta(3, { dueDate: '2026-12-01', totalValue: 0 })] }), '2026-12-30');
  assert.equal(r.itens.length, 0);
  assert.equal(r.ignorados.length, 3);
});
