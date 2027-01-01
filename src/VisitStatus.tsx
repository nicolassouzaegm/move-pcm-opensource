import {Preco} from './financeiro/Cobrancas';
import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {jobs} from './offline';
export function VisitStatus({db,id,cobrar=false}:{cobrar?:boolean;db:SupabaseClient;id:string}){
 const [servico,Servico]=useState('');
 const [message,M]=useState('Atendimento salvo no dispositivo. Aguardando confirmação do servidor.'),[failed,F]=useState(false);
 useEffect(()=>{let live=true;
 async function refresh(){try{const s=await db.auth.getSession();const owner=s.data.session?.user.id;if(!owner)return;const j=(await jobs(owner)).find(x=>x.id===id);if(!live)return;
 if(j){F(!!j.error);M(j.error?'Não finalizado no servidor: '+j.error+'. Consulte a fila para corrigir ou reenviar.':'Atendimento salvo no dispositivo. Aguardando sincronização.');}
 else if(navigator.onLine){const r=await db.from('visits').select('id,status,service_status,description').eq('id',id).eq('status','finalized').maybeSingle();if(live){Servico(r.data?.service_status==='completed'?(r.data.description||'Serviço'):'');F(false);M(!r.error&&r.data?'Atendimento finalizado e sincronizado.':'Registro local não encontrado. Verifique a fila antes de repetir o atendimento.');}}
 }catch{if(live){F(true);M('Não foi possível confirmar o envio. Consulte a fila.')}}}
 const change=()=>void refresh();window.addEventListener('pcm-queue',change);window.addEventListener('pcm-queue-status',change);window.addEventListener('online',change);void refresh();return()=>{live=false;window.removeEventListener('pcm-queue',change);window.removeEventListener('pcm-queue-status',change);window.removeEventListener('online',change)}},[db,id]);
 return <><p role={failed?'alert':'status'}>{message}</p>{cobrar&&servico&&<Preco db={db} id={id} nome={servico}/>}</>
}
