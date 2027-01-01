import {Filtros,filtrosAtivos} from './ui/Filtros';
import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Laudo} from './Laudos';
import {byDue,noticeKey,noticeLabels,noticeMessage,noticeStage,pendingNotices,whatsappNumber,type NoticeStage} from './domain/laudos.mjs';

type Contact={client_name:string;phone:string|null;email:string|null;notes:string|null};
type Notice={laudo_id:string;due_on:string;stage:string;result:string;created_at:string};
type Pending=Laudo&{stage:NoticeStage};
const day=(s:string|null)=>s?s.slice(0,10).split('-').reverse().join('/'):'—';
const tone=(s:NoticeStage)=>s==='60'?'ok':s==='late'?'late':'wait';
const stages:NoticeStage[]=['7','30','60','late'];

// Mensagens prontas por cliente. O PCM não envia nada: abre o WhatsApp ou o e-mail do gestor, que confere e envia.
export function LaudoAvisos({db,rows,today,reviewed}:{db:SupabaseClient;rows:Laudo[];today:string;reviewed:(id:string)=>void}){
 const [notices,setNotices]=useState<Notice[]|null>(null),[contacts,setContacts]=useState<Contact[]>([]),[error,setError]=useState(''),[message,setMessage]=useState(''),[stage,setStage]=useState<'all'|NoticeStage>('all'),[search,setSearch]=useState(''),[busy,setBusy]=useState(false);
 async function load(){const [a,c]=await Promise.all([db.from('laudo_avisos').select('laudo_id,due_on,stage,result,created_at').order('created_at',{ascending:false}).limit(1000),db.from('laudo_contatos').select('client_name,phone,email,notes')]);if(a.error||c.error){setError('Não foi possível consultar os avisos.');return}setError('');setNotices(a.data as Notice[]);setContacts(c.data as Contact[])}
 useEffect(()=>{void load()},[db]);
 if(error)return <section className="panel"><p role="alert">{error}</p><button type="button" onClick={()=>{setError('');void load()}}>Tentar de novo</button></section>;
 if(!notices)return <section className="panel"><p>Carregando…</p></section>;
 const done=new Set(notices.map(n=>noticeKey(n.laudo_id,n.due_on,n.stage)));
 const {ready,review}=pendingNotices(rows,done,today);
 const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const match=(l:Pending)=>norm(l.client_name+' '+l.service).includes(norm(search.trim()));
 const found=ready.filter(match),shown=found.filter(l=>stage==='all'||l.stage===stage),doubts=review.filter(l=>match(l)&&(stage==='all'||l.stage===stage));
 const groups=new Map<string,Pending[]>();for(const l of [...shown].sort(byDue))groups.set(l.client_name,[...(groups.get(l.client_name)??[]),l]);
 // Quem tem laudo a vencer vem antes de quem só tem vencido.
 const next=(list:Pending[])=>list.find(l=>l.stage!=='late')?.due_on??'9999';
 const ordered=[...groups].sort((a,b)=>next(a[1]).localeCompare(next(b[1]))||b[1].length-a[1].length);
 async function record(list:Pending[],result:'sent'|'skipped',text:string|null){
  setBusy(true);setMessage('');
  const r=await db.from('laudo_avisos').upsert(list.map(l=>({laudo_id:l.id,due_on:l.due_on,stage:l.stage,result,message:text})),{onConflict:'laudo_id,due_on,stage',ignoreDuplicates:true});
  setBusy(false);if(r.error){setMessage('Não foi possível registrar. Tente novamente.');return}
  setMessage(result==='sent'?'Aviso registrado.':'Tirado da lista de avisos.');await load();
 }
 async function undo(n:Notice){const r=await db.from('laudo_avisos').delete().eq('laudo_id',n.laudo_id).eq('due_on',n.due_on).eq('stage',n.stage);if(r.error){setMessage('Não foi possível desfazer.');return}setMessage('Aviso voltou para a lista.');await load()}
 async function saveContact(c:Contact){const r=await db.from('laudo_contatos').upsert({...c,updated_at:new Date().toISOString()});if(r.error){setMessage('Não foi possível salvar o contato.');return}setMessage('Contato salvo.');setContacts(all=>[...all.filter(x=>x.client_name!==c.client_name),c])}
 async function confirm(l:Pending){const r=await db.from('laudos').update({review_note:null,updated_at:new Date().toISOString()}).eq('id',l.id).select('id');if(r.error||!r.data?.length){setMessage('Não foi possível salvar.');return}reviewed(l.id)}
 const byId=new Map(rows.map(l=>[l.id,l]));const history=notices.filter(n=>byId.has(n.laudo_id)).slice(0,50);
 return <><section className="panel"><p className="muted">O Move Gestão não envia nada sozinho. Escolha os laudos, confira a mensagem e envie você mesmo pelo WhatsApp ou e-mail. Depois toque em "Já avisei".</p>
   <Filtros ativos={filtrosAtivos(search,stage!=='all')} limpar={()=>{setSearch('');setStage('all')}}><label>Buscar<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cliente ou serviço"/></label>
   <div className="prev-filters" role="group" aria-label="Filtrar avisos"><button type="button" aria-pressed={stage==='all'} onClick={()=>setStage('all')}>Todos ({found.length})</button>{stages.map(s=><button type="button" key={s} aria-pressed={stage===s} onClick={()=>setStage(s)}>{noticeLabels[s]} ({found.filter(l=>l.stage===s).length})</button>)}</div></Filtros>
   {message&&<p role="status">{message}</p>}</section>
  {!ordered.length&&<section className="panel"><p>Nenhum aviso para fazer neste filtro.</p></section>}
  {ordered.map(([name,list])=><ClientNotice key={name+stage} name={name} list={list} contact={contacts.find(c=>c.client_name===name)} busy={busy} record={record} saveContact={saveContact}/>)}
  {!!doubts.length&&<section className="panel"><details className="laudo-review"><summary>Conferir antes de avisar ({doubts.length})</summary><ul>{doubts.map(l=><li key={l.id}><span className={'prev-tag '+tone(l.stage)}>{noticeLabels[l.stage]}</span> <b>{l.client_name}</b> · {l.service} · {day(l.due_on)}<small>{l.review_note}</small><button type="button" onClick={()=>void confirm(l)}>Está certo, liberar aviso</button></li>)}</ul></details></section>}
  {!!history.length&&<section className="panel"><details className="laudo-review"><summary>Últimos avisos registrados ({history.length})</summary><ul>{history.map(n=>{const l=byId.get(n.laudo_id)!;return <li key={noticeKey(n.laudo_id,n.due_on,n.stage)}>{day(n.created_at)} · {n.result==='sent'?'Avisado':'Não avisar'} · <b>{l.client_name}</b> · {l.service}<button type="button" onClick={()=>void undo(n)}>Desfazer</button></li>})}</ul></details></section>}
 </>;
}

