import React,{useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {OutcomeField} from './ServiceStatus';
import {SignatureLink} from './RemoteSignature';
import {subsystems,componentSuggestions} from './FailureClassification';
import {operationalClients} from './offline';
import {byCode} from './domain/plan-import.mjs';

type Form={client:string;equipment_id:string;service_type_id:string;technician_id:string;started_at:string;ended_at:string;final_state:string;service_status:string;description:string;fault_description:string;pending_description:string;parts_used:string;parts_required:string;subsystem:string;component:string};
type Opt={id:string;name:string;asset_code?:string|null};
type Item={id:string;code:string;description:string;done:boolean;reason:string};
// data e hora de Brasília no formato dos campos datetime-local
const local=(iso:string)=>new Date(Date.parse(iso)-3*3600000).toISOString().slice(0,16);
const PREVENTIVE='Manutenção Preventiva mensal';

// Editar e excluir um atendimento. O banco confere quem pode: gestão ou o próprio executor.
export function VisitActions({db,id,admin=false,onDone,onEditing}:{db:SupabaseClient;id:string;admin?:boolean;onDone:()=>void;onEditing?:(aberto:boolean)=>void}){
 const [form,F]=useState<Form|null>(null),[busy,B]=useState(false),[error,E]=useState('');
 const [clients,C]=useState<Opt[]>([]),[types,T]=useState<Opt[]>([]),[people,P]=useState<Opt[]>([]),[equipment,Q]=useState<Opt[]>([]),[items,I]=useState<Item[]|null>(null),[listChanged,L]=useState(false),[itemsFailed,IF]=useState(false),[attempt,A2]=useState(0);
 // Quem lista usa isto para mostrar a composição do valor junto do formulário de edição.
 const editando=!!form;useEffect(()=>{if(!editando)return;onEditing?.(true);return()=>onEditing?.(false)},[editando]);
 const service=types.find(t=>t.id===form?.service_type_id)?.name??'';
 const install=['Instalação','Desmontagem'].includes(service),preventive=service===PREVENTIVE,corrective=service==='Manutenção Corretiva';
 const set=(k:keyof Form,v:string)=>F(f=>f&&({...f,[k]:v}));
 useEffect(()=>{if(!form?.client)return;let live=true;void db.from('equipment').select('id,name,asset_code').eq('client_id',form.client).eq('active',true).order('name').then(r=>{if(live&&!r.error)Q(r.data??[])});return()=>{live=false}},[db,form?.client]);
 // checklist da preventiva: o que foi registrado neste atendimento e o que ainda está em aberto no equipamento
 useEffect(()=>{I(null);IF(false);if(!preventive||!form?.equipment_id)return;let live=true;const month=form.ended_at.slice(0,7)+'-01';
  void Promise.all([db.from('maintenance_cycles').select('id').eq('equipment_id',form.equipment_id),db.from('visit_item_results').select('occurrence_id,result,reason').eq('visit_id',id)]).then(async([c,res])=>{if(c.error||res.error){if(live){IF(true);E((c.error??res.error)!.message)}return}
   const recorded=new Map((res.data??[]).map(r=>[r.occurrence_id,r]));
   const o=await db.from('scheduled_occurrences').select('id,status,competence,completed_visit_id,cycle_id,maintenance_cycles!inner(ended_at),plan_items(code,description)').in('cycle_id',(c.data??[]).map(x=>x.id)).lte('competence',month);
   if(o.error){if(live){IF(true);E(o.error.message)}return}
   const rows=(o.data??[]) as unknown as {id:string;status:string;completed_visit_id:string|null;maintenance_cycles:{ended_at:string|null};plan_items:{code:string;description:string}|null}[];
   const list=rows.filter(x=>recorded.has(x.id)||x.completed_visit_id===id||(x.status==='open'&&!x.maintenance_cycles.ended_at)).map(x=>{const r=recorded.get(x.id);return {id:x.id,code:x.plan_items?.code??'',description:x.plan_items?.description??'',done:r?r.result==='done':x.completed_visit_id===id,reason:r?.reason??''}}).sort((a,b)=>byCode(a.code,b.code));
   if(live)I(list)});return()=>{live=false}},[db,id,preventive,form?.equipment_id,form?.ended_at.slice(0,7),attempt]);
 async function run(action:()=>PromiseLike<{error:{message:string}|null}>){if(!navigator.onLine){E('Conecte-se à internet para alterar.');return}B(true);E('');const r=await action();B(false);if(r.error){E(r.error.message);return}F(null);void db.functions.invoke('auvo-remove',{body:{}}).catch(()=>{});onDone()}
 async function open(){B(true);E('');
  const [r,t,p,fc]=await Promise.all([db.from('visits').select('client_id,equipment_id,service_type_id,technician_id,started_at,ended_at,final_state,service_status,description,fault_description,pending_description,parts_used,parts_required').eq('id',id).single(),db.from('service_types').select('id,name').eq('active',true).order('name'),admin?db.from('profiles').select('id,name').eq('active',true).in('role',['admin','technician']).order('name'):Promise.resolve({data:[],error:null}),db.from('failure_classifications').select('subsystem,component').eq('visit_id',id).maybeSingle()]);
  const cs:Opt[]=[];for(let n=0;;n+=500){const x=await operationalClients(db,n);if(x.error)break;cs.push(...x.data);if(x.data.length<500)break}
  B(false);const failed=r.error??t.error??p.error;if(failed){E(failed.message);return}
  const v=r.data as unknown as Record<string,string|null>;C(cs.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')));T(t.data??[]);P(p.data??[]);L(false);
  F({client:v.client_id!,equipment_id:v.equipment_id!,service_type_id:v.service_type_id!,technician_id:v.technician_id!,started_at:local(v.started_at!),ended_at:local(v.ended_at!),final_state:v.final_state??'',service_status:v.service_status??'completed',description:v.description??'',fault_description:v.fault_description??'',pending_description:v.pending_description??'',parts_used:v.parts_used??'',parts_required:v.parts_required??'',subsystem:fc.data?.subsystem??'',component:fc.data?.component??''})}
 const remove=()=>{if(window.confirm('Excluir este atendimento? Ele sai do histórico e dos indicadores, e a tarefa integrada é apagada.'))void run(()=>db.rpc('pcm_delete_visit',{p_visit:id}))};
 function save(e:React.FormEvent){e.preventDefault();if(!form)return;
  if(!form.equipment_id){E('Selecione o equipamento');return}
  if(preventive&&!items){E('Aguarde o checklist carregar');return}
  if(preventive&&items!.some(i=>!i.done&&!i.reason.trim()&&listChanged)){E('Informe o motivo de cada atividade não realizada');return}
  const {client,started_at,ended_at,subsystem,component,...rest}=form;
  const p:Record<string,unknown>={...rest,started_at:started_at+':00-03:00',ended_at:ended_at+':00-03:00'};
  if(!admin)delete p.technician_id;
  if(corrective){p.subsystem=subsystem;p.component=subsystem==='Não identificado'?'NÃO IDENTIFICADO':component}
  if(preventive)p.answers=items!.map(i=>({occurrence_id:i.id,done:i.done,reason:i.done?null:(i.reason.trim()||'Não realizada')}));
  void run(()=>db.rpc('pcm_edit_visit',{p_visit:id,p}))}
 const text=(k:keyof Form,label:string)=><label>{label}<textarea rows={2} value={form?.[k]??''} onChange={e=>set(k,e.target.value)}/></label>;
 const select=(k:keyof Form,label:string,options:Opt[],change?:(v:string)=>void)=><label>{label}<select required value={form?.[k]??''} onChange={e=>change?change(e.target.value):set(k,e.target.value)}><option value="">Selecione</option>{options.map(o=><option key={o.id} value={o.id}>{o.name} {o.asset_code??''}</option>)}</select></label>;
 const item=(id:string,change:Partial<Item>)=>{L(true);I(l=>l&&l.map(i=>i.id===id?{...i,...change}:i))};
 return <div className="visit-actions">{error&&<p role="alert">{error}</p>}{!form?<><button type="button" disabled={busy} onClick={()=>void open()}>Editar</button><button type="button" className="danger" disabled={busy} onClick={remove}>Excluir</button>{admin&&<SignatureLink db={db} visit={id}/>}</>:<form onSubmit={save}><h4>Editar atendimento</h4>
  {select('client','Cliente',clients,v=>F(f=>f&&({...f,client:v,equipment_id:''})))}
  {select('equipment_id','Equipamento',equipment)}
  {select('service_type_id','Tipo de serviço',types)}
  {admin&&select('technician_id','Responsável',people)}
  <label>Início<input type="datetime-local" required value={form.started_at} onChange={e=>set('started_at',e.target.value)}/></label>
  <label>Término<input type="datetime-local" required value={form.ended_at} onChange={e=>set('ended_at',e.target.value)}/></label>
  {corrective&&<><label>Subsistema da falha<select value={form.subsystem} onChange={e=>F(f=>f&&({...f,subsystem:e.target.value,component:''}))}><option value="">Não informado</option>{subsystems.map(s=><option key={s}>{s}</option>)}</select></label>{form.subsystem&&form.subsystem!=='Não identificado'&&<label>Componente da falha<input list="pcm-edit-components" maxLength={120} required value={form.component} onChange={e=>set('component',e.target.value)}/><datalist id="pcm-edit-components">{(componentSuggestions[form.subsystem]??[]).map(s=><option key={s} value={s}/>)}</datalist></label>}</>}
  {!install&&!preventive&&text('fault_description','Falha e diagnóstico')}
  {text('description','Serviços executados')}
  {preventive&&<fieldset><legend>Checklist</legend>{!items?itemsFailed?<p role="alert">Não foi possível carregar as atividades. <button type="button" onClick={()=>{E('');A2(n=>n+1)}}>Tentar de novo</button></p>:<p>Carregando atividades…</p>:!items.length?<p>Nenhuma atividade programada para este equipamento no mês.</p>:items.map(i=><div key={i.id}><label className="tech-check"><input type="checkbox" checked={i.done} onChange={e=>item(i.id,{done:e.target.checked})}/>{i.code} — {i.description}</label>{!i.done&&<input aria-label={'Motivo '+i.code} placeholder="Motivo de não realizar" value={i.reason} onChange={e=>item(i.id,{reason:e.target.value})}/>}</div>)}</fieldset>}
  {service==='Desmontagem'?<label>Situação do serviço<select value={form.service_status} onChange={e=>set('service_status',e.target.value)}><option value="completed">Finalizado</option><option value="in_progress">Em andamento</option><option value="paused">Paralisado</option></select></label>:<OutcomeField status={form.service_status} state={form.final_state} onChange={(s,c)=>F(f=>f&&({...f,service_status:s,final_state:c}))}/>}
  {text('pending_description','Observações e pendências')}{text('parts_used','Peças utilizadas')}{text('parts_required','Peças necessárias')}
  <small className="field-help">A assinatura e as fotos do atendimento são mantidas como foram coletadas.</small>
  <button type="submit" className="report-primary" disabled={busy}>Salvar alterações</button><button type="button" disabled={busy} onClick={()=>F(null)}>Cancelar</button></form>}</div>
}
