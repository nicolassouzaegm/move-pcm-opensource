import test from 'node:test';
import assert from 'node:assert/strict';
import { intervalo, ordenar, type Colunas } from '../../src/financeiro/ordem.ts';

type Item = { id: string; nome: string; valor: number | null };
const itens: Item[] = [
  { id: 'a', nome: 'Óleo', valor: -900 }, { id: 'b', nome: 'aluguel', valor: null },
  { id: 'c', nome: '', valor: -10000 }, { id: 'd', nome: 'Pedágio', valor: 0 }, { id: 'e', nome: 'óleo', valor: 50 },
];
const colunas: Colunas<Item, 'nome' | 'valor'> = { nome: (i) => i.nome, valor: (i) => i.valor };
const ids = (coluna: 'nome' | 'valor', desc: boolean) => ordenar(itens, colunas, { coluna, desc }).map((i) => i.id).join('');

test('ordena valor como número, com zero, e deixa vazio no fim nos dois sentidos', () => {
  assert.equal(ids('valor', false), 'cadeb');
  assert.equal(ids('valor', true), 'edacb');
});
test('ordena texto em português, sem separar acento nem maiúscula, com vazio no fim', () => {
  assert.equal(ids('nome', false)[0], 'b');
  assert.equal(ids('nome', false).at(-1), 'c');
  assert.equal(ids('nome', true).at(-1), 'c');
  assert.deepEqual([...ids('nome', false).slice(1, 3)].sort(), ['a', 'e']);
});
test('sem escolha mantém a ordem recebida e nunca altera a lista original', () => {
  assert.equal(ordenar(itens, colunas, null), itens);
  assert.equal(itens.map((i) => i.id).join(''), 'abcde');
});
test('intervalo pega do primeiro ao último nos dois sentidos, e só o clicado se o primeiro saiu da tela', () => {
  const ids = ['a', 'b', 'c', 'd'];
  assert.deepEqual(intervalo(ids, 'b', 'd'), ['b', 'c', 'd']);
  assert.deepEqual(intervalo(ids, 'c', 'a'), ['a', 'b', 'c']);
  assert.deepEqual(intervalo(ids, 'sumiu', 'c'), ['c']);
  assert.deepEqual(intervalo(ids, null, 'c'), ['c']);
});