function ClientNotice({name,list,contact,busy,record,saveContact}:{name:string;list:Pending[];contact?:Contact;busy:boolean;record:(l:Pending[],r:'sent'|'skipped',t:string|null)=>Promise<void>;saveContact:(c:Contact)=>Promise<void>}){
 const [off,setOff]=useState<Set<string>>(new Set()),[edited,setEdited]=useState<string|null>(null),[phone,setPhone]=useState(contact?.phone??''),[email,setEmail]=useState(contact?.email??''),[copied,setCopied]=useState('');
 const chosen=list.filter(l=>!off.has(l.id));const text=edited??noticeMessage(chosen);const whats=whatsappNumber(phone);
 const toggle=(id:string)=>{setEdited(null);setOff(old=>{const n=new Set(old);n.has(id)?n.delete(id):n.add(id);return n})};
 const changed=phone.trim()!==(contact?.phone??'')||email.trim()!==(contact?.email??'');const mail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
 const count=(s:NoticeStage)=>list.filter(l=>l.stage===s).length;
 async function copy(){try{await navigator.clipboard.writeText(text);setCopied('Mensagem copiada.')}catch{setCopied('Selecione o texto e copie.')}}
 return <section className="panel laudo-notice"><details><summary><b>{name}</b> {stages.filter(s=>count(s)).map(s=><span key={s} className={'prev-tag '+tone(s)}>{noticeLabels[s]}: {count(s)}</span>)}</summary>
  <ul className="laudo-pick">{list.map(l=><li key={l.id}><label><input type="checkbox" checked={!off.has(l.id)} onChange={()=>toggle(l.id)}/><span>{l.service} · {day(l.due_on)}{l.estimated?' (estimado)':''}</span></label></li>)}</ul>
  <div className="pcm-filters"><label>Telefone<input type="tel" maxLength={60} value={phone} onChange={e=>setPhone(e.target.value)}/></label><label>E-mail<input type="email" maxLength={200} value={email} onChange={e=>setEmail(e.target.value)}/></label>{changed&&<button type="button" onClick={()=>void saveContact({client_name:name,phone:phone.trim()||null,email:email.trim()||null,notes:contact?.notes??null})}>Salvar contato</button>}</div>
  {contact?.notes&&<p className="muted">{contact.notes}</p>}{whats?.landline&&<p className="muted">É telefone fixo: pode não ter WhatsApp.</p>}
  <label>Mensagem<textarea rows={Math.min(14,text.split('\n').length+1)} value={text} onChange={e=>setEdited(e.target.value)}/></label>
  <div className="laudo-send">{chosen.length>0&&whats&&<a className="report-primary" href={'https://wa.me/'+whats.number+'?text='+encodeURIComponent(text)} target="_blank" rel="noreferrer">Abrir no WhatsApp</a>}{chosen.length>0&&mail&&<a href={'mailto:'+encodeURIComponent(email.trim())+'?subject='+encodeURIComponent('Renovação de laudos - Acme Elevadores')+'&body='+encodeURIComponent(text)}>Abrir no e-mail</a>}<button type="button" disabled={!chosen.length} onClick={()=>void copy()}>Copiar mensagem</button><button type="button" disabled={busy||!chosen.length} onClick={()=>void record(chosen,'sent',text)}>Já avisei</button><button type="button" disabled={busy||!chosen.length} onClick={()=>void record(chosen,'skipped',null)}>Não avisar</button></div>{copied&&<p role="status">{copied}</p>}
 </details></section>;
}
