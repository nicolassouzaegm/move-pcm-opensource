import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baixavel, colunasDoCusto, conferirBaixa, csv, custoDoTitulo, filtrar, montarCentros, nomeDoCusto, posicaoPorPessoa, quitar, totais, type Titulo } from '../../src/financeiro/contas.ts';

const t = (id: number, x: Partial<Titulo> = {}): Titulo => ({
  id, tipo: 'pagar', versao: 1, pessoa: 'Peças Ávila', descricao: 'Cabo', categoria_id: null, valor_centavos: 1000, dinheiro_centavos: 0, saldo_centavos: 1000,
  cliente_id: null, fornecedor_id: 'f', codigo_barras: '', previsto: false, custo_cliente_id: null, custo_contrato_id: null, custo_equipamento_id: null, custo_visita_id: null, emissao: '2026-12-01', competencia: '2026-12-01', vencimento: '2026-12-10', forma: '', observacao: '', situacao: 'em_aberto', dias_atraso: 0, cancelado_motivo: null, ...x,
});
const todos = { busca: '', situacao: 'todos', de: '', ate: '' } as const;
const lista = [
  t(1, { situacao: 'pago_em_parte', dinheiro_centavos: 410, saldo_centavos: 600, dias_atraso: 5 }),
  t(2, { situacao: 'pago', dinheiro_centavos: 990, saldo_centavos: 0, vencimento: '2026-11-30' }),
  t(3, { situacao: 'cancelado', saldo_centavos: 0 }),
  t(4, { tipo: 'receber' }),
];

test('filtros: tipo, situação, período, busca sem acento e ordem por vencimento', () => {
  const ids = (f: object) => filtrar(lista, 'pagar', { ...todos, ...f }).map((x) => x.id);
  assert.deepEqual(ids({}), [2, 1, 3]);
  assert.deepEqual(ids({ situacao: 'abertos' }), [1]);
  assert.deepEqual(ids({ situacao: 'atrasados' }), [1]);
  assert.deepEqual(ids({ de: '2026-12-01', ate: '2026-12-10' }), [1, 3]);
  assert.deepEqual(ids({ busca: 'avila' }), [2, 1, 3]);
  assert.deepEqual(ids({ busca: 'nada' }), []);
});

test('totais em centavos, sem o cancelado, com o atraso do pago em parte', () => {
  assert.deepEqual(totais(filtrar(lista, 'pagar', todos)), { quantidade: 2, valor: 2000, baixado: 1400, saldo: 600, atrasado: 600 });
});

test('CSV não vira fórmula e usa vírgula decimal', () => {
  const s = csv([t(1, { pessoa: '=1+1', descricao: 'Peça "A"' })], new Map());
  assert.ok(s.includes('"\'=1+1";"Peça ""A""";'));
  assert.ok(s.includes('"10,00";"0,00";"10,00"'));
});

test('baixa segue a regra do banco', () => {
  const x = { valor: '', juros: '', multa: '', desconto: '', retencao: '' };
  assert.deepEqual(conferirBaixa({ ...x, valor: '1.050,00', juros: '30', multa: '20' }, 100000), { valor: 105000, juros: 3000, multa: 2000, desconto: 0, retencao: 0, resta: 0 });
  assert.equal((conferirBaixa({ ...x, valor: '8,00', desconto: '1', retencao: '0,50' }, 1000) as { resta: number }).resta, 50);
  for (const ruim of [{}, { valor: 'abc' }, { valor: '-1' }, { valor: '1', juros: '2' }, { valor: '10,01' }]) assert.ok('erro' in conferirBaixa({ ...x, ...ruim }, 1000));
});

test('baixa em grupo quita o saldo de quem tem saldo', () => {
  assert.deepEqual(quitar(lista.filter(baixavel)).map((i) => [i.titulo_id, i.valor]), [[1, 600], [4, 1000]]);
});

test('posição por pessoa: faixas de atraso, sem pago nem cancelado, mais atrasado primeiro', () => {
  const p = posicaoPorPessoa([
    t(1, { fornecedor_id: 'a', pessoa: 'A', saldo_centavos: 5000 }),
    t(2, { fornecedor_id: 'b', pessoa: 'B', saldo_centavos: 100, dias_atraso: 7 }),
    t(3, { fornecedor_id: 'b', pessoa: 'B', saldo_centavos: 200, dias_atraso: 8 }),
    t(4, { fornecedor_id: 'b', pessoa: 'B', saldo_centavos: 300, dias_atraso: 30 }),
    t(5, { fornecedor_id: 'b', pessoa: 'B', saldo_centavos: 400, dias_atraso: 31 }),
    t(6, { situacao: 'cancelado', saldo_centavos: 0 }),
    t(7, { situacao: 'pago', saldo_centavos: 0 }),
  ]);
  assert.deepEqual(p, [
    { id: 'b', pessoa: 'B', saldo: 1000, ate7: 100, ate30: 500, mais30: 400 },
    { id: 'a', pessoa: 'A', saldo: 5000, ate7: 0, ate30: 0, mais30: 0 },
  ]);
});

const centros = montarCentros(
  [{ id: 'c1', name: ' Condomínio ', active: true }, { id: 'c2', name: 'Antigo', active: false }],
  [{ id: 'e1', name: 'Elevador 1', client_id: 'c1', active: true }],
  [{ id: 'k1', client_id: 'c1', equipment_id: 'e1', starts_on: '2026-01-05', active: false }],
  [{ id: 'v1', client_id: 'c1', equipment_id: 'e1', started_at: '2026-12-02T01:30:00+00:00', created_at: '2026-12-01T00:00:00+00:00' }],
);

test('centro de custo: nomes para escolher, inativo marcado e data em Brasília', () => {
  assert.deepEqual(centros.cliente, [{ id: 'c2', nome: 'Antigo (inativo)' }, { id: 'c1', nome: 'Condomínio' }]);
  assert.deepEqual(centros.equipamento, [{ id: 'e1', nome: 'Condomínio · Elevador 1' }]);
  assert.deepEqual(centros.contrato, [{ id: 'k1', nome: 'Condomínio · Elevador 1 · desde 05/01/2026 (inativo)' }]);
  assert.deepEqual(centros.visita, [{ id: 'v1', nome: '01/12/2026 · Condomínio · Elevador 1' }]);
});

test('centro de custo: no máximo um, ida e volta, e nome na lista e no CSV', () => {
  const nenhum = { custo_cliente_id: null, custo_contrato_id: null, custo_equipamento_id: null, custo_visita_id: null };
  assert.deepEqual(colunasDoCusto('', ''), nenhum);
  assert.deepEqual(colunasDoCusto('contrato', 'k1'), { ...nenhum, custo_contrato_id: 'k1' });
  assert.deepEqual(custoDoTitulo(t(1, { custo_visita_id: 'v1' })), { tipo: 'visita', id: 'v1' });
  assert.deepEqual(custoDoTitulo(t(1)), { tipo: '', id: '' });
  assert.equal(nomeDoCusto(t(1, { custo_equipamento_id: 'e1' }), centros), 'Equipamento: Condomínio · Elevador 1');
  assert.equal(nomeDoCusto(t(1, { custo_cliente_id: 'sumiu' }), centros), 'Cliente: não encontrado');
  assert.equal(nomeDoCusto(t(1), centros), '');
  assert.ok(csv([t(1, { custo_cliente_id: 'c1' })], new Map(), centros).includes('"Cliente: Condomínio"'));
});
