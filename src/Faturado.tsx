import {useState,type FormEvent} from 'react';
import type {Item} from './domain/fechamento.mjs';
import {diaCivil} from './domain/calendario.mjs';
import type {Marca} from './domain/faturado.mjs';

export type GravarMarca=(funcao:string,args:Record<string,unknown>,feito:string)=>Promise<boolean>;
const br=(d:string)=>d.split('-').reverse().join('/');

/** O que deste cliente já saiu em nota ou boleto e o que falta. Não emite nada. */
export function Faturado({clienteId,mes,itens,marcas,gravar}:{clienteId:string;mes:string;itens:Item[];marcas:Marca[];gravar:GravarMarca}){
 const [ref,setRef]=useState(''),[ocupado,setOcupado]=useState(false),[desfazer,setDesfazer]=useState<number|null>(null),[motivo,setMotivo]=useState('');
 const marcados=new Set(marcas.flatMap(m=>m.items)),falta=itens.filter(i=>!marcados.has(i.id));
 const enviar=async(e:FormEvent)=>{
  e.preventDefault();setOcupado(true);
  if(await gravar('pcm_mark_billed',{p_client:clienteId,p_month:mes,p_items:falta.map(i=>i.id),p_reference:ref.trim()},'Marcado como faturado.'))setRef('');
  setOcupado(false);
 };
 const confirmar=async(e:FormEvent)=>{
  e.preventDefault();setOcupado(true);
  if(await gravar('pcm_void_billing_mark',{p_id:desfazer,p_reason:motivo.trim()},'Marcação desfeita.')){setDesfazer(null);setMotivo('')}
  setOcupado(false);
 };
 return <div className="fec-faturado">
  {marcas.map(m=><p key={m.id}>Faturado: <b>{m.reference}</b> · {m.items.length} atendimento(s) · marcado em {br(diaCivil(m.created_at))} <button type="button" className="secondary-action" onClick={()=>{setDesfazer(m.id);setMotivo('')}}>Desfazer</button></p>)}
  {desfazer!==null&&marcas.some(m=>m.id===desfazer)&&<form className="ferr-form" onSubmit={confirmar}><label>Motivo para desfazer<input required maxLength={300} value={motivo} onChange={e=>setMotivo(e.target.value)}/></label><button type="submit" disabled={ocupado}>Confirmar</button><button type="button" className="secondary-action" onClick={()=>setDesfazer(null)}>Cancelar</button></form>}
  {falta.length>0&&<form className="ferr-form" onSubmit={enviar}>
   <label>Número da nota ou do boleto<input required maxLength={200} value={ref} onChange={e=>setRef(e.target.value)}/></label>
   <button type="submit" disabled={ocupado}>Marcar {falta.length===1?'1 atendimento':falta.length+' atendimentos'} como faturado{falta.length===1?'':'s'}</button>
  </form>}
 </div>;
}
