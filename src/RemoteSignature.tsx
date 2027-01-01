import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {SignaturePad} from './SignaturePad';
import {Logo} from './Logo';

type Info={client:string;equipment:string;service:string;date:string;description:string};
const day=(s:string)=>new Date(s).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
async function call(db:SupabaseClient,body:Record<string,string>){
 const r=await db.functions.invoke('pcm-signature',{body});
 if(r.error||!r.data)throw Error('Sem conexão com o sistema. Tente novamente.');
 if(r.data.error)throw Error(r.data.error);
 return r.data;
}

// Gestão: cria o link para o cliente assinar no próprio celular.
export function SignatureLink({db,visit}:{db:SupabaseClient;visit:string}){
 const [link,L]=useState(''),[message,M]=useState(''),[busy,B]=useState(false);
 async function create(){B(true);M('');L('');
  try{const r=await call(db,{action:'create',visit});if(r.signed)M('Este atendimento já tem a assinatura do cliente.');else L(location.origin+'/#assinar/'+r.token)}
  catch(e){M(e instanceof Error?e.message:'Não foi possível criar o link.')}finally{B(false)}}
 async function copy(){try{await navigator.clipboard.writeText(link);M('Link copiado.')}catch{M('Selecione o link e copie.')}}
 return <><button type="button" disabled={busy} onClick={()=>void create()}>Pedir assinatura</button>
  {(link||message)&&<div className="sign-link">{link&&<><input readOnly aria-label="Link de assinatura" value={link} onFocus={e=>e.target.select()}/><button type="button" onClick={()=>void copy()}>Copiar link</button><a href={'https://wa.me/?text='+encodeURIComponent('Acme Elevadores — assine o atendimento pelo link: '+link)} target="_blank" rel="noreferrer">Enviar por WhatsApp</a><small>Vale por 7 dias e para uma única assinatura.</small></>}{message&&<p role="status">{message}</p>}</div>}</>;
}

// Cliente: abre pelo link, sem login, direto na tela de assinatura.
export function RemoteSign({db,token}:{db:SupabaseClient|null;token:string}){
 const [info,I]=useState<Info|null>(null),[image,S]=useState<string|null>(null),[state,T]=useState<'loading'|'ready'|'sending'|'done'>('loading'),[error,E]=useState('');
 useEffect(()=>{if(!db){E('Sistema indisponível.');return}let live=true;void call(db,{action:'info',token}).then(r=>{if(!live)return;if(r.signed)T('done');else{I(r as Info);T('ready')}}).catch(e=>{if(live)E(e.message)});return()=>{live=false}},[db,token]);
 async function send(png:string|null){S(png);if(!png||!db)return;T('sending');E('');
  try{await call(db,{action:'sign',token,image:png});T('done')}catch(e){E(e instanceof Error?e.message:'Não foi possível enviar.');T('ready')}}
 return <main className="login remote-sign"><h1 className="brand"><Logo/></h1>
  {error&&<p role="alert">{error}</p>}
  {state==='done'?<p role="status"><strong>Assinatura recebida. Obrigado!</strong></p>:state==='sending'?<p role="status">Enviando…</p>:!info?!error&&<p>Carregando…</p>:<>
   <p><strong>{info.client}</strong><br/>{info.equipment}<br/>{info.service} · {day(info.date)}</p>
   {info.description&&<p className="remote-description">{info.description}</p>}
   <SignaturePad value={image} autoOpen remote subtitle={[info.client,info.equipment,info.service,day(info.date)].filter(Boolean).join(' · ')} onChange={png=>void send(png)}/>
   {image&&error&&<button type="button" onClick={()=>void send(image)}>Enviar de novo</button>}</>}
 </main>;
}
