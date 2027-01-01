// Planejamento do dia: o que está aberto e ainda não tem data, e o dia que o gestor escolheu para cada coisa.
// O dia escolhido é gravado em plan_day_items (ver Planejamento.tsx e PlanoDoTecnico.tsx).
import {isTestEquipment,isTestVisit} from './indicators.mjs';

const br=d=>d.split('-').reverse().join('/');

/** Uma tarefa por preventiva (equipamento em um mês) e uma por pendência técnica aberta. Homologação fica de fora. */
export function montarTarefas({ocorrencias,ciclos,pendencias,visitas,equipamentos,clientes},hoje){
 const nome=new Map(clientes.map(c=>[c.id,c.name]));
 const eq=new Map(equipamentos.filter(e=>!isTestEquipment(e)).map(e=>[e.id,e]));
 const base=e=>({equipamentoId:e.id,clienteId:e.client_id,cliente:nome.get(e.client_id)??'Cliente não informado',equipamento:[e.name,e.asset_code].filter(Boolean).join(' · ')});
 const ciclo=new Map(ciclos.filter(c=>!c.ended_at).map(c=>[c.id,c]));
 const preventivas=new Map();
 for(const o of ocorrencias){
  const c=ciclo.get(o.cycle_id),e=c&&eq.get(c.equipment_id);
  if(o.status!=='open'||!e||e.active===false)continue;
  const competencia=o.competence.slice(0,7),id='p-'+e.id+'|'+competencia;
  const t=preventivas.get(id)??{id,tipo:'preventiva',...base(e),competencia,prazo:o.due_on,itens:0,bloqueia:false};
  t.itens++;if(o.due_on<t.prazo)t.prazo=o.due_on;preventivas.set(id,t);
 }
 const origem=new Map(visitas.filter(v=>v.status==='finalized'&&!isTestVisit(v)).map(v=>[v.id,v]));
 const tarefas=[...preventivas.values()].map(t=>({...t,vencida:t.prazo<hoje,
  titulo:'Preventiva '+br(t.competencia+'-01').slice(3),detalhe:t.itens+' item(ns) · prazo '+br(t.prazo)}));
 for(const p of pendencias){
  const e=eq.get(p.equipment_id);
  if(p.status==='resolved'||!e||!origem.has(p.origin_visit_id))continue;
  tarefas.push({id:'t-'+p.id,tipo:'pendencia',...base(e),prazo:null,vencida:false,bloqueia:p.safety_blocking===true,titulo:'Pendência técnica',detalhe:p.description});
 }
 // Bloqueante, depois vencida, depois o prazo mais próximo.
 const peso=t=>t.bloqueia?0:t.vencida?1:2;
 return tarefas.sort((a,b)=>peso(a)-peso(b)||String(a.prazo??'9999').localeCompare(String(b.prazo??'9999'))||a.cliente.localeCompare(b.cliente,'pt-BR')||a.equipamento.localeCompare(b.equipamento,'pt-BR'));
}

/** Competências até o mês de hoje; pendências sempre. */
export const atuais=(tarefas,hoje)=>tarefas.filter(t=>!t.competencia||t.competencia<=hoje.slice(0,7));

/** Agrupa por cliente na ordem em que o primeiro (mais urgente) de cada um aparece. */
export function porClienteNaOrdem(tarefas){
 const grupos=new Map();
 for(const t of tarefas){const g=grupos.get(t.clienteId);if(g)g.tarefas.push(t);else grupos.set(t.clienteId,{id:t.clienteId,cliente:t.cliente,tarefas:[t]})}
 return [...grupos.values()];
}

export const PLANO_VAZIO={datas:{},encaixes:[]};
/** Lê o que está guardado no aparelho sem confiar no formato. */
export function lerPlano(texto){
 try{
  const p=JSON.parse(texto),data=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
  return {datas:Object.fromEntries(Object.entries(p?.datas??{}).filter(([,d])=>data(d))),
   encaixes:(Array.isArray(p?.encaixes)?p.encaixes:[]).filter(e=>e&&typeof e.id==='string'&&typeof e.texto==='string'&&data(e.dia))};
 }catch{return PLANO_VAZIO}
}

