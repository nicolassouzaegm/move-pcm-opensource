import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';
import {CASOS} from './_composicao-casos.mjs';

const sql=n=>readFile(new URL('../docs/sql/'+n+'.sql',import.meta.url),'utf8');
let db,cliente,equipamento,categoria,principal,sequencia=0;
before(async()=>{
 db=await montarBanco();
 await semear(db,['visits','fin_titulos','fin_baixas','contracts','maintenance_cycles','scheduled_occurrences','plan_day_items','billing_marks','audit_events','historical_attendances','historical_attendance_equipment','historical_attendance_executors','historical_attendance_activities']);
 for(const n of ['067-agenda-servicos','068-cobrancas','069-cobrancas-fiscais','074-agenda-editar-agendamento','075-composicao-valor'])await db.exec(await sql(n));
 cliente=(await db.query("insert into public.clients(name,tax_document) values('Cliente fictício','11222333000181') returning id")).rows[0].id;
 equipamento=(await db.query('select id from equipment limit 1')).rows[0].id;
 await db.exec('set session_replication_role=replica');
 await db.query('update equipment set client_id=$1 where id=$2',[cliente,equipamento]);
 await db.exec('set session_replication_role=origin');
 categoria=(await db.query("select id from pcm_value_categories where name='Peças'")).rows[0].id;
 principal=(await db.query("select id from pcm_value_categories where name='Serviço principal'")).rows[0].id;
});
after(()=>db.close());

