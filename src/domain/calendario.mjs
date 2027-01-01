// Calendário da Manutenção: datas civis de Brasília (AAAA-MM-DD) e o que aparece em cada dia.
import {isTestEquipment,isTestVisit} from './indicators.mjs';

const fmtDia=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
const fmtHora=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'});
export const diaCivil=v=>fmtDia.format(new Date(v));
export const hora=v=>v?fmtHora.format(new Date(v)):null;
const utc=d=>new Date(d+'T00:00:00Z');
const iso=d=>d.toISOString().slice(0,10);
export const somarDias=(d,n)=>{const x=utc(d);x.setUTCDate(x.getUTCDate()+n);return iso(x)};
/** Primeiro dia do mês, n meses adiante. */
export const somarMeses=(d,n)=>{const x=utc(d.slice(0,7)+'-01');x.setUTCMonth(x.getUTCMonth()+n);return iso(x)};
export const domingoDe=d=>somarDias(d,-utc(d).getUTCDay());
export const semanaDe=d=>Array.from({length:7},(_,i)=>somarDias(domingoDe(d),i));
/** Semanas de domingo a sábado que cobrem o mês inteiro: quatro, cinco ou seis. */
export function gradeDoMes(d){
 const ultimo=somarDias(somarMeses(d,1),-1),semanas=[];
 for(let ini=domingoDe(somarMeses(d,0));ini<=ultimo;ini=somarDias(ini,7))semanas.push(semanaDe(ini));
 return semanas;
}

export const SITUACOES={executado:'Executado',plano:'No plano do dia',aviso:'Lançamento solicitado'};

/**
 * Junta o que está registrado. Aviso concluído já aparece como atendimento, e preventiva feita deixa de ser prazo,
 * por isso nada é contado duas vezes. Atendimentos e equipamentos de homologação ficam de fora.
 */
export function montarEventos({visitas,importados,avisos,ocorrencias,ciclos,equipamentos,clientes,planos=[],pendencias=[]},hoje){
 const cliente=new Map(clientes.map(c=>[c.id,c.name]));
 const eq=new Map(equipamentos.filter(e=>!isTestEquipment(e)).map(e=>[e.id,e]));
 const testeClientes=new Set(clientes.filter(c=>String(c.auvo_id??'').startsWith('PCM-TEST-')).map(c=>c.id));
 const nomeEq=e=>[e.name,e.asset_code].filter(Boolean).join(' · ');
 const eventos=[];
 for(const v of visitas){
  if(v.status!=='finalized'||isTestVisit(v)||(v.equipment_id&&!eq.has(v.equipment_id))||testeClientes.has(v.client_id))continue;
  const e=eq.get(v.equipment_id);
  eventos.push({id:'v-'+v.id,dia:diaCivil(v.started_at),hora:hora(v.started_at),cliente:cliente.get(v.client_id??e?.client_id)??'Cliente não informado',
   titulo:[v.service_types?.name??'Atendimento',e?nomeEq(e):'Sem equipamento'].join(' — '),situacao:'executado',visita:v.id,equipamentos:v.equipment_id?[v.equipment_id]:[],pessoas:[v.technician_id].filter(Boolean),tipos:[v.service_types?.name].filter(Boolean)});
 }
 for(const a of importados)eventos.push({id:'h-'+a.id,dia:a.date,hora:hora(a.startedAt),cliente:a.clientName,
  titulo:[a.activities.join(' + ')||'Atendimento',a.equipmentIds.map(id=>eq.has(id)?nomeEq(eq.get(id)):null).filter(Boolean).join(', ')].filter(Boolean).join(' — '),situacao:'executado',importado:a,equipamentos:a.equipmentIds.filter(id=>eq.has(id)),pessoas:a.executorIds??[],tipos:a.activities});
 for(const r of avisos){
  if(r.status!=='pending'||testeClientes.has(r.client_id)||isTestVisit(r))continue;
  eventos.push({id:'a-'+r.id,aviso:r,dia:r.service_date,hora:null,cliente:r.client_name,titulo:r.message,situacao:'aviso',pagina:'Avisos aos técnicos',pessoas:[r.technician_id].filter(Boolean)});
 }
 // Uma preventiva é um equipamento em um mês, com o prazo mais antigo entre as atividades.
 const ciclo=new Map(ciclos.filter(c=>!c.ended_at).map(c=>[c.id,c]));
 // O que a gestão escolheu fazer em cada dia. Preventiva feita ou pendência resolvida deixa de aparecer.
 const abertas=new Set(ocorrencias.filter(o=>o.status==='open').map(o=>'p-'+ciclo.get(o.cycle_id)?.equipment_id+'|'+o.competence.slice(0,7)));
 const pendentes=new Map(pendencias.filter(p=>p.status!=='resolved').map(p=>['t-'+p.id,p]));
 for(const l of planos){
  const base={id:'d-'+l.id,plano:l,dia:l.day,hora:null,situacao:'plano',pagina:'Planejamento do dia',pessoas:l.technician_id?[l.technician_id]:[],paraTodos:!l.technician_id};
  if(l.appointment_time){eventos.push({...base,hora:l.appointment_time.slice(0,5),cliente:cliente.get(l.appointment_client)??'Cliente',equipamentos:l.appointment_equipment?[l.appointment_equipment]:[],titulo:l.note});continue}
  if(l.id.startsWith('e-')){eventos.push({...base,cliente:'Encaixe',semCliente:true,titulo:l.note});continue}
  const p=pendentes.get(l.id),[id,competencia]=l.id.slice(2).split('|'),e=eq.get(p?p.equipment_id:id);
  if(!e||(!p&&!abertas.has(l.id)))continue;
  eventos.push({...base,equipamentos:[e.id],cliente:cliente.get(e.client_id)??'Cliente não informado',
   titulo:(p?'Pendência técnica — '+p.description:'Preventiva '+competencia.split('-').reverse().join('/'))+' — '+nomeEq(e)});
 }
 // Com horário primeiro, na ordem do dia.
 return eventos.sort((a,b)=>a.dia.localeCompare(b.dia)||String(a.hora??'99').localeCompare(String(b.hora??'99'))||a.cliente.localeCompare(b.cliente,'pt-BR'));
}
export const porDia=eventos=>{const m=new Map();for(const e of eventos){const l=m.get(e.dia);if(l)l.push(e);else m.set(e.dia,[e])}return m};
