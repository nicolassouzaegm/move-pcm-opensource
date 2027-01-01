import React,{useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {normalizeHistory,durationHours,type HistoryAttendance} from './domain/history.mjs';
// Leitura restrita a gestores pelas políticas do banco.
export async function loadHistory(db:SupabaseClient):Promise<HistoryAttendance[]>{
 const types=await db.from('service_types').select('id,name');if(types.error)throw types.error;
 const rows:any[]=[];
 for(let n=0;;n+=500){const r=await db.from('historical_attendances').select('*,clients(name),historical_attendance_equipment(equipment_id),historical_attendance_executors(profile_id),historical_attendance_activities(service_type_id)').order('attendance_date',{ascending:false}).order('auvo_task_id',{ascending:false}).range(n,n+499);if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<500)break}
 return normalizeHistory(rows,types.data??[]);
}
const day=(s:string)=>s.split('-').reverse().join('/');
const time=(s:string)=>new Date(s).toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
const states:Record<string,string>={running:'Funcionando',stopped:'Parado'};
export function HistoryEntry({a,equipment,people,pick,extra}:{extra?:React.ReactNode;pick?:React.ReactNode;a:HistoryAttendance;equipment:(id:string)=>string;people:(id:string)=>string}){
 const h=durationHours(a),[aberto,A]=useState(false);
 return <article className="panel history-entry">{pick}<div className="entry-main"><h3>{a.clientName} — {a.equipmentIds.length?a.equipmentIds.map(equipment).join(' · '):'Sem equipamento (engenharia)'}</h3><small>{[a.activities.join(' + '),a.situation,day(a.date),h===null?'Horários não informados':time(a.startedAt!)+' às '+time(a.endedAt!)+' · '+Math.round(h*60)+' min','Executor: '+a.executorIds.map(people).join(', '),a.finalState&&'Condição final: '+states[a.finalState],'Tarefa integrada '+a.auvoId].filter(Boolean).join(' · ')}</small></div><details onToggle={e=>A(e.currentTarget.open)}><summary>Ver detalhes</summary>{([['Serviços executados',a.description],['Falha e diagnóstico',a.fault],['Pendências',a.pending],['Peças utilizadas',a.partsUsed],['Peças necessárias',a.partsRequired]] as const).map(([label,value])=>value?<p key={label} style={{whiteSpace:'pre-wrap'}}><strong>{label}: </strong>{value}</p>:null)}{aberto&&extra}</details></article>;
}
