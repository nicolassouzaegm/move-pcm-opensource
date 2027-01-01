import {Filtros,filtrosAtivos} from './ui/Filtros';
import {useCamada} from './voltar';
import React,{useEffect,useState} from 'react';
import {Logo} from './Logo';
import {createPortal} from 'react-dom';
import type {SupabaseClient} from '@supabase/supabase-js';
import {HistoryEntry} from './history';
import {technicalLead,formatDocument,formatAddress,manufacturerParts} from './osData';
import {OrderService} from './OrderService';
import {serviceStatusLabels} from './ServiceStatus';
import {VisitActions} from './VisitActions';
import {durationHours,type HistoryAttendance} from './domain/history.mjs';

export type BoardRow={id:string;total:number;done:number;late:number;status:string;visitIds:string[];historyIds:string[];days?:number|null;completedAt?:string|null};
type Props={db:SupabaseClient;rows:BoardRow[];history:HistoryAttendance[];equipment:(id:string)=>string;people:(id:string)=>string;month:string;client?:string;info:(id:string)=>EquipmentInfo};
export type EquipmentInfo={client:string;name:string;code:string};
type Filter='all'|'done'|'pending';
const filters:[Filter,string][]=[['all','Todas'],['done','Concluídas'],['pending','Pendentes']];
const dt=(s:string)=>new Date(s).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'});
const day=(s:string)=>s.split('-').reverse().join('/');

export function PreventiveBoard({db,rows,history,equipment,people,month,client,info}:Props){
 const [open,setOpen]=useState<BoardRow|null>(null),[filter,setFilter]=useState<Filter>('all'),[printing,setPrinting]=useState(false);
 const sorted=[...rows].sort((a,b)=>equipment(a.id).localeCompare(equipment(b.id),'pt-BR'));
 const done=sorted.filter(r=>r.status==='Concluída');
 const pending=sorted.filter(r=>r.status!=='Concluída').sort((a,b)=>Number(b.late>0)-Number(a.late>0));
 const showDone=filter!=='pending',showPending=filter!=='done';
 return <><Filtros rotulo="Situação" ativos={filtrosAtivos(filter!=='all')} limpar={()=>{setFilter('all');setOpen(null)}}><div className="prev-filters" role="group" aria-label="Filtrar preventivas">{filters.map(([key,label])=><button type="button" key={key} aria-pressed={filter===key} onClick={()=>{setFilter(key);setOpen(null)}}>{label} ({key==='done'?done.length:key==='pending'?pending.length:rows.length})</button>)}</div></Filtros><div className="list-tools"><button type="button" className="report-primary" onClick={()=>setPrinting(true)}>Imprimir relatório</button></div>
 <div className={'prev-board'+(filter==='all'?'':' single')}>
  {showDone&&<section className="prev-column prev-done"><h4>Concluídas <span>{done.length}</span></h4>{done.map(r=><button type="button" key={r.id} className="prev-item" onClick={()=>setOpen(r)}><b>{equipment(r.id)}</b><small>Ver lançamento e OS ›</small></button>)}{!done.length&&<p>Nenhuma concluída.</p>}</section>}
  {showPending&&<section className="prev-column prev-pending"><h4>Pendentes <span>{pending.length}</span></h4>{pending.map(r=><div key={r.id} className={'prev-item'+((r.days??0)>30?' over30':'')}><b>{equipment(r.id)}</b><small className={r.late?'pcm-danger':undefined}>{r.status}{r.total>1?' · '+r.done+' de '+r.total+' atividades':''}</small>{(r.days??0)>30&&<small className="late30">⚠ {r.days} dias desde a última preventiva</small>}</div>)}{!pending.length&&<p>Nenhuma pendente.</p>}</section>}
 </div>{printing&&<Report rows={[...(showDone?done:[]),...(showPending?pending:[])]} title={filter==='done'?'Preventivas concluídas':filter==='pending'?'Preventivas pendentes':'Preventivas concluídas e pendentes'} month={month} client={client} info={info} onClose={()=>setPrinting(false)}/>}{open&&<Launch db={db} row={open} history={history} title={equipment(open.id)} equipment={equipment} people={people} onClose={()=>setOpen(null)}/>}</>;
}

