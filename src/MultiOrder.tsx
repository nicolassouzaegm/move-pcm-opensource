import {useCamada} from './voltar';
import {useValoresOs} from './composicao/OsValores';
import React,{useEffect,useState} from 'react';
import {OsSheet,company} from './OsSheet';
import {OsToolbar} from './OsToolbar';
import {documentName,orderNumber} from './domain/nome-arquivo.mjs';
import {createPortal} from 'react-dom';
import type {SupabaseClient} from '@supabase/supabase-js';
import {serviceStatusLabels} from './ServiceStatus';
import {byCode} from './domain/plan-import.mjs';
import {technicalLead,formatDocument,formatAddress,manufacturerParts} from './osData';
import type {HistoryAttendance} from './domain/history.mjs';

export type Picked={key:string;clientId:string;visitId?:string;history?:HistoryAttendance};
const states:Record<string,string>={running:'Funcionando',running_pending:'Funcionando com pendências',stopped:'Parado',planned_outage:'Parada programada'};
const safety:Record<string,string>={safe:'Condição segura no escopo avaliado',restricted:'Com restrições (ver fundamento)',unsafe:'Condição insegura — não liberar'};
const dt=(s:string)=>new Date(s).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const day=(s:string)=>s.split('-').reverse().join('/');
const hours=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+'h '+String(m%60).padStart(2,'0')+'min';
function Field({label,value}:{label:string;value?:React.ReactNode}){return value?<div className="os-field"><small>{label}</small><div style={{whiteSpace:'pre-wrap'}}>{value}</div></div>:null}

type Equipment={id:string;name:string;category?:string;asset:string|null;maker:string|null};
type Service={key:string;sort:string;title:string;equipment:Equipment;technician:string;start:string|null;end:string|null;minutes:number|null;date:string;doc?:any;history?:HistoryAttendance;images:{id:string;kind:string;url:string}[]};
type Data={client:{name:string;tax_document?:string|null;address?:string|null;city?:string|null;state?:string|null;postal_code?:string|null};services:Service[]};

