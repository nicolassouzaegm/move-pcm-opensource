import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { Cobranca } from '../../supabase/functions/financeiro/cobranca.ts';
import { servicoBoletos } from '../../supabase/functions/financeiro/boletos.ts';
import { documentoValido, formatarDocumento, lerCobranca, montarCobranca, problemaNoBoleto, quebrarLinhas, pagadorDoCadastro, separarEndereco, type Boleto, type DadosBoleto } from '../../supabase/functions/financeiro/dominio/boleto.ts';
import { hojeEmBrasilia, somarDias } from '../../supabase/functions/financeiro/dominio/datas.ts';

const hoje = hojeEmBrasilia();
const dados: DadosBoleto = {
  pagador: { documento: '11222333000181', nome: 'Condomínio Exemplo', endereco: 'Rua das Flores', numero: '10', complemento: '', bairro: 'Centro', cidade: 'Ipatinga', uf: 'MG', cep: '35160000' },
  valor_centavos: 125010, vencimento: somarDias(hoje, 10), dias_apos_vencimento: 30, multa_percentual: 2, juros_mensal: 0, mensagem: 'Manutenção de dezembro',
};

test('CPF, CNPJ e o CNPJ com letras', () => {
  for (const d of ['11222333000181', '52998224725', '12ABC34501DE35']) assert.equal(documentoValido(d), true, d);
  for (const d of ['11222333000182', '52998224724', '12ABC34501DE36', '11111111111', '00000000000000', '123', '5299822472A']) assert.equal(documentoValido(d), false, d);
  assert.equal(formatarDocumento('11222333000181'), '11.222.333/0001-81');
  assert.equal(formatarDocumento('52998224725'), '529.982.247-25');
});

test('endereço do cadastro nos formatos em uso', () => {
  assert.deepEqual(separarEndereco('Rua Um, 999, Bairro Azul, Belo Horizonte, Minas Gerais (MG), 30123-456'),
    { complemento: '', endereco: 'Rua Um', numero: '999', bairro: 'Bairro Azul', cidade: 'Belo Horizonte', uf: 'MG', cep: '30123456' });
  assert.deepEqual(separarEndereco('R Dois, 10, Centro, Governador Valadares-MG'),
    { complemento: '', endereco: 'R Dois', numero: '10', bairro: 'Centro', cidade: 'Governador Valadares', uf: 'MG', cep: '' });
  assert.deepEqual(separarEndereco('Av Três, 5, Sala 2, Centro, Belo Horizonte - MG, 30123-456, Brasil'),
    { complemento: 'Sala 2', endereco: 'Av Três', numero: '5', bairro: 'Centro', cidade: 'Belo Horizonte', uf: 'MG', cep: '30123456' });
  assert.deepEqual(separarEndereco(''), { complemento: '', endereco: '', numero: '', bairro: '', cidade: '', uf: '', cep: '' });
});

test('confere os dados antes de emitir', () => {
  assert.equal(problemaNoBoleto(dados, hoje), null);
  const com = (x: Partial<DadosBoleto>) => problemaNoBoleto({ ...dados, ...x }, hoje) ?? '';
  assert.match(com({ vencimento: somarDias(hoje, -1) }), /já passou/);
  assert.match(com({ valor_centavos: 100 }), /mínimo/);
  assert.match(com({ dias_apos_vencimento: 61 }), /60 dias/);
  assert.match(com({ multa_percentual: NaN }), /multa/);
  assert.match(com({ pagador: { ...dados.pagador, cep: '1' } }), /CEP/);
  assert.match(com({ pagador: { ...dados.pagador, bairro: ' ' } }), /bairro/);
});

