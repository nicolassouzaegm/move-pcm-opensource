// Um técnico não altera, exclui nem reaproveita o atendimento de outro. Funções lidas da produção, dados fictícios.
import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u} from './banco-dados.mjs';

const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const cliente=id(1),tipo=id(2),equipamento=id(3),corretiva=id(4),visita=id(5);
const INICIO='2026-12-20T12:00:00Z',FIM='2026-12-20T13:00:00Z';
let db;
/** Executa como o usuário logado e mantém o resultado, como o servidor faria. */
async function como(uid,sql,p=[]){
 await db.exec(`begin;select set_config('teste.uid','${uid}',true);set local role authenticated`);
 try{const r=await db.query(sql,p);await db.exec('commit');return {linhas:r.rows}}
 catch(e){await db.exec('rollback');return {erro:e.message}}
}
const finalizar=(uid,trabalho)=>como(uid,'select public.pcm_finish_corrective($1::uuid,$2::uuid,$3::timestamptz,$4::timestamptz,$5::text,$6::text,$7::text,$8::text,$9::text,$10::text,$11::jsonb,$12::jsonb,$13::uuid)',
 [visita,equipamento,INICIO,FIM,'running','falha fictícia',trabalho,'','','','[]','[]',cliente]);
const atual=async()=>(await db.query('select technician_id,status,description,revision from public.visits where id=$1',[visita])).rows[0];

before(async()=>{
 db=await montarBanco();
 await db.exec('set session_replication_role=replica');
 for(const [n,papel] of [['gestor','admin'],['tecnico','technician'],['outro','technician']]){
  await db.query('insert into auth.users(id) values($1)',[u[n]]);
  await db.query('insert into public.profiles(id,name,role,active) values($1,$2,$3,true)',[u[n],'Pessoa '+n,papel]);
 }
 await db.query("insert into public.clients(id,name) values($1,'Cliente A')",[cliente]);
 await db.query("insert into public.equipment_types(id,name,mobile) values($1,'Elevador',false)",[tipo]);
 await db.query("insert into public.equipment(id,client_id,type_id,name,auvo_id) values($1,$2,$3,'Elevador A','EQ-1')",[equipamento,cliente,tipo]);
 await db.query("insert into public.service_types(id,name,kind) values($1,'Manutenção Corretiva','corrective')",[corretiva]);
 await db.exec('set session_replication_role=origin');
 const r=await finalizar(u.outro,'serviço original');
 assert.equal(r.erro,undefined);
});
after(()=>db.close());

test('outro técnico não edita nem exclui o atendimento',async()=>{
 const antes=await atual();
 assert.equal(antes.technician_id,u.outro);
 for(const [sql,p] of [['select public.pcm_edit_visit($1::uuid,$2::jsonb)',[visita,'{"description":"alterado"}']],['select public.pcm_delete_visit($1::uuid)',[visita]]]){
  const r=await como(u.tecnico,sql,p);
  assert.match(r.erro??'executou',/só pode alterar os seus próprios atendimentos/,sql);
 }
 assert.deepEqual(await atual(),antes);
});
test('reenviar o mesmo identificador não troca o dono nem o conteúdo',async()=>{
 const antes=await atual();
 assert.match((await finalizar(u.tecnico,'serviço de outra pessoa')).erro??'executou',/duplicate key/);
 assert.deepEqual(await atual(),antes);
});
test('o próprio técnico reenvia sem duplicar',async()=>{
 assert.equal((await finalizar(u.outro,'serviço original')).erro,undefined);
 assert.equal((await db.query('select count(*)::int n from public.visits')).rows[0].n,1);
});

// Montagem e outros serviços: o identificador de um atendimento alheio não serve para sobrescrevê-lo.
const servico=id(6),outros=id(7),montagem=id(8),outraVisita=id(9);
const finalizarOutros=(uid,v,trabalho)=>como(uid,'select public.pcm_finish_other($1::uuid,$2::uuid,$3::timestamptz,$4::timestamptz,$5::text,$6::text,$7::text,$8::text,$9::text,$10::text,$11::jsonb,$12::jsonb,$13::uuid,$14::uuid)',
 [v,equipamento,...quando[v],'running','',trabalho,'','','','[]','[]',cliente,servico]);
const finalizarMontagem=(uid,v,trabalho)=>como(uid,'select public.pcm_finish_installation($1::uuid,$2::uuid,$3::timestamptz,$4::timestamptz,$5::text,$6::text,$7::text,$8::text,$9::uuid)',
 [v,id(11),...quando[v],'installation',trabalho,'running','',cliente]);
const quando={[outraVisita]:['2026-12-21T12:00:00Z','2026-12-21T13:00:00Z'],[montagem]:['2026-12-22T12:00:00Z','2026-12-22T13:00:00Z']};
const linha=async v=>(await db.query('select technician_id,description,revision from public.visits where id=$1',[v])).rows[0];

