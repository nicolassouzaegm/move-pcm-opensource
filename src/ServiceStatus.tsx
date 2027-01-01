import React from 'react';
// Situação do serviço: só "Finalizado" conclui montagem/desmontagem.
export const serviceStatusLabels:Record<string,string>={completed:'Finalizado',paused:'Paralisado',in_progress:'Em andamento'};
export function ServiceStatusField({value,onChange}:{value:string;onChange:(v:string)=>void}){
 return <fieldset className="service-status"><legend>Situação do serviço *</legend>{Object.entries(serviceStatusLabels).map(([k,l])=><button type="button" key={k} aria-pressed={value===k} onClick={()=>onChange(k)}>{l}</button>)}</fieldset>
}

// Uma única pergunta define a situação do serviço e a condição do equipamento.
const outcomes:[string,string,string][]=[['completed','running','Finalizado — funcionando'],['completed','running_pending','Finalizado — funcionando com pendências'],['in_progress','running_pending','Em andamento — funcionando com pendências'],['in_progress','stopped','Em andamento — equipamento parado'],['paused','stopped','Paralisado — equipamento parado']];
export const validOutcome=(status?:string,state?:string)=>outcomes.some(o=>o[0]===status&&o[1]===state);
export function OutcomeField({status,state,onChange}:{status:string;state:string;onChange:(status:string,state:string)=>void}){
 return <fieldset className="service-status outcome"><legend>Como ficou o serviço? *</legend>{outcomes.map(([s,c,l])=><button type="button" key={l} aria-pressed={status===s&&state===c} onClick={()=>onChange(s,c)}>{l}</button>)}</fieldset>
}
