import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {calcular,instanteLocal,modeloMove} from '../src/ponto/motor.ts';
import {avisosFerias,ciclosFerias,deSaude} from '../src/ponto/periodosFerias.ts';
import {comparar,diasDaOperacao,disponibilidade,estimarCusto,ordensDoPeriodo,porContrato} from '../src/ponto/operacao.ts';
import {lerOperacao} from '../src/ponto/consultaOperacao.ts';
import {somentePiloto} from '../src/ponto/rede.ts';

const seg='2027-02-01',ter='2027-02-02',fim='2027-02-28',agora='2027-03-02T17:00:00Z';
const iso=(hora,dia=seg)=>instanteLocal(dia,hora);
const segundos=h=>h*3600, ms=h=>Date.parse(iso(h));
const pessoa=id=>({id,nome:'Pessoa '+id,ativo:true,admissao:'2024-01-01',pre:null});
function dados(horas=['08:00','12:00','13:00','18:00']){
  return {agora,gestor:true,jornadas:[modeloMove()],pessoas:[pessoa('a'),pessoa('b')],feriados:[],trechos:[],
    ausencias:[],pedidos:[],marcas:horas.map((h,i)=>({nsr:i+1,perfil:'a',instante:iso(h)}))};
}
const equipe=(d=dados(),custo=2000)=>[{perfil:'a',custo,dias:calcular(d,'a',seg,seg)}];
const ordem=(ref='visit:v',a='09:00',b='11:00')=>({ref,dia:seg,cliente:'c',equipamentos:['e'],pessoas:['a'],inicio:ms(a),fim:ms(b)});
const contrato={id:'k',client_id:'c',equipment_id:'e',active:true,starts_on:'2027-01-01',ends_on:null};
const visita={id:'v',client_id:'c',technician_id:'a',equipment_id:'e',started_at:iso('09:00'),ended_at:iso('11:00')};
const historico={...visita,id:'h',attendance_date:seg,auvo_task_id:'42',historical_attendance_equipment:[{equipment_id:'e'}],
  historical_attendance_executors:[{profile_id:'a'},{profile_id:'b'},{profile_id:'b'}]};
const vinculo={visit_id:'v',auvo_task_id:'42'};

