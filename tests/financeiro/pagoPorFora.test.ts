import assert from 'node:assert/strict';
import { test } from 'node:test';
import { desdeQuando, mesmoPagador, pagosPorFora, somasExatas } from '../../src/financeiro/pagoPorFora.ts';
import { lembreteDeCobranca } from '../../src/financeiro/posicao.ts';
import type { Boleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';

const boleto = (n: number, x: Partial<Boleto> = {}) => ({
  id: `b${n}`, numero: `MOVE-00000${n}`, pagador: { nome: 'Condomínio Fictício Ltda', documento: '11222333000181' },
  valor_centavos: 100_000, vencimento: '2026-12-10', multa_percentual: 2, juros_mensal: 1,
  estado: 'emitido', situacao: 'ATRASADO', criado_em: '2026-12-01T12:00:00Z', ...x,
}) as Boleto;
const pix = (id: string, valor_centavos: number, nome = 'CONDOMINIO FICTICIO', data = '2026-12-15') =>
  ({ id, data, valor_centavos, descricao: `PIX RECEBIDO - Cp :13370835-${nome}` });

test('só aponta quando o extrato identifica o pagador, nunca só pelo valor', () => {
  assert.deepEqual(pagosPorFora([boleto(1)], [pix('a', 100_000, 'OUTRA EMPRESA')]), []);
  assert.equal(mesmoPagador(boleto(1), 'PIX RECEBIDO - Cp :13370835-CONDOMINIO FICTICIO II'), false);
  assert.equal(mesmoPagador(boleto(1), 'TED RECEBIDA 11.222.333/0001-81 SINDICO'), true);
  assert.equal(mesmoPagador(boleto(1, { pagador: { nome: 'Condomínio do Edifício Residencial das Palmeiras', documento: '1' } as Boleto['pagador'] }), 'PIX RECEBIDO - Cp :13370835-Condominio do Edificio Resid'), true);
});

test('separa valor que confere de valor diferente e ignora entrada anterior ao boleto e saídas', () => {
  const r = pagosPorFora([boleto(1)], [pix('parcial', 40_000), pix('com-multa', 102_500), pix('antes', 100_000, undefined, '2026-11-30'), pix('saida', -100_000)]);
  assert.deepEqual(r.map((a) => [a.credito.id, a.valorConfere, a.disputado]), [['com-multa', true, false], ['parcial', false, false]]);
});

test('lembrete traz título, valor e vencimento, sem afirmar que não foi pago', () => {
  const texto = lembreteDeCobranca(boleto(1, { linha_digitavel: '0779' }));
  for (const parte of ['MOVE-000001', '1.000,00', '10/12/2026', 'Linha digitável: 0779', 'Se o pagamento já foi feito']) assert.ok(texto.includes(parte), parte);
});

test('um crédito para dois boletos fica marcado; pagos e cancelados não entram', () => {
  const r = pagosPorFora([boleto(1), boleto(2, { situacao: 'A_RECEBER' }), boleto(3, { situacao: 'RECEBIDO' }), boleto(4, { situacao: 'CANCELADO' })], [pix('a', 100_000)]);
  assert.deepEqual(r.map((a) => [a.boleto.id, a.disputado]), [['b1', true], ['b2', true]]);
  assert.equal(desdeQuando([boleto(3, { situacao: 'RECEBIDO' })]), null);
});

test('um Pix que é a soma exata de boletos do mesmo pagador; empate é avisado e nada com um boleto só', () => {
  const tres = [boleto(1, { valor_centavos: 100_000 }), boleto(2, { valor_centavos: 50_000 }), boleto(3, { valor_centavos: 25_000 })];
  const [s] = somasExatas(tres, [pix('a', 125_000)]);
  assert.deepEqual([s.boletos.map((b) => b.id), s.outras], [['b1', 'b3'], false]);
  assert.deepEqual(somasExatas(tres, [pix('b', 100_000), pix('c', 99_999), pix('d', 125_000, 'OUTRA EMPRESA'), pix('e', 125_000, undefined, '2026-11-30')]), []);
  assert.equal(somasExatas([...tres, boleto(4, { valor_centavos: 25_000 })], [pix('a', 125_000)])[0].outras, true);
  const outroCnpj = boleto(5, { valor_centavos: 25_000, pagador: { nome: 'Condomínio Fictício Ltda', documento: '99888777000166' } as Boleto['pagador'] });
  assert.deepEqual(somasExatas([tres[0], outroCnpj], [pix('a', 125_000)]), []);
});
