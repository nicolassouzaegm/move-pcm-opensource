import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import type { DadosPainel } from '../../src/financeiro/api.ts';
import { composicao, equilibrio, folego, montarLivro, somar, pequenos, porCategoria, porCliente, recorrentes, recortar, recorte, resultado, semCategoria } from '../../src/financeiro/painel.ts';
import { partesDoHistorico } from '../../supabase/functions/financeiro/dominio/periodoHistorico.ts';
import { diasEntre } from '../../supabase/functions/financeiro/dominio/datas.ts';
import { buscarSaldo } from '../../supabase/functions/financeiro/inter.ts';

const NOMES = ['Folha de Pagamento', 'Materiais e peças', 'Administrativo', 'Impostos e tributos', 'Retirada Sócios', 'Investimentos/Fundos'];
const categorias = NOMES.map((nome) => ({ id: nome, nome, orientacao: '', auvo_id: null, lancavel: true, ativa: true }));
const regra = (padrao: string, categoria_id: string) => ({ id: padrao, modo: 'contem' as const, padrao, valor_centavos: null, categoria_id });
const linha = (data: string, descricao: string, reais: number) => ({ data, descricao, valor_centavos: Math.round(reais * 100) });
const mov = (data: string, descricao: string, reais: number, categoria_id: string | null = null) => ({
  ...linha(data, descricao, reais), id: `${data}${descricao}${reais}`, id_inter: null, categoria_id, origem_categoria: categoria_id ? 'manual' as const : null, observacao: '', auvo_codigo: null,
});
const dados = (x: Partial<DadosPainel>): DadosPainel => ({
  movimentacoes: [], historico: [], exemplos: [], categorias, nomes: [],
  regras: [regra('joao tecnico', 'Folha de Pagamento'), regra('galpao', 'Administrativo'), regra('casa das pecas', 'Materiais e peças'), regra('simples nacional', 'Impostos e tributos'), regra('socio exemplo', 'Retirada Sócios'), regra('deb fundo', 'Investimentos/Fundos')],
  estado: { saldo_centavos: null, saldo_em: null, historico_inicio: null, erro: null }, ...x,
});
/** Um mês com recebido 10.000, variáveis e impostos 2.000, fixos 5.000 e sócios 1.000. */
const mes = (m: string) => [
  linha(`${m}-10`, 'PIX RECEBIDO - Cp :13370835-CONDOMINIO UM', 6000), linha(`${m}-20`, 'RECEBIMENTO TITULO - 112/909', 4000),
  linha(`${m}-05`, 'PIX ENVIADO - Cp :18236120-Joao Tecnico', -3000), linha(`${m}-06`, 'PAGAMENTO DE TITULO - GALPAO LTDA', -2000),
  linha(`${m}-07`, 'PIX ENVIADO - Cp :18236120-Casa das Pecas', -1500), linha(`${m}-21`, 'PAGAMENTO SIMPLES NACIONAL - SIMPLES NACIONAL', -500),
  linha(`${m}-22`, 'PIX ENVIADO INTERNO - 00019 30491231 SOCIO EXEMPLO', -1000), linha(`${m}-23`, 'DEB FUNDO - Inter', -700),
];
const TRES = ['2026-09', '2026-10', '2026-11'].flatMap(mes);

test('separa custo, retirada e investimento, e não conta como venda o que não é', () => {
  const livro = montarLivro(dados({ historico: [...mes('2026-11'),
    linha('2026-11-24', 'PIX RECEBIDO INTERNO - 00019 30491231 SOCIO EXEMPLO', 400), linha('2026-11-24', 'CREDITO RESGATE FUNDO - INTER', 1995),
    linha('2026-11-24', 'PIX DEVOLUCAO INTERNA RECEBIDA - Cp: 00416968-Loja', 268), linha('2026-11-25', 'PIX RECEBIDO - Cp :18236120-Joao Tecnico', 193)] }));
  assert.deepEqual(resultado(livro), { recebido: 10000_00, custos: 7000_00, variavel: 1500_00, imposto: 500_00, equipe: 3000_00, estrutura: 2000_00, socios: 600_00, sobra: 3000_00 });
});

test('a escolha do gestor vale mais que o palpite, nos dois lados', () => {
  const historico = [linha('2026-11-02', 'PIX RECEBIDO - Cp :1337083-CONDOMINIO UM', 100), linha('2026-11-02', 'PIX ENVIADO - Cp :1823612-Fulano de Tal', -50)];
  const antes = montarLivro(dados({ historico }));
  assert.equal(semCategoria(antes)[0].chave, 'fulano de tal');
  const depois = montarLivro(dados({ historico, nomes: [
    { lado: 'entrada', chave: 'condominio um', categoria_id: null, cliente: false }, { lado: 'saida', chave: 'fulano de tal', categoria_id: 'Retirada Sócios', cliente: null }] }));
  assert.deepEqual([resultado(depois).recebido, resultado(depois).custos, resultado(depois).socios], [0, 0, 50_00]);
});

