import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problemasDoCadastro } from '../../src/cadastro.ts';

const c = (id: string, name: string, tax_document: string | null, address = 'Rua A, 1, Centro, Ipatinga-MG 35160-000', active = true) => ({ id, name, tax_document, address, active });

test('aponta documento ausente, inválido, repetido, nome repetido e cadastro sem CEP; inativo fica de fora', () => {
  const r = problemasDoCadastro([
    c('ok', 'Certo', '11.222.333/0001-81'),
    c('a', 'Sem', null, 'Rua sem cep'),
    c('b', 'Errado', '11.222.333/0001-00'),
    c('d', 'Gêmeo', '529.982.247-25'), c('e', 'GEMEO', '52998224725'),
    c('f', 'Antigo', null, '', false),
  ]);
  assert.deepEqual(Object.fromEntries(r), {
    a: ['Sem CNPJ/CPF', 'Sem CEP'],
    b: ['CNPJ/CPF inválido'],
    d: ['CNPJ/CPF repetido em outro cadastro', 'Nome repetido em outro cadastro'],
    e: ['CNPJ/CPF repetido em outro cadastro', 'Nome repetido em outro cadastro'],
  });
});
