import {useEffect,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {diaCivil} from './domain/calendario.mjs';

const TIPOS={quase_acidente:'Quase acidente',condicao_insegura:'Condição insegura',incidente:'Incidente',acidente:'Acidente'};
type Ocorrencia={id:number;reported_by:string;happened_on:string;kind:keyof typeof TIPOS;place:string;description:string;immediate_action:string;closed_at:string|null;action_taken:string|null};
const br=(d:string)=>d.split('-').reverse().join('/');

/** Relato e acompanhamento. Enquanto a migração 044 não estiver no banco, nada aparece. O banco decide quem vê o quê. */
export function Ocorrencias({db,gestor,owner,nomes}:{db:SupabaseClient;gestor?:boolean;owner?:string;nomes?:Map<string,string>}){
 const hoje=diaCivil(Date.now());
 const [lista,setLista]=useState<Ocorrencia[]|'ausente'|'falha'|null>(null),[versao,setVersao]=useState(0),[aviso,setAviso]=useState(''),[ocupado,setOcupado]=useState(false);
 useEffect(()=>{
  let vivo=true;
  const base=db.from('safety_incidents').select('id,reported_by,happened_on,kind,place,description,immediate_action,closed_at,action_taken');
  void (owner?base.eq('reported_by',owner):base).order('id',{ascending:false}).limit(200).then(r=>{
   if(vivo)setLista(r.error?(['PGRST205','42P01'].includes(r.error.code)?'ausente':'falha'):(r.data??[]) as Ocorrencia[]);
  });
  return()=>{vivo=false};
 },[db,owner,versao]);
 if(lista===null||lista==='ausente')return null;
 const gravar=async(funcao:string,args:Record<string,unknown>,feito:string)=>{
  setOcupado(true);
  const {error}=await db.rpc(funcao,args);
  setOcupado(false);
  setAviso(!error?feito:error.code==='P0001'?error.message+'.':error.code==='23514'?'Descreva o que aconteceu com pelo menos 10 letras e informe o local.':'Não foi possível gravar. Confira a conexão.');
  if(!error)setVersao(v=>v+1);
  return !error;
 };
 const relatar=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const form=e.currentTarget,d=new FormData(form),t=(n:string)=>String(d.get(n)??'').trim();
  if(await gravar('pcm_report_incident',{p_happened:t('happened'),p_kind:t('incidente'),p_place:t('place'),p_description:t('description'),p_action:t('action')},'Ocorrência registrada. A gestão verá ao abrir a tela; não há aviso automático.'))form.reset();
 };
 const encerrar=(o:Ocorrencia)=>{const p=window.prompt('Providência tomada para encerrar a ocorrência:')?.trim();if(p)void gravar('pcm_close_incident',{p_id:o.id,p_action:p},'Ocorrência encerrada.')};
 const abertas=lista==='falha'?0:lista.filter(o=>!o.closed_at).length;
 return <section className="panel ocorrencias" aria-label="Ocorrências de segurança">
  <h3>Ocorrências de segurança{gestor&&abertas>0&&' ('+abertas+' em aberto)'}</h3>
  {aviso&&<p role="status">{aviso}</p>}
  <details><summary>+ Relatar ocorrência</summary><form className="ferr-form" onSubmit={relatar}>
   <label>Tipo<select name="incidente">{Object.entries(TIPOS).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
   <label>Data do ocorrido<input type="date" name="happened" required max={hoje} defaultValue={hoje}/></label>
   <label>Local<input name="place" required maxLength={160}/></label>
   <label>O que aconteceu<textarea name="description" required minLength={10} maxLength={1500} rows={3}/></label>
   <label>O que já foi feito (se houve)<input name="action" maxLength={500}/></label>
   <p className="muted">Não escreva dado de saúde. Em caso de acidente, avise a gestão por telefone: este registro não substitui a comunicação legal.</p>
   <button type="submit" disabled={ocupado}>Registrar</button>
  </form></details>
  {lista==='falha'?<p role="alert">Não foi possível consultar as ocorrências.</p>:lista.length===0?<p className="muted">Nenhuma ocorrência registrada.</p>:<ul>{lista.map(o=><li key={o.id}>
   <b>{TIPOS[o.kind]} · {br(o.happened_on)} · {o.place}</b>
   <p>{o.description}</p>
   <small>{gestor&&nomes&&'Relatado por '+(nomes.get(o.reported_by)??'pessoa não identificada')+'. '}{o.immediate_action&&'Já feito: '+o.immediate_action+'. '}{o.closed_at?'Encerrada: '+o.action_taken:'Em aberto'}</small>
   {gestor&&!o.closed_at&&<div><button type="button" disabled={ocupado} onClick={()=>encerrar(o)}>Encerrar</button></div>}
  </li>)}</ul>}
 </section>;
}