test('agenda respeita admissão, vigência, almoço, limite da jornada, folga e feriado',()=>{
  const d=dados();
  assert.equal(disponibilidade(d,'a','2023-01-03','09:00'),'Sem vínculo no Ponto');
  assert.equal(disponibilidade(d,'a',seg,'08:00:00'),'Dentro da jornada');
  assert.equal(disponibilidade(d,'a',seg,'12:00'),'Intervalo');
  assert.equal(disponibilidade(d,'a',seg,'13:00'),'Dentro da jornada');
  assert.equal(disponibilidade(d,'a',seg,'18:00'),'Fora da jornada');
  assert.equal(disponibilidade(d,'a',seg,null),'Sem hora marcada');
  assert.equal(disponibilidade(d,'a','2027-02-07',null),'Folga');
  d.feriados.push({data:seg,nome:'Feriado de teste'});
  assert.equal(disponibilidade(d,'a',seg,'09:00'),'Feriado');
});
test('turno noturno da véspera cobre a madrugada inclusive intervalo',()=>{
  const d=dados();
  d.jornadas[0].semana[1]={entrada:'22:00',saida:'06:00',intervalos:[['23:45','00:45']]};
  assert.equal(disponibilidade(d,'a',ter,'00:30'),'Intervalo');
  assert.equal(disponibilidade(d,'a',ter,'03:30'),'Dentro da jornada');
  assert.equal(disponibilidade(d,'a',ter,'06:00'),'Fora da jornada');
});
test('a agenda não exibe o motivo, o documento ou a natureza médica do afastamento',()=>{
  const d=dados([]),a={perfil:'a',inicio:seg,fim:ter,tipo:'Atestado médico',abonar:true,motivo:'segredo',arquivo:'privado.pdf'};
  d.ausencias.push(a);
  assert.equal(disponibilidade(d,'a',ter,'11:00'),'Afastamento');
  assert.equal(disponibilidade(d,'b',ter,'11:00'),'Dentro da jornada');
  assert.equal(comparar(equipe(d),[],[]).totais.capacidade,0);
  a.tipo='Férias';
  assert.equal(disponibilidade(d,'a',seg),'Férias');
  a.tipo='Falta injustificada';a.abonar=false;
  assert.equal(comparar(equipe(d),[],[]).totais.falta,segundos(9));
  for(const t of ['Atestado','Afastamento previdenciário','Licença médica','Saúde ocupacional'])assert.ok(deSaude(t));
  assert.ok(!deSaude('Folga compensatória'));
});
test('férias projetadas, alerta de concessão, admissão bissexta e data insuficiente',()=>{
  assert.deepEqual(ciclosFerias('',seg),[]);
  assert.deepEqual(ciclosFerias(ter,seg),[]);
  const [atual,anterior]=ciclosFerias('2025-03-15',seg);
  assert.equal(atual.inicio,'2026-03-15');
  assert.equal(anterior.fim,'2026-03-14');
  assert.equal(anterior.limite,'2027-03-14');
  assert.match(anterior.estado,/60 dias/);
  assert.equal(ciclosFerias('2024-02-29','2025-02-28')[0].fim,'2025-02-28');
  const d=dados();d.feriados=[{data:ter,nome:'Local'}];
  assert.match(avisosFerias(d,'a',seg,ter).join(' '),/feriado/);
});
test('vínculo com Auvo reúne executores sem somar uma segunda OS ou duplicar HH',()=>{
  const final=Date.parse(iso('00:00',ter));
  const os=ordensDoPeriodo([visita],[historico],[vinculo],new Set(['a','b']),seg,seg,final);
  assert.deepEqual(os.map(o=>o.ref),['visit:v']);
  assert.deepEqual(os[0].pessoas,['a','b']);
  const e=equipe();
  const {linhas,totais}=comparar([...e,{...e[0],perfil:'b'}],os,[]);
  assert.equal(linhas[0].hh,segundos(4));
  assert.equal(totais.execucao,segundos(4));
  assert.equal(linhas[0].custo,8000);
  const semVinculo=ordensDoPeriodo([visita],[historico],[],new Set(['a']),seg,seg,final);
  assert.equal(semVinculo.length,2);
  assert.equal(comparar(e,semVinculo,[]).totais.execucao,segundos(2));
});
test('OS sem horário fica pendente. Uma OS fora do ponto não altera as marcações',()=>{
  const imports=[{...historico,started_at:null,ended_at:null}];
  const os=ordensDoPeriodo([],imports,[],new Set(['a']),seg,seg,ms('18:00'));
  const e=equipe(),antes=structuredClone(e);
  const {linhas,totais}=comparar(e,[...os,ordem('visit:externa','19:00','20:00')],[]);
  assert.equal(linhas[0].hh,null);
  assert.equal(linhas[1].execucao,0);
  assert.equal(totais.semOs,segundos(9));
  assert.deepEqual(e,antes);
});
test('interseção de jornada, almoço, OS simultâneas e viagem não duplica segundo ou centavo',()=>{
  const os=[ordem('visit:1','09:00','14:00'),ordem('visit:2','10:00','11:00')];
  const viagem={perfil:'a',inicio:iso('07:30'),fim:iso('09:30'),viagem:'V1',os:'visit:1'};
  const {linhas,totais:t}=comparar(equipe(),os,[viagem]);
  assert.equal(t.execucao,segundos(4));
  assert.equal(t.deslocamento,segundos(1));
  assert.equal(t.sobreposto,segundos(1.5));
  assert.equal(t.trabalhado,t.execucao+t.deslocamento+t.semOs);
  assert.equal(t.custo,18000);
  assert.deepEqual(linhas.map(l=>l.custo),[9000,1000]);
  assert.deepEqual(linhas.map(l=>l.execucao),[segundos(3.5),segundos(0.5)]);
});
test('custo agrega o adicional sem cobrar a hora-base de novo e distingue custo ausente',()=>{
  const [d]=equipe(dados(['08:00','12:00','13:00','19:00']))[0].dias;
  assert.deepEqual(estimarCusto(d,2000),{total:21000,extras:3000});
  assert.equal(estimarCusto(d),null);
  const n={...d,normal:0,extra:3600,noturno:3150,reduzida:3600,trabalhado:3150,faixas:[{segundos:3600,percentual:100,noturnos:3600}]};
  assert.deepEqual(estimarCusto(n,2000),{total:4800,extras:4800});
  const l=comparar(equipe(dados(),null),[ordem()],[]);
  assert.ok(l.totais.incompleto&&l.linhas[0].incompleto);
});
test('custo segue a tolerância da apuração, com preservação do tempo produtivo real',()=>{
  const d=dados(['08:05','12:00','13:00','17:55']);
  const {totais:t}=comparar(equipe(d),[],[]);
  assert.equal(t.trabalhado,segundos(9)-600);
  assert.equal(t.custo,18000);
});
test('integrações usam a jornada publicada até a reabertura e preservam o histórico',()=>{
  const d=dados([]),original=equipe()[0].dias;
  d.fechamentos=[{inicio:seg,fim:seg,perfil:'a',dias:original}];
  assert.equal(diasDaOperacao(d,'a',seg,ter)[0].trabalhado,segundos(9));
  assert.equal(diasDaOperacao(d,'b',seg,seg)[0].trabalhado,0);
  d.fechamentos[0].reaberto=agora;
  assert.equal(diasDaOperacao(d,'a',seg,seg)[0].trabalhado,0);
  assert.equal(original[0].trabalhado,segundos(9));
});
test('margem só com contrato inequívoco e mês completo, sem descontar novamente o título a pagar',()=>{
  const {linhas}=comparar(equipe(),[ordem()],[]);
  const titulos=[{custo_contrato_id:'k',tipo:'receber',valor_centavos:10000},{custo_visita_id:'v',tipo:'pagar',valor_centavos:4000}];
  const [g]=porContrato(linhas,[contrato],titulos,seg,fim);
  assert.equal(g.pagar,4000);
  assert.equal(g.margem,6000);
  assert.equal(porContrato(linhas,[contrato],titulos,seg,ter)[0].margem,null);
  assert.equal(porContrato(linhas,[contrato,{...contrato,id:'outro'}],titulos,seg,fim)[0].margem,null);
  assert.equal(porContrato(linhas,[{...contrato,ends_on:'2027-01-31'}],titulos,seg,fim)[0].margem,null);
});

