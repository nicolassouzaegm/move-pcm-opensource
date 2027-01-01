import {useEffect,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {diaCivil} from './domain/calendario.mjs';

/** Pedido neutro: não oferece nada em troca nem filtra quem está satisfeito. */
export const mensagemDeAvaliacao=(link:string)=>'Olá! Aqui é da Acme Elevadores. Se puder, conte no Google como foi o nosso atendimento. A sua opinião sincera, qualquer que seja, ajuda muito: '+link;

type Estado={link:string;ultimo:string}|'falha'|null;

/** Sem a tabela no banco, nada aparece. O sistema não envia: copia a mensagem e anota o dia. */
export function AvaliacaoGoogle({db,clienteId}:{db:SupabaseClient;clienteId:string}){
 const [estado,setEstado]=useState<Estado>(null),[versao,setVersao]=useState(0),[link,setLink]=useState(''),[trocando,setTrocando]=useState(false),[aviso,setAviso]=useState(''),[texto,setTexto]=useState(''),[ocupado,setOcupado]=useState(false);
 useEffect(()=>{let vale=true;Promise.all([
  db.from('review_settings').select('link').limit(1),
  db.from('review_requests').select('requested_at').eq('client_id',clienteId).order('id',{ascending:false}).limit(1),
 ]).then(([a,p])=>{
  if(!vale)return;
  const erro=a.error??p.error;
  if(erro)setEstado(['PGRST205','42P01'].includes(erro.code)?null:'falha');
  else setEstado({link:(a.data?.[0] as {link:string}|undefined)?.link??'',ultimo:(p.data?.[0] as {requested_at:string}|undefined)?.requested_at??''});
 },()=>{if(vale)setEstado('falha')});return()=>{vale=false}},[db,clienteId,versao]);
 if(estado===null)return null;
 if(estado==='falha')return <p role="alert">Não foi possível consultar os pedidos de avaliação.</p>;
 const salvarLink=async(e:FormEvent)=>{
  e.preventDefault();setOcupado(true);setAviso('');
  const {error}=await db.rpc('pcm_set_review_link',{p_link:link.trim()});
  if(error)setAviso(error.code==='P0001'?error.message+'.':'Não foi possível guardar o link.');else{setTrocando(false);setVersao(v=>v+1)}
  setOcupado(false);
 };
 const hoje=diaCivil(Date.now()),dia=estado.ultimo?diaCivil(estado.ultimo):'';
 const copiar=async()=>{
  if(dia&&dia!==hoje&&!window.confirm('Este cliente já recebeu o pedido em '+dia.split('-').reverse().join('/')+'. Pedir de novo?'))return;
  setOcupado(true);setAviso('');setTexto('');
  const m=mensagemDeAvaliacao(estado.link);
  try{await navigator.clipboard.writeText(m)}catch{setTexto(m)}
  const {error}=await db.rpc('pcm_record_review_request',{p_client:clienteId,p_again:!!dia});
  setAviso(error?'Não foi possível anotar o pedido. Confira a conexão.':'Pedido anotado. Cole a mensagem na conversa com o cliente.');
  setVersao(v=>v+1);setOcupado(false);
 };
 return <details className="avaliacao"><summary>Avaliação no Google{dia&&' · pedida em '+dia.split('-').reverse().join('/')}</summary>
  {!estado.link||trocando?<form className="reg-form" onSubmit={salvarLink}><label>Link de avaliação da empresa no Google<input type="url" required placeholder="https://" value={link} onChange={e=>setLink(e.target.value)}/></label><button type="submit" disabled={ocupado}>Guardar link</button>{trocando&&<button type="button" className="reg-secondary" onClick={()=>setTrocando(false)}>Cancelar</button>}</form>
  :<><button type="button" className="reg-secondary" disabled={ocupado} onClick={()=>void copiar()}>Copiar pedido de avaliação</button> <button type="button" className="reg-secondary" onClick={()=>{setLink(estado.link);setTrocando(true)}}>Trocar o link</button></>}
  {aviso&&<p role="status">{aviso}</p>}
  {texto&&<label>Copie a mensagem<textarea rows={4} readOnly value={texto}/></label>}
  <p className="muted">Nada é enviado pelo sistema.</p>
 </details>;
}