test('pedido ao Inter: valores exatos e nenhum campo nulo', () => {
  assert.deepEqual(montarCobranca({ ...dados, numero: 'MOVE-000001' }), {
    seuNumero: 'MOVE-000001', valorNominal: 1250.1, dataVencimento: dados.vencimento, numDiasAgenda: 30,
    pagador: { cpfCnpj: '11222333000181', tipoPessoa: 'JURIDICA', nome: 'Condomínio Exemplo', endereco: 'Rua das Flores', numero: '10', bairro: 'Centro', cidade: 'Ipatinga', uf: 'MG', cep: '35160000' },
    multa: { codigo: 'PERCENTUAL', taxa: 2 }, mensagem: { linha1: 'Manutenção de dezembro' },
  });
  const linhas = quebrarLinhas(`${'palavra '.repeat(30)}\nfim ${'x'.repeat(100)}`);
  assert.ok(linhas.every((l) => l.length <= 78));
  assert.equal(linhas.join('').replace(/\s/g, ''), `${'palavra'.repeat(30)}fim${'x'.repeat(100)}`);
});

test('situação: recebimento em centavos; resposta estranha não passa', () => {
  assert.deepEqual(lerCobranca({ cobranca: { situacao: 'RECEBIDO', dataSituacao: '2026-12-20', valorTotalRecebido: '1250.10' }, boleto: { linhaDigitavel: '077' }, pix: { pixCopiaECola: 'pix' } }),
    { situacao: 'RECEBIDO', situacao_em: '2026-12-20', recebido_centavos: 125010, linha_digitavel: '077', pix_copia_cola: 'pix' });
  assert.throws(() => lerCobranca({}), /situação/);
});

/** Um Inter de mentira: guarda os boletos e responde como o de verdade. */
function interFalso() {
  const estado = {
    chamadas: [] as string[], escopos: [] as string[], boletos: new Map<string, any>(), acesso: 200,
    emissao: 'ok' as 'ok' | 'cai' | 'criaECai' | number, cancelamento: 200,
  };
  const buscar = (async (alvo: any, init: any = {}) => {
    const url = new URL(String(alvo));
    if (url.pathname === '/oauth/v2/token') {
      estado.escopos.push(init.body.get('scope'));
      return Response.json({ access_token: 't' }, { status: estado.acesso });
    }
    const resto = url.pathname.replace('/cobranca/v3/cobrancas', '');
    estado.chamadas.push(`${init.method} ${resto}`);
    const [, codigo, acao] = resto.split('/');
    if (init.method === 'POST' && !codigo) {
      if (estado.emissao === 'cai') throw new Error('timeout');
      if (typeof estado.emissao === 'number') return Response.json({ title: 'Erro', detail: 'Bearer SUPERSECRETO', violacoes: [{ propriedade: 'pagador.cep', razao: 'SUPERSECRETO' }] }, { status: estado.emissao });
      const novo = `cod-${estado.boletos.size + 1}`;
      estado.boletos.set(novo, { ...JSON.parse(init.body), codigoSolicitacao: novo, situacao: 'A_RECEBER' });
      if (estado.emissao === 'criaECai') throw new Error('timeout');
      return Response.json({ codigoSolicitacao: novo });
    }
    if (!codigo) return Response.json({ totalPaginas: 1, cobrancas: [...estado.boletos.values()].filter((b) => b.seuNumero === url.searchParams.get('seuNumero')).map((cobranca) => ({ cobranca })) });
    const b = estado.boletos.get(codigo);
    if (acao === 'pdf') return Response.json({ pdf: 'JVBERi0x' });
    if (acao === 'cancelar') {
      if (estado.cancelamento !== 200) return Response.json({ detail: 'Não pode' }, { status: estado.cancelamento });
      b.situacao = 'CANCELADO';
      return new Response(null, { status: 202 });
    }
    return Response.json({ cobranca: b, boleto: { linhaDigitavel: '0779' }, pix: { pixCopiaECola: 'pix' } });
  }) as typeof fetch;
  return { estado, buscar };
}

const pessoa = '00000000-0000-4000-8000-000000000001';
const id = '00000000-0000-4000-8000-0000000000aa';

