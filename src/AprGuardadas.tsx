import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {documentName} from './domain/nome-arquivo.mjs';
import type {Apr} from './domain/apr.mjs';

export type ConteudoApr={apr:Apr;pessoas:{id:string;name:string;active:boolean}[]};
type Linha={id:number;happened_on:string;place:string;activity:string;content:ConteudoApr};

export async function baixarApr({apr,pessoas}:ConteudoApr){
 const nome=documentName(apr.permissao?'APR e PT':'APR',apr.local,apr.data);
 const {aprPdf}=await import('./aprPdf');
 const url=URL.createObjectURL(await aprPdf(apr,pessoas,nome)),a=document.createElement('a');
 a.href=url;a.download=nome+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

/** APRs guardadas no sistema. Sem a tabela no banco, nada aparece. `versao` muda quando outra é guardada. */
export function AprGuardadas({db,versao}:{db:SupabaseClient;versao:number}){
 const [lista,setLista]=useState<Linha[]|'ausente'|'falha'|null>(null),[erro,setErro]=useState('');
 useEffect(()=>{
  let vivo=true;
  void db.from('safety_documents').select('id,happened_on,place,activity,content').order('id',{ascending:false}).limit(100).then(r=>{
   if(vivo)setLista(r.error?(['PGRST205','42P01'].includes(r.error.code)?'ausente':'falha'):(r.data??[]) as Linha[]);
  });
  return()=>{vivo=false};
 },[db,versao]);
 if(lista===null||lista==='ausente')return null;
 if(lista==='falha')return <p role="alert">Não foi possível consultar as APRs guardadas.</p>;
 return <details className="apr-guardadas"><summary>APRs guardadas ({lista.length})</summary>
  {erro&&<p role="alert">{erro}</p>}
  {lista.length===0?<p className="muted">Nenhuma APR guardada.</p>:<ul>{lista.map(l=><li key={l.id}>
   <b>{l.happened_on.split('-').reverse().join('/')} · {l.place}</b> <span>{l.activity}</span>
   <button type="button" className="secondary-action" onClick={()=>{setErro('');baixarApr(l.content).catch(()=>setErro('Não foi possível gerar o PDF. Tente novamente.'))}}>Baixar PDF</button>
  </li>)}</ul>}
 </details>;
}