test('a cópia antiga e a conciliação não se somam, e a categoria conciliada é aproveitada', () => {
  const l = montarLivro(dados({
    historico: [linha('2026-11-01', 'Loja X', -5), linha('2026-11-30', 'Loja X', -10), linha('2026-12-01', 'Loja X', -99)],
    movimentacoes: [mov('2026-11-30', 'Loja X', -10, 'Materiais e peças'), mov('2026-12-01', 'Loja X', -20, 'Administrativo')],
  }));
  assert.deepEqual(l.saidas.slice(1).map((s) => [s.data, s.valor, s.categoria, s.estimada]), [['2026-11-30', 10_00, 'Materiais e peças', false], ['2026-12-01', 20_00, 'Administrativo', false]]);
  assert.deepEqual(montarLivro(dados({ movimentacoes: [mov('2026-11-30', 'Loja', -10)] })).meses, [], 'novembro sozinho está incompleto');
});

test('mês que começou pela metade fica fora, e estorno de cartão não é venda', () => {
  const historico = [linha('2026-08-21', 'PAGAMENTO DE TITULO - GALPAO LTDA', -900), ...TRES, linha('2026-11-25', 'EST COMPRA CARTAO - No estabelecimento LOJA', 20)];
  const l = montarLivro(dados({ historico }));
  assert.deepEqual(l.meses, ['2026-09', '2026-10', '2026-11']);
  assert.equal(resultado(l).recebido, 30000_00);
  assert.deepEqual(montarLivro(dados({ historico: historico.slice(0, 1) })).meses, ['2026-08'], 'sem outro mês, mostra o que tem');
});

test('mês em andamento só se compara com os mesmos dias', () => {
  const l = montarLivro(dados({ historico: TRES, movimentacoes: [mov('2026-12-06', 'PAGAMENTO DE TITULO - GALPAO LTDA', -2600)] }));
  const r = recorte(l, '2026-12', '2026-12-08');
  assert.deepEqual([r.aberto, r.atual.fim, r.referencia.map((p) => p.fim)], [true, '2026-12-08', ['2026-09-08', '2026-10-08', '2026-11-08']]);
  const adm = porCategoria(l, r).find((c) => c.nome === 'Administrativo')!;
  assert.deepEqual([adm.antes, adm.diferenca], [2000_00, 600_00]);
  assert.equal(porCategoria(l, r).some((c) => c.nome === 'Impostos e tributos'), false, 'imposto do dia 21 ainda não venceu');
  assert.equal(recorte(l, '2026-02', '2026-12-31').atual.fim, '2026-02-28');
  assert.deepEqual(recorte(l, 'ultimos-3', '2026-12-08').atual, { inicio: '2026-09-01', fim: '2026-11-30' });
});

test('ponto de equilíbrio e fôlego', () => {
  const l = montarLivro(dados({ historico: TRES }));
  assert.deepEqual(equilibrio(l, '2026-12-08'), { minimo: 6250_00, comSocios: 7500_00, meses: 3 });
  assert.equal(equilibrio(montarLivro(dados({})), '2026-12-08'), null);
  // De 02/09 a 01/12 são 91 dias e R$ 21.000 de custos.
  assert.equal(folego(l, 2307_69, '2026-12-01'), 9);
  assert.equal(folego(l, -5, '2026-12-01'), 0);
  assert.equal(folego(l, null, '2026-12-01'), null);
});

test('clientes, gastos pequenos e contas que se repetem', () => {
  const l = montarLivro(dados({ historico: [...TRES, linha('2026-11-08', 'Padaria', -50), linha('2026-11-08', 'Mercado', -50.01)], movimentacoes: [mov('2026-12-06', 'PAGAMENTO DE TITULO - GALPAO LTDA', -2200)] }));
  assert.deepEqual(porCliente(recortar(l, { inicio: '2026-11-01', fim: '2026-11-30' })).map((c) => [c.parte, c.identificado]), [[0.6, true], [0.4, false]]);
  assert.deepEqual(pequenos(l), { quantos: 1, total: 50_00 });
  const r = recorrentes(l, '2026-12-08');
  assert.deepEqual(r.map((x) => x.nome).length, 4);
  const galpao = r.find((x) => x.nome.includes('GALPAO'))!;
  assert.deepEqual([galpao.media, galpao.ultimo, galpao.variacao, galpao.pagoEm], [2000_00, 2200_00, 0.1, '2026-12-06']);
  assert.equal(r.find((x) => x.nome.includes('Joao'))!.pagoEm, null);
});

