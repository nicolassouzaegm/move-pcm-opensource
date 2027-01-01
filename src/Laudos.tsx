import {useNoHistorico} from './voltar';
import {Filtros,filtrosAtivos} from './ui/Filtros';
import {useCamada} from './voltar';
import {Aviso} from './Aviso';
import React,{useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Logo} from './Logo';
import {LaudoAvisos} from './LaudoAvisos';
import {FaixaPrioridades,ScopeBadge,type Prioridade} from './ui/index.ts';
import {addMonths,byDue,laudoLabels,laudoNoControle,laudoStatus,noticeKey,pendingNotices,type LaudoStatus} from './domain/laudos.mjs';

export type Laudo={id:string;client_name:string;service:string;executed_on:string|null;due_on:string|null;has_contract:boolean;notes:string|null;report_number:number|null;estimated:boolean;review_note:string|null};
type Draft=Omit<Laudo,'id'>&{id?:string};
const empty:Draft={client_name:'',service:'',executed_on:'',due_on:'',has_contract:true,notes:'',report_number:null,estimated:false,review_note:null};
const day=(s:string|null)=>s?s.split('-').reverse().join('/'):'—';
const civilToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date());

// hotel=true: controle da Manutenção. hotel=false: controle dos outros clientes, em Vendas.
function useLaudos(db:SupabaseClient,hotel:boolean){
 const [rows,setRows]=useState<Laudo[]|null>(null),[error,setError]=useState('');
 async function load(){const r=await db.from('laudos').select('id,client_name,service,executed_on,due_on,has_contract,notes,report_number,estimated,review_note').eq('hotel',hotel);if(r.error){setError('Não foi possível consultar os laudos. '+r.error.message);return}setError('');const today=civilToday();setRows((r.data as Laudo[]).filter(l=>hotel||laudoNoControle(l.due_on,today)).sort(byDue))}
 useEffect(()=>{void load()},[db,hotel]);
 return {rows,setRows,error,load};
}

// Aviso mostrado na tela Iniciar e na Central de alertas. `prioridades` põe a faixa da tela Iniciar acima dele, com a mesma consulta.
export function LaudoAlerts({db,open,prioridades}:{db:SupabaseClient;open:()=>void;prioridades?:Prioridade[]}){
 const {rows,error}=useLaudos(db,true);const today=civilToday();
 const alerts=(rows??[]).filter(l=>laudoStatus(l.due_on,today)!=='ok');
 const late=alerts.filter(l=>laudoStatus(l.due_on,today)==='late').length;
 const faixa=prioridades&&<FaixaPrioridades itens={[{nome:'Laudos vencidos',total:error?null:rows?late:undefined,nivel:'cuidado',escopo:<ScopeBadge>Hotéis</ScopeBadge>,abrir:open},...prioridades]}/>;
 if(!alerts.length)return faixa??null;
 return <>{faixa}<section className="panel laudo-alerts"><div className="list-tools"><h3>Laudos Hotéis: {late} vencido(s) · {alerts.length-late} vencendo</h3><button type="button" onClick={open}>Abrir laudos</button></div>
  <details><summary>Ver quais são</summary><ul>{alerts.map(l=>{const s=laudoStatus(l.due_on,today);return <li key={l.id}><span className={'prev-tag '+s}>{laudoLabels[s]}</span> <b>{l.client_name}</b> — {l.service} · {l.due_on?day(l.due_on):'sem data'}</li>})}</ul></details></section></>;
}

/** Quantos clientes (sem os hotéis) têm aviso de laudo para fazer. Falha de leitura conta como zero; a tela Laudos mostra o erro. */
export function useClientesParaAvisar(db:SupabaseClient,tela:string){
 const [total,setTotal]=useState(0);
 useEffect(()=>{let alive=true;void Promise.all([db.from('laudos').select('id,client_name,due_on,review_note').eq('hotel',false),db.from('laudo_avisos').select('laudo_id,due_on,stage').order('created_at',{ascending:false}).limit(1000)]).then(([l,a])=>{if(!alive||l.error||a.error)return;const done=new Set(a.data.map(n=>noticeKey(n.laudo_id,n.due_on,n.stage)));setTotal(new Set(pendingNotices(l.data.filter(x=>laudoNoControle(x.due_on,civilToday())),done,civilToday()).ready.map(x=>x.client_name)).size)});return()=>{alive=false}},[db,tela]);
 return total;
}

