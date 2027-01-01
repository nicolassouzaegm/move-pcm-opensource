import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const pessoa = '00000000-0000-4000-8000-000000000001';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Postgres de verdade, em memória, com o mínimo do Supabase que a migração usa. */
async function preparar() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated, service_role;
    create table auth.users (id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
    insert into auth.users values ('${pessoa}');
    create table public.profiles (id uuid primary key, role text, active boolean);
    insert into public.profiles values ('${pessoa}','admin',true);
  `);
  await db.exec(await readFile(new URL('../../docs/sql/financeiro.sql', import.meta.url), 'utf8'));
  const como = async (papel: string) => {
    await db.exec(`reset role; set role ${papel}; select set_config('request.jwt.claims','${papel === 'authenticated' ? JSON.stringify({ sub: pessoa }) : ''}',false)`);
  };
  const um = async (sql: string, p: unknown[] = []) => Object.values((await db.query<Record<string, any>>(sql, p)).rows[0] ?? {})[0];
  const importar = (itens: unknown[]) => um('select fin_srv_importar($1)', [JSON.stringify(itens)]);
  const sincronizarAuvo = async (contas: unknown[] = []) => {
    await db.query('select fin_srv_contas_auvo($1,$2,$3)', ['2026-12-01', '2026-12-31', JSON.stringify(contas)]);
    await db.query(`select fin_srv_sincronizacao('auvo',true,$1,null,'2026-12-01','2026-12-31')`, [contas.length]);
  };
  return { db, como, um, importar, sincronizarAuvo };
}

/** Uma despesa classificada, com o lançamento liberado. */
async function pronta() {
  const b = await preparar();
  await b.como('service_role');
  const cats = await b.db.query<{ nome: string }>('select nome from fin_categorias');
  await b.db.query('select fin_srv_cadastros_auvo($1,$2,$3)', [JSON.stringify(cats.rows.map((c, i) => ({ id: uuid(100 + i), nome: c.nome.toUpperCase() }))), uuid(200), uuid(201)]);
  await b.importar([{ id_inter: 'a', data: '2026-12-10', descricao: 'Loja', valor_centavos: -1000 }]);
  await b.sincronizarAuvo();
  await b.como('authenticated');
  const mov = await b.um('select id from fin_movimentacoes');
  await b.um(`select fin_classificar(array[$1]::uuid[], (select id from fin_categorias where nome='Alimentação'))`, [mov]);
  await b.um('select fin_liberar_envio(true)');
  return { ...b, mov, enviar: (total = 1000) => b.um('select fin_criar_envios(array[$1]::uuid[],$2)', [mov, total]) };
}

test('acesso: só gestor ativo; ninguém grava direto', async () => {
  const { db, como, um, importar } = await preparar();
  await como('service_role');
  await importar([{ id_inter: 'a', data: '2026-12-10', descricao: 'Loja', valor_centavos: -1000 }]);
  await como('authenticated');
  assert.equal(await um('select count(*)::int from fin_movimentacoes'), 1);
  for (const sql of ['update fin_movimentacoes set auvo_codigo=1', 'delete from fin_eventos', `select fin_srv_reservar_envio()`, `select fin_srv_importar('[]')`, `select fin_privado.importar('[]')`]) {
    await assert.rejects(db.query(sql), /permission denied/);
  }
  for (const mudanca of ['active=false', "active=true, role='technician'"]) {
    await db.exec(`reset role; update profiles set ${mudanca}`);
    await como('authenticated');
    assert.equal(await um('select count(*)::int from fin_movimentacoes'), 0);
    await assert.rejects(um('select fin_liberar_envio(true)'), /Acesso restrito/);
  }
  await como('anon');
  await assert.rejects(um('select count(*) from fin_movimentacoes'), /permission denied/);
  await assert.rejects(um('select fin_tenho_acesso()'), /permission denied/);
});

test('importação repetida não duplica, e compras iguais são mantidas', async () => {
  const { como, um, importar } = await preparar();
  await como('service_role');
  const igual = { data: '2026-12-10', descricao: 'Café', valor_centavos: -500 };
  assert.equal(await importar([igual, igual]), 2);
  assert.equal(await importar([igual, igual]), 0);
  assert.equal(await importar([{ ...igual, id_inter: 'x' }, { ...igual, id_inter: 'y' }]), 0);
  assert.equal(await um('select count(id_inter)::int from fin_movimentacoes'), 2);
  assert.equal(await importar([{ ...igual, id_inter: 'z' }]), 1);
  assert.equal(await importar([igual, igual, igual]), 0);
});

test('lançamento começa bloqueado e exige consulta recente ao Auvo', async () => {
  const { db, um, enviar, como } = await pronta();
  await um('select fin_liberar_envio(false)');
  await assert.rejects(enviar(), /não foi liberado/);
  await um('select fin_liberar_envio(true)');
  await db.exec(`reset role; update fin_sincronizacoes set ultimo_ok=now()-interval '2 hours' where fonte='auvo'`);
  await como('authenticated');
  await assert.rejects(enviar(), /Atualize o Auvo/);
});

test('consulta de outro período não libera o lançamento', async () => {
  const { db, enviar, como } = await pronta();
  await como('service_role');
  await db.query(`select fin_srv_sincronizacao('auvo',true,0,null,'2026-10-01','2026-10-31')`);
  await como('authenticated');
  await assert.rejects(enviar(), /não incluiu a data/);
});

test('o automático só preenche o vazio e respeita quem tirou a categoria', async () => {
  const { um, mov } = await pronta();
  const estado = () => um(`select concat_ws('/', c.nome, m.origem_categoria, m.observacao) from fin_movimentacoes m left join fin_categorias c on c.id=m.categoria_id`);
  const classificar = (nome: string | null, obs: string | null, origem: string) =>
    um(`select fin_classificar(array[$1]::uuid[], (select id from fin_categorias where nome=$2), $3, $4)`, [mov, nome, obs, origem]);
  assert.equal(await classificar('Outros', null, 'historico'), 0);
  assert.equal(await estado(), 'Alimentação/manual/');
  await classificar(null, null, 'manual');
  assert.equal(await classificar('Outros', null, 'historico'), 0);
  assert.equal(await estado(), 'manual/');
});

test('observação não transforma categoria automática em manual', async () => {
  const { como, importar, um } = await preparar();
  await como('service_role');
  await importar([{ id_inter: 'a', data: '2026-12-10', descricao: 'Loja', valor_centavos: -1000 }]);
  await como('authenticated');
  const mudar = (obs: string | null, origem: string) => um(
    `select fin_classificar(array(select id from fin_movimentacoes), (select id from fin_categorias where nome='Outros'), $1, $2)`, [obs, origem]);
  assert.equal(await mudar(null, 'historico'), 1);
  await mudar('nota', 'manual');
  assert.equal(await um('select origem_categoria from fin_movimentacoes'), 'historico');
});

test('uma despesa não entra duas vezes na fila', async () => {
  const { db, enviar, como, um, mov } = await pronta();
  await assert.rejects(enviar(999), /seleção mudou/);
  await enviar();
  await assert.rejects(enviar(), /já foi enviada/);
  await assert.rejects(um('select fin_classificar(array[$1]::uuid[],null)', [mov]), /já enviada/);
  await db.exec('reset role');
  await assert.rejects(db.query(`insert into fin_envios (lote,movimentacao_id,criado_por) values (gen_random_uuid(),$1,$2)`, [mov, pessoa]), /fin_envios_sem_duplicidade/);
  await assert.rejects(db.query('delete from fin_envios'), /não pode ser alterado/);
  await assert.rejects(db.query('update fin_eventos set acao=null'), /não pode ser alterado/);
  await como('service_role');
  const { rows } = await db.query<any>('select * from fin_srv_reservar_envio()');
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].valor_centavos), 1000);
  assert.equal((await db.query('select * from fin_srv_reservar_envio()')).rows.length, 0);
  await db.query(`select fin_srv_concluir_envio($1,'confirmado',77,null)`, [rows[0].envio]);
  assert.equal(Number(await um('select auvo_codigo from fin_movimentacoes')), 77);
});

test('conta igual já no Auvo impede o lançamento', async () => {
  const { como, sincronizarAuvo, enviar, um, mov } = await pronta();
  await como('service_role');
  await sincronizarAuvo([{ codigo: 5, descricao: 'Loja', pago_centavos: 1000, data_pagamento: '2026-12-10' }]);
  await como('authenticated');
  await assert.rejects(enviar(), /mesma data e valor no Auvo/);
  await assert.rejects(um('select fin_vincular($1,6)', [mov]), /mesma data e valor/);
  await um('select fin_vincular($1,5)', [mov]);
  await assert.rejects(enviar(), /já está no Auvo/);
});

test('queda no meio do envio vira incerto e não é reenviada', async () => {
  const { db, como, enviar, um, sincronizarAuvo } = await pronta();
  await enviar();
  await como('service_role');
  await db.query('select * from fin_srv_reservar_envio()');
  await db.exec(`reset role; update fin_envios set iniciado_em=now()-interval '5 minutes'`);
  await como('service_role');
  assert.equal((await db.query('select * from fin_srv_reservar_envio()')).rows.length, 0);
  assert.equal(await um('select estado from fin_envios'), 'incerto');
  await como('authenticated');
  await assert.rejects(enviar(), /já foi enviada/);
  await assert.rejects(um(`select fin_resolver_incerto((select id from fin_envios),null,'olhei no Auvo')`), /Atualize o Auvo/);
  // A consulta seguinte encontra a conta nova e confirma sozinha.
  await como('service_role');
  await sincronizarAuvo([{ codigo: 88, descricao: 'Loja', pago_centavos: 1000, data_pagamento: '2026-12-10' }]);
  assert.equal(await um('select estado from fin_envios'), 'confirmado');
  assert.equal(Number(await um('select auvo_codigo from fin_movimentacoes')), 88);
});

test('incerto só é liberado depois de nova consulta sem conta igual', async () => {
  const { db, como, enviar, um, sincronizarAuvo } = await pronta();
  await enviar();
  await como('service_role');
  const { rows } = await db.query<any>('select * from fin_srv_reservar_envio()');
  await db.query(`select fin_srv_concluir_envio($1,'incerto',null,'sem resposta')`, [rows[0].envio]);
  await sincronizarAuvo();
  await como('authenticated');
  await assert.rejects(um(`select fin_resolver_incerto($1,null,'')`, [rows[0].envio]), /Escreva/);
  await um(`select fin_resolver_incerto($1,null,'não aparece na lista')`, [rows[0].envio]);
  await enviar();
});

test('nenhum UPDATE ou DELETE sem WHERE: a API do Supabase recusa', async () => {
  const sql = await readFile(new URL('../../docs/sql/financeiro.sql', import.meta.url), 'utf8');
  const comandos = sql.replace(/--.*$/gm, '').split(';').flatMap((c) => c.match(/(?:\bupdate|\bdelete from) public\.[\s\S]*/g) ?? []);
  assert.ok(comandos.length > 10);
  // O último WHERE precisa estar fora de parênteses, ou seja, ser do próprio comando.
  for (let c of comandos) {
    for (let antes = ''; antes !== c;) { antes = c; c = c.replace(/\([^()]*\)/g, ''); }
    assert.match(c, /\bwhere\b/, c);
  }
});
