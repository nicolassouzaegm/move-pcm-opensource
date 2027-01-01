import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {montarBanco} from '../scripts/banco-isolado.mjs';
import {u,semear,insercao} from './banco-dados.mjs';

// Estrutura, regras e funções lidas da produção, com linhas fictícias. Cada tentativa é desfeita.
let db,cols,tabelas;
// Migrações posteriores à leitura da produção que criam tabela: entram na varredura de acesso como as demais.
const MIGRACOES=['067-agenda-servicos','068-cobrancas','075-composicao-valor','076-epi-gestao','079-ferramentas-equipes'];
before(async()=>{db=await montarBanco();for(const n of MIGRACOES)await db.exec(await readFile(new URL('../docs/sql/'+n+'.sql',import.meta.url),'utf8'));cols=await semear(db);tabelas=[...new Set(cols.map(c=>c.tabela))]});
after(()=>db.close());

const NEGADO=/permission denied|row-level security|Acesso restrito|Acesso apenas|Equipamento não pertence ao cliente/;
/** Roda como um papel, desfaz e devolve linhas lidas ou afetadas, ou a mensagem de recusa. */
async function como(uid,sql,p=[],papel='authenticated'){
 await db.exec(`begin;select set_config('teste.uid','${uid}',true);set local role ${papel}`);
 try{const r=await db.query(sql,p);return {linhas:r.rows,n:r.affectedRows}}
 catch(e){return {erro:e.message}}
 finally{await db.exec('rollback')}
}
const nomeDe=t=>t==='storage.objects'?t:`public."${t}"`;
async function varrer(uid,papel){
 const le=[],grava=[],estranho=[];
 for(const t of [...tabelas,'storage.objects']){
  const col=t==='storage.objects'?'name':cols.find(c=>c.tabela===t&&c.alteravel).nome;
  const insere=t==='storage.objects'?[`insert into storage.objects(bucket_id,name,owner_id) values('pcm-attachments','${u.outro}/x/y.pdf','${u.outro}')`,[]]:insercao(t,cols);
  const leitura=await como(uid,`select count(*)::int n from ${nomeDe(t)}`,[],papel);
  if(leitura.linhas?.[0].n)le.push(t);else if(leitura.erro&&!NEGADO.test(leitura.erro))estranho.push(t+': '+leitura.erro);
  for(const [op,sql,p] of [['inserir',...insere],['alterar',`update ${nomeDe(t)} set "${col}"="${col}"`,[]],['apagar',`delete from ${nomeDe(t)}`,[]]]){
   const r=await como(uid,sql,p,papel);
   if(r.erro){if(!NEGADO.test(r.erro))grava.push(`${t} ${op}: passou da regra de acesso (${r.erro.slice(0,60)})`)}
   else if(r.n)grava.push(`${t} ${op}`);
  }
 }
 return {le,grava,estranho};
}

test('visitante não lê nem grava nada',async()=>{
 assert.deepEqual(await varrer('','anon'),{le:[],grava:[],estranho:[]});
});
test('técnico lê só o operacional e não grava direto em nenhuma tabela',async()=>{
 const r=await varrer(u.tecnico);
 assert.deepEqual(r.grava,[]);assert.deepEqual(r.estranho,[]);
 // As linhas fictícias são de outra pessoa. Tabela nova nesta lista precisa de decisão consciente.
 assert.deepEqual(r.le.sort(),['clients','downtime_events','equipment','equipment_client_history','equipment_types','maintenance_cycles','pcm_epi_catalog','plan_items','plan_versions','profiles','scheduled_occurrences','service_types','technical_pending','visit_item_results']);
});
test('gestor desativado só enxerga perfis e não grava',async()=>{
 assert.deepEqual(await varrer(u.inativo),{le:['profiles'],grava:[],estranho:[]});
});
test('gestor ativo lê o financeiro e os laudos',async()=>{
 for(const t of ['fin_movimentacoes','fin_boletos','laudos','contracts','move_proposals','audit_events'])
  assert.equal((await como(u.gestor,`select count(*)::int n from public.${t}`)).linhas?.[0].n,1,t);
});
test('ninguém se promove a gestor',async()=>{
 for(const uid of [u.tecnico,u.inativo]){
  const r=await como(uid,`update public.profiles set role='admin',active=true where id='${uid}'`);
  assert.ok(r.n===0||NEGADO.test(r.erro),JSON.stringify(r));
 }
});
test('funções do servidor: visitante não executa nenhuma; técnico e gestor desativado não passam pelas de gestão',async()=>{
 const fs=(await db.query(`select p.proname nome,(select coalesce(array_agg(format_type(t,null) order by o),'{}') from unnest(p.proargtypes) with ordinality x(t,o)) args,has_function_privilege('anon',p.oid,'execute') anon,has_function_privilege('authenticated',p.oid,'execute') logado
  from pg_proc p where p.pronamespace='public'::regnamespace and p.prorettype<>'trigger'::regtype and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')`)).rows;
 assert.deepEqual(fs.filter(f=>f.anon).map(f=>f.nome),[]);
 // Chegam à conferência dos dados antes da de acesso, ou respondem só "não" ou vazio a quem não é gestor.
 const SEM_RECUSA_DIRETA=/^(pcm_finish_|pcm_check_visit_times|pcm_delete_visit|pcm_edit_visit|move_delete_drafts|fin_tenho_acesso|vendas_tenho_acesso|pcm_test_orphan_paths)/;
 let conferidas=0;
 for(const f of fs.filter(f=>f.logado&&!SEM_RECUSA_DIRETA.test(f.nome)))for(const uid of [u.tecnico,u.inativo]){
  if(uid===u.tecnico&&['pcm_report_incident','pcm_epi_request','pcm_epi_receive','pcm_epi_dispute','pcm_epi_return','pcm_epi_return_ack','pcm_epi_verify','pcm_report_tool'].includes(f.nome))continue; // ações do próprio colaborador ativo (ocorrência, EPI e aviso de ferramenta)
  const r=await como(uid,`select * from public."${f.nome}"(${f.args.map(a=>'null::'+a).join()})`);
  assert.match(r.erro??'executou',/Acesso restrito|restrita à gestão|permission denied|Não há (termo|confirmação|recebimento) pendente|não está com você|Confira acesso/,f.nome);conferidas++;
 }
 assert.ok(conferidas>80,String(conferidas));
});
test('a estrutura completa e a usada no ensaio de restauração têm as mesmas tabelas',async()=>{
 const sql=await readFile(new URL('../docs/sql/esquema-tabelas.sql',import.meta.url),'utf8');
 assert.deepEqual([...sql.matchAll(/^create table public\.(\w+)/gm)].map(m=>m[1]).sort(),[...tabelas].sort());
});
