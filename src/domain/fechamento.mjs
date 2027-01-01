// Conferência do mês para o faturamento: o que foi atendido, para quem e sob qual contrato.
// Não calcula valor nem afirma que algo foi ou não cobrado.
import {isTestEquipment,isTestVisit} from './indicators.mjs';
import {diaCivil,somarDias,somarMeses} from './calendario.mjs';
import {durationHours} from './history.mjs';
import {ratear} from './viagem.mjs';

/** Acima disto o horário é tratado como OS esquecida em aberto e não entra na soma. */
export const MAXIMO_HORAS=16;
const horasValidas=a=>{const h=durationHours(a);return h!==null&&h>0&&h<=MAXIMO_HORAS?h:null};

export const COBERTURAS={contrato:'Com contrato',fora:'Sem contrato',parcial:'Contrato em parte dos equipamentos',indefinida:'Sem equipamento informado'};
/** Contrato vale no dia se já começou e não terminou. Sem data de término, precisa estar ativo. */
export const vigente=(c,dia)=>c.starts_on<=dia&&(c.ends_on?c.ends_on>=dia:c.active);

export function fecharMes({visitas,importados,avisos,contratos,equipamentos,clientes},mes){
 const ini=somarMeses(mes,0),fim=somarDias(somarMeses(mes,1),-1),noMes=d=>d>=ini&&d<=fim;
 const nomes=new Map(clientes.map(c=>[c.id,c.name]));
 const testes=new Set(clientes.filter(c=>String(c.auvo_id??'').startsWith('PCM-TEST-')).map(c=>c.id));
 const todos=new Map(equipamentos.map(e=>[e.id,e]));
 const nomeEq=id=>{const e=todos.get(id);return e?[e.name,e.asset_code].filter(Boolean).join(' · '):'Equipamento não encontrado'};
 const coberto=(eq,cliente,dia)=>contratos.some(c=>c.equipment_id===eq&&c.client_id===cliente&&vigente(c,dia));
 const cobertura=(ids,cliente,dia)=>{if(!ids.length)return 'indefinida';const n=ids.filter(id=>coberto(id,cliente,dia)).length;return n===ids.length?'contrato':n?'parcial':'fora'};
 const itens=[];
 const incluir=(i,ids)=>itens.push({...i,cliente:nomes.get(i.clienteId)??i.cliente??'Cliente não informado',equipamentoIds:ids,
  equipamentos:ids.map(nomeEq),cobertura:cobertura(ids,i.clienteId,i.dia)});
 for(const v of visitas){
  const e=todos.get(v.equipment_id);
  if(v.status!=='finalized'||isTestVisit(v)||(e&&isTestEquipment(e)))continue;
  const dia=diaCivil(v.started_at),clienteId=v.client_id??e?.client_id;
  if(!noMes(dia)||testes.has(clienteId))continue;
  incluir({id:'v-'+v.id,dia,clienteId,servico:v.service_types?.name??'Atendimento',pecasUsadas:v.parts_used?.trim()||'',pecasNecessarias:v.parts_required?.trim()||'',visita:v.id,
   horas:horasValidas({startedAt:v.started_at,endedAt:v.ended_at}),pessoas:v.technician_id?[v.technician_id]:[]},v.equipment_id?[v.equipment_id]:[]);
 }
 const doMove=itens.slice();
 for(const a of importados){
  const ids=a.equipmentIds.filter(id=>!(todos.has(id)&&isTestEquipment(todos.get(id))));
  if(!noMes(a.date)||testes.has(a.clientId)||(a.equipmentIds.length&&!ids.length))continue;
  incluir({id:'h-'+a.id,dia:a.date,clienteId:a.clientId,cliente:a.clientName,servico:a.activities.join(' + ')||'Atendimento',pecasUsadas:a.partsUsed?.trim()||'',pecasNecessarias:a.partsRequired?.trim()||'',importado:a,
   horas:horasValidas(a),pessoas:[...new Set(a.executorIds)],
   repetido:doMove.some(v=>v.dia===a.date&&v.equipamentoIds.some(id=>ids.includes(id)))},ids);
 }
 itens.sort((a,b)=>a.dia.localeCompare(b.dia)||a.cliente.localeCompare(b.cliente,'pt-BR')||a.id.localeCompare(b.id));
 const atendidos=new Set(itens.flatMap(i=>i.equipamentoIds));
 // Um equipamento conta uma vez, mesmo com dois contratos que se sucedem no mês.
 const semAtendimento=[...new Map(contratos.filter(c=>{
  const e=todos.get(c.equipment_id);
  return c.starts_on<=fim&&(c.ends_on?c.ends_on>=ini:c.active)&&!atendidos.has(c.equipment_id)&&!testes.has(c.client_id)&&!(e&&isTestEquipment(e));
 }).map(c=>[c.equipment_id,{equipamento:nomeEq(c.equipment_id),cliente:nomes.get(c.client_id)??'Cliente não informado'}])).values()]
  .sort((a,b)=>a.cliente.localeCompare(b.cliente,'pt-BR')||a.equipamento.localeCompare(b.equipamento,'pt-BR'));
 const pendentes=avisos.filter(r=>r.status==='pending'&&noMes(r.service_date)&&!testes.has(r.client_id)&&!isTestVisit(r))
  .sort((a,b)=>a.service_date.localeCompare(b.service_date));
 return {itens,semAtendimento,pendentes};
}

