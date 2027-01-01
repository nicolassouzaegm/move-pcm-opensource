import {StatCard,StatGrid} from './ui/index.ts';
import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {ManagementScope} from './Management';
type Row=Record<string,any>;
export function ManagerInbox({db,demo,client,equipmentIds,navigate,updatedAt}:{db:SupabaseClient;demo:boolean;client:string;equipmentIds:Set<string>;updatedAt:string;navigate:(p:string,s?:ManagementScope)=>void}){
 const [data,D]=useState<{requests:Row[];books:Row[]}|null>(null),[error,E]=useState(''),[loading,L]=useState(true);
 useEffect(()=>{let live=true;async function read(){L(true);E('');try{const requests:Row[]=[],books:Row[]=[];for(let n=0;;n+=500){const r=await db.from('launch_requests').select('id,client_id,technician_id,service_date').eq('status','pending').order('id').range(n,n+499);if(r.error)throw r.error;requests.push(...r.data);if(r.data.length<500)break}for(let n=0;;n+=500){const r=await db.from('visit_book_records').select('visit_id,visits!inner(equipment_id,technician_id,client_id)').eq('signed',false).is('resolved_at',null).order('visit_id').range(n,n+499);if(r.error)throw r.error;books.push(...r.data);if(r.data.length<500)break}if(live)D({requests,books})}catch(e){if(live){D(null);E(String((e as {message?:string}).message??e))}}finally{if(live)L(false)}}void read();const refresh=()=>void read();window.addEventListener('focus',refresh);return()=>{live=false;window.removeEventListener('focus',refresh)}},[db,updatedAt]);
 const test=(id:string)=>['0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002'].includes(id);
 const requests=data?.requests.filter(r=>test(r.technician_id)===demo&&(!client||r.client_id===client)).length;
 const books=data?.books.filter(r=>equipmentIds.has(r.visits?.equipment_id)&&test(r.visits?.technician_id)===demo).length;
 return <div className="inbox-actions"><StatGrid><StatCard variante="compact" navega titulo={"Lançamentos solicitados"+(demo?" (homologação)":"")} valor={loading?"…":requests??null} nota="Ver avisos →" abrir={()=>navigate('Avisos aos técnicos',{demo,client})}/><StatCard variante="compact" navega titulo="Livros não regularizados" valor={loading?"…":books??null} nota="Ver pendências documentais →" abrir={()=>navigate('Pendências documentais',{demo,client})}/></StatGrid>{error&&<p role="alert">Avisos e documentos indisponíveis. Abra os módulos para consultar.</p>}</div>
}
