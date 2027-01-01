import {Aviso} from './Aviso';
import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
type S={id:string;name:string;kind:string;active:boolean;auvo_id:string|null};
export function Services({db}:{db:SupabaseClient}){
 const [rows,R]=useState<S[]>([]),[name,N]=useState(''),[msg,M]=useState(''),[busy,B]=useState(false),[failed,F]=useState(false);
 async function load(){const r=await db.from('service_types').select('id,name,kind,active,auvo_id').order('name');if(r.error)throw r.error;R(r.data as S[])}
 const open=()=>{F(false);M('');load().catch(e=>{F(true);M(String(e.message??e))})};
 useEffect(open,[db]);
 async function save(id:string|null,n:string,active:boolean){if(busy)return;B(true);M('');try{const r=await db.rpc('pcm_save_service',{p_id:id,p_name:n,p_active:active});if(r.error)throw r.error;N('');await load();M('Salvo.')}catch(e){M(String((e as {message?:string}).message??e))}finally{B(false)}}
 return <section className="panel"><form className="reg-bar" onSubmit={e=>{e.preventDefault();void save(null,name,true)}}><input aria-label="Nome do novo serviço" placeholder="Nome do novo serviço" required value={name} onChange={e=>N(e.target.value)}/><button disabled={busy}>+ Adicionar</button></form>
  <small>Serviços novos aparecem em “Outros serviços”. No sistema integrado, os que não têm tipo próprio entram como “Execução de Serviços”, com o nome na descrição.</small>
  <Aviso texto={msg} className="aviso-simples" />{failed&&<button type="button" onClick={open}>Tentar de novo</button>}
  {rows.map(s=><div className="reg-row reg-line" key={s.id}><span><strong>{s.name}</strong><small>{s.auvo_id?'Tipo próprio no sistema integrado':'Somente no Move Gestão'}{s.active?'':' · Desativado'}</small></span><button type="button" className="reg-secondary" disabled={busy} onClick={()=>void save(s.id,s.name,!s.active)}>{s.active?'Desativar':'Ativar'}</button></div>)}
 </section>
}