export function Laudos({db,hotel,filtro}:{db:SupabaseClient;hotel:boolean;filtro?:LaudoStatus}){
 const {rows,setRows,error,load}=useLaudos(db,hotel);
 const [filter,setFilter]=useNoHistorico<'all'|LaudoStatus>(filtro?null:'laudos-filter',filtro??'all'),[client,setClient]=useNoHistorico(filtro?null:'laudos-client',''),[search,setSearch]=useNoHistorico(filtro?null:'laudos-search',''),[draft,setDraft]=useState<Draft|null>(null),[saving,setSaving]=useState(false),[message,setMessage]=useState(''),[printing,setPrinting]=useState(false),[notices,setNoticesTab]=useState(false);
 const today=civilToday();const all=rows??[];
 const clients=[...new Set(all.map(l=>l.client_name))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const scoped=all.filter(l=>(!client||l.client_name===client)&&norm(l.client_name+' '+l.service+' '+(l.report_number??'')).includes(norm(search.trim())));
 const shown=scoped.filter(l=>filter==='all'||laudoStatus(l.due_on,today)===filter);
 const set=(patch:Partial<Draft>)=>setDraft(d=>d&&{...d,...patch});
 // Uma linha por vez: as células só abrem ao clicar em Editar (ou Novo laudo) e só gravam em Salvar.
 async function save(){
  if(!draft||saving)return;
  const before=draft.id?all.find(l=>l.id===draft.id):undefined;
  const values={client_name:draft.client_name.trim(),service:draft.service.trim(),executed_on:draft.executed_on||null,due_on:draft.due_on||null,has_contract:draft.has_contract,notes:draft.notes?.trim()||null,report_number:draft.report_number||null,estimated:!!before?.estimated&&before.due_on===(draft.due_on||null),review_note:before?.review_note??null};
  if(!values.client_name||!values.service){setMessage('Preencha o cliente e o serviço.');return}
  if(values.executed_on&&values.due_on&&values.due_on<values.executed_on){setMessage('O vencimento deve ser depois da execução.');return}
  if(!hotel&&!laudoNoControle(values.due_on,today)){setMessage('Este laudo venceu há mais de 90 dias e não entra no controle. Confira o vencimento.');return}
  setSaving(true);setMessage('');const id=draft.id;
  const r=id?await db.from('laudos').update({...values,updated_at:new Date().toISOString()}).eq('id',id).select('id'):await db.from('laudos').insert({...values,hotel}).select('id');
  setSaving(false);
  if(r.error||!r.data?.length){setMessage('Não foi possível salvar. Confira os dados e tente novamente.');return}
  setDraft(null);setMessage(id?'Alteração salva.':'Laudo incluído.');
  if(id)setRows(all=>all&&all.map(x=>x.id===id?{...x,...values}:x));else await load();
 }
 const keys=(e:React.KeyboardEvent)=>{if(e.key==='Enter'&&(e.target as HTMLElement).tagName!=='BUTTON'){e.preventDefault();void save()}if(e.key==='Escape')setDraft(null)};
 const editor=(d:Draft)=><tr key={d.id??'new'} className="laudo-new" onKeyDown={keys}>
    <td data-label="Cliente"><input className="cell" autoFocus aria-label="Cliente" placeholder="Cliente" list="laudo-clients" maxLength={120} value={d.client_name} onChange={e=>set({client_name:e.target.value})}/></td>
    <td data-label="Serviço"><input className="cell" aria-label="Serviço" placeholder="Serviço" maxLength={120} value={d.service} onChange={e=>set({service:e.target.value})}/></td>
    <td data-label="Execução"><input className="cell" type="date" aria-label="Execução" value={d.executed_on??''} onChange={e=>set({executed_on:e.target.value})}/></td>
    <td data-label="Vencimento"><input className="cell" type="date" aria-label="Vencimento" value={d.due_on??''} onChange={e=>set({due_on:e.target.value})}/><span className="laudo-quick">{[6,12].map(n=><button type="button" key={n} disabled={!d.executed_on} onClick={()=>set({due_on:addMonths(d.executed_on!,n)})}>+{n===12?'1 ano':'6 meses'}</button>)}</span></td>
    <td data-label="Situação"><span className={'prev-tag '+laudoStatus(d.due_on,today)}>{laudoLabels[laudoStatus(d.due_on,today)]}</span></td>
    <td data-label="Contrato"><select className="cell" aria-label="Contrato" value={d.has_contract?'sim':'nao'} onChange={e=>set({has_contract:e.target.value==='sim'})}><option value="sim">Sim</option><option value="nao">Não</option></select></td>
    <td data-label="Observação"><input className="cell" aria-label="Observação" placeholder="Observação" maxLength={1000} value={d.notes??''} onChange={e=>set({notes:e.target.value})}/><input className="cell" type="number" min={1} aria-label="Número do laudo" placeholder="Nº do laudo (ME)" value={d.report_number??''} onChange={e=>set({report_number:Number(e.target.value)||null})}/></td>
    <td className="laudo-buttons"><button type="button" disabled={saving} onClick={()=>void save()}>Salvar</button><button type="button" disabled={saving} onClick={()=>setDraft(null)}>Cancelar</button></td></tr>;
 // A linha em edição continua na tela mesmo que o filtro mude.
 const listed=draft?.id?all.filter(l=>l.id===draft.id||shown.includes(l)):shown;
 function edit(l:Laudo){setMessage('');setDraft({...l})}
 async function checked(l:Laudo){
  const r=await db.from('laudos').update({review_note:null,updated_at:new Date().toISOString()}).eq('id',l.id).select('id');
  if(r.error||!r.data?.length){setMessage('Não foi possível salvar.');return}
  setRows(all=>all&&all.map(x=>x.id===l.id?{...x,review_note:null}:x));
 }
 async function remove(l:Laudo){
  if(!window.confirm('Excluir o laudo "'+l.service+'" de '+l.client_name+'?'))return;
  const r=await db.from('laudos').delete().eq('id',l.id).select('id');
  if(r.error||!r.data?.length){setMessage('Não foi possível excluir.');return}
  setMessage('Laudo excluído.');setRows(all=>all&&all.filter(x=>x.id!==l.id));
 }
 const filters:['all'|LaudoStatus,string][]=[['all','Todos'],['late','Vencidos'],['wait','Vencendo'],['ok','Em dia']];
 const tabs=<div className="prev-filters laudo-tabs" role="group" aria-label="Laudos ou avisos"><button type="button" aria-pressed={!notices} onClick={()=>setNoticesTab(false)}>Laudos</button><button type="button" aria-pressed={notices} disabled={!!draft} onClick={()=>setNoticesTab(true)}>Avisos aos clientes</button></div>;
 if(notices)return <>{tabs}{rows?<LaudoAvisos db={db} rows={rows} today={today} reviewed={id=>setRows(all=>all&&all.map(x=>x.id===id?{...x,review_note:null}:x))}/>:<section className="panel"><p role={error?'alert':'status'}>{error||'Carregando…'}</p>{error&&<button type="button" onClick={()=>void load()}>Tentar de novo</button>}</section>}</>;
 const recorte=<p className="mv-recortes"><ScopeBadge>{hotel?'Hotéis':'Clientes de Vendas, sem hotéis; vencidos há até 90 dias'}</ScopeBadge></p>;
 return <>{!hotel&&tabs}{recorte}<section className="panel"><Filtros ativos={filtrosAtivos(client,search,filter!=='all')} limpar={()=>{setClient('');setSearch('');setFilter('all')}}><label>Cliente<select value={client} onChange={e=>setClient(e.target.value)}><option value="">Todos</option>{clients.map(c=><option key={c}>{c}</option>)}</select></label><label>Buscar<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cliente ou serviço"/></label>
   <div className="prev-filters" role="group" aria-label="Filtrar laudos">{filters.map(([key,label])=><button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label} ({key==='all'?scoped.length:scoped.filter(l=>laudoStatus(l.due_on,today)===key).length})</button>)}</div></Filtros>
   <div className="list-tools"><button type="button" className="report-primary" disabled={!!draft} onClick={()=>{setMessage('');setDraft({...empty,has_contract:hotel})}}>+ Novo laudo</button><button type="button" disabled={!shown.length} onClick={()=>setPrinting(true)}>Imprimir</button></div>
   {error&&<p role="alert">{error}</p>}<Aviso texto={message} className="aviso-simples" /></section>
  <section className="panel">{rows===null?error?<button type="button" onClick={()=>void load()}>Tentar de novo</button>:<p>Carregando…</p>:!listed.length&&!draft?<p>Nenhum laudo neste filtro.</p>:<><datalist id="laudo-clients">{clients.map(c=><option key={c} value={c}/>)}</datalist><table className="laudo-table"><colgroup><col style={{width:'15%'}}/><col style={{width:'17%'}}/><col style={{width:'11%'}}/><col style={{width:'11%'}}/><col style={{width:'8%'}}/><col style={{width:'7%'}}/><col/><col style={{width:'150px'}}/></colgroup><thead><tr><th>Cliente</th><th>Serviço</th><th>Execução</th><th>Vencimento</th><th>Situação</th><th>Contrato</th><th>Observação</th><th></th></tr></thead><tbody>
   {draft&&!draft.id&&editor(draft)}
   {listed.map(l=>{if(draft?.id===l.id)return editor(draft!);const s=laudoStatus(l.due_on,today);return <tr key={l.id} className={s}>
    <td data-label="Cliente">{l.client_name}</td><td data-label="Serviço">{l.service}</td>
    <td data-label="Execução">{day(l.executed_on)}</td><td data-label="Vencimento">{day(l.due_on)}{l.estimated&&<small className="muted"> estimado</small>}</td>
    <td data-label="Situação"><span className={'prev-tag '+s}>{laudoLabels[s]}</span></td>
    <td data-label="Contrato">{l.has_contract?'Sim':'Não'}</td>
    <td data-label="Observação">{[l.report_number&&'ME-'+String(l.report_number).padStart(4,'0'),l.notes].filter(Boolean).join(' · ')}{l.review_note&&<b className="laudo-doubt">Conferir: {l.review_note}{hotel&&<button type="button" onClick={()=>void checked(l)}>Conferido</button>}</b>}</td>
    <td className="laudo-buttons"><button type="button" disabled={!!draft} onClick={()=>edit(l)}>Editar</button><button type="button" disabled={!!draft} onClick={()=>void remove(l)}>Excluir</button></td></tr>})}
  </tbody></table></>}</section>
  {printing&&<LaudoReport rows={shown} title={filter==='all'?'Todos os laudos':'Laudos: '+filters.find(f=>f[0]===filter)![1].toLowerCase()} client={client} today={today} hotel={hotel} onClose={()=>setPrinting(false)}/>}
 </>;
}

