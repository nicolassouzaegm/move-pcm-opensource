import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {destino} from './destino';
import './epi.css';

const TESTES='(0000000a-0000-4000-8000-000000000001,0000000a-0000-4000-8000-000000000002)';
/** Na tela inicial da gestão: só aparece quando há pendência, uma linha por assunto. */
export function EpiAlert({db,open}:{db:SupabaseClient;open:()=>void}){
 const [itens,setItens]=useState<[number,string,string][]>([]);
 useEffect(()=>{let live=true,rodando=false;
  const contar=async(consulta:()=>PromiseLike<{data:unknown[]|null;error:unknown}>)=>{try{const r=await consulta();return r.error?0:(r.data??[]).length}catch{return 0}};
  async function ler(){
   if(rodando)return;rodando=true;
   const pedidos=(s:string[])=>()=>db.from('epi_requests').select('id').in('status',s).not('profile_id','in',TESTES).limit(500);
   const [abertas,divergentes,devolucoes]=await Promise.all([contar(pedidos(['requested'])),contar(pedidos(['disputed'])),contar(()=>db.from('pcm_epi_returns').select('id').eq('status','pending').not('profile_id','in',TESTES).limit(500))]);
   rodando=false;
   if(live)setItens(([[abertas,'Solicitações de EPI aguardando entrega','Solicitações'],[devolucoes,'Devoluções de EPI aguardando confirmação','Devoluções pendentes'],[divergentes,'Entregas de EPI com divergência','Aguardando assinatura']] as [number,string,string][]).filter(([n])=>n>0));
  }
  void ler();const t=window.setInterval(()=>void ler(),30000),f=()=>void ler();window.addEventListener('focus',f);
  return()=>{live=false;window.clearInterval(t);window.removeEventListener('focus',f)};
 },[db]);
 if(!itens.length)return null;
 return <div className="epi-avisos">{itens.map(([n,texto,aba])=><button type="button" className="epi-aviso" key={aba} onClick={()=>{destino.aba=aba;open()}}><b>{n} · {texto}</b><small>Gerenciar →</small></button>)}</div>;
}
