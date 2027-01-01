import {useCallback,useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {todas} from '../Calendario';

export type Pedido={id:number;profile_id:string;item:string;status:'requested'|'waiting_stock'|'delivered'|'disputed'|'received'|'cancelled';origin:'request'|'direct';
 catalog_id:number|null;quantity:number;returned_qty:number;returnable:boolean;requested_at:string;ca:string|null;description:string|null;manufacturer:string|null;model:string|null;size:string|null;
 unit_id:number|null;unit_code:string|null;reason:string|null;note:string|null;delivery_date:string|null;delivered_at:string|null;delivered_by:string|null;received_at:string|null;received_by:string|null;
 dispute_reason:string|null;cancel_reason:string|null;receipt_hash:string|null};
export type Item={id:number;name:string;category:string;disposable:boolean;returnable:boolean;individual_control:boolean;inspection_required:boolean;ca_required:boolean;active:boolean};
export type Unidade={id:number;catalog_id:number;code:string;manufacturer:string;model:string;size:string;ca:string;state:string;holder_id:string|null;request_id:number|null};
export type Devolucao={id:number;request_id:number;profile_id:string;quantity:number;condition:string;reason:string;note:string;photo_path:string|null;status:'pending'|'confirmed'|'refused'|'disputed';
 requested_at:string;resolved_at:string|null;resolved_by:string|null;found_condition:string|null;received_quantity:number|null;destination:string|null;manager_note:string;justification:string|null;seen_at:string|null;by_manager:boolean};
export type Movimento={id:number;kind:string;catalog_id:number|null;unit_id:number|null;request_id:number|null;return_id:number|null;employee_id:string|null;from_state:string|null;to_state:string|null;quantity:number;note:string;actor:string;at:string};
export type Pessoa={id:string;name:string;active:boolean;role:string};

/** Sem a assinatura: a imagem só é baixada quando alguém pede para ver. */
export const COLUNAS_PEDIDO='id,profile_id,item,status,origin,catalog_id,quantity,returned_qty,returnable,requested_at,ca,description,manufacturer,model,size,unit_id,unit_code,reason,note,delivery_date,delivered_at,delivered_by,received_at,received_by,dispute_reason,cancel_reason,receipt_hash';
export const format=(d:string|null)=>d?new Date(d).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'—';
export const dia=(d:string)=>d.split('-').reverse().join('/');
export const mensagem=(e:unknown)=>String((e as {message?:string})?.message??e);
export const eTeste=(id:string)=>['0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002'].includes(id);
export const DADOS_MUDARAM='pcm-epi-mudou';

const ler=<T,>(db:SupabaseClient,tabela:string,colunas:string,ordem:string,dono?:[string,string])=>todas((a,b)=>{
 let q=db.from(tabela).select(colunas);
 for(const c of ordem.split(','))q=q.order(c);
 if(dono)q=q.eq(dono[0],dono[1]);
 return q.range(a,b);
}) as Promise<T[]>;

export type Dados={pedidos:Pedido[];catalogo:Item[];devolucoes:Devolucao[];unidades:Unidade[];saldos:any[];movimentos:Movimento[];pessoas:Pessoa[]};
const vazio:Dados={pedidos:[],catalogo:[],devolucoes:[],unidades:[],saldos:[],movimentos:[],pessoas:[]};

/** Com dono, lê só o que é da pessoa; sem dono, a visão da gestão (o banco decide o que cada um pode ler). */
export function useDados(db:SupabaseClient,dono?:string){
 const [dados,setDados]=useState<Dados>(vazio),[erro,setErro]=useState(''),[carregando,setCarregando]=useState(true);
 const vez=useRef(0);
 const carregar=useCallback(async()=>{
  const n=++vez.current;setCarregando(true);setErro('');
  try{
   const [pedidos,catalogo,devolucoes,unidades,saldos,movimentos,pessoas]=await Promise.all([
    ler<Pedido>(db,'epi_requests',COLUNAS_PEDIDO,'id',dono?['profile_id',dono]:undefined),
    ler<Item>(db,'pcm_epi_catalog','*','category,name,id'),
    ler<Devolucao>(db,'pcm_epi_returns','*','id',dono?['profile_id',dono]:undefined),
    dono?[]:ler<Unidade>(db,'pcm_epi_units','*','id'),
    dono?[]:ler<any>(db,'pcm_epi_balances','*','catalog_id,state'),
    dono?[]:ler<Movimento>(db,'pcm_epi_movements','*','id'),
    dono?[]:ler<Pessoa>(db,'profiles','id,name,active,role','name,id'),
   ]);
   if(n===vez.current)setDados({pedidos:[...pedidos].sort((a,b)=>b.requested_at.localeCompare(a.requested_at)||b.id-a.id),catalogo,devolucoes,unidades,saldos,movimentos,pessoas});
  }catch(e){if(n===vez.current)setErro(mensagem(e))}finally{if(n===vez.current)setCarregando(false)}
 },[db,dono]);
 useEffect(()=>{void carregar();const f=()=>void carregar();window.addEventListener('focus',f);window.addEventListener('online',f);return()=>{window.removeEventListener('focus',f);window.removeEventListener('online',f)}},[carregar]);
 return {...dados,erro,carregando,carregar};
}

/** Chama uma função do banco uma vez por vez, informa o resultado e relê. */
export function useAcao(db:SupabaseClient,reler:()=>Promise<void>){
 const [ocupado,setOcupado]=useState(false),[aviso,setAviso]=useState('');
 const rodando=useRef(false),chave=useRef<{de:string;id:string}|null>(null);
 async function agir(funcao:string,args:Record<string,unknown>,feito:string,comChave=false){
  if(rodando.current)return false;rodando.current=true;setOcupado(true);setAviso('');
  try{
   // A mesma operação repetida (conexão caiu) usa a mesma chave; qualquer mudança no que se envia gera outra.
   if(comChave){const de=funcao+JSON.stringify(args);if(chave.current?.de!==de)chave.current={de,id:crypto.randomUUID()};args={p_key:chave.current.id,...args}}
   const r=await db.rpc(funcao,args);if(r.error)throw r.error;
   chave.current=null;setAviso(feito);await reler();window.dispatchEvent(new Event(DADOS_MUDARAM));return true;
  }catch(e){setAviso(mensagem(e));return false}
  finally{rodando.current=false;setOcupado(false)}
 }
 return {agir,ocupado,aviso,setAviso};
}