// Cliente real do Supabase com transporte substituído. Toda chamada é atendida em memória.
function simulador(acesso=true,falha=''){
  const chamadas=[];
  const fetch=somentePiloto(async(input,init)=>{
    const req=new Request(input,init),url=new URL(req.url),tabela=url.pathname.split('/').at(-1);
    chamadas.push({metodo:req.method,tabela,filtros:url.searchParams});
    if(tabela===falha)return Response.json({message:'Falha simulada'},{status:403});
    const r={fin_tenho_acesso:acesso,plan_day_items:[{id:'p',day:seg,technician_id:'a',appointment_time:'09:00:00'}],
      visits:[visita],historical_attendances:[historico],integration_outbox:[vinculo],contracts:[contrato],
      fin_titulos:url.searchParams.has('custo_contrato_id')?[{tipo:'receber',valor_centavos:10000,custo_contrato_id:'k'}]:[]};
    return Response.json(r[tabela]??[]);
  });
  const db=createClient('https://teste.invalid','chave-exclusivamente-ficticia',{global:{fetch},auth:{persistSession:false,autoRefreshToken:false}});
  return {db,chamadas};
}
test('SDK consulta somente leituras autorizadas por período, vínculo e centro de custo',async()=>{
  const {db,chamadas}=simulador();
  const f=await lerOperacao(db,equipe(),seg,fim);
  assert.equal(f.ordens.length,1);assert.equal(f.financeiro.titulos.length,1);
  assert.equal(f.planos.length,1);
  assert.ok(chamadas.every(c=>c.metodo==='GET'||c.tabela==='fin_tenho_acesso'));
  const filtros=t=>chamadas.find(c=>c.tabela===t).filtros;
  assert.equal(filtros('visits').get('technician_id'),'in.(a)');
  assert.equal(filtros('visits').get('status'),'eq.finalized');
  assert.equal(filtros('fin_titulos').get('previsto'),'eq.false');
  assert.equal(filtros('fin_titulos').get('cancelado_em'),'is.null');
  assert.equal(filtros('contracts').get('client_id'),'in.(c)');
  assert.ok(chamadas.every(c=>!/[\*]|cpf|arquivo|motivo|payload|justificativa/.test(c.filtros.get('select')??'')));
});
test('agenda e MOVE AI minimizam leituras, gestor sem financeiro não consulta títulos',async()=>{
  for(const [area,acesso] of [['agenda',true],['ia',true],['financeiro',false]]){
    const {db,chamadas}=simulador(acesso);
    const f=await lerOperacao(db,equipe(),seg,fim,area);
    assert.ok(!chamadas.some(c=>['contracts','fin_titulos'].includes(c.tabela)));
    if(area==='agenda')assert.deepEqual(chamadas.map(c=>c.tabela),['plan_day_items']);
    if(!acesso)assert.equal(f.financeiro,null);
  }
});
test('falhas de leitura não geram falsos saldos ou falsa disponibilidade',async()=>{
  assert.equal((await lerOperacao(simulador(true,'fin_titulos').db,equipe(),seg,fim)).financeiro,'erro');
  await assert.rejects(lerOperacao(simulador(true,'plan_day_items').db,equipe(),seg,fim,'agenda'));
});
test('o transporte da prévia bloqueia tentativas de escrita no PCM e no Financeiro',async()=>{
  const {db,chamadas}=simulador();
  assert.equal((await db.rpc('pcm_appointment',{})).status,403);
  assert.equal((await db.from('fin_titulos').insert({})).status,403);
  assert.equal((await db.from('visits').delete().eq('id','v')).status,403);
  assert.equal(chamadas.length,0);
});
