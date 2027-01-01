import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {STATUS} from '../domain/epi.mjs';
import {descricaoEpi} from '../domain/ficha.mjs';
import {dia,format,mensagem,type Pedido} from './dados';

export function Assinatura({db,id}:{db:SupabaseClient;id:number}){
 const [imagem,setImagem]=useState(''),[integro,setIntegro]=useState<boolean|null>(null),[erro,setErro]=useState(''),[lendo,setLendo]=useState(false);
 async function ver(){
  if(imagem){setImagem('');return}setLendo(true);setErro('');
  try{
   const r=await db.from('epi_requests').select('signature_png').eq('id',id).single();if(r.error)throw r.error;if(!r.data?.signature_png)throw Error('Assinatura indisponível');
   const v=await db.rpc('pcm_epi_verify',{p_id:id});setIntegro(v.error?null:v.data);setImagem(r.data.signature_png);
  }catch(e){setErro(mensagem(e))}finally{setLendo(false)}
 }
 return <div><button type="button" className="secondary-action" disabled={lendo} onClick={()=>void ver()}>{imagem?'Ocultar assinatura':lendo?'Carregando…':'Ver assinatura'}</button>
  {erro&&<p role="alert">{erro}</p>}
  {imagem&&<><img className="epi-receipt" src={imagem} alt="Assinatura de recebimento do EPI"/><small>{integro===true?'Integridade conferida: o recibo é o mesmo que foi assinado.':integro===false?'Atenção: o recibo não confere com o que foi assinado.':'Recibo sem selo de integridade (anterior ao controle).'}</small></>}</div>
}
export const Selo=({status}:{status:Pedido['status']})=><span className={'epi-status '+status}>{STATUS[status]}</span>;

/** O que identifica a entrega, igual para quem entrega e para quem recebe. */
export function Detalhes({p}:{p:Pedido}){
 const linhas=[[p.ca&&'CA '+p.ca,p.unit_code&&'Identificação '+p.unit_code,'Qtd. '+p.quantity],[p.manufacturer,p.model,p.size&&'Tam. '+p.size,p.description],[p.delivery_date?'Entrega em '+dia(p.delivery_date):p.delivered_at&&'Entrega em '+format(p.delivered_at),p.reason!=='Outros'&&p.reason]];
 return <>{linhas.map((l,i)=>{const t=l.filter(Boolean).join(' · ');return t?<small key={i}>{t}</small>:null})}{p.note&&<small>Obs.: {p.note}</small>}</>;
}
export const nomeDe=(p:Pedido)=>descricaoEpi({item:p.item,unit_code:p.unit_code});
