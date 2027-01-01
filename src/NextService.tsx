import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {allowedServices} from './domain/labels.mjs';
import {cachedResult,type ReopenTarget} from './offline';

export type Finished={client:string;equipment:string;end:string;preventive?:boolean};
type Equipment={id:string;name:string;asset_code:string|null;installation_status:string;equipment_types:{mobile:boolean}|null};

// Depois de finalizar, lança o próximo serviço sem escolher o cliente de novo.
export function NextService({db,last,onStart}:{db:SupabaseClient;last:Finished;onStart:(target:ReopenTarget)=>void}){
 const [rows,R]=useState<Equipment[]>([]),[equipment,Q]=useState(last.equipment),[failed,F]=useState<''|'offline'|'server'>(''),[loading,L]=useState(true),[attempt,A]=useState(0);
 useEffect(()=>{let live=true;L(true);void cachedResult(db,'equipment-next:'+last.client,()=>db.from('equipment').select('id,name,asset_code,installation_status,equipment_types(mobile)').eq('client_id',last.client).eq('active',true).order('name')).then(r=>{if(!live)return;L(false);if(r.error)F(navigator.onLine?'server':'offline');else{F('');const list=(r.data??[]) as unknown as Equipment[];R(list);if(last.preventive){const other=list.find(x=>x.id!==last.equipment);if(other)Q(other.id)}}});return()=>{live=false}},[db,last,attempt]);
 // A lista volta sozinha quando a internet volta.
 useEffect(()=>{const again=()=>A(n=>n+1);window.addEventListener('online',again);return()=>window.removeEventListener('online',again)},[]);
 const current=rows.find(r=>r.id===equipment);
 const services=current?allowedServices({installation_status:current.installation_status,mobile:!!current.equipment_types?.mobile}):[];
 if(!rows.length&&(loading||failed))return <section className="next-service"><h3>Lançar outro serviço neste cliente</h3>
  {loading?<p role="status">Carregando equipamentos…</p>:failed==='offline'?<p role="status">Sem conexão. O atendimento está salvo neste aparelho; a lista de equipamentos aparece quando a internet voltar.</p>:<p role="alert">Não foi possível consultar os equipamentos. <button type="button" onClick={()=>A(n=>n+1)}>Tentar de novo</button></p>}
 </section>;
 return <section className="next-service"><h3>Lançar outro serviço neste cliente</h3>
  <label>Equipamento do próximo serviço<select value={equipment} onChange={e=>Q(e.target.value)}>{rows.map(r=><option key={r.id} value={r.id}>{r.name} {r.asset_code??''}{r.id===last.equipment?' (o mesmo)':''}</option>)}</select></label>
  <div className="next-buttons">{services.map(page=><button type="button" key={page} onClick={()=>onStart({id:crypto.randomUUID(),client:last.client,equipment,page,startAt:last.end})}>+ {page}</button>)}</div>
  {current&&<small className="field-help">O horário de início já vem com o término do serviço anterior. Você pode alterar.</small>}
 </section>
}
