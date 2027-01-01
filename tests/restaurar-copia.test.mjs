import test from 'node:test';
import assert from 'node:assert/strict';
import {montarCopia} from '../src/domain/copia.mjs';
import {restaurar} from '../scripts/restaurar-copia.mjs';

// Dados de mentira, no formato em que o servidor responde.
const u=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const dados={
 clients:[{id:u(1),auvo_id:null,name:'Cliente fictício',active:true,synced_at:null,created_at:'2026-12-20T10:00:00.123456+00:00'}],
 equipment_client_history:[],
 signature_requests:[{id:u(9),visit_id:u(8),signed_at:null}],
};
const gerar=(tabelas,linhas=dados)=>montarCopia({pagina:async(t,o,c,de)=>({linhas:linhas[t].slice(de),total:linhas[t].length}),listar:async()=>[],baixar:async()=>new Uint8Array()},{versao:'t',geradoEm:'2026-12-26T12:00:00Z'},tabelas.map(t=>[t,'id']),[]).then(r=>r.zip);

test('cópia volta para um banco vazio com os mesmos valores',async()=>{
 const r=await restaurar(await gerar(['clients','equipment_client_history']));
 assert.deepEqual([r.tabelas,r.linhas,r.problemas],[2,1,[]]);
 assert.ok(r.vinculos>50);
});
test('colunas que o aplicativo não lê viram aviso e vínculo quebrado vira problema',async()=>{
 const r=await restaurar(await gerar(['signature_requests']));
 assert.match(r.avisos[0],/token_hash/);
 assert.match(r.problemas.join(),/vínculo quebrado.*signature_requests/);
});
test('linha inválida e coluna desconhecida são apontadas',async()=>{
 const r=await restaurar(await gerar(['clients'],{clients:[dados.clients[0],dados.clients[0]]}));
 assert.match(r.problemas[0],/^clients:/);
 const s=await restaurar(await gerar(['clients'],{clients:[{...dados.clients[0],novidade:1}]}));
 assert.match(s.problemas[0],/fora da estrutura conhecida: novidade/);
});

test('cópia de EPI mantém a assinatura e os vínculos da entrega',async()=>{
 const when='2026-12-28T12:00:00Z';
 const p=(n,role)=>({id:u(n),name:'Fictício '+n,role,active:true,auvo_id:null,created_at:when,job_title:null,must_change_password:false});
 const receipt={id:1,profile_id:u(1),item:'Luva',status:'received',requested_at:when,ca:'12345',delivered_by:u(2),delivered_at:when,received_at:when,signature_png:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jC6kAAAAASUVORK5CYII=',safety_record_id:1};
 const record={id:1,profile_id:u(1),kind:'epi',title:'Luva',issued_on:'2026-12-28',expires_on:null,reference:'12345',note:'Recebimento assinado',created_by:u(2),created_at:when,acknowledged_at:when,voided_at:null,void_reason:null};
 const r=await restaurar(await gerar(['profiles','safety_records','epi_requests'],{profiles:[p(1,'technician'),p(2,'admin')],safety_records:[record],epi_requests:[receipt]}));
 assert.deepEqual(r.problemas,[]);assert.equal(r.linhas,4);assert.equal(r.tabelas,3);
});