function LaudoReport({rows,title,client,today,hotel,onClose}:{rows:Laudo[];title:string;client:string;today:string;hotel:boolean;onClose:()=>void}){
 useCamada(true,onClose);
 const groups=new Map<string,Laudo[]>();for(const l of [...rows].sort((a,b)=>a.client_name.localeCompare(b.client_name,'pt-BR')||byDue(a,b)))groups.set(l.client_name,[...(groups.get(l.client_name)??[]),l]);
 const count=(s:LaudoStatus)=>rows.filter(l=>laudoStatus(l.due_on,today)===s).length;
 const totals:[string,number,string][]=[['Laudos',rows.length,''],['Vencidos',count('late'),'late'],['Vencendo',count('wait'),'wait'],['Em dia',count('ok'),'ok']];
 return createPortal(<div className="pcm-os-layer" role="dialog" aria-modal="true" aria-label="Relatório de laudos"><div className="pcm-os-toolbar"><button type="button" onClick={onClose}>Fechar relatório</button><button type="button" onClick={()=>window.print()}>Imprimir / salvar PDF</button></div>
  <article className="pcm-os-print prev-report"><header className="os-head"><div><Logo print/><h1>CONTROLE DE LAUDOS{hotel?' HOTÉIS':''}</h1><p>{title}{client?' · '+client:''}</p></div><div className="os-head-right"><strong>Posição em {day(today)}</strong></div></header>
  <div className="prev-totals">{totals.map(([label,value,tone])=><div key={label} className={tone}><b>{value}</b><small>{label}</small></div>)}</div>
  <table><colgroup><col style={{width:'40%'}}/><col style={{width:'15%'}}/><col style={{width:'15%'}}/><col style={{width:'18%'}}/><col style={{width:'12%'}}/></colgroup><thead><tr><th>Serviço</th><th>Execução</th><th>Vencimento</th><th>Situação</th><th>Contrato</th></tr></thead>
  {[...groups].map(([name,list])=><tbody key={name}><tr className="prev-group"><th colSpan={5}>{name}</th></tr>{list.map(l=>{const s=laudoStatus(l.due_on,today);return <tr key={l.id}><td>{l.service}</td><td>{day(l.executed_on)}</td><td>{day(l.due_on)}</td><td><span className={'prev-tag '+s}>{laudoLabels[s]}</span></td><td>{l.has_contract?'Sim':'Não'}</td></tr>})}</tbody>)}</table>
  <footer>Acme Elevadores · MOVE GESTÃO</footer></article></div>,document.body);
}