test('histórico: meses inteiros, sem buracos, e continua de onde parou', () => {
  const partes = partesDoHistorico(null);
  assert.deepEqual([partes[0], partes.at(-1)], [{ inicio: '2026-10-01', fim: '2026-11-30' }, { inicio: '2025-12-01', fim: '2026-01-31' }]);
  assert.ok(partes.every((p) => diasEntre(p.inicio, p.fim) <= 90));
  assert.deepEqual(partesDoHistorico('2026-02-01'), [{ inicio: '2025-12-01', fim: '2026-01-31' }]);
  assert.deepEqual(partesDoHistorico('2025-12-01'), []);
});

test('saldo do Inter: só leitura', async () => {
  const pedidos: string[] = [];
  const falso = (async (url: string, o?: RequestInit) => {
    pedidos.push(`${o?.method ?? 'GET'} ${new URL(url).pathname}`);
    if (url.includes('token')) { assert.equal((o!.body as URLSearchParams).get('scope'), 'extrato.read'); return Response.json({ access_token: 't' }); }
    return Response.json({ disponivel: 1234.56, limite: 0 });
  }) as typeof fetch;
  assert.equal(await buscarSaldo({ fetch: falso }, { clientId: 'a', clientSecret: 'b' }), 123456);
  assert.deepEqual(pedidos, ['POST /oauth/v2/token', 'GET /banking/v2/saldo']);
});