export const FILTROS={todos:()=>true,fora:i=>i.cobertura!=='contrato',pecas:i=>Boolean(i.pecasUsadas||i.pecasNecessarias)};

export function porCliente(itens){
 const m=new Map();
 for(const i of itens){const k=i.clienteId??i.cliente,g=m.get(k)??{id:k,cliente:i.cliente,itens:[]};g.itens.push(i);m.set(k,g)}
 return [...m.values()].sort((a,b)=>a.cliente.localeCompare(b.cliente,'pt-BR'));
}

/** CSV para Excel em português. Texto que começa como fórmula é neutralizado. */
export function csv(itens,faturados){
 const celula=v=>{let t=String(v??'').replace(/\r?\n/g,' ');if(/^\s*[=+\-@\t]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"'};
 return '\uFEFF'+[['Data','Cliente','Serviço','Equipamentos','Contrato','Peças usadas','Peças necessárias','Origem',...(faturados?['Faturado']:[])],
  ...itens.map(i=>[i.dia.split('-').reverse().join('/'),i.cliente,i.servico,i.equipamentos.join(', '),COBERTURAS[i.cobertura],i.pecasUsadas,i.pecasNecessarias,i.visita?'Move Gestão':'Importado',...(faturados?[faturados.get(i.id)??'']:[])])]
  .map(l=>l.map(celula).join(';')).join('\r\n');
}

const digitos=v=>String(v??'').replace(/\D/g,'');
/**
 * Quem teve atendimento ou contrato no mês, e os boletos daqui com o mesmo CNPJ/CPF vencendo nesse mês ou no seguinte.
 * É conferência: um boleto achado não prova que aquele serviço foi cobrado, e a falta dele não prova o contrário.
 */
export function boletosDoMes({contratos,equipamentos,clientes},itens,boletos,mes){
 const ini=somarMeses(mes,0),fim=somarDias(somarMeses(mes,1),-1),ate=somarDias(somarMeses(mes,2),-1);
 const porId=new Map(clientes.map(c=>[c.id,c])),eq=new Map(equipamentos.map(e=>[e.id,e]));
 const teste=id=>String(porId.get(id)?.auvo_id??'').startsWith('PCM-TEST-');
 const atendimentos=new Map();
 for(const i of itens)if(i.clienteId)atendimentos.set(i.clienteId,(atendimentos.get(i.clienteId)??0)+1);
 const comContrato=new Set(contratos.filter(c=>{const e=eq.get(c.equipment_id);return c.starts_on<=fim&&(c.ends_on?c.ends_on>=ini:c.active)&&!(e&&isTestEquipment(e))}).map(c=>c.client_id));
 const validos=boletos.filter(b=>b.vencimento>=ini&&b.vencimento<=ate&&(b.estado==='incerto'||b.estado==='emitido')&&!['CANCELADO','EXPIRADO','FALHA_EMISSAO'].includes(b.situacao??''));
 const ids=[...new Set([...atendimentos.keys(),...comContrato])].filter(id=>!teste(id));
 const usos=new Map();
 for(const c of clientes){const d=digitos(c.tax_document);if(d&&!teste(c.id))usos.set(d,(usos.get(d)??0)+1)}
 return ids.map(id=>{
  const documento=digitos(porId.get(id)?.tax_document),valido=documento.length===11||documento.length===14;
  return {id,cliente:porId.get(id)?.name??'Cliente não informado',atendimentos:atendimentos.get(id)??0,contrato:comContrato.has(id),
   semDocumento:!valido,documentoRepetido:valido&&usos.get(documento)>1,
   boletos:valido?validos.filter(b=>digitos(b.pagador?.documento)===documento).sort((a,b)=>a.vencimento.localeCompare(b.vencimento)||a.numero.localeCompare(b.numero)):[]};
 }).sort((a,b)=>Number(a.boletos.length>0)-Number(b.boletos.length>0)||a.cliente.localeCompare(b.cliente,'pt-BR'));
}

/** Horas por cliente. Sem horário utilizável ou sem executor, o atendimento é contado à parte, nunca como zero horas trabalhadas. */
export function horasPorCliente(itens){
 return porCliente(itens).map(g=>{
  const pessoas=new Map();let horas=0,semHorario=0,semExecutor=0,repetidos=0;
  for(const i of g.itens){
   if(i.repetido)repetidos++;
   if(i.horas===null){semHorario++;continue}
   horas+=i.horas;
   if(!i.pessoas.length)semExecutor++;
   for(const p of i.pessoas)pessoas.set(p,(pessoas.get(p)??0)+i.horas);
  }
  return {id:g.id,cliente:g.cliente,itens:g.itens,atendimentos:g.itens.length,horas,semHorario,semExecutor,repetidos,pessoas:[...pessoas]};
 });
}

/** Custo de mão de obra de um atendimento, em centavos. null: sem horário ou sem custo informado de algum executor. */
export function custoDoItem(item,custos){
 if(item.horas===null||!item.pessoas.length||item.pessoas.some(p=>custos[p]==null))return null;
 return item.pessoas.reduce((n,p)=>n+Math.round(item.horas*Math.round(custos[p]*100)),0);
}
const parcial=(item,custos)=>item.horas===null?0:item.pessoas.reduce((n,p)=>n+(custos[p]==null?0:Math.round(item.horas*Math.round(custos[p]*100))),0);

/**
 * Custo do cliente é a soma dos atendimentos, centavo por centavo. custos: reais por hora de cada pessoa
 * (ausente = não informado); receita: reais cobrados (null = não informada). `falta` lista o que deixa o custo menor que o real.
 */
export function custoMaoDeObra(grupo,custos,receita=null){
 const custo=grupo.itens.reduce((n,i)=>n+parcial(i,custos),0),semCusto=grupo.pessoas.filter(([p])=>custos[p]==null).length;
 const falta=[];
 if(semCusto)falta.push(semCusto+' pessoa(s) sem custo por hora');
 if(grupo.semHorario)falta.push(grupo.semHorario+' atendimento(s) sem horário utilizável');
 if(grupo.semExecutor)falta.push(grupo.semExecutor+' atendimento(s) sem executor');
 return {custo,falta,margem:receita==null?null:Math.round(receita*100)-custo};
}

/** Divide cada atendimento em partes iguais entre os equipamentos dele, sem criar nem perder centavo. */
export function porEquipamento(grupo,custos){
 const mapa=new Map();
 for(const i of grupo.itens){
  const ids=i.equipamentoIds.length?i.equipamentoIds:[''],custo=ratear(parcial(i,custos),ids.map(()=>1));
  ids.forEach((id,n)=>{
   const e=mapa.get(id)??{id,nome:id?i.equipamentos[n]:'Sem equipamento informado',horas:0,custo:0,atendimentos:0};
   e.atendimentos++;e.horas+=(i.horas??0)/ids.length;e.custo+=custo[n];mapa.set(id,e);
  });
 }
 return [...mapa.values()].sort((a,b)=>b.horas-a.horas||a.nome.localeCompare(b.nome,'pt-BR'));
}
