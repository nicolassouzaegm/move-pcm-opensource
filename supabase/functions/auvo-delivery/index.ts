import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
const base='https://api.auvo.com.br/v2';
const origins=new Set(['http://localhost:5173','https://app.example.com','https://preview.example.com']);
import {encodeBase64} from 'jsr:@std/encoding@1/base64';
import {prepare,findExisting,isHomologation,confirmedTaskId,local,missingFiles} from './preflight.mjs';
Deno.serve(async req=>{
 const origin=req.headers.get('origin')??'';const headers={'Access-Control-Allow-Origin':origins.has(origin)?origin:'https://app.example.com','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json'};
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST')return reply({error:'Método inválido'},405);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 let claimed:any=null;let phase='queued';
 const save=async(values:Record<string,unknown>)=>{if(!claimed)throw Error('Reserva da fila indisponível');const r=await db.from('integration_outbox').update(values).eq('id',claimed.id).eq('claim_token',claimed.claim_token).select('id').maybeSingle();if(r.error||!r.data)throw Error('Reserva da fila perdida');};
 try{
 const cron=req.headers.get('x-pcm-cron');let userId='';let admin=false;
 if(cron){const ok=await db.rpc('pcm_cron_ok',{p_secret:cron});if(ok.error||ok.data!==true)return reply({error:'Acesso restrito'},403);admin=true;}
 else{const jwt=req.headers.get('Authorization')?.replace(/^Bearer /i,'');if(!jwt)return reply({error:'Autenticação necessária'},401);
 const u=await db.auth.getUser(jwt);if(u.error||!u.data.user)return reply({error:'Sessão inválida'},401);userId=u.data.user.id;
 const pr=await db.from('profiles').select('role,active').eq('id',userId).single();if(pr.error||!pr.data?.active||!['admin','technician'].includes(pr.data.role))return reply({error:'Acesso restrito'},403);admin=pr.data.role==='admin';}
 const body=await req.json().catch(()=>({}));if(!['probe','configure','preflight','deliver'].includes(body.action))return reply({error:'Ação inválida'},400);
 if(!admin&&body.action!=='deliver')return reply({error:'Acesso restrito ao administrador'},403);
 if(body.action==='configure'){
 const creator=body.creator??null;if(creator!==null){const r=await db.from('auvo_technicians').select('auvo_id,active').eq('auvo_id',String(creator)).maybeSingle();if(r.error||!r.data||r.data.active===false)return reply({error:'Usuário emissor inválido'},400)}
 const enabled=body.enabled===true;if(enabled&&!creator)return reply({error:'Selecione o emissor antes de habilitar'},400);
 const r=await db.from('auvo_delivery_settings').update({creator_auvo_id:creator,enabled,changed_at:new Date().toISOString()}).eq('singleton',true);if(r.error)throw Error('Não foi possível salvar configuração');return reply({saved:true,enabled});
 }
 const settings=await db.from('auvo_delivery_settings').select('*').eq('singleton',true).single();if(settings.error)throw Error('Configuração indisponível');
 let queue:any=null;
 if(body.action==='deliver'||body.action==='preflight'){
  if(!admin||body.visit){if(typeof body.visit!=='string'||!/^[0-9a-f-]{36}$/i.test(body.visit))return reply({error:'Atendimento inválido'},400);const own=await db.from('visits').select('id,technician_id,status').eq('id',body.visit).maybeSingle();if(own.error||!own.data||(!admin&&own.data.technician_id!==userId)||own.data.status!=='finalized')return reply({error:'Atendimento indisponível'},403);const q=await db.from('integration_outbox').select('*').eq('visit_id',body.visit).maybeSingle();if(q.error)throw q.error;queue=q.data;}
  else{if(typeof body.id!=='string'||!/^[0-9a-f-]{36}$/i.test(body.id))return reply({error:'Identificador inválido'},400);const q=await db.from('integration_outbox').select('*').eq('id',body.id).maybeSingle();if(q.error)throw q.error;queue=q.data;}
  if(!queue)return reply({skipped:true,reason:'Sem registro de integração'});
  if(body.action==='deliver'){if(queue.status==='sent')return reply({sent:true,taskId:queue.auvo_task_id});if(!settings.data.enabled)return reply({queued:true,reason:'Envio desabilitado pela gestão'});const r=await db.rpc('pcm_auvo_claim',{p_id:queue.id});if(r.error)throw r.error;claimed=r.data?.[0];if(!claimed)return reply({queued:true,reason:'Atendimento reservado ou indisponível'});phase=claimed.phase;queue=claimed;}
 }
 const key=Deno.env.get('AUVO_API_KEY'),token=Deno.env.get('AUVO_API_TOKEN');if(!key||!token)throw Error('Credenciais Auvo indisponíveis');
 const login=await fetch(base+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiKey:key,apiToken:token}),redirect:'error',signal:AbortSignal.timeout(15000)});if(!login.ok)throw Error('Autenticação Auvo HTTP '+login.status);
 const l=await login.json();const access=l.accessToken??l.result?.accessToken??l.result?.token??l.token;if(typeof access!=='string'||!access)throw Error('Resposta de autenticação inválida');
 const request=async(path:string,method='GET',payload?:unknown,emptyOn404=false,timeout=15000)=>{const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},...(payload===undefined?{}:{body:JSON.stringify(payload)}),redirect:'error',signal:AbortSignal.timeout(timeout)});if(emptyOn404&&r.status===404)return null;if(!r.ok)throw Error('Auvo '+method+' '+path.split('?')[0]+' HTTP '+r.status+' '+(await r.text()).slice(0,200));const text=await r.text();return text?JSON.parse(text):null};
 // O Auvo exige período na consulta de tarefas; a referência externa é conferida aqui.
 const tasksOfDay=async(day:string)=>{const rows:any[]=[];for(let page=1;page<=50;page++){const filter=encodeURIComponent(JSON.stringify({startDate:day+'T00:00:00',endDate:day+'T23:59:59'}));const r=await request('/tasks?page='+page+'&pageSize=50&order=asc&paramFilter='+filter,'GET',undefined,true);if(r===null)break;const list=r?.result?.entityList;if(!Array.isArray(list))throw Error('Resposta de consulta de tarefas inválida');rows.push(...list);if(list.length<50)break;if(page===50)throw Error('Consulta de duplicidade incompleta')}return rows};
 if(body.action==='probe'){const rows=await tasksOfDay(local(new Date().toISOString()).slice(0,10));return reply({connected:true,readTasks:true,today:rows.length,writeEnabled:settings.data.enabled,reason:'Tarefas abertas para conferência e finalização manual.'})}
 const vr=await db.from('visits').select('*,clients(name,auvo_id),equipment(name,asset_code,auvo_id),service_types(name,auvo_id),profiles(name,auvo_id)').eq('id',queue.visit_id).single();if(vr.error)throw Error('Atendimento indisponível');
 const v=vr.data;if(v.status!=='finalized'||isHomologation(v))throw Error('Registro de homologação ou não finalizado');
 const details=await Promise.all([db.from('visit_item_results').select('result,reason,scheduled_occurrences(competence,plan_items(code,description))').eq('visit_id',v.id),db.from('attachments').select('id,kind,mime_type,storage_path').eq('visit_id',v.id),db.from('technical_pending').select('description,resolution_description').eq('resolved_visit_id',v.id)]);
 if(details.some(r=>r.error))throw Error('Não foi possível consultar todos os detalhes do atendimento');
 const prepared=prepare(v,queue.external_id,settings.data.creator_auvo_id,details[0].data??[],details[1].data??[],details[2].data??[]);
 const lookup=async(externalId:string)=>findExisting({result:{entityList:(await tasksOfDay(prepared.payload.taskDate.slice(0,10))).filter((t:any)=>t.externalId===externalId)}},externalId);
 const existing=await lookup(queue.external_id);
 if(body.action==='preflight')return reply({validated:true,writeEnabled:settings.data.enabled,existingTaskId:existing?.taskID??existing?.taskId??null,...prepared,reason:'Tarefa em aberto; OS completa disponível no PCM.'});
 let remote=existing;
 if(!remote){
  if(phase==='creating')throw Error('Criação anterior sem confirmação. Consulte o Auvo; não será repetido o POST para evitar duplicidade.');
  if(phase==='created'||queue.auvo_task_id)throw Error('Tarefa anteriormente identificada não localizada. Não será recriada automaticamente.');
  await save({phase:'creating'});phase='creating';
  await request('/tasks','POST',prepared.payload);
  remote=await lookup(queue.external_id);
  if(!remote)throw Error('Criação solicitada, mas ainda não confirmada na consulta Auvo. Não será repetido o POST.');
 }
 const taskId=confirmedTaskId(remote);
 if(Number(remote.customerId)!==prepared.payload.customerId||Number(remote.idUserTo)!==prepared.payload.idUserTo||Number(remote.taskType)!==prepared.payload.taskType)throw Error('Tarefa localizada com cliente, técnico ou serviço divergente');
 if(queue.auvo_task_id&&queue.auvo_task_id!==taskId)throw Error('ID Auvo divergente da integração anterior');

 // A API do Auvo não permite escrever o relato nem a assinatura nativa: o texto vai na descrição e as imagens nos anexos.
 await save({phase:'created',auvo_task_id:taskId});phase='created';
 const files=details[1].data??[];
 if(files.length){
  const current=await request('/tasks/'+taskId);
  for(const f of missingFiles(files,current?.result?.attachments??[])){
   const file=await db.storage.from('pcm-attachments').download(f.path);if(file.error||!file.data)throw Error('Não foi possível ler '+f.title);
   await request('/tasks/'+taskId+'/attachments','PUT',{attachments:[{name:f.name,file:encodeBase64(new Uint8Array(await file.data.arrayBuffer()))}]},false,60000);
  }
 }
 await save({status:'sent',phase:'created',auvo_task_id:taskId,sent_revision:queue.desired_revision,last_error:null,claim_token:null,claimed_at:null});claimed=null;
 return reply({sent:true,taskId,manualFinalization:true});
 }catch(e){const message=String((e as Error).message??e);if(claimed)try{await save({status:'failed',phase,last_error:message.slice(0,1000),next_attempt_at:new Date(Date.now()+60000).toISOString(),claim_token:null,claimed_at:null})}catch{}return reply({error:message},422)}
});