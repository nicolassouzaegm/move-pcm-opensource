import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {cachedResult} from './offline';
import {lerAnexos,VerAnexos,type Anexo} from './AnexosSeguranca';
import {diaCivil} from './domain/calendario.mjs';
import {classificar,porConfirmar,SITUACOES,TIPOS,type Registro} from './domain/seguranca.mjs';

const br=(d:string)=>d.split('-').reverse().join('/');

/** O que a pessoa precisa confirmar ou renovar. O resto fica recolhido. A lista vale sem rede; confirmar precisa de conexão. */
export function MinhaSeguranca({db,owner}:{db:SupabaseClient;owner:string}){
 const [registros,setRegistros]=useState<Registro[]>([]),[falha,setFalha]=useState(false),[aviso,setAviso]=useState(''),[ocupado,setOcupado]=useState(false),[versao,setVersao]=useState(0);
 const [anexos,setAnexos]=useState<Anexo[]>([]);
 // Anexos precisam de conexão; a lista de registros não depende deles.
 useEffect(()=>{let vivo=true;lerAnexos(db).then(a=>{if(vivo&&Array.isArray(a))setAnexos(a)},()=>{});return()=>{vivo=false}},[db,owner]);
 useEffect(()=>{
  let vivo=true;
  async function carregar(){
   const r=await cachedResult(db,'my-safety',()=>db.from('safety_records').select('id,profile_id,kind,title,issued_on,expires_on,reference,note,acknowledged_at,voided_at,void_reason').eq('profile_id',owner).is('voided_at',null).order('id',{ascending:false}).limit(500));
   if(!vivo)return;
   if(r.error)setFalha(true);else{setRegistros((r.data??[]) as Registro[]);setFalha(false)}
  }
  void carregar();
  const voltar=()=>void carregar();
  window.addEventListener('online',voltar);window.addEventListener('focus',voltar);
  return()=>{vivo=false;window.removeEventListener('online',voltar);window.removeEventListener('focus',voltar)};
 },[db,owner,versao]);
 const confirmar=async(id:number)=>{
  setOcupado(true);
  const {error}=await db.rpc('pcm_acknowledge_safety_record',{p_id:id});
  setOcupado(false);setAviso(error?'Não foi possível confirmar. Confira a conexão e atualize.':'Recebimento confirmado.');setVersao(v=>v+1);
 };
 if(falha&&!registros.length)return <p role="alert">Não foi possível consultar os seus registros de segurança.</p>;
 const atuais=classificar(registros,diaCivil(Date.now())).filter(r=>r.situacao!=='substituido'&&r.situacao!=='anulado');
 if(!atuais.length)return null;
 const pendentes=atuais.filter(r=>porConfirmar(r)||r.situacao==='vencido'||r.situacao==='vencendo'),resto=atuais.filter(r=>!pendentes.includes(r));
 const item=(r:(typeof atuais)[number])=><li key={r.id}><b>{r.title}</b> <span>{TIPOS[r.kind]} · {br(r.issued_on)}{r.expires_on&&' · válido até '+br(r.expires_on)}</span>
  {(r.situacao==='vencido'||r.situacao==='vencendo')&&<small className="vence">{SITUACOES[r.situacao]}: avise a gestão.</small>}
  {porConfirmar(r)&&<div><button type="button" disabled={ocupado} onClick={()=>void confirmar(r.id)}>Confirmar recebimento</button></div>}
  <VerAnexos db={db} anexos={anexos.filter(a=>a.record_id===r.id)}/>
 </li>;
 return <section className="panel minha-seguranca" aria-label="Minha segurança do trabalho">
  <h3>Segurança do trabalho</h3>
  {aviso&&<p role="status">{aviso}</p>}
  {pendentes.length?<ul>{pendentes.map(item)}</ul>:<p>Nada pendente.</p>}
  {resto.length>0&&<details><summary>Em dia ({resto.length})</summary><ul>{resto.map(item)}</ul></details>}
 </section>;
}
