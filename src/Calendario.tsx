import {PainelTeste} from './ponto/PainelTeste';
import {Filtros,filtrosAtivos} from './ui/Filtros';
import {encerrarAtendidas} from './domain/indicators.mjs';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {useCamada,useNoHistorico} from './voltar';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {ManagementScope} from './Management';
import {ServicoModal} from './ServicoModal';
import {IconeAgendar} from './ui/Icones';
import {HistoryEntry} from './history';
import {normalizeHistory,type HistoryAttendance} from './domain/history.mjs';
import {diaCivil,gradeDoMes,montarEventos,porDia,semanaDe,SITUACOES,somarDias,somarMeses,type Evento,type Fontes,type Situacao} from './domain/calendario.mjs';
import './calendario.css';

const VISOES=['Mês','Semana','Dia','Lista'] as const;
type Visao=typeof VISOES[number];
const SEMANA=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const SINAL:Record<Situacao,string>={executado:'✓',plano:'▸',aviso:'✉'};
const meses=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const nomeMes=(d:string)=>meses[Number(d.slice(5,7))-1]+' de '+d.slice(0,4);
const br=(d:string)=>d.split('-').reverse().join('/');
const extenso=(d:string)=>SEMANA[new Date(d+'T00:00:00Z').getUTCDay()]+', '+br(d);

export async function todas(pagina:(de:number,ate:number)=>PromiseLike<{data:any[]|null;error:{message:string}|null}>){
 const linhas:any[]=[];
 for(let n=0;;n+=500){const r=await pagina(n,n+499);if(r.error)throw r.error;linhas.push(...r.data!);if(r.data!.length<500)return linhas}
}
type Carga={enviados:Set<string>;tecnicos:any[];fontes:Fontes;equipamentos:Map<string,string>;pessoas:Map<string,string>;mes:string};

/** Lê só o período da grade, com um dia de folga para o fuso. */
async function carregarMes(db:SupabaseClient,mes:string,inicio:string,fim:string):Promise<Carga>{
 const grade=gradeDoMes(mes),de=inicio||grade[0][0],ate=fim||grade.at(-1)![6];
 const [visitas,historico,tipos,avisos,ciclos,equipamentos,clientes,pessoas,planos,cobrancas]=await Promise.all([
  todas((a,b)=>db.from('visits').select('id,equipment_id,client_id,technician_id,status,started_at,service_types(name)').eq('status','finalized').gte('started_at',somarDias(de,-1)+'T00:00:00Z').lte('started_at',somarDias(ate,2)+'T00:00:00Z').order('id').range(a,b)),
  todas((a,b)=>db.from('historical_attendances').select('*,clients(name),historical_attendance_equipment(equipment_id),historical_attendance_executors(profile_id),historical_attendance_activities(service_type_id)').gte('attendance_date',de).lte('attendance_date',ate).order('id').range(a,b)),
  todas((a,b)=>db.from('service_types').select('id,name').order('id').range(a,b)),
  todas((a,b)=>db.from('launch_requests').select('id,technician_id,client_id,client_name,service_date,message,status').eq('status','pending').gte('service_date',de).lte('service_date',ate).order('id').range(a,b)),
  todas((a,b)=>db.from('maintenance_cycles').select('id,equipment_id,ended_at').order('id').range(a,b)),
  todas((a,b)=>db.from('equipment').select('id,name,asset_code,client_id,active,auvo_id').order('id').range(a,b)),
  todas((a,b)=>db.from('clients').select('id,name,auvo_id').order('id').range(a,b)),
  todas((a,b)=>db.from('profiles').select('id,name,role,active').order('id').range(a,b)),
  todas((a,b)=>db.from('plan_day_items').select('id,day,note,technician_id,appointment_time,appointment_client,appointment_equipment').gte('day',de).lte('day',ate).order('id').range(a,b)),
  todas((a,b)=>db.from('pcm_charges').select('visit_id').gte('day',de).lte('day',ate).order('visit_id').range(a,b)),
 ]);
 // O que está no plano pode ter prazo ou origem fora do período: busca só esses.
 const noPlano=(prefixo:string)=>planos.filter(l=>l.id.startsWith(prefixo)).map(l=>l.id.slice(2));
 const equipamentosPlano=new Set(noPlano('p-').map(id=>id.split('|')[0]));
 const ciclosPlano=ciclos.filter(c=>!c.ended_at&&equipamentosPlano.has(c.equipment_id)).map(c=>c.id),ids=noPlano('t-');
 const [abertas,pendencias]=await Promise.all([
  ciclosPlano.length?todas((a,b)=>db.from('scheduled_occurrences').select('id,cycle_id,competence,due_on,status,completed_at,completed_visit_id').in('status',['open','completed']).in('cycle_id',ciclosPlano).order('id').range(a,b)):[],
  ids.length?todas((a,b)=>db.from('technical_pending').select('id,equipment_id,status,description').in('id',ids).order('id').range(a,b)):[],
 ]);
 return {mes,enviados:new Set(cobrancas.map(c=>c.visit_id)),tecnicos:pessoas.filter(t=>t.active&&t.role==="technician"),fontes:{visitas,importados:normalizeHistory(historico,tipos),avisos,ocorrencias:encerrarAtendidas(abertas),ciclos,equipamentos,clientes,planos,pendencias},
  equipamentos:new Map(equipamentos.map(e=>[e.id,[e.name,e.asset_code].filter(Boolean).join(' ')])),pessoas:new Map(pessoas.map(p=>[p.id,p.name]))};
}