const como=async(uid,q,p=[],papel='authenticated')=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role ${papel}`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const um=async(uid,q,p,papel)=>Object.values((await como(uid,q,p,papel))[0])[0];
async function visita(){
 const id=randomUUID(),h=String(sequencia++).padStart(4,'0');
 await db.exec('set session_replication_role=replica');
 await db.query("insert into visits(id,equipment_id,client_id,technician_id,service_type_id,status,service_status,final_state,started_at,ended_at) values($1,$2,$3,$4,(select id from service_types limit 1),'finalized','completed','running','2026-12-10T10:00Z','2026-12-10T11:00Z')",[id,equipamento,cliente,u.tecnico]);
 await db.exec('set session_replication_role=origin');
 return 'visit:'+id;
}
const item=(extra={})=>({category_id:categoria,description:'Peça fictícia',quantity:'1',unit:'Unidade',unit_cents:8500,cost_cents:5000,note:'',...extra});
const salvar=(ref,versao,itens,{tipo='reais',desconto=0,pedido=randomUUID(),uid=u.gestor,papel}={})=>
 um(uid,'select public.pcm_save_composition($1,$2,$3,$4)',[ref,versao,pedido,JSON.stringify({discount_kind:tipo,discount_value:desconto,items:itens})],papel);
const ler=ref=>um(u.gestor,'select public.pcm_composition($1)',[ref]);
const cobranca=async ref=>(await db.query('select cents,description,batch,title_id from pcm_charges where visit_id=$1',[ref.slice(6)])).rows[0];
const enviar=(ref,centavos,editando=false)=>como(u.gestor,"select public.pcm_price($1,$2,'Serviço fictício',$3)",[ref.slice(6),centavos,editando]);
const contar=async t=>Number((await db.query('select count(*) n from '+t)).rows[0].n);

test('as 18 categorias iniciais e categorias novas do gestor',async()=>{
 assert.equal(await contar('pcm_value_categories'),18);
 const id=await um(u.gestor,"select public.pcm_save_category(null,'Guincho',true)");
 await assert.rejects(como(u.gestor,"select public.pcm_save_category(null,' guincho ',true)"),/Já existe/);
 await como(u.gestor,"select public.pcm_save_category($1,'Guincho',false)",[id]);
 await assert.rejects(salvar(await visita(),0,[item({category_id:id})]),/inativa/);
});

test('cálculo exato: os mesmos casos da tela',async()=>{
 for(const c of CASOS){
  const r=await salvar(await visita(),0,c.itens.map(([quantity,unit_cents,cost_cents])=>item({quantity,unit_cents,cost_cents})),{tipo:c.tipo,desconto:c.desconto});
  assert.deepEqual([r.subtotal_cents,r.discount_cents,r.total_cents],[c.subtotal,c.desc,c.total],c.nome);
  assert.equal(r.version,1);assert.equal(r.items.length,c.itens.length);
 }
});

test('valida desconto, quantidade, unidade, descrição e não grava nada pela metade',async()=>{
 const ref=await visita();
 await assert.rejects(salvar(ref,0,[item()],{desconto:8501}),/maior que o subtotal/);
 await assert.rejects(salvar(ref,0,[item()],{tipo:'percent',desconto:10001}),/desconto/);
 await assert.rejects(salvar(ref,0,[item()],{desconto:-1}),/desconto/);
 await assert.rejects(salvar(ref,0,[item(),item({quantity:'0'})]),/Item 2: confira a quantidade/);
 await assert.rejects(salvar(ref,0,[item({quantity:'1.2345'})]),/quantidade/);
 await assert.rejects(salvar(ref,0,[item({unit_cents:10.5})]),/valores/);
 await assert.rejects(salvar(ref,0,[item({cost_cents:-1})]),/valores/);
 await assert.rejects(salvar(ref,0,[item({unit:'Saco'})]),/unit/);
 await assert.rejects(salvar(ref,0,[item({description:' '})]),/descrição/);
 await assert.rejects(salvar('visit:'+randomUUID(),0,[item()]),/não encontrado/);
 const r=await ler(ref);assert.deepEqual([r.version,r.items.length,r.locked],[0,0,null]);
});

test('salva parcialmente, edita, exclui itens e guarda o histórico',async()=>{
 const ref=await visita(),antes=await contar('audit_events');
 let r=await salvar(ref,0,[item({unit_cents:null,cost_cents:null,category_id:principal,description:'Serviço a precificar'})]);
 assert.equal(r.total_cents,0);assert.equal(r.items[0].total_cents,null);
 const id=r.items[0].id;
 r=await salvar(ref,1,[{...r.items[0],unit_cents:10000},item({quantity:'2'})]);
 assert.equal(r.version,2);assert.equal(r.total_cents,27000);assert.equal(r.items[0].id,id,'o item mantém o identificador');
 r=await salvar(ref,2,[r.items[1]]);
 assert.equal(r.items.length,1);assert.equal(r.total_cents,17000);
 const h=(await db.query("select action,actor_id,old_values,new_values from audit_events where entity_type='pcm_compositions' and reason=$1 order by created_at",[ref])).rows;
 assert.equal(await contar('audit_events'),antes+3);
 assert.deepEqual(h.map(x=>x.action),['insert','update','update']);
 assert.ok(h.every(x=>x.actor_id===u.gestor));
 assert.equal(h[1].old_values.total_cents,0);assert.equal(h[1].new_values.total_cents,27000);assert.equal(h[2].old_values.items.length,2);
});

test('renomear a categoria não muda o que já foi lançado',async()=>{
 const id=await um(u.gestor,"select public.pcm_save_category(null,'Nome antigo',true)"),ref=await visita();
 let r=await salvar(ref,0,[item({category_id:id})]);
 await como(u.gestor,"select public.pcm_save_category($1,'Nome novo',false)",[id]);
 r=await salvar(ref,1,r.items);
 assert.equal(r.items[0].category_name,'Nome antigo');
});

test('clique duplo grava uma vez; tela desatualizada é recusada',async()=>{
 const ref=await visita(),pedido=randomUUID(),antes=await contar('audit_events');
 const a=await salvar(ref,0,[item()],{pedido}),b=await salvar(ref,0,[item()],{pedido});
 assert.equal(a.version,1);assert.equal(b.version,1);assert.equal(b.items.length,1);
 assert.equal(await contar('audit_events'),antes+1);
 await assert.rejects(salvar(ref,0,[item(),item()]),/alterada por outra/);
 assert.equal((await ler(ref)).items.length,1);
});

test('só o gestor ativo lê e grava; custo não vaza para técnico, inativo ou visitante',async()=>{
 const ref=await visita();await salvar(ref,0,[item()]);
 for(const uid of [u.tecnico,u.inativo]){
  await assert.rejects(salvar(ref,1,[item()],{uid}),/Acesso restrito/);
  await assert.rejects(como(uid,'select public.pcm_composition($1)',[ref]),/Acesso restrito/);
  await assert.rejects(como(uid,"select public.pcm_composition_document($1,'total')",[[ref]]),/Acesso restrito/);
  await assert.rejects(como(uid,"select public.pcm_save_category(null,'X',true)"),/Acesso restrito/);
  for(const t of ['pcm_compositions','pcm_composition_items','pcm_value_categories'])assert.equal((await como(uid,`select count(*)::int n from public.${t}`))[0].n,0,t);
  assert.equal((await como(uid,"select count(*)::int n from public.audit_events where entity_type='pcm_compositions'"))[0].n,0);
 }
 await assert.rejects(como('','select public.pcm_composition($1)',[ref],'anon'),/permission denied/);
 await assert.rejects(salvar(ref,1,[item()],{uid:'',papel:'anon'}),/permission denied/);
 await assert.rejects(como('','select * from public.pcm_composition_items',[],'anon'),/permission denied/);
 await assert.rejects(como(u.gestor,'update public.pcm_compositions set total_cents=1'),/permission denied/);
 await assert.rejects(como(u.gestor,'delete from public.pcm_composition_items'),/permission denied/);
 assert.ok((await como(u.gestor,'select count(*)::int n from public.pcm_composition_items'))[0].n>0);
});

test('o documento do cliente não leva custo, categoria nem observação',async()=>{
 const ref=await visita(),antigo=await visita(),vazio=await visita();
 await salvar(ref,0,[item({note:'fornecedor interno',cost_cents:4321})],{desconto:500});
 await enviar(antigo,1234);
 const doc=m=>um(u.gestor,'select public.pcm_composition_document($1,$2)',[[ref,antigo,vazio],m]);
 const d=await doc('discriminado'),t=await doc('total');
 assert.deepEqual(d.map(x=>x.total_cents),[8000,1234,null]);assert.equal(d[0].discount_cents,500);assert.equal(d[0].items.length,1);assert.equal(d[1].items[0].total_cents,1234);
 assert.ok(t.every(x=>x.items.length===0));
 for(const texto of [JSON.stringify(d),JSON.stringify(t)])for(const x of ['cost','4321','fornecedor','category','note'])assert.ok(!texto.includes(x),x);
 await assert.rejects(doc('completo'),/opção/);
});

test('serviço antigo com um só valor continua igual; a cobrança aberta acompanha a composição',async()=>{
 const antigo=await visita();
 await enviar(antigo,5000);await enviar(antigo,6000,true);
 assert.equal(Number((await cobranca(antigo)).cents),6000);
 let r=await ler(antigo);
 assert.deepEqual([r.version,r.items.length,Number(r.charge.cents)],[0,0,6000]);
 const titulos=await contar('fin_titulos'),baixas=await contar('fin_baixas'),nfs=await contar('pcm_nfse'),boletos=await contar('fin_boletos');
 await assert.rejects(salvar(antigo,0,[item({unit_cents:null})]),/todos os itens/);
 await assert.rejects(salvar(antigo,0,[]),/não pode ficar zerado/);
 await salvar(antigo,0,[item(),item({unit_cents:1500,cost_cents:null})]);
 const c=await cobranca(antigo);
 assert.deepEqual([Number(c.cents),c.description],[10000,'Serviço fictício']);
 assert.equal(await contar('pcm_charges where visit_id=\''+antigo.slice(6)+"'"),1,'sem duplicar lançamento');
 assert.deepEqual([await contar('fin_titulos'),await contar('fin_baixas'),await contar('pcm_nfse'),await contar('fin_boletos')],[titulos,baixas,nfs,boletos],'editar não cria título, baixa, nota nem boleto');
});

test('pcm_price não diverge da composição',async()=>{
 const ref=await visita(),antes=await contar('pcm_charges');
 await salvar(ref,0,[item()]);
 assert.equal(await contar('pcm_charges'),antes,'salvar a composição não envia para cobrança');
 await assert.rejects(enviar(ref,9999),/vem da composição \(total R\$ 85,00\)/);
 await enviar(ref,8500);
 await assert.rejects(enviar(ref,9999,true),/vem da composição/);
 await enviar(ref,8500,true);
 await assert.rejects(enviar(ref,8500),/enviado/);
 const zerado=await visita();await salvar(zerado,0,[item({unit_cents:null})]);
 await assert.rejects(enviar(zerado,100),/item sem valor/);
 // Composição sem itens volta ao comportamento anterior.
 const vazia=await visita();await salvar(vazia,0,[]);await enviar(vazia,700);assert.equal(Number((await cobranca(vazia)).cents),700);
});

test('faturado, agrupado em medição ou já em A receber fica somente para leitura',async()=>{
 const marcado=await visita();await salvar(marcado,0,[item()]);
 await como(u.gestor,"select public.pcm_mark_billed($1,'2026-12-01',$2,'NF fictícia 9')",[cliente,['v-'+marcado.slice(6)]]);
 assert.match((await ler(marcado)).locked,/NF fictícia 9/);
 await assert.rejects(salvar(marcado,1,[item(),item()]),/somente para leitura/);

 const lote=await visita();await salvar(lote,0,[item()]);await enviar(lote,8500);
 const k=await um(u.gestor,"select public.pcm_group_charges($1,current_date+10,'NF')",[JSON.stringify([{visit_id:lote.slice(6),cents:8500,description:'Serviço fictício'}])]);
 assert.match((await ler(lote)).locked,/medição/);
 await assert.rejects(salvar(lote,1,[item({unit_cents:1})]),/somente para leitura/);
 await como(u.gestor,"select public.pcm_complete_charge($1,'1')",[k]);
 assert.match((await ler(lote)).locked,/A receber/);
 await assert.rejects(salvar(lote,1,[]),/somente para leitura/);
 assert.equal(Number((await cobranca(lote)).cents),8500);
});

test('atendimento importado e agendamento também têm composição',async()=>{
 const h=randomUUID();
 await db.exec('set session_replication_role=replica');
 await db.query("insert into historical_attendances(id,auvo_task_id,client_id,attendance_date,review_payload) values($1,'fic-1',$2,'2026-12-01','{}')",[h,cliente]);
 await db.query("insert into plan_day_items(id,day,note,updated_by,appointment_time,appointment_client) values('e-1','2026-12-30','08:00 · Cliente',$1,'08:00',$2)",[u.gestor,cliente]);
 await db.exec('set session_replication_role=origin');
 for(const ref of ['hist:'+h,'plan:e-1']){const r=await salvar(ref,0,[item()]);assert.equal(r.total_cents,8500);assert.equal(r.charge,null)}
 assert.equal((await db.query("select client_id from pcm_compositions where service_ref='plan:e-1'")).rows[0].client_id,cliente);
 await como(u.gestor,"select public.pcm_mark_billed($1,'2026-12-01',$2,'Boleto 3')",[cliente,['h-'+h]]);
 assert.match((await ler('hist:'+h)).locked,/Boleto 3/);
 await assert.rejects(salvar('plan:e-999',0,[item()]),/não encontrado/);
 await assert.rejects(salvar('outro:'+h,0,[item()]),/não encontrado/);
});

test('item sem preço: documento sem total e cobrança não aceita valor parcial',async()=>{
 const ref=await visita(),v=ref.slice(6);
 await salvar(ref,0,[item(),item({unit_cents:null})]);
 const [d]=await um(u.gestor,"select public.pcm_composition_document($1,'discriminado')",[[ref]]);
 assert.equal(d.total_cents,null);assert.equal(d.subtotal_cents,null);assert.equal(d.items.length,2);
 await assert.rejects(enviar(ref,8500),/sem valor/);
 const outro=await visita();await enviar(outro,100000);
 await assert.rejects(salvar(outro,0,[item(),item({unit_cents:null})]),/todos os itens/);
 assert.equal(await um(u.gestor,'select cents::int from public.pcm_charges where visit_id=$1',[outro.slice(6)]),100000);
});

test('o retorno remove o que a migração criou e devolve pcm_price',async()=>{
 await db.exec(await sql('075-composicao-valor-retorno'));
 assert.equal(await contar("pg_tables where tablename like 'pcm_composition%' or tablename='pcm_value_categories'"),0);
 assert.equal(await contar("pg_proc where proname like 'pcm_composition%' or proname='pcm_save_category'"),0);
 const ref=await visita();await enviar(ref,321);assert.equal(Number((await cobranca(ref)).cents),321);
});
