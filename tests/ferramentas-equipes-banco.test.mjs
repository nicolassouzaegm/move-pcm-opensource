import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear} from './banco-dados.mjs';

let db;
before(async()=>{
 db=await montarBanco();await semear(db,['tools','tool_movements']);
 await db.exec(await readFile(new URL('../docs/sql/079-ferramentas-equipes.sql',import.meta.url),'utf8'));
 await db.exec(await readFile(new URL("../docs/sql/083-ferramentas-solicitacoes.sql",import.meta.url),"utf8"));
});
after(()=>db.close());
const como=async(uid,q,p=[])=>{
 await db.exec(`reset role;select set_config('teste.uid','${uid}',false);set role authenticated`);
 try{return (await db.query(q,p)).rows}finally{await db.exec('reset role')}
};
const um=(...a)=>como(...a).then(r=>Object.values(r[0]??{})[0]);
const criar=()=>um(u.gestor,"select public.pcm_tool_register(null,'Fabricante','Modelo','S1')");
const ferramentas=uid=>um(uid,'select count(*)::int from public.tools');

test('cadastro por fabricante, modelo e série gera o código sozinho',async()=>{
 const a=await criar(),b=await criar();
 const r=await como(u.gestor,'select code,name from public.tools where id in ($1,$2) order by code',[a,b]);
 assert.deepEqual(r.map(x=>x.name),['Fabricante Modelo','Fabricante Modelo']);assert.notEqual(r[0].code,r[1].code);
 await assert.rejects(um(u.tecnico,"select public.pcm_tool_register(null,'a','b','')"),/Acesso restrito/);
});
test('equipe: os dois veem, cada um marca o seu e avisam perda ou troca',async()=>{
 await db.exec('delete from public.tool_reports');
 const equipe=await um(u.gestor,"select public.pcm_save_tool_team(null,'Equipe 1',array[$1,$2]::uuid[])",[u.tecnico,u.outro]);
 const f=await criar();
 const antes=[await ferramentas(u.tecnico),await ferramentas(u.outro)];
 const m=await um(u.gestor,"select public.pcm_move_tool($1,'entrega',null,null,'boa','',$2,null)",[f,equipe]);
 assert.deepEqual([await ferramentas(u.tecnico),await ferramentas(u.outro)],antes.map(n=>n+1));
 const fechada=()=>um(u.gestor,'select accepted_at is not null from public.tool_movements where id=$1',[m]);
 await um(u.tecnico,'select public.pcm_accept_tool($1)',[m]);
 assert.equal(await fechada(),false,'falta o outro');
 await assert.rejects(um(u.tecnico,'select public.pcm_accept_tool($1)',[m]),/pendente/);
 await um(u.outro,'select public.pcm_accept_tool($1)',[m]);
 assert.equal(await fechada(),true);
 await um(u.tecnico,"select public.pcm_report_tool($1,'troca','Gasta')",[f]);
 await assert.rejects(um(u.outro,"select public.pcm_report_tool($1,'troca','')",[f]),/já foi avisada/);
 await um(u.outro,"select public.pcm_report_tool($1,'perda','')",[f]);
 assert.equal(await um(u.gestor,'select count(*)::int from public.tool_reports where resolved_at is null'),2);
 await assert.rejects(um(u.gestor,"select public.pcm_save_tool_team($1,'Equipe 1',array[$2]::uuid[],false)",[equipe,u.tecnico]),/devolução/);
 await um(u.gestor,"select public.pcm_move_tool($1,'devolucao',null,null,'boa','',null,$2)",[f,equipe]);
 assert.equal(await um(u.gestor,'select count(*)::int from public.tool_reports where resolved_at is null'),0);
 assert.deepEqual([await ferramentas(u.tecnico),await ferramentas(u.outro)],antes);
 await assert.rejects(um(u.tecnico,"select public.pcm_report_tool($1,'perda','')",[f]),/não está com você/);
});
test('a chamada antiga continua valendo para pessoa',async()=>{
 const f=await criar();
 const m=await um(u.gestor,"select public.pcm_move_tool($1,'entrega',null,$2,'boa','')",[f,u.tecnico]);
 await um(u.tecnico,'select public.pcm_accept_tool($1)',[m]);
 await assert.rejects(um(u.gestor,"select public.pcm_tool_register($1,'a','b','',false)",[f]),/devolução/);
});

test('pedido privado, entrega única, carimbo e devolução com defeito',async()=>{
 const f=await criar();
 await um(u.tecnico,"select pcm_request_tool('Furadeira','Obra')");
 const id=await um(u.tecnico,'select id from tool_requests');
 assert.equal(await um(u.outro,'select count(*)::int from tool_requests'),0);
 const decidir="select pcm_decide_tool($1,$2,'')";
 await assert.rejects(um(u.outro,decidir,[id,f]),/restrito/);
 await um(u.gestor,decidir,[id,f]);
 await assert.rejects(um(u.gestor,decidir,[id,f]),/atendida/);
 const m=await um(u.tecnico,'select movement_id from tool_requests where id=$1',[id]);
 await um(u.tecnico,'select pcm_accept_tool($1)',[m]);
 assert.equal(await um(u.tecnico,'select receiver_name=p.name and received_at is not null from tool_receipts r join profiles p on p.id=r.profile_id where movement_id=$1',[m]),true);
 for(const tipo of ['defeito','devolucao'])await um(u.tecnico,"select pcm_report_tool($1,$2,'Motor')",[f,tipo]);
 await um(u.gestor,"select pcm_move_tool($1,'devolucao',$2,null,'danificada','')",[f,u.tecnico]);
 assert.equal(await um(u.gestor,'select count(*)::int from tool_reports where tool_id=$1 and resolved_at is null',[f]),0);
});