for(const [nome,finaliza,v,preparar] of [
 ['outros serviços',finalizarOutros,outraVisita,async()=>db.query("insert into public.service_types(id,name,kind) values($1,'Vistoria fictícia','other')",[servico])],
 ['montagem',finalizarMontagem,montagem,async()=>db.query("insert into public.equipment_types(id,name,mobile) values($1,'Grua',true)",[outros]).then(()=>db.query("insert into public.service_types(id,name,kind) values($1,'Instalação','installation')",[id(10)])).then(()=>db.query("insert into public.equipment(id,client_id,type_id,name,auvo_id) values($1,$2,$3,'Grua B','EQ-2')",[id(11),cliente,outros]))],
])test(nome+': outro técnico não regrava o atendimento alheio',async()=>{
 await db.exec('set session_replication_role=replica');await preparar();await db.exec('set session_replication_role=origin');
 const primeiro=await finaliza(u.outro,v,'serviço original');
 assert.equal(primeiro.erro,undefined);
 const antes=await linha(v);assert.equal(antes.technician_id,u.outro);
 const r=await finaliza(u.tecnico,v,'serviço de outra pessoa');
 assert.ok(r.erro,'deveria recusar');
 assert.deepEqual(await linha(v),antes);
});

test('preventiva: outro técnico não regrava a preventiva alheia',async()=>{
 const eq=id(12),preventiva=id(13),v=id(14);
 await db.query("insert into public.service_types(id,name,kind) values($1,'Manutenção Preventiva mensal','preventive')",[id(15)]);
 await db.query("insert into public.equipment_types(id,name,mobile) values($1,'Escada rolante',false)",[preventiva]);
 await db.query("insert into public.equipment(id,client_id,type_id,name,auvo_id,installation_status) values($1,$2,$3,'Escada C','EQ-3','installed')",[eq,cliente,preventiva]);
 await db.query('select pcm_private.preventive_sync()');
 const itens=(await db.query("select distinct o.item_id from public.scheduled_occurrences o join public.maintenance_cycles c on c.id=o.cycle_id where c.equipment_id=$1 and o.status='open'",[eq])).rows;
 assert.ok(itens.length,'o ciclo fictício deve ter atividade em aberto');
 const fim=new Date(Date.now()-60_000).toISOString(),inicio=new Date(Date.now()-3_660_000).toISOString();
 const finaliza=(uid,feito,motivo)=>como(uid,'select public.pcm_finish_preventive($1::uuid,$2::uuid,$3::timestamptz,$4::timestamptz,$5::text,$6::text,$7::jsonb,$8::text,$9::text)',
  [v,eq,inicio,fim,'running','',JSON.stringify(itens.map(i=>({item_id:i.item_id,done:feito,reason:motivo}))),'','']);
 assert.equal((await finaliza(u.outro,false,'motivo fictício')).erro,undefined);
 const antes=await linha(v);assert.equal(antes.technician_id,u.outro);
 assert.ok((await finaliza(u.tecnico,true,null)).erro,'deveria recusar');
 assert.deepEqual(await linha(v),antes);
 assert.equal((await db.query("select count(*)::int n from public.visit_item_results where visit_id=$1 and result='done'",[v])).rows[0].n,0);
 assert.equal((await finaliza(u.outro,false,'motivo fictício')).erro,undefined,'o dono reenvia sem duplicar');
});

test('preventiva assinada e solicitada: outro técnico não usa o atendimento nem o aviso alheio',async()=>{
 const v=id(14),eq=id(12),antes=await linha(v),fim=new Date(Date.now()-60_000).toISOString(),inicio=new Date(Date.now()-3_660_000).toISOString();
 const assinada=await como(u.tecnico,'select public.pcm_finish_signed($1::uuid,$2::uuid,$3::timestamptz,$4::timestamptz,$5::text,$6::text,$7::jsonb,$8::text,$9::text,$10::jsonb,$11::text)',[v,eq,inicio,fim,'running','','[]','','','[]',null]);
 assert.ok(assinada.erro,'assinada deveria recusar');
 const aviso=id(16);
 await db.exec('set session_replication_role=replica');
 await db.query("insert into public.launch_requests(id,technician_id,client_id,client_name,service_date,message,status,created_by) values($1,$2,$3,'Cliente A',current_date,'fictício','pending',$4)",[aviso,u.outro,cliente,u.gestor]);
 await db.exec('set session_replication_role=origin');
 const pedido=await como(u.tecnico,'select public.pcm_finish_requested($1::uuid,$2::text,$3::jsonb,$4::boolean)',[aviso,'pcm_finish_signed',JSON.stringify({p_visit:v}),false]);
 assert.match(pedido.erro??'executou',/indisponível para este técnico/);
 assert.deepEqual(await linha(v),antes);
 assert.equal((await db.query('select status from public.launch_requests where id=$1',[aviso])).rows[0].status,'pending');
});