// Relatório impresso com as mesmas linhas do filtro escolhido na tela, agrupadas por cliente.
function Report({rows,title,month,client,info,onClose}:{rows:BoardRow[];title:string;month:string;client?:string;info:(id:string)=>EquipmentInfo;onClose:()=>void}){
 useCamada(true,onClose);
 const concluded=rows.filter(r=>r.status==='Concluída').length,late=rows.filter(r=>r.status==='Atrasada').length;
 const groups=new Map<string,{row:BoardRow;item:EquipmentInfo}[]>();
 for(const x of rows.map(row=>({row,item:info(row.id)})).sort((a,b)=>a.item.client.localeCompare(b.item.client,'pt-BR')||(a.item.name+a.item.code).localeCompare(b.item.name+b.item.code,'pt-BR',{numeric:true})))groups.set(x.item.client,[...(groups.get(x.item.client)??[]),x]);
 const totals:[string,string|number,string][]=[['Equipamentos',rows.length,''],['Concluídas',concluded,'ok'],['Pendentes',rows.length-concluded,'wait'],['Atrasadas',late,'late'],['Conclusão',rows.length?Math.round(100*concluded/rows.length)+'%':'—','']];
 return createPortal(<div className="pcm-os-layer" role="dialog" aria-modal="true" aria-label="Relatório de preventivas"><div className="pcm-os-toolbar"><button type="button" onClick={onClose}>Fechar relatório</button><button type="button" onClick={()=>window.print()}>Imprimir / salvar PDF</button></div>
  <article className="pcm-os-print prev-report"><header className="os-head"><div><Logo print/><h1>RELATÓRIO DE PREVENTIVAS</h1><p>{title}{client?' · '+client:''}</p></div><div className="os-head-right"><strong>Competência {month}</strong><small>Emitido em {dt(new Date().toISOString())}</small></div></header>
  <div className="prev-totals">{totals.map(([label,value,tone])=><div key={label} className={tone}><b>{value}</b><small>{label}</small></div>)}</div>
  <table><colgroup><col style={{width:'31%'}}/><col style={{width:'27%'}}/><col style={{width:'15%'}}/><col style={{width:'12%'}}/><col style={{width:'15%'}}/></colgroup><thead><tr><th>Equipamento</th><th>Identificação</th><th>Situação</th><th>Atividades</th><th>Concluída em</th></tr></thead>
  {[...groups].map(([name,list])=><tbody key={name}><tr className="prev-group"><th colSpan={5}>{name}</th></tr>{list.map(({row:r,item})=><tr key={r.id}><td>{item.name}</td><td>{item.code||'—'}</td><td><span className={'prev-tag '+(r.status==='Concluída'?'ok':r.status==='Atrasada'?'late':'wait')}>{r.status}</span></td><td>{r.done} de {r.total}</td><td>{r.status==='Concluída'&&r.completedAt?dt(r.completedAt).slice(0,10):'—'}</td></tr>)}</tbody>)}</table>{!rows.length&&<p>Nenhuma preventiva neste filtro.</p>}
  <footer>Acme Elevadores · MOVE GESTÃO</footer></article></div>,document.body);
}

function Launch({db,row,history,title,equipment,people,onClose}:{db:SupabaseClient;row:BoardRow;history:HistoryAttendance[];title:string;equipment:(id:string)=>string;people:(id:string)=>string;onClose:()=>void}){
 const [visits,setVisits]=useState<any[]>([]),[error,setError]=useState(''),[os,setOs]=useState(''),[imported,setImported]=useState<HistoryAttendance|null>(null),[version,setVersion]=useState(0),[changed,setChanged]=useState(false);
 useEffect(()=>{let live=true;if(row.visitIds.length)void db.from('visits').select('id,started_at,ended_at,description,pending_description,service_status,profiles(name),service_types(name)').in('id',row.visitIds).eq('status','finalized').then(r=>{if(!live)return;if(r.error)setError('Não foi possível consultar o lançamento.');else setVisits(r.data??[])});return()=>{live=false}},[db,row,version]);
 const old=history.filter(a=>row.historyIds.includes(a.id));
 return <section className="panel prev-launch" ref={el=>el?.scrollIntoView({block:'nearest'})}><div className="list-tools"><h3>Lançamento — {title}</h3><button type="button" onClick={onClose}>Fechar lançamento</button></div>{error&&<p role="alert">{error}</p>}{changed&&<p role="status">Alteração salva. Atualize a tela para recalcular o quadro.</p>}
  {visits.map(v=><article className="panel pcm-entry" key={v.id}><small>{v.service_types?.name} · {serviceStatusLabels[v.service_status]??'Finalizado'}</small><p>{dt(v.started_at)} até {dt(v.ended_at)}</p><p>Responsável: {v.profiles?.name??'Não informado'}</p><p style={{whiteSpace:'pre-wrap'}}><strong>Serviço executado: </strong>{v.description||'Não informado'}</p>{v.pending_description&&<p><strong>Pendências: </strong>{v.pending_description}</p>}<button type="button" className="report-primary" onClick={()=>setOs(v.id)}>Emitir OS</button><VisitActions db={db} id={v.id} admin onDone={()=>{setVersion(x=>x+1);setChanged(true)}}/></article>)}
  {old.map(a=><div key={a.id}><HistoryEntry a={a} equipment={equipment} people={people}/><button type="button" className="report-primary" onClick={()=>setImported(a)}>Emitir OS</button></div>)}
  {os&&<OrderService db={db} id={os} onClose={()=>setOs('')}/>}
  {imported&&<ImportedOrder db={db} equipmentId={row.id} a={imported} equipment={title} people={people} onClose={()=>setImported(null)}/>}
 </section>;
}

