import {StatCard,StatGrid} from './ui/index.ts';
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
type State={enabled:boolean;waiting:number;failed:{name:string;error:string}[];sent:number;clients:number;equipment:number;last:string|null};
export function AuvoStatus({db}:{db:SupabaseClient}){
 const [s,S]=useState<State|null>(null),[msg,M]=useState(''),[failed,F]=useState(false);
 async function load(){
  const [cfg,out,c,e,h]=await Promise.all([db.from('auvo_delivery_settings').select('enabled').eq('singleton',true).single(),db.from('integration_outbox').select('status,last_error,visits(clients(name))').order('created_at',{ascending:false}).limit(500),db.from('clients').select('name,auvo_error').or('auvo_id.is.null,auvo_dirty.is.true').limit(100),db.from('equipment').select('name,auvo_error').or('auvo_id.is.null,auvo_dirty.is.true').limit(100),db.from('auvo_sync_history').select('finished_at').eq('status','success').order('started_at',{ascending:false}).limit(1)]);
  const err=[cfg,out,c,e,h].find(r=>r.error)?.error;if(err)throw err;F(false);
  const rows=(out.data??[]) as unknown as {status:string;last_error:string|null;visits:{clients:{name:string}|null}|null}[];
  S({enabled:!!cfg.data?.enabled,sent:rows.filter(r=>r.status==='sent').length,waiting:rows.filter(r=>r.status!=='sent').length,clients:c.data?.length??0,equipment:e.data?.length??0,last:h.data?.[0]?.finished_at??null,
   failed:[...rows.filter(r=>r.status==='failed').map(r=>({name:'Atendimento '+(r.visits?.clients?.name??''),error:r.last_error??''})),...[...(c.data??[]),...(e.data??[])].filter(x=>x.auvo_error).map(x=>({name:x.name as string,error:x.auvo_error as string}))]});
 }
 const open=()=>{M('');F(false);load().catch(x=>{F(true);M(String(x.message??x))})};
 useEffect(()=>{open();const t=window.setInterval(()=>void load().catch(()=>{}),30000);return()=>window.clearInterval(t)},[db]);
 async function retry(){M('');const r=await db.rpc('pcm_auvo_retry');if(r.error)M(r.error.message);else{M('Nova tentativa em até 1 minuto.');await load()}}
 return <section className="panel"><h3>{s?(s.enabled?'● Integração automática ligada':'○ Envio de atendimentos desligado'):failed?'Integração: consulta indisponível':'Consultando…'}</h3>{failed&&!s&&<button type="button" onClick={open}>Tentar de novo</button>}
  {s&&<><p>Atendimentos, clientes e equipamentos lançados no Move Gestão vão para o sistema integrado em cerca de 1 minuto. Clientes e equipamentos do sistema integrado entram no Move Gestão a cada hora.</p>
  <StatGrid><StatCard variante="compact" titulo="Atendimentos enviados" valor={s.sent}/><StatCard variante="compact" titulo="Atendimentos na fila" valor={s.waiting}/><StatCard variante="compact" titulo="Cadastros a enviar" valor={s.clients+s.equipment}/></StatGrid>
  {s.last&&<small>Última leitura do sistema integrado: {new Date(s.last).toLocaleString('pt-BR')}</small>}
  {s.failed.length>0&&<><h3>Precisam de atenção</h3>{s.failed.map((f,i)=><p key={i} role="alert"><strong>{f.name}</strong>: {f.error}</p>)}<button type="button" onClick={()=>void retry()}>Tentar novamente</button></>}</>}
  {msg&&<p role="status">{msg}</p>}
 </section>
}