export function MultiOrder({db,items,people,onClose}:{db:SupabaseClient;items:Picked[];people:(id:string)=>string;onClose:()=>void}){
 useCamada(true,onClose);
 const [data,D]=useState<Data|null>(null),[error,E]=useState('');
 useEffect(()=>{let live=true;const urls:string[]=[];async function load(){try{
  if(new Set(items.map(i=>i.clientId)).size!==1)throw Error('Selecione atendimentos de um único cliente.');
  const client=await db.from('clients').select('name,tax_document,address,city,state,postal_code').eq('id',items[0].clientId).single();if(client.error)throw client.error;
  const services:Service[]=[];
  for(const item of items){
   if(item.visitId){
    const r=await db.rpc('pcm_os_data',{p_visit:item.visitId});if(r.error)throw r.error;const d=r.data,v=d.visit;
    const remote=await db.from('signature_requests').select('signed_at').eq('visit_id',item.visitId).not('signed_at','is',null).maybeSingle();d.remote_signed_at=remote.data?.signed_at??null;
    const book=await db.from('visit_book_records').select('signed,resolved_at,resolution').eq('visit_id',item.visitId).maybeSingle();if(book.error)throw book.error;
    const notes=await db.from('visit_amendments').select('id,reason,correction,created_at').eq('visit_id',item.visitId).order('created_at');if(notes.error)throw notes.error;
    const images=[];for(const a of d.attachments){const f=await db.storage.from('pcm-attachments').download(a.path);if(f.error||!f.data)throw Error('Não foi possível recuperar todos os anexos.');const url=URL.createObjectURL(f.data);urls.push(url);const img=new Image();img.src=url;await img.decode();images.push({id:a.id,kind:a.kind,url})}
    services.push({key:item.key,sort:v.started_at,title:d.service,equipment:{id:v.equipment_id,name:d.equipment.name,category:d.equipment.category,asset:d.equipment.asset_code,maker:d.equipment.manufacturer_model},technician:d.technician,start:v.started_at,end:v.ended_at,minutes:Math.round((Date.parse(v.ended_at)-Date.parse(v.started_at))/60000),date:new Date(v.started_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}),doc:{...d,book:book.data,amendments:notes.data??[]},images});
   }else if(item.history){
    const a=item.history;const eq=a.equipmentIds.length?await db.from('equipment').select('id,name,asset_code,manufacturer_model').in('id',a.equipmentIds):{data:[],error:null};if(eq.error)throw eq.error;
    const list=(eq.data??[]) as {id:string;name:string;asset_code:string|null;manufacturer_model:string|null}[];
    for(const e of list.length?list:[{id:'',name:'Sem equipamento',asset_code:null,manufacturer_model:null}])services.push({key:item.key+e.id,sort:a.startedAt??a.date,title:a.activities.join(' + '),equipment:{id:e.id,name:e.name,asset:e.asset_code,maker:e.manufacturer_model},technician:a.executorIds.map(people).join(', '),start:a.startedAt,end:a.endedAt,minutes:a.startedAt&&a.endedAt?Math.round((Date.parse(a.endedAt)-Date.parse(a.startedAt))/60000):null,date:day(a.date),history:a,images:[]});
   }
  }
  services.sort((a,b)=>a.sort.localeCompare(b.sort));
  if(live)D({client:client.data,services});
 }catch(e){if(live)E(String((e as {message?:string}).message??e))}}void load();return()=>{live=false;urls.forEach(URL.revokeObjectURL)}},[db,items]);

 const valores=useValoresOs(db,(data?.services??[]).map(s=>({ref:s.history?'hist:'+s.history.id:'visit:'+s.doc.visit.id,titulo:s.title+' — '+s.date})));
 const equipment=[...new Map((data?.services??[]).filter(s=>s.equipment.id).map(s=>[s.equipment.id,s.equipment])).values()];
 const unique=(key:string)=>[...new Set((data?.services??[]).map(s=>s.doc?.review?.data?.[key]).filter(Boolean))].join(', ');
 // Cada tarefa com vários equipamentos é contada uma única vez no total de horas.
 const total=[...new Map((data?.services??[]).map(s=>[s.history?.auvoId??s.key,s.minutes??0])).values()].reduce((a,b)=>a+Number(b),0);
 const numbers=[...new Set((data?.services??[]).map(s=>s.history?.auvoId??orderNumber(s.doc.visit.id,s.doc.auvo_task_id)))];
 return createPortal(<div className="pcm-os-layer" role="dialog" aria-modal="true" aria-label="Ordem de serviço única"><OsToolbar extra={valores.seletor} versao={valores.modo} aviso={valores.aviso} ready={!!data&&valores.pronto} name={data?documentName('OS',data.client.name,numbers[0]+(numbers.length>1?' e mais '+(numbers.length-1):'')):''} onClose={onClose}/>
  {error&&<p role="alert" className="pcm-os-message">{error}</p>}{!data&&!error&&<p className="pcm-os-message">Montando a OS e carregando anexos…</p>}
  {data&&<OsSheet note="Ordem de serviço consolidada"><p className="os-kicker">REGISTRO TÉCNICO DE ATENDIMENTO</p><h1>Ordem de Serviço — {data.client.name}</h1><p className="os-status">REGISTRO DE ATENDIMENTO · Registro consolidado de {items.length} atendimentos</p>
   <h2>Identificação</h2><div className="os-grid"><Field label="Prestadora" value={company.name+' — CNPJ '+(unique('provider_cnpj')||company.cnpj)}/><Field label="Cliente" value={data.client.name}/><Field label="CNPJ / CPF do cliente" value={formatDocument(unique('client_cnpj')||data.client.tax_document)}/><Field label="Obra / endereço" value={unique('location')||formatAddress(data.client)}/><Field label="Responsável técnico" value={technicalLead}/><Field label="ART" value={unique('art')}/><Field label="Período" value={data.services[0].date+' a '+data.services[data.services.length-1].date}/><Field label="Tempo total trabalhado" value={total?hours(total):''}/></div>
   <h2>Equipamentos</h2>{equipment.map(e=>{const m=manufacturerParts(e.maker);return <div className="os-grid" key={e.id}><Field label="Equipamento" value={e.name+(e.category&&e.category!==e.name?' / '+e.category:'')}/><Field label="Fabricante" value={m.maker}/><Field label="Modelo" value={m.model}/><Field label="Nº de série / patrimônio" value={e.asset||'Não informado'}/></div>})}
   {data.services.map(s=>{const d=s.doc,v=d?.visit,h=s.history;const reviewed=!!d?.review&&d.review.visit_revision===v.revision;const f=d?.review?.data??{};const sign=s.images.find(a=>a.kind==='signature'),photos=s.images.filter(a=>a.kind==='photo');const installation=['Instalação','Desmontagem'].includes(s.title);return <section key={s.key}>
    <h2>{s.title} — {s.date}</h2><div className="os-grid"><Field label="Equipamento" value={equipment.length>1?s.equipment.name+' '+(s.equipment.asset??''):''}/><Field label="Executante" value={s.technician}/><Field label="Início" value={s.start?dt(s.start):''}/><Field label="Término" value={s.end?dt(s.end):''}/><Field label="Duração" value={s.minutes===null?'':hours(s.minutes)}/><Field label="Situação do serviço" value={h?h.situation:serviceStatusLabels[v.service_status]??'Finalizado'}/><Field label="Tarefa integrada" value={h?h.auvoId:d.auvo_task_id}/><Field label="Condição final" value={!installation&&v?states[v.final_state]:''}/></div>
    <Field label="Falha e diagnóstico" value={h?h.fault:v.fault_description}/><Field label="Serviço executado" value={h?h.description:v.description}/><Field label="Ensaios e verificações" value={f.tests}/><Field label="Peças utilizadas" value={h?h.partsUsed:v.parts_used}/><Field label="Peças necessárias" value={h?h.partsRequired:v.parts_required}/><Field label="Observações e pendências" value={h?h.pending:v.pending_description}/>
    {d?.items?.length>0&&<table><thead><tr><th>Atividade</th><th>Resultado</th></tr></thead><tbody>{[...d.items].sort((a:any,b:any)=>byCode(a.code,b.code)).map((i:any)=><tr key={i.id}><td>{i.code} — {i.description}</td><td>{i.result==='done'?'Realizada':'Não realizada'} {i.reason?'— '+i.reason:''}</td></tr>)}</tbody></table>}
    {reviewed&&<><Field label="Conclusão de segurança" value={safety[f.safety]}/><Field label="Fundamento e condições de segurança" value={f.safety_notes}/><Field label="Restrições / recomendações" value={f.restrictions}/></>}
    {d?.amendments?.map((a:any)=><Field key={a.id} label={'Retificação em '+dt(a.created_at)} value={a.reason+' — '+a.correction}/>)}
    {d?.book&&<Field label="Livro de registro do equipamento" value={d.book.signed?'Atendimento registrado e assinado no livro.':d.book.resolved_at?'Regularizado posteriormente — '+d.book.resolution:'Assinatura pendente. Será regularizada na próxima visita.'}/>}
    {sign&&<div className="os-sign"><small>Assinatura do representante do cliente</small><img src={sign.url} alt="Assinatura do representante do cliente"/>{d?.remote_signed_at&&<small>Assinada a distância, por link, em {new Date(d.remote_signed_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'})}.</small>}{f.signer&&<p>{[f.signer,f.signer_role].filter(Boolean).join(' — ')}</p>}</div>}
    {photos.length>0&&<div className="os-photos">{photos.map((a,i)=><figure key={a.id}><img src={a.url} alt={'Fotografia '+(i+1)}/><figcaption>Fotografia {i+1}</figcaption></figure>)}</div>}
   </section>})}
   {valores.secao}
   <p className="os-note">Funcionamento não implica condição segura. Esta OS não substitui ART, termo de entrega técnica, laudo de ensaio ou outros documentos exigíveis.</p></OsSheet>}
 </div>,document.body);
}