/** O banco de verdade, em memória, ligado ao Inter de mentira. */
async function preparar() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated, service_role;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid',true),'')::uuid $$;
    insert into auth.users values ('${pessoa}');
    create table public.profiles (id uuid primary key, role text, active boolean);
    insert into public.profiles values ('${pessoa}','admin',true);
  `);
  for (const arquivo of ['financeiro', 'financeiro-boletos']) await db.exec(await readFile(new URL(`../../docs/sql/${arquivo}.sql`, import.meta.url), 'utf8'));
  const como = (papel: string) => db.exec(`reset role; set role ${papel}; select set_config('request.uid','${papel === 'authenticated' ? pessoa : ''}',false)`);
  const ler = async (qual: string) => (await db.query<any>('select *, vencimento::text, multa_percentual::float, juros_mensal::float from fin_boletos where id=$1', [qual])).rows[0] as Boleto;
  const { estado, buscar } = interFalso();
  const servico = servicoBoletos({
    ler, esperar: async () => {},
    entrar: (uso) => Cobranca.entrar({ fetch: buscar }, { clientId: 'c', clientSecret: 's' }, uso),
    async rpc<T>(nome: string, p: Record<string, unknown> = {}) {
      await como('service_role');
      const nomes = Object.keys(p);
      const r = await db.query<any>(`select * from ${nome}(${nomes.map((n, i) => `${n}=>$${i + 1}`).join(',')})`, Object.values(p).map((v) => (v && typeof v === 'object' ? JSON.stringify(v) : v)));
      // O PostgREST devolve datas como texto e numeric como número.
      return r.rows.map((l) => (l.vencimento ? { ...l, vencimento: l.vencimento.toISOString().slice(0, 10), multa_percentual: Number(l.multa_percentual), juros_mensal: Number(l.juros_mensal) } : l)) as T;
    },
  });
  const criar = async (qual = id, x: Partial<DadosBoleto> = {}) => {
    await como('authenticated');
    await db.query('select fin_criar_boleto($1,$2)', [qual, JSON.stringify({ ...dados, ...x })]);
  };
  return { db, como, ler, estado, servico, criar };
}

test('emite uma vez só, baixa o PDF e acompanha o pagamento', async () => {
  const { servico, criar, ler, estado } = await preparar();
  await criar();
  await criar();
  assert.equal((await servico.emitir(id)).estado, 'emitido');
  let b = await ler(id);
  assert.deepEqual([b.numero, b.estado, b.situacao, b.codigo_inter, b.linha_digitavel], ['MOVE-000001', 'emitido', 'A_RECEBER', 'cod-1', '0779']);
  await assert.rejects(servico.emitir(id), /já foi enviado/);
  assert.equal(estado.chamadas.filter((c) => c === 'POST ').length, 1);
  assert.deepEqual(await servico.pdf(id), { pdf: 'JVBERi0x' });
  assert.equal(estado.escopos.at(-1), 'boleto-cobranca.read');
  Object.assign(estado.boletos.get('cod-1'), { situacao: 'RECEBIDO', valorTotalRecebido: '1250.10', dataSituacao: hoje });
  assert.deepEqual(await servico.atualizar(), { consultados: 1, falhas: 0 });
  b = await ler(id);
  assert.deepEqual([b.situacao, Number(b.recebido_centavos)], ['RECEBIDO', 125010]);
  assert.deepEqual(await servico.atualizar(), { consultados: 0, falhas: 0 });
});

test('sem permissão no Inter nada sai, e o boleto pode ser emitido depois', async () => {
  const { servico, criar, ler, estado } = await preparar();
  await criar();
  estado.acesso = 403;
  await assert.rejects(servico.testar(), /permissão de cobrança/);
  await assert.rejects(servico.emitir(id), /permissão de cobrança/);
  assert.equal((await ler(id)).estado, 'preparado');
  assert.deepEqual(estado.chamadas, []);
  estado.acesso = 200;
  assert.equal((await servico.emitir(id)).estado, 'emitido');
});

test('recusa mostra o campo; resposta duvidosa nunca é repetida', async () => {
  const { servico, criar, ler, estado, db } = await preparar();
  await criar();
  estado.emissao = 400;
  assert.match((await servico.emitir(id)).erro_inter!, /pagador\.cep: inválido/);
  assert.equal((await ler(id)).estado, 'recusado');

  // O Inter criou, mas a resposta se perdeu: a consulta acha o boleto pelo número.
  const outro = id.replace('aa', 'bb'), terceiro = id.replace('aa', 'cc');
  await criar(outro);
  estado.emissao = 'criaECai';
  assert.equal((await servico.emitir(outro)).estado, 'incerto');
  await servico.atualizar();
  assert.deepEqual([(await ler(outro)).estado, (await ler(outro)).situacao], ['emitido', 'A_RECEBER']);

  // Não criou: só desiste depois de meia hora, e sem emitir de novo.
  await criar(terceiro);
  estado.emissao = 'cai';
  await servico.emitir(terceiro);
  await servico.atualizar();
  assert.equal((await ler(terceiro)).estado, 'incerto');
  await db.exec(`reset role; update fin_boletos set iniciado_em=now()-interval '31 minutes' where id='${terceiro}'`);
  await servico.atualizar();
  assert.equal((await ler(terceiro)).estado, 'recusado');
  assert.equal(estado.chamadas.filter((c) => c === 'POST ').length, 3);
});

test('cancelar pede motivo e só vale para boleto em aberto', async () => {
  const { servico, criar, ler, estado, db, como } = await preparar();
  const pedir = async (motivo: string) => { await como('authenticated'); await db.query('select fin_pedir_cancelamento_boleto($1,$2)', [id, motivo]); };
  await criar();
  await assert.rejects(pedir('Valor errado'), /em aberto/);
  await servico.emitir(id);
  await assert.rejects(servico.cancelar(id), /motivo/);
  await pedir('Valor errado');
  estado.cancelamento = 400;
  await assert.rejects(servico.cancelar(id), /HTTP 400/);
  assert.deepEqual([(await ler(id)).situacao, (await ler(id)).cancelar_motivo], ['A_RECEBER', null]);
  estado.cancelamento = 200;
  await pedir('Valor errado');
  await servico.cancelar(id);
  assert.equal((await ler(id)).situacao, 'CANCELADO');
});

test('acesso: só gestor cria e lê; ninguém grava direto', async () => {
  const { db, como, criar } = await preparar();
  await criar();
  await assert.rejects(criar(id.replace('aa', 'dd'), { vencimento: somarDias(hoje, -1) }), /já passou/);
  for (const sql of [`update fin_boletos set valor_centavos=300`, 'delete from fin_boletos', `select fin_srv_reservar_boleto('${id}')`, `select nextval('fin_boletos_numero')`]) {
    await assert.rejects(db.query(sql), /permission denied/);
  }
  await db.exec('reset role; update profiles set active=false');
  await como('authenticated');
  assert.equal((await db.query('select * from fin_boletos')).rows.length, 0);
  await assert.rejects(criar(id.replace('aa', 'ee')), /Acesso restrito/);
  await como('anon');
  await assert.rejects(db.query('select * from fin_boletos'), /permission denied/);
});

test('cadastro separa CEP com ponto, complemento e UF sem reaproveitar o CEP como bairro', () => {
  const cadastro = { name: ' Modelo ', tax_document: '123.456.789-00', city: null, state: null, postal_code: null,
    address: 'Rua A, 12, Sala 3, Centro, Ipatinga, MG, 35.160-000' };
  assert.deepEqual(pagadorDoCadastro(cadastro), { nome: 'Modelo', documento: '12345678900', endereco: 'Rua A',
    numero: '12', complemento: 'Sala 3', bairro: 'Centro', cidade: 'Ipatinga', uf: 'MG', cep: '35160000' });
  assert.equal(pagadorDoCadastro({ ...cadastro, address: 'Rua B, 10, CEP: 35.160-000' }).bairro, '');
  assert.equal(pagadorDoCadastro({ ...cadastro, state: 'São Paulo' }).uf, 'SP');
});

test('401, 403 e 422 sem conteúdo bruto do Inter',async()=>{
 const {servico,criar,estado}=await preparar();
 for(const [i,status] of [401,403,422].entries()){
  const chave=id.replace('aa',['dd','ee','ff'][i]);
  await criar(chave);
  estado.emissao=status;
  const resultado=await servico.emitir(chave);
  assert.equal(resultado.estado,'recusado');
  assert.match(resultado.erro_inter!,new RegExp('HTTP '+status));
  assert.doesNotMatch(resultado.erro_inter!,/SUPERSECRETO|Bearer/);
 }
});
