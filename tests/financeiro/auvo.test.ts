import test from 'node:test';
import assert from 'node:assert/strict';
import { Auvo, entrar } from '../../supabase/functions/financeiro/auvo.ts';
import { buscarExtrato } from '../../supabase/functions/financeiro/inter.ts';

const envio = {
  envio: 'e1', descricao: 'PIX ENVIADO - Cp :01559914-Loja Exemplo', data: '2026-12-10', valor_centavos: 1015,
  observacao: 'nota', categoria_auvo: 'c', fornecedor_auvo: 'f', conta_auvo: 'b',
};
const com = (responder: () => Promise<Response>) => {
  const chamadas: { url: string; init?: RequestInit }[] = [];
  const buscar = (async (url: any, init: any) => { chamadas.push({ url: String(url), init }); return responder(); }) as typeof fetch;
  return { auvo: new Auvo('t', buscar), chamadas };
};
const criada = { publicId: 91, paidValue: 10.15, paidDate: '2026-12-10T00:00:00' };

test('lançamento confirmado envia as três datas e os dois valores iguais', async () => {
  const { auvo, chamadas } = com(async () => Response.json({ result: criada }, { status: 201 }));
  assert.deepEqual(await auvo.lancar(envio), { estado: 'confirmado', codigo: 91, erro: null });
  assert.deepEqual(JSON.parse(String(chamadas[0].init!.body)), {
    supplierId: 'f', bankAccountId: 'b', financialCategoryId: 'c', description: 'Loja Exemplo', observations: 'nota',
    value: 10.15, dueDate: '2026-12-10', competencyDate: '2026-12-10', paid: true, paidDate: '2026-12-10', paidValue: 10.15,
  });
});

test('dúvida vira incerto e nunca repete a chamada', async () => {
  const casos: [() => Promise<Response>, string][] = [
    [async () => { throw new Error('timeout'); }, 'incerto'],
    [async () => new Response('x', { status: 500 }), 'incerto'],
    [async () => new Response('x', { status: 504 }), 'incerto'],
    [async () => new Response('não é json', { status: 201 }), 'incerto'],
    [async () => Response.json({ result: { ...criada, paidValue: 9 } }, { status: 201 }), 'incerto'],
    [async () => Response.json({ result: { publicId: 91 } }, { status: 201 }), 'incerto'],
    [async () => Response.json([{ message: 'inválido' }], { status: 400 }), 'recusado'],
  ];
  for (const [responder, esperado] of casos) {
    const { auvo, chamadas } = com(responder);
    assert.equal((await auvo.lancar(envio)).estado, esperado);
    assert.equal(chamadas.length, 1);
  }
});

test('consulta incompleta falha em vez de devolver parte', async () => {
  const pagina = (entityList: unknown[], totalItems: number) => async () => Response.json({ result: { entityList, pagedSearchReturnData: { totalItems } } });
  await assert.rejects(com(pagina([], 5)).auvo.contasPagas('2026-01-01', '2026-02-01'), /incompleta/);
  await assert.rejects(com(async () => new Response('', { status: 403 })).auvo.contasPagas('2026-01-01', '2026-02-01'), /403/);
  const itens = [{ ...criada, description: 'x', financialCategoryId: 'c' }, { publicId: 92, paidDate: null, paidValue: null }];
  assert.deepEqual(await com(pagina(itens, 2)).auvo.contasPagas('2026-01-01', '2026-02-01'),
    [{ codigo: 91, descricao: 'x', pago_centavos: 1015, data_pagamento: '2026-12-10', categoria_auvo: 'c' }]);
});

test('login sem chave falha', async () => {
  await assert.rejects(entrar('k', 't', (async () => Response.json({})) as typeof fetch), /chave de acesso/);
});

test('Inter: pede só leitura de extrato e limita o período', async () => {
  const chamadas: { url: string; init?: any }[] = [];
  const conexao = { fetch: (async (url: any, init: any) => {
    chamadas.push({ url: String(url), init });
    return String(url).includes('token') ? Response.json({ access_token: 'z' }) : Response.json({ transacoes: [] });
  }) as typeof fetch };
  assert.deepEqual(await buscarExtrato(conexao, { clientId: 'i', clientSecret: 's' }, '2026-12-01', '2026-12-10'), []);
  assert.equal(chamadas[0].init.body.get('scope'), 'extrato.read');
  assert.equal(chamadas[1].init.method, undefined);
  await assert.rejects(buscarExtrato(conexao, { clientId: 'i', clientSecret: 's' }, '2026-01-01', '2026-12-10'), /90 dias/);
});