export function Calendario(props:{db:SupabaseClient;owner:string;navigate:(pagina:string,scope?:ManagementScope)=>void}){
  if(import.meta.env.VITE_PONTO_TESTE==='1')return <PainelTeste db={props.db} area="agenda"/>;
  return <CalendarioOperacional {...props}/>;
}

function CalendarioOperacional({db,owner,navigate}:Parameters<typeof Calendario>[0]){
 const hoje=diaCivil(Date.now());
 const [visao,setVisao]=useNoHistorico<Visao>('agenda-visao','Mês'),[dia,setDia]=useNoHistorico('agenda-dia',hoje),[carga,setCarga]=useState<Carga|null>(null),[falha,setFalha]=useState(false),[tentativa,setTentativa]=useState(0);
 const [situacao,setSituacao]=useNoHistorico<Situacao|''>('agenda-situacao',''),[tecnico,setTecnico]=useNoHistorico('agenda-tecnico',''),[tipo,setTipo]=useNoHistorico('agenda-tipo',''),[cliente,setCliente]=useNoHistorico('agenda-cliente',''),[equip,setEquip]=useNoHistorico('agenda-equip',''),[busca,setBusca]=useNoHistorico('agenda-busca',''),[aberto,setAberto]=useState<Evento|null>(null);
 // A semana pode atravessar dois meses: a grade do mês do domingo ou do próprio dia cobre os sete dias.
 const semana=semanaDe(dia),mes=somarMeses(dia,0);
 const grade=gradeDoMes(mes);
 const alvo=visao!=='Semana'||(semana[0]>=grade[0][0]&&semana[6]<=grade.at(-1)![6])?mes:somarMeses(semana[0],0);
 const [de,De]=useNoHistorico('agenda-de',''),[ate,Ate]=useNoHistorico('agenda-ate',''),[cob,Cob]=useNoHistorico('agenda-cob','');
 const intervalo=visao==='Lista'&&de&&ate&&de<=ate;
 const inicio=intervalo?de:'',fim=intervalo?ate:'';
 const pedido=useRef(0);
 useEffect(()=>{const n=++pedido.current;setFalha(false);carregarMes(db,alvo,inicio,fim).then(c=>{if(n===pedido.current)setCarga(c)},()=>{if(n===pedido.current)setFalha(true)})},[db,alvo,inicio,fim,tentativa]);
 const eventos=useMemo(()=>carga?montarEventos(carga.fontes,hoje):[],[carga,hoje]);
 const termo=busca.trim().toLocaleLowerCase('pt-BR');
 const dias=useMemo(()=>porDia(eventos.filter(e=>(!cob||e.visita&&carga?.enviados.has(e.visita)===(cob==='sim'))&&(!situacao||e.situacao===situacao)&&(!tecnico||e.paraTodos||e.pessoas?.includes(tecnico))&&(!tipo||e.tipos?.includes(tipo))&&(!cliente||e.cliente===cliente)&&(!equip||e.equipamentos?.includes(equip))&&(!termo||(e.cliente+' '+e.titulo).toLocaleLowerCase('pt-BR').includes(termo)))),[eventos,carga,cob,situacao,termo,tecnico,tipo,cliente,equip]);
 // As opções vêm do período carregado; a escolhida continua na lista ao trocar de mês.
 const opcoes=(atual:string,valores:(e:Evento)=>string[]|undefined,nome:(v:string)=>string)=>[...new Set([...eventos.flatMap(e=>valores(e)??[]),...(atual?[atual]:[])])].map(v=>[v,nome(v)] as const).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'));
 const do_=(d:string)=>dias.get(d)??[];
 const andar=(n:number)=>{De('');Ate('');setDia(visao==='Semana'?somarDias(dia,7*n):visao==='Dia'?somarDias(dia,n):somarMeses(dia,n))}
 const abrir=useCallback((e:Evento)=>setAberto(e),[]);
 // Depois de salvar, a janela mostra o registro relido.
 const atual=aberto&&(eventos.find(e=>e.id===aberto.id)??aberto);
 const titulo=intervalo?br(de)+" a "+br(ate):visao==='Semana'?'Semana de '+br(semana[0])+' a '+br(semana[6]):visao==='Dia'?extenso(dia):nomeMes(dia);

 const Item=({e}:{e:Evento})=><button type="button" className={'cal-item cal-'+e.situacao} onClick={()=>abrir(e)}>
  <span aria-hidden="true">{SINAL[e.situacao]}</span><span><b>{e.hora??'Sem horário'} · {e.cliente}</b><small>{e.titulo} · {SITUACOES[e.situacao]}</small></span></button>;
 const Dia=({d}:{d:string})=><section className="cal-dia" aria-label={extenso(d)}><h4>{extenso(d)}{d===hoje&&' · hoje'} <small>{do_(d).length} registro(s)</small></h4>{do_(d).length?do_(d).map(e=><Item key={e.id} e={e}/>):<p className="muted">Nada registrado.</p>}</section>;
 const doMes=[...dias.keys()].filter(d=>intervalo?d>=de&&d<=ate:d.slice(0,7)===mes.slice(0,7)).sort();

 return <div className="calendario">
  <div className="cal-barra">
   <div role="group" aria-label="Navegar"><button type="button" className="secondary-action" aria-label="Anterior" onClick={()=>andar(-1)}>‹</button><button type="button" className="secondary-action" onClick={()=>{De('');Ate('');setDia(hoje)}}>Hoje</button><button type="button" className="secondary-action" aria-label="Próximo" onClick={()=>andar(1)}>›</button></div>
   <h3 aria-live="polite">{titulo}</h3>
   <div role="group" aria-label="Visão">{VISOES.map(v=><button key={v} type="button" className="secondary-action" aria-pressed={v===visao} onClick={()=>{if(v!=='Lista'){De('');Ate('')}setVisao(v)}}>{v}</button>)}</div>
  </div>
  {carga&&<Agendar key={dia} db={db} dia={dia} carga={carga} salvo={d=>{setDia(d);setVisao("Dia");setTentativa(t=>t+1);Cob("");setCliente("");setEquip("");setTecnico("");setBusca("");setSituacao("");setTipo("")}}/>}
  <Filtros ativos={filtrosAtivos(de,ate,cob,busca,cliente,equip,tecnico,tipo,situacao)} limpar={()=>{De('');Ate('');Cob('');setBusca('');setCliente('');setEquip('');setTecnico('');setTipo('');setSituacao('')}}>
   <label>Mês<input type="month" value={dia.slice(0,7)} onChange={e=>{if(e.target.value){setDia(e.target.value+'-01');setVisao('Mês');De('');Ate('')}}}/></label>
   <label>De<input type="date" value={de} max={ate} onChange={e=>{De(e.target.value);setVisao('Lista')}}/></label>
   <label>Até<input type="date" value={ate} min={de} onChange={e=>{Ate(e.target.value);setVisao('Lista')}}/></label>
   {de&&ate&&de>ate&&<p role="alert">Confira as datas.</p>}
   <select aria-label="Cobrança" value={cob} onChange={e=>Cob(e.target.value)}><option value="">Todas as cobranças</option><option value="sim">Enviado para cobrança</option><option value="nao">Ainda não enviado</option></select>
   <input type="search" aria-label="Filtrar por cliente ou serviço" placeholder="Filtrar por cliente ou serviço" value={busca} onChange={e=>setBusca(e.target.value)}/>
   <select aria-label="Filtrar por cliente" value={cliente} onChange={e=>{setCliente(e.target.value);setEquip('')}}><option value="">Todos os clientes</option>{opcoes(cliente,e=>e.semCliente?[]:[e.cliente],c=>c).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>
   <select aria-label="Filtrar por equipamento" value={equip} onChange={e=>setEquip(e.target.value)}><option value="">Todos os equipamentos</option>{[...new Set([...eventos.filter(e=>!cliente||e.cliente===cliente).flatMap(e=>e.equipamentos??[]),...(equip?[equip]:[])])].map(id=>[id,carga?.equipamentos.get(id)??'Equipamento'] as const).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>
   <select aria-label="Filtrar por técnico" value={tecnico} onChange={e=>setTecnico(e.target.value)}><option value="">Todos os técnicos</option>{opcoes(tecnico,e=>e.pessoas,id=>carga?.pessoas.get(id)??'Não identificado').map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>
   <select aria-label="Filtrar por tipo de serviço" value={tipo} onChange={e=>setTipo(e.target.value)}><option value="">Todos os serviços</option>{opcoes(tipo,e=>e.tipos,t=>t).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>
   <div role="group" aria-label="Legenda e situação">{(Object.keys(SITUACOES) as Situacao[]).map(s=><button key={s} type="button" className={'cal-chave cal-'+s} aria-pressed={situacao===s} onClick={()=>setSituacao(situacao===s?'':s)}><span aria-hidden="true">{SINAL[s]}</span> {SITUACOES[s]}</button>)}</div>
  </Filtros>
  <ul className="cal-legenda" aria-label="Legenda">{(Object.keys(SITUACOES) as Situacao[]).map(s=><li key={s} className={'cal-'+s}><span aria-hidden="true">{SINAL[s]}</span> {SITUACOES[s]}</li>)}</ul>
  {falha?<section className="panel"><p role="alert">Não foi possível consultar o calendário.</p><button type="button" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button></section>
  :!carga||carga.mes!==alvo?<p role="status">Carregando…</p>
  :visao==='Mês'?<>
    <div className="cal-mes">
     {SEMANA.map(s=><div key={s} className="cal-cab">{s}</div>)}
     {grade.flat().map(d=>{const l=do_(d);return <div key={d} style={{cursor:'pointer'}} onClick={()=>setDia(d)} className={'cal-celula'+(d.slice(0,7)!==mes.slice(0,7)?' cal-fora':'')+(d===hoje?' cal-hoje':'')+(d===dia?' cal-marcado':'')}>
      <button type="button" className="cal-numero" aria-label={extenso(d)+': '+l.length+' registro(s)'} aria-pressed={d===dia} onClick={()=>setDia(d)}>{Number(d.slice(8))}</button>
      {l.slice(0,3).map(e=><button type="button" key={e.id} className={'cal-curto cal-'+e.situacao} title={e.cliente+' — '+e.titulo} onClick={()=>abrir(e)}><span aria-hidden="true">{SINAL[e.situacao]}</span> {e.hora} {e.cliente}</button>)}
      {l.length>3&&<button type="button" className="cal-mais" onClick={()=>setDia(d)}>+{l.length-3}</button>}
      {l.length>0&&<span className="cal-marcas" aria-hidden="true">{(Object.keys(SITUACOES) as Situacao[]).filter(s=>l.some(e=>e.situacao===s)).map(s=><i key={s} className={'cal-'+s}>{SINAL[s]}</i>)}<b>{l.length}</b></span>}
     </div>})}
    </div>
    <Dia d={dia.slice(0,7)===mes.slice(0,7)?dia:mes}/>
   </>
  :visao==='Semana'?<div className="cal-semana">{semana.map(d=><Dia key={d} d={d}/>)}</div>
  :visao==='Dia'?<Dia d={dia}/>
  :doMes.length?<>{doMes.map(d=><Dia key={d} d={d}/>)}</>:<section className="panel">Nada registrado no período{(situacao||termo||tecnico||tipo||cliente||equip)&&' com este filtro'}.</section>}
  <p className="muted cal-nota">Preventivas aparecem somente quando incluídas no plano do dia.</p>
  {atual&&carga&&<ServicoModal key={atual.id} db={db} owner={owner} evento={atual} fechar={()=>setAberto(null)} ir={navigate} mudou={d=>{if(d)setDia(d);setTentativa(t=>t+1)}}
   dados={{tecnicos:carga.tecnicos,clientes:carga.fontes.clientes,equipamentos:carga.fontes.equipamentos,pessoa:id=>carga.pessoas.get(id)??'Não informado',equipamento:id=>carga.equipamentos.get(id)??'Equipamento'}}/>}
 </div>;
}

export function Importado({a,equipamento,pessoa,fechar}:{a:HistoryAttendance;equipamento:(id:string)=>string;pessoa:(id:string)=>string;fechar:()=>void}){
 const janela=useRef<HTMLDialogElement>(null);
 useCamada(true,fechar);
 useEffect(()=>{const d=janela.current!;d.showModal();return()=>d.close()},[]);
 return <dialog ref={janela} className="cal-detalhe" aria-label="Atendimento importado" onClose={fechar}>
  <button type="button" className="secondary-action" onClick={fechar}>Voltar</button>
  <HistoryEntry a={a} equipment={equipamento} people={pessoa}/>
 </dialog>;
}

function Agendar({db,dia,carga,salvo}:{db:SupabaseClient;dia:string;carga:Carga;salvo:(d:string)=>void}){
 const [cliente,C]=useState(''),[erro,E]=useState(''),[busy,B]=useState(false),[aberto,A]=useState(false);
 const ordenar=(a:any,b:any)=>a.name.localeCompare(b.name,'pt-BR');
 return <div className="cal-agendar">
 <button type="button" className="mv-botao mv-botao-destaque" aria-expanded={aberto} onClick={()=>A(!aberto)}><IconeAgendar/>Agendar serviço</button>
 {aberto&&<form className="panel cal-filtros" onSubmit={async e=>{
  e.preventDefault();if(busy)return;
  const dados=Object.fromEntries(new FormData(e.currentTarget));B(true);
  try{const r=await db.rpc('pcm_appointment',dados);if(r.error)throw r.error;salvo(String(dados.d))}
  catch(err){E((err as Error).message)}finally{B(false)}
 }}>
 <label>Dia<input type="date" name="d" required defaultValue={dia}/></label>
 <label>Hora<input type="time" name="h" required/></label>
 <label>Técnico<select required name="tech"><option value="">Selecione</option>{carga.tecnicos.slice().sort(ordenar).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 <label>Cliente<select required name="customer" value={cliente} onChange={e=>C(e.target.value)}><option value="">Selecione</option>{carga.fontes.clientes.slice().sort(ordenar).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <label>Equipamento<select name="eq" key={cliente} required><option value="">Selecione</option>{carga.fontes.equipamentos.filter(e=>e.active&&e.client_id===cliente).sort(ordenar).map(e=><option key={e.id} value={e.id}>{carga.equipamentos.get(e.id)}</option>)}</select></label>
 <label>Observação opcional<input name="obs" maxLength={160}/></label>
 <button disabled={busy}>Agendar</button>{erro&&<p role="alert">{erro}</p>}
 </form>}</div>
}