function Field({label,value}:{label:string;value?:string|null}){return value?<div className="os-field"><small>{label}</small><div style={{whiteSpace:'pre-wrap'}}>{value}</div></div>:null}

// OS de atendimento importado do sistema integrado: reproduz só o que foi registrado (sem assinatura nem checklist).
function ImportedOrder({db,equipmentId,a,equipment,people,onClose}:{db:SupabaseClient;equipmentId:string;a:HistoryAttendance;equipment:string;people:(id:string)=>string;onClose:()=>void}){
 useCamada(true,onClose);
 const [info,setInfo]=useState<{manufacturer_model:string|null;asset_code:string|null;clients:any}|null>(null),[loaded,setLoaded]=useState(false);
 useEffect(()=>{let live=true;void db.from('equipment').select('manufacturer_model,asset_code,clients(tax_document,address,city,state,postal_code)').eq('id',equipmentId).maybeSingle().then(r=>{if(live){setInfo(r.data as any);setLoaded(true)}});return()=>{live=false}},[db,equipmentId]);
 const h=durationHours(a);const minutes=h===null?null:Math.round(h*60);
 return createPortal(<div className="pcm-os-layer" role="dialog" aria-modal="true" aria-label="Ordem de serviço"><div className="pcm-os-toolbar"><button type="button" onClick={onClose}>Fechar OS</button><button type="button" disabled={!loaded} onClick={()=>window.print()}>Imprimir / salvar PDF</button></div>
  <article className="pcm-os-print"><header className="os-head"><div><Logo print/><h1>ORDEM DE SERVIÇO</h1><p>Registro técnico de atendimento</p></div><div className="os-head-right"><strong>REGISTRO DE ATENDIMENTO</strong><small>Tarefa integrada {a.auvoId}</small></div></header>
  <div className="os-grid"><Field label="Prestadora" value="Acme Elevadores"/><Field label="Cliente" value={a.clientName}/><Field label="CNPJ / CPF do cliente" value={formatDocument(info?.clients?.tax_document)}/><Field label="Obra / endereço" value={formatAddress(info?.clients)}/><Field label="Equipamento" value={equipment}/><Field label="Fabricante" value={manufacturerParts(info?.manufacturer_model).maker}/><Field label="Modelo" value={manufacturerParts(info?.manufacturer_model).model}/><Field label="Nº de série / patrimônio" value={info?.asset_code||'Não informado'}/><Field label="Responsável técnico" value={technicalLead}/><Field label="Tipo de serviço" value={a.activities.join(' + ')}/><Field label="Executante" value={a.executorIds.map(people).join(', ')}/><Field label="Data" value={day(a.date)}/><Field label="Início / término" value={a.startedAt&&a.endedAt?dt(a.startedAt)+' até '+dt(a.endedAt):null}/><Field label="Duração" value={minutes===null?null:Math.floor(minutes/60)+'h '+String(minutes%60).padStart(2,'0')+'min'}/><Field label="Situação registrada" value={a.situation}/></div>
  <Field label="Serviço executado" value={a.description}/><Field label="Falha e diagnóstico" value={a.fault}/><Field label="Observações e pendências" value={a.pending}/><div className="os-grid"><Field label="Peças utilizadas" value={a.partsUsed}/><Field label="Peças necessárias" value={a.partsRequired}/></div>
  <p className="os-note">Documento emitido a partir de registro importado. Não contém assinatura do cliente, fotografias nem checklist, e não substitui ART ou laudo.</p><footer>MOVE GESTÃO · Tarefa integrada {a.auvoId}</footer></article></div>,document.body);
}