test('banco: cópia repetida não duplica, não toca a conciliação e só gestor lê e ensina', async () => {
  const db = new PGlite(), pessoa = '00000000-0000-4000-8000-000000000001';
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated, service_role; create table auth.users (id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
    insert into auth.users values ('${pessoa}'); create table public.profiles (id uuid primary key, role text, active boolean); insert into public.profiles values ('${pessoa}','admin',true);`);
  for (const f of ['financeiro', 'financeiro-painel', 'financeiro-painel-justificativa']) await db.exec(await readFile(new URL(`../../docs/sql/${f}.sql`, import.meta.url), 'utf8'));
  const como = (papel: string) => db.exec(`reset role; set role ${papel}; select set_config('request.jwt.claims','${papel === 'authenticated' ? JSON.stringify({ sub: pessoa }) : ''}',false)`);
  const um = async (sql: string, p: unknown[] = []) => Object.values((await db.query<Record<string, any>>(sql, p)).rows[0] ?? {})[0];
  const itens = JSON.stringify([linha('2026-10-05', 'Loja', -10), linha('2026-10-05', 'Loja', -10), linha('2026-12-05', 'Fora do período', -10)]);

  await como('service_role');
  for (let i = 0; i < 2; i++) await um('select fin_srv_historico($1,$2,$3)', ['2026-10-01', '2026-11-30', itens]);
  await um('select fin_srv_painel(100,null)');
  await um(`select fin_srv_painel(null,'falhou')`);
  await como('authenticated');
  assert.equal(await um('select count(*)::int from fin_historico'), 2, 'duas compras iguais no mesmo dia são mantidas');
  assert.equal(await um('select count(*)::int from fin_movimentacoes'), 0);
  assert.equal(await um(`select saldo_centavos::int || erro || (historico_inicio='2026-10-01') from fin_painel`), '100falhoutrue');
  await um(`select fin_painel_ensinar('entrada','fulano',null,false)`);
  await um(`select fin_painel_ensinar('entrada','fulano',null,true)`);
  assert.equal(await um('select cliente from fin_painel_nomes'), true);
  await assert.rejects(um(`select fin_painel_ensinar('saida','fulano',null,true)`), /check/);
  const texto = () => um(`select justificativa from fin_painel_nomes where chave='fulano'`);
  await um(`select fin_painel_ensinar('entrada','fulano',null,false,'  Devolução de compra ')`);
  assert.equal(await texto(), 'Devolução de compra');
  await um(`select fin_painel_ensinar('entrada','fulano',null,false)`);
  assert.equal(await texto(), 'Devolução de compra', 'negar de novo não apaga o texto');
  await um(`select fin_painel_ensinar('entrada','fulano',null,true)`);
  assert.equal(await texto(), null, 'virou venda, não há o que justificar');
  for (const sql of ['delete from fin_historico', 'update fin_painel set saldo_centavos=1', `select fin_srv_painel(1,null)`]) await assert.rejects(db.query(sql), /permission denied/);
  await db.exec('reset role; update profiles set active=false');
  await como('authenticated');
  assert.equal(await um('select count(*)::int from fin_historico'), 0);
  await assert.rejects(um(`select fin_painel_ensinar('entrada','x',null,true)`), /Acesso restrito/);
});

test('os lançamentos de cada indicador somam o próprio indicador, em centavos e sem repetir', () => {
  const extra = [linha('2026-11-24', 'PIX RECEBIDO INTERNO - 00019 30491231 SOCIO EXEMPLO', 400.01), linha('2026-11-24', 'CREDITO RESGATE FUNDO - INTER', 1995),
    linha('2026-11-25', 'COMPRA CARTAO - Lanche', -49.99)];
  // A mesma linha na cópia antiga e na conciliação conta uma vez só.
  const l = montarLivro(dados({ historico: [...TRES, ...extra], movimentacoes: [mov('2026-11-10', 'PIX RECEBIDO - Cp :13370835-CONDOMINIO UM', 6000), mov('2026-12-03', 'PIX RECEBIDO - Cp :13370835-CONDOMINIO UM', 10.07)] }));
  for (const periodo of [{ inicio: '2026-11-01', fim: '2026-11-30' }, { inicio: '2026-09-01', fim: '2026-12-08' }]) {
    const recorteFeito = recortar(l, periodo), r = resultado(recorteFeito);
    const de = (id: Parameters<typeof composicao>[2]) => composicao(l, periodo, id, '2026-12-08').grupos;
    const total = (id: Parameters<typeof composicao>[2]) => somar(de(id), (g) => g.total);
    for (const g of (['recebido', 'custos', 'sobra', 'saldo', 'minimo', 'socios', 'equipe', 'imposto', 'cliente', 'pequenos'] as const).flatMap(de)) assert.equal(g.total, somar(g.itens, (i) => i.valor), g.nome);
    assert.deepEqual([total('recebido'), total('custos'), total('sobra'), total('socios'), total('pequenos')], [r.recebido, r.custos, r.sobra, r.socios, pequenos(recorteFeito).total]);
    assert.equal(de('recebido')[0].itens.length, recorteFeito.entradas.filter((e) => e.cliente).length);
    assert.deepEqual(de('equipe').map((g) => g.total), [r.equipe, r.recebido]);
    assert.deepEqual(de('imposto').map((g) => g.total), [r.imposto, r.recebido]);
    assert.deepEqual(de('cliente').map((g) => g.total), [porCliente(recorteFeito).find((c) => c.identificado)!.valor, r.recebido]);
  }
  const nov = composicao(l, { inicio: '2026-11-01', fim: '2026-11-30' }, 'recebido', '2026-12-08').grupos[0];
  assert.deepEqual([nov.itens.length, nov.total, nov.itens[0].origem], [2, 10000_00, 'historico']);
  const min = composicao(l, { inicio: '2026-12-01', fim: '2026-12-08' }, 'minimo', '2026-12-08');
  const [vendas, variam, fixos] = min.grupos.map((g) => g.total);
  assert.equal(Math.round(fixos / 3 / (1 - variam / vendas)), equilibrio(l, '2026-12-08')!.minimo);
  assert.deepEqual(min.periodo, { inicio: '2026-09-01', fim: '2026-11-30' });
  assert.deepEqual(composicao(montarLivro(dados({})), min.periodo, 'saldo', '2026-12-08').grupos, []);
  const todo = { inicio: '2026-09-01', fim: '2026-12-08' }, feito = recortar(l, todo);
  for (const c of porCategoria(l, { nome: '', atual: todo, aberto: false, referencia: [], meses: 1 })) assert.equal(composicao(l, todo, 'categoria', '2026-12-08', c.nome).grupos[0].total, c.valor, c.nome);
  for (const c of porCliente(feito)) assert.equal(composicao(l, todo, 'pagador', '2026-12-08', c.chave).grupos[0].total, c.valor, c.nome);
});

test('cada custo do resultado mensal abre lançamentos que somam o mesmo valor', () => {
  const livro = montarLivro(dados({ historico: TRES }));
  const periodo = { inicio: '2026-10-01', fim: '2026-10-31' };
  const contas = resultado(recortar(livro, periodo));
  for (const tipo of ['variavel', 'imposto', 'equipe', 'estrutura'] as const) {
    const [grupo] = composicao(livro, periodo, 'tipo', '2026-12-26', tipo).grupos;
    assert.equal(grupo.total, contas[tipo], tipo);
    assert.equal(somar(grupo.itens, (i) => i.valor), contas[tipo]);
  }
});
