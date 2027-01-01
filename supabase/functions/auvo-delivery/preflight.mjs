// Preparação local, sem chamadas de escrita ao Auvo.
const testUsers=new Set(['0000000a-0000-4000-8000-000000000001','0000000a-0000-4000-8000-000000000002']);
export function isHomologation(v){return testUsers.has(v.technician_id)||String(v.equipment?.auvo_id??'').startsWith('PCM-TEST-')||String(v.clients?.auvo_id??'').startsWith('PCM-TEST-')}
function numeric(s,label){const n=Number(s);if(!/^\d+$/.test(String(s??''))||!Number.isSafeInteger(n)||n<=0)throw Error(label+' sem vínculo válido no Auvo');return n}
export const local=s=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date(s)).replace(' ','T');
export function duration(start,end){const n=Math.round((Date.parse(end)-Date.parse(start))/60000);if(!Number.isFinite(n)||n<0)throw Error('Horários inválidos');return String(Math.floor(n/60)).padStart(2,'0')+'h '+String(n%60).padStart(2,'0')+'min'}
const states={running:'Funcionando',running_pending:'Funcionando com pendências',stopped:'Parado',unknown:'Não informado'};
export function prepare(v,externalId,creator,items=[],attachments=[],resolutions=[]){
 if(v.status!=='finalized'||isHomologation(v))throw Error('Registro de homologação ou não finalizado');
 // Atendimento editado é reenviado com o sufixo -r<revisão>.
 const ref='MOVE-PCM-'+v.id;
 if(externalId!==ref&&!(String(externalId).startsWith(ref+'-r')&&/^\d+$/.test(externalId.slice(ref.length+2))))throw Error('Identificador externo divergente');
 const equipmentId=numeric(v.equipment?.auvo_id,'Equipamento');
 const br=d=>local(d).replace(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}).*/,'$3/$2/$1 $4');
 const fallbackType=!v.service_types?.auvo_id;
 const text=(label,value)=>String(value??'').trim()?label+': '+String(value).trim():'';
 // Só o título das atividades marcadas como realizadas, em ordem numérica.
 const done=items.filter(i=>i.result==='done').map(i=>i.scheduled_occurrences?.plan_items).filter(p=>p?.description)
  .sort((a,b)=>String(a.code??'').localeCompare(String(b.code??''),'pt-BR',{numeric:true})).map(p=>'- '+String(p.description).trim());
 const before=[text('Serviço executado',v.description),text('Falha e diagnóstico',v.fault_description)];
 const after=[text('Peças utilizadas',v.parts_used),text('Peças necessárias',v.parts_required),text('Pendências',v.pending_description),'Início: '+br(v.started_at)+' | Término: '+br(v.ended_at)+' | Tempo total: '+duration(v.started_at,v.ended_at),'Responsável pela atividade: '+(v.profiles?.name??'Não informado'),fallbackType&&v.service_types?.name?'Tipo de serviço: '+v.service_types.name:'','Situação do serviço: '+({paused:'Paralisado',in_progress:'Em andamento'}[v.service_status]??'Finalizado'),['Instalação','Desmontagem'].includes(v.service_types?.name)?'':'Condição final: '+(states[v.final_state]??v.final_state)];
 const join=list=>[...before,list,...after].filter(Boolean).join('\n');
 const checklist=n=>done.length?['Atividades realizadas:',...done.slice(0,n),n<done.length?'... e mais '+(done.length-n)+' atividades (ver OS no PCM)':''].filter(Boolean).join('\n'):'';
 let shown=done.length;while(shown>0&&join(checklist(shown)).length>5000)shown--;
 const orientation=join(checklist(shown));
 const payload={externalId,idUserFrom:numeric(creator,'Emissor'),idUserTo:numeric(v.profiles?.auvo_id??'100001','Destinatário Auvo'),customerId:numeric(v.clients?.auvo_id,'Cliente'),taskType:numeric(v.service_types?.auvo_id??'200001','Tipo de serviço'),taskDate:local(v.started_at),equipmentsId:[equipmentId],priority:2,checkinType:1,sendSatisfactionSurvey:false,sendDigitalOs:false,orientation};
 if(payload.orientation.length>5000)throw Error('Relato excede 5.000 caracteres; necessário definir transferência integral antes de enviar');
 return {payload,equipmentId,actualTimes:{start:local(v.started_at),end:local(v.ended_at)},checklist:items.map(i=>({code:i.scheduled_occurrences?.plan_items?.code,description:i.scheduled_occurrences?.plan_items?.description,competence:i.scheduled_occurrences?.competence,result:i.result,reason:i.reason})),attachments:attachments.map(a=>({id:a.id,kind:a.kind,mime:a.mime_type})),resolutions:resolutions.map(r=>({description:r.description,solution:r.resolution_description})),requiresNativeSignature:!!v.signature_path};
}
// Fotos e assinatura vão para os anexos da tarefa; o nome permite não repetir o envio.
const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
const key=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function missingFiles(attachments,existing=[]){
 const sent=new Set(existing.map(a=>key(a.description)));const count={photo:0,signature:0};
 return [...attachments].sort((a,b)=>String(a.storage_path).localeCompare(String(b.storage_path))).filter(a=>a.kind in count).map(a=>{const n=++count[a.kind];const title=a.kind==='photo'?'Foto '+n:'Assinatura do cliente'+(n>1?' '+n:'');return {title,name:title+'.'+(extensions[a.mime_type]??'jpg'),path:a.storage_path}}).filter(f=>!sent.has(key(f.title)));
}
export function findExisting(result,externalId){const rows=result?.result?.entityList;if(!Array.isArray(rows))throw Error('Resposta de consulta de tarefas inválida');const matches=rows.filter(t=>t.externalId===externalId);if(matches.length>1)throw Error('Mais de uma tarefa com a mesma referência externa');if(Number(result?.result?.pagedSearchReturnData?.totalItems)>rows.length)throw Error('Consulta de duplicidade incompleta');return matches[0]??null}

// O identificador retornado deve conter apenas algarismos e representar uma tarefa válida.
export function confirmedTaskId(remote){const id=String(remote?.taskID??remote?.taskId??remote?.id??'');if(!/^[1-9][0-9]*$/.test(id))throw Error('Identificador da tarefa Auvo não confirmado');return id}
