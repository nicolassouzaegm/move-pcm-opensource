// Assinatura do cliente a distância. Pública (verify_jwt=false): quem tem o link assina uma única vez aquele atendimento.
// A criação do link exige sessão de gestor, conferida aqui. O banco guarda só o resumo (hash) do código do link.
import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {decodeBase64} from 'jsr:@std/encoding@1/base64';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
const hex=async(data:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).map(b=>b.toString(16).padStart(2,'0')).join('');
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST')return reply({error:'Método inválido'},405);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 try{
  const body=await req.json().catch(()=>({}));
  if(body.action==='create'){
   const jwt=req.headers.get('Authorization')?.replace(/^Bearer /i,'')??'';
   const u=await db.auth.getUser(jwt);if(u.error||!u.data.user)return reply({error:'Sessão inválida. Entre novamente.'});
   const me=await db.from('profiles').select('role,active').eq('id',u.data.user.id).single();
   if(me.error||!me.data?.active||me.data.role!=='admin')return reply({error:'Somente a gestão pode pedir assinatura.'});
   if(typeof body.visit!=='string'||!/^[0-9a-f-]{36}$/i.test(body.visit))return reply({error:'Atendimento inválido'});
   const v=await db.from('visits').select('id,status').eq('id',body.visit).maybeSingle();if(v.error||v.data?.status!=='finalized')return reply({error:'Atendimento indisponível'});
   const has=await db.from('attachments').select('id').eq('visit_id',body.visit).eq('kind','signature').limit(1);if(has.error)throw has.error;
   if(has.data.length)return reply({signed:true});
   // um link novo cancela os anteriores que não foram usados
   const old=await db.from('signature_requests').delete().eq('visit_id',body.visit).is('signed_at',null);if(old.error)throw old.error;
   const token=Array.from(crypto.getRandomValues(new Uint8Array(24))).map(b=>b.toString(16).padStart(2,'0')).join('');
   const expires=new Date(Date.now()+7*86400000).toISOString();
   const r=await db.from('signature_requests').insert({visit_id:body.visit,token_hash:await hex(new TextEncoder().encode(token)),created_by:u.data.user.id,expires_at:expires});if(r.error)throw r.error;
   return reply({token,expires_at:expires});
  }
  if(body.action!=='info'&&body.action!=='sign')return reply({error:'Ação inválida'},400);
  if(typeof body.token!=='string'||!/^[0-9a-f]{48}$/.test(body.token))return reply({error:'Link inválido.'});
  const q=await db.from('signature_requests').select('id,visit_id,expires_at,signed_at').eq('token_hash',await hex(new TextEncoder().encode(body.token))).maybeSingle();if(q.error)throw q.error;
  const link=q.data;if(!link)return reply({error:'Link inválido ou cancelado. Peça um novo.'});
  if(link.signed_at)return reply({signed:true});
  if(Date.parse(link.expires_at)<Date.now())return reply({error:'Este link venceu. Peça um novo.'});
  const v=await db.from('visits').select('id,technician_id,status,ended_at,description,clients(name),equipment(name,asset_code),service_types(name)').eq('id',link.visit_id).single();
  if(v.error||v.data.status!=='finalized')return reply({error:'Atendimento indisponível.'});
  const has=await db.from('attachments').select('id').eq('visit_id',link.visit_id).eq('kind','signature').limit(1);if(has.error)throw has.error;
  if(has.data.length)return reply({signed:true});
  const d=v.data as any;
  if(body.action==='info')return reply({client:d.clients?.name??'',equipment:[d.equipment?.name,d.equipment?.asset_code].filter(Boolean).join(' '),service:d.service_types?.name??'',date:d.ended_at,description:d.description??''});
  const prefix='data:image/png;base64,';
  if(typeof body.image!=='string'||!body.image.startsWith(prefix)||body.image.length>2_000_000)return reply({error:'Assinatura inválida.'});
  const png=decodeBase64(body.image.slice(prefix.length));
  if(png.length<100||[137,80,78,71,13,10,26,10].some((b,i)=>png[i]!==b))return reply({error:'Assinatura inválida.'});
  // reserva o link antes de gravar, para não aceitar duas assinaturas
  const claim=await db.from('signature_requests').update({signed_at:new Date().toISOString()}).eq('id',link.id).is('signed_at',null).select('id');
  if(claim.error)throw claim.error;if(!claim.data.length)return reply({signed:true});
  try{
   const path=d.technician_id+'/'+d.id+'/signature-'+await hex(png);
   const up=await db.storage.from('pcm-attachments').upload(path,png,{contentType:'image/png',upsert:true});if(up.error)throw up.error;
   const a=await db.from('attachments').insert({visit_id:d.id,kind:'signature',storage_path:path,mime_type:'image/png'});if(a.error)throw a.error;
  }catch(e){await db.from('signature_requests').update({signed_at:null}).eq('id',link.id);throw e}
  // o atendimento já enviado volta para a fila, que acrescenta a assinatura na mesma tarefa
  const queue=await db.from('integration_outbox').update({status:'pending',next_attempt_at:new Date().toISOString()}).eq('visit_id',d.id).in('status',['sent','failed']);
  if(queue.error)console.error('fila',queue.error.message);
  return reply({signed:true});
 }catch(e){console.error(String((e as Error).message??e));return reply({error:'Não foi possível concluir agora. Tente novamente.'})}
});