/** Linhas de plan_day_items: encaixes ('e-…') têm texto; o resto é o dia de uma preventiva ou pendência. */
export function planoDasLinhas(linhas){
 const plano={datas:{},encaixes:[],tecnicos:{}};
 for(const l of [...linhas].sort((a,b)=>a.id.localeCompare(b.id))){
  if(l.id.startsWith('e-'))plano.encaixes.push({id:l.id,dia:l.day,texto:l.note});else plano.datas[l.id]=l.day;
  if(l.technician_id)plano.tecnicos[l.id]=l.technician_id;
 }
 return plano;
}

/** O que o técnico vê: de hoje em diante, sem o que já foi concluído. O banco já limita a quem é cada linha. */
export function itensDoTecnico(linhas,{pendencias,ocorrencias,ciclos,equipamentos,clientes},hoje){
 const eq=new Map(equipamentos.map(e=>[e.id,e])),nome=new Map(clientes.map(c=>[c.id,c.name])),ciclo=new Map(ciclos.map(c=>[c.id,c.equipment_id]));
 const abertas=new Set(ocorrencias.filter(o=>o.status==='open').map(o=>'p-'+ciclo.get(o.cycle_id)+'|'+o.competence.slice(0,7)));
 const onde=e=>({cliente:nome.get(e.client_id)??'Cliente não informado',equipamento:[e.name,e.asset_code].filter(Boolean).join(' · ')});
 return linhas.filter(l=>l.day>=hoje).flatMap(l=>{
  if(l.id.startsWith('e-'))return [{id:l.id,dia:l.day,titulo:'Encaixe',cliente:'',equipamento:'',detalhe:l.note}];
  if(l.id.startsWith('t-')){
   const p=pendencias.find(x=>'t-'+x.id===l.id),e=p&&p.status!=='resolved'&&eq.get(p.equipment_id);
   return e?[{id:l.id,dia:l.day,titulo:'Pendência técnica',...onde(e),detalhe:p.description}]:[];
  }
  const [equipamento,competencia]=l.id.slice(2).split('|'),e=eq.get(equipamento);
  return e&&abertas.has(l.id)?[{id:l.id,dia:l.day,titulo:'Preventiva '+br(competencia+'-01').slice(3),...onde(e),detalhe:''}]:[];
 }).sort((a,b)=>a.dia.localeCompare(b.dia)||a.cliente.localeCompare(b.cliente,'pt-BR'));
}

/**
 * O que mudou desde a última vez que a pessoa marcou como visto. `vistos` é {id: dia}; sem nada guardado, não acusa mudança.
 * `saiu` são itens de hoje em diante que deixaram a lista (feitos ou retirados).
 */
export function mudancas(vistos,itens,hoje){
 if(!vistos)return {marcas:{},saiu:0};
 const marcas={},ids=new Set(itens.map(i=>i.id));
 for(const i of itens)if(!Object.hasOwn(vistos,i.id))marcas[i.id]='Novo';else if(vistos[i.id]!==i.dia)marcas[i.id]='Mudou de dia';
 return {marcas,saiu:Object.entries(vistos).filter(([id,dia])=>dia>=hoje&&!ids.has(id)).length};
}

export function textoDoPlano(dia,tarefas,encaixes){
 const linhas=[...encaixes.map(e=>'Encaixe: '+e.texto),...tarefas.map(t=>t.cliente+' — '+t.equipamento+' — '+t.titulo+(t.tipo==='pendencia'?': '+t.detalhe:' (prazo '+br(t.prazo)+')'))];
 return ['Plano de '+br(dia),...linhas.map((l,i)=>(i+1)+'. '+l)].join('\n');
}

/** Itens do dia de um técnico: os dele e os de todos. Sem técnico escolhido, todos os itens. */
export const doTecnico=(itens,tecnicos,tecnico)=>tecnico?itens.filter(i=>!tecnicos[i.id]||tecnicos[i.id]===tecnico):itens;
