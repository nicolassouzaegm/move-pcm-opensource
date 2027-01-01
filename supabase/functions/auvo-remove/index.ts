import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
// Apaga na integração as tarefas de atendimentos excluídos ou substituídos por edição no PCM.
const base='https://api.auvo.com.br/v2';
const origins=new Set(['http://localhost:5173','https://app.example.com','https://preview.example.com','https://pcm.example.com']);
Deno.serve(async req=>{
 const origin=req.headers.get('origin')??'';const headers={'Access-Control-Allow-Origin':origins.has(origin)?origin:'https://app.example.com','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json'};
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST')return reply({error:'Método inválido'},405);
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 try{
  const cron=req.headers.get('x-pcm-cron');
  if(cron){const ok=await db.rpc('pcm_cron_ok',{p_secret:cron});if(ok.error||ok.data!==true)return reply({error:'Acesso restrito'},403);}
  else{const jwt=req.headers.get('Authorization')?.replace(/^Bearer /i,'');const u=jwt?await db.auth.getUser(jwt):null;if(!u?.data.user)return reply({error:'Autenticação necessária'},401);
   const pr=await db.from('profiles').select('role,active').eq('id',u.data.user.id).single();if(pr.error||!pr.data?.active||!['admin','technician'].includes(pr.data.role))return reply({error:'Acesso restrito'},403);}
  const q=await db.from('auvo_removals').select('*').is('done_at',null).lt('attempts',30).order('created_at').limit(5);if(q.error)throw q.error;
  if(!q.data.length)return reply({removed:0});
  const key=Deno.env.get('AUVO_API_KEY'),token=Deno.env.get('AUVO_API_TOKEN');if(!key||!token)throw Error('Credenciais indisponíveis');
  const login=await fetch(base+'/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiKey:key,apiToken:token}),redirect:'error',signal:AbortSignal.timeout(15000)});if(!login.ok)throw Error('Autenticação HTTP '+login.status);
  const l=await login.json();const access=l.accessToken??l.result?.accessToken??l.result?.token??l.token;
  const call=(path:string,method='GET')=>fetch(base+path,{method,headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
  let removed=0;
  for(const item of q.data){
   try{
    let id=item.task_id;
    if(!id){const filter=encodeURIComponent(JSON.stringify({startDate:item.task_day+'T00:00:00',endDate:item.task_day+'T23:59:59'}));
     for(let page=1;page<=20&&!id;page++){const r=await call('/tasks?page='+page+'&pageSize=50&order=asc&paramFilter='+filter);if(r.status===404)break;if(!r.ok)throw Error('Consulta HTTP '+r.status);const list=(await r.json())?.result?.entityList??[];const hit=list.find((t:any)=>t.externalId===item.external_id);if(hit)id=String(hit.taskID??hit.taskId);if(list.length<50)break;}}
    if(id){const r=await call('/tasks/'+encodeURIComponent(id),'DELETE');if(!r.ok&&r.status!==404)throw Error('Exclusão HTTP '+r.status+' '+(await r.text()).slice(0,200));}
    await db.from('auvo_removals').update({done_at:new Date().toISOString(),task_id:id??null,last_error:null}).eq('id',item.id);removed++;
   }catch(e){await db.from('auvo_removals').update({attempts:item.attempts+1,last_error:String((e as Error).message??e).slice(0,500)}).eq('id',item.id);}
  }
  return reply({removed,pending:q.data.length-removed});
 }catch(e){return reply({error:String((e as Error).message??e)},422)}
});
