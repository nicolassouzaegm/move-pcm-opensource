import {equipmentAction} from './equipment-payload.mjs';
import {pushPending} from './push.ts';
import {clientContact} from './client-payload.mjs';
import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
const origins=new Set(['http://localhost:5173','https://preview.example.com','https://app.example.com']);
Deno.serve(async req=>{
const requested=req.headers.get('Origin')??'';const origin=origins.has(requested)?requested:'https://app.example.com';
const headers={'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
if(req.method==='OPTIONS')return new Response(null,{headers});
if(req.method!=='POST')return reply({error:'Método não permitido'},405);
try{
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
let user:{id:string};
const cron=req.headers.get('x-pcm-cron');
if(cron){
const ok=await db.rpc('pcm_cron_ok',{p_secret:cron});if(ok.error||ok.data!==true)return reply({error:'Acesso restrito'},403);
const a=await db.from('profiles').select('id').eq('role','admin').eq('active',true).order('created_at').limit(1).single();if(a.error)return reply({error:'Sem gestor ativo'},500);user=a.data;
}else{
const jwt=req.headers.get('Authorization')?.replace(/^Bearer /i,'');
if(!jwt)return reply({error:'Autenticação necessária'},401);
const u=await db.auth.getUser(jwt);
if(u.error||!u.data.user)return reply({error:'Sessão inválida'},401);user=u.data.user;
const p=await db.from('profiles').select('role,active').eq('id',user.id).single();
if(p.error||p.data?.role!=='admin'||!p.data.active)return reply({error:'Acesso restrito'},403);
}
const key=Deno.env.get('AUVO_API_KEY'),token=Deno.env.get('AUVO_API_TOKEN');
if(!key||!token)return reply({error:'Credenciais Auvo não configuradas'},503);
const base='https://api.auvo.com.br/v2';
const login=await fetch(base+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiKey:key,apiToken:token}),redirect:'error',signal:AbortSignal.timeout(15000)});
if(!login.ok)return reply({error:'Falha na autenticação Auvo',status:login.status},502);
const l=await login.json();const access=l.accessToken??l.result?.accessToken??l.result?.token??l.token;
if(typeof access!=='string'||!access)return reply({error:'Formato de autenticação não reconhecido'},502);
const body=await req.json().catch(()=>({}));
if(body.resource==='push')return reply(await pushPending(db,access,base));
if(body.resource==='fields'){
const out:Record<string,string[]>={};
for(const r of ['customers','equipments','taskTypes']){const x=await fetch(base+'/'+r+'?page=1&pageSize=1&order=asc&paramFilter=%7B%7D',{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(15000)});const j=x.ok?await x.json():null;out[r]=j?.result?.entityList?.[0]?Object.entries(j.result.entityList[0]).map(([k,v])=>k+':'+(Array.isArray(v)?'array':typeof v)):['HTTP '+x.status];}
return reply(out);
}
if(body.resource==='equipmentExportPreview'||body.resource==='equipmentExportOne'){
const remote:any[]=[];const seen=new Set<string>();
for(let page=1;page<=500;page++){
 const response=await fetch(base+'/equipments?page='+page+'&pageSize=50&order=asc&paramFilter=%7B%7D',{headers:{Authorization:'Bearer '+access},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)return reply({error:'Consulta de equipamentos Auvo HTTP '+response.status},502);
 const j=await response.json(),rows=j.result?.entityList,meta=j.result?.pagedSearchReturnData;
 if(!Array.isArray(rows))return reply({error:'Formato remoto inválido'},502);
 for(const x of rows){const id=String(x.id??x.equipmentId??x.equipmentID??'');if(!id||seen.has(id))return reply({error:'Lista remota ambígua'},502);seen.add(id);remote.push(x);}
 const total=Number(meta?.totalItems);
 if(rows.length===0||(Number.isFinite(total)&&remote.length>=total)||(!meta&&rows.length<50))break;
 if(page===500)return reply({error:'Consulta remota incompleta'},502);
}
const local=await db.from('equipment').select('id,auvo_id,internal_code,name,manufacturer_model,asset_code,client_id,installation_status,active,clients(auvo_id)').order('id').limit(1000);
if(local.error||!local.data||local.data.length>=1000)return reply({error:'Consulta local incompleta'},502);
const records=local.data.filter(e=>!String(e.auvo_id??'').startsWith('PCM-TEST-')).map(e=>{try{return {id:e.id,name:e.name,asset_code:e.asset_code,...equipmentAction(e,remote)}}catch(err){return {id:e.id,name:e.name,asset_code:e.asset_code,action:'review',reason:err instanceof Error?err.message:'Cadastro inválido'}}});
if(body.resource==='equipmentExportOne'){
 const e=local.data.find(x=>x.id===body.equipmentId);
 const rec=records.find(x=>x.id===body.equipmentId);
 if(!e||!rec||rec.action==='review'||!('payload' in rec)||!rec.payload)return reply({error:'Equipamento não elegível para transmissão'},409);
 const payload=rec.payload;
 const authHeaders={Authorization:'Bearer '+access,'Content-Type':'application/json'};
 const remoteId=(x:any)=>String(x.id??x.equipmentId??x.equipmentID??'');
 const target=rec.action==='update'?String(e.auvo_id):null;
 // PUT is documented as upsert by externalId; never fall back to POST on an uncertain response.
 const w=await fetch(base+'/equipments'+(target?'/'+encodeURIComponent(target):''),{method:target?'PATCH':'PUT',headers:authHeaders,body:JSON.stringify(target?Object.entries(payload).map(([path,value])=>({op:'replace',path:'/'+path,value})):payload),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!w.ok)return reply({error:'Gravação Auvo HTTP '+w.status+' — conferir antes de repetir'},502);
 const filter=encodeURIComponent(JSON.stringify({externalId:payload.externalId}));
 const v=await fetch(base+'/equipments'+(target?'/'+encodeURIComponent(target):'?page=1&pageSize=50&order=asc&paramFilter='+filter),{headers:authHeaders,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!v.ok)return reply({error:'Gravação recebida; conferência pendente'},502);
 const j=await v.json();const matches=target?[j.result]:Array.isArray(j.result?.entityList)?j.result.entityList.filter((x:any)=>x.externalId===payload.externalId):[];
 const x=matches[0];if(matches.length!==1||!x||!/^\d+$/.test(remoteId(x))||(target&&remoteId(x)!==target)||Object.entries(payload).some(([k,value])=>x[k]!==value))return reply({error:'Gravação recebida; dados remotos divergentes ou não confirmados'},409);
 let bind=db.from('equipment').update({auvo_id:remoteId(x),auvo_dirty:false,auvo_error:null,synced_at:new Date().toISOString()}).eq('id',e.id);
 bind=target?bind.eq('auvo_id',target):bind.is('auvo_id',null);
 const saved=await bind.select('id').maybeSingle();if(saved.error||!saved.data)return reply({error:'Gravação remota confirmada; vínculo local pendente'},409);
 return reply({verified:true,auvoId:remoteId(x),action:rec.action});
}
return reply({preview:true,remoteCount:remote.length,records});
}
if(body.resource==='historicalDecember'){
const page=Number(body.page??1);if(!Number.isInteger(page)||page<1||page>500)return reply({error:'Página inválida'},400);
const filter={startDate:'2026-12-01',endDate:'2026-12-31'};
const url=base+'/tasks?page='+page+'&pageSize=50&order=asc&paramFilter='+encodeURIComponent(JSON.stringify(filter));
const response=await fetch(url,{headers:{Authorization:'Bearer '+access},redirect:'error',signal:AbortSignal.timeout(15000)});
if(!response.ok)return reply({error:'Consulta histórica Auvo HTTP '+response.status},502);
const j=await response.json(),rows=j.result?.entityList,meta=j.result?.pagedSearchReturnData;
if(!Array.isArray(rows))return reply({error:'Formato de tarefas inesperado'},502);
const batch=[];let outside=0,unknown=0;
for(const x of rows){const id=String(x.taskId??x.taskID??x.id??x.idTask??'');const raw=String(x.taskDate??x.date??x.creationDate??'');const br=raw.match(/^(\d{2})\/(\d{2})\/(\d{4})/);const date=br?br[3]+'-'+br[2]+'-'+br[1]:raw;if(!id||!/^\d{4}-\d{2}-\d{2}/.test(date)){unknown++;continue;}if(!date.startsWith('2026-12-')){outside++;continue;}batch.push({auvo_task_id:id,payload:x});}
if(batch.length){const w=await db.from('auvo_historical_tasks').upsert(batch,{onConflict:'auvo_task_id',ignoreDuplicates:true});if(w.error)return reply({error:'Falha no estágio histórico '+w.error.code},502);}
const total=Number(meta?.totalItems);const done=rows.length===0||(Number.isFinite(total)&&page*Number(meta?.pageSize??50)>=total)||(!meta&&rows.length<50);
return reply({page,received:rows.length,eligible:batch.length,outside,unknown,done,fields:rows.length?Object.keys(rows[0]):[],dateFormats:rows.length?Object.fromEntries(Object.entries(rows[0]).filter(([k])=>/date|data|time/i.test(k)).map(([k,v])=>[k,typeof v==='string'?v.replace(/\d/g,'#'):typeof v])):{}});
}
const resources=['customers','equipmentCategories','users','taskTypes','equipments'];
const resource=body.resource;
if(resource&&!resources.includes(resource))return reply({error:'Recurso inválido'},400);
if(!resource){const r=await fetch(base+'/users?page=1&pageSize=20',{headers:{Authorization:'Bearer '+access},redirect:'error'});if(!r.ok)return reply({error:'Falha na consulta',status:r.status},502);const j=await r.json();return reply({connected:true,records:j.result?.entityList?.length??null,imported:0});}
const h=await db.from('auvo_sync_history').insert({actor_id:user.id,resource}).select('id').single();
if(h.error)return reply({error:'Falha ao iniciar histórico'},500);
let count=0;const skipped:string[]=[];
try{
const seen=new Set<string>();
for(let page=1;page<=500;page++){
const endpoint=resource==='equipmentCategories'?'equipments':resource;
const r=await fetch(base+'/'+endpoint+'?page='+page+'&pageSize=50&order=asc&paramFilter=%7B%7D',{headers:{Authorization:'Bearer '+access},redirect:'error',signal:AbortSignal.timeout(15000)});
if(!r.ok)throw new Error('Auvo HTTP '+r.status);
const j=await r.json(), rows=j.result?.entityList, meta=j.result?.pagedSearchReturnData;
if(!Array.isArray(rows))throw new Error('Formato de lista inesperado');
for(const x of rows){
const id=String(resource==='equipmentCategories'?(x.categoryId??''):resource==='users'?(x.userId??x.userID??x.id??''):(x.id??x.customerId??x.customerID??x.equipmentId??x.taskTypeId??''));
if(resource==='equipmentCategories'&&(!id||id==='0'||seen.has(id)))continue;
const name=resource==='equipmentCategories'?'Categoria Auvo #'+id:(x.name??x.description??x.userName??x.taskTypeName);
if(!id||typeof name!=='string'||!name.trim()||seen.has(id))throw new Error('Identificador ou nome inválido ou repetido');
seen.add(id);
if(resource==='customers'||resource==='equipments'){
const own=resource==='customers'?'clients':'equipment';
const ext=String(x.externalId??'');
if(resource==='customers'&&ext.startsWith('MOVE-PCM-CLIENT-')){const b=await db.from('clients').update({auvo_id:id}).eq('id',ext.slice(16)).is('auvo_id',null);if(b.error)throw new Error('Falha ao vincular cliente');}
if(resource==='equipments'&&ext.startsWith('PCM-')){const b=await db.from('equipment').update({auvo_id:id}).eq('internal_code',ext).is('auvo_id',null);if(b.error)throw new Error('Falha ao vincular equipamento');}
const pend=await db.from(own).select('auvo_dirty').eq('auvo_id',id).maybeSingle();if(pend.error)throw new Error('Falha na consulta local');
if(pend.data?.auvo_dirty){count++;continue;}
}
let table='', values:Record<string,unknown>={auvo_id:id,name};
if(resource==='customers'){table='clients';values.synced_at=new Date().toISOString();const fields:Record<string,unknown>={tax_document:x.cnpj??x.cpf??x.cpfCnpj??x.document,address:x.address,postal_code:x.zipCode??x.postalCode??x.cep,city:x.city,state:x.state,...clientContact(x)};for(const [k,v] of Object.entries(fields)){if(typeof v==='string'&&v.trim())values[k]=v.trim();}}
if(resource==='users'){table='auvo_technicians';values.synced_at=new Date().toISOString();}
if(resource==='equipmentCategories')table='equipment_types';
if(resource==='taskTypes')table='service_types';
if(typeof x.active==='boolean'&&['customers','users','taskTypes','equipments'].includes(resource))values.active=x.active;
if(resource==='equipments'){
table='equipment';
const reviewed=await db.from('equipment').select('registry_reviewed_at').eq('auvo_id',id).maybeSingle();
if(reviewed.error)throw new Error('Falha ao consultar revisão cadastral');
if(reviewed.data?.registry_reviewed_at){const stamp=await db.from('equipment').update({synced_at:new Date().toISOString()}).eq('auvo_id',id);if(stamp.error)throw new Error('Falha ao registrar sincronização');count++;continue;}
const c=await db.from('clients').select('id').eq('auvo_id',String(x.associatedCustomerId)).single();
const category=String(x.categoryId??'0');
if(category==='0'){
const placeholder=await db.from('equipment_types').upsert({auvo_id:'0',name:'Sem categoria (Auvo)'},{onConflict:'auvo_id',ignoreDuplicates:true});
if(placeholder.error)throw new Error('Falha ao criar categoria provisória: '+placeholder.error.code);
}
const t=await db.from('equipment_types').select('id').eq('auvo_id',category).single();
if(c.error||t.error){skipped.push('Equipamento '+id+': cliente ou categoria ausente');continue;}
const old=await db.from('equipment').select('client_id,type_id').eq('auvo_id',id).maybeSingle();
if(old.error)throw new Error('Falha na consulta do equipamento');
if(old.data&&old.data.client_id!==c.data.id){skipped.push('Equipamento '+id+': cliente diferente no Auvo, revisar');continue;}
values={...values,client_id:c.data.id,type_id:old.data?.type_id??t.data.id,asset_code:x.identifier??null,synced_at:new Date().toISOString()};
}
const old=await db.from(table).select('auvo_id').eq('auvo_id',id).maybeSingle();
if(old.error)throw new Error('Falha na consulta local: '+table);
if(resource==='equipmentCategories'&&old.data){count++;continue;}
if(resource==='taskTypes'&&!old.data){
const local=await db.from('service_types').select('id,auvo_id').eq('name',name.trim()).maybeSingle();if(local.error)throw new Error('Falha ao consultar tipo de serviço local');if(local.data){if(local.data.auvo_id!==null)throw new Error('Tipo de serviço já vinculado a outro ID Auvo: '+name);const bind=await db.from('service_types').update(values).eq('id',local.data.id).is('auvo_id',null).select('id').maybeSingle();if(bind.error||!bind.data)throw new Error('Falha ao vincular tipo de serviço local: '+name);count++;continue;}values.kind='other';
}
const w=old.data?await db.from(table).update(values).eq('auvo_id',id):await db.from(table).insert(values);
if(w.error)throw new Error('Falha na gravação '+table+' ID '+id+' ('+w.error.code+')');
count++;
}
const total=Number(meta?.totalItems);
if(rows.length===0||(Number.isFinite(total)&&page*Number(meta?.pageSize??50)>=total)||(!meta&&rows.length<50))break;
if(page===500)throw new Error('Limite de páginas atingido');
}
const done=await db.from('auvo_sync_history').update({status:'success',records:count,error:skipped.length?skipped.join(' | ').slice(0,1000):null,finished_at:new Date().toISOString()}).eq('id',h.data.id);
if(done.error)throw new Error('Falha ao finalizar histórico');
return reply({connected:true,resource,records:count});
}catch(e){const msg=e instanceof Error?e.message:'Falha desconhecida';await db.from('auvo_sync_history').update({status:'failed',records:count,error:msg,finished_at:new Date().toISOString()}).eq('id',h.data.id);return reply({error:msg,records:count},502);}
}catch{return reply({error:'Falha na comunicação com o servidor'},502)}
});