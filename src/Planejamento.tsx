import {PainelTeste} from './ponto/PainelTeste';
import {useNoHistorico} from './voltar';
import {encerrarAtendidas} from './domain/indicators.mjs';
import {Filtros,filtrosAtivos} from './ui/Filtros';
import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {todas} from './Calendario';
import {Chamado} from './Chamado';
import {diaCivil,somarDias} from './domain/calendario.mjs';
import {atuais,doTecnico,lerPlano,montarTarefas,planoDasLinhas,porClienteNaOrdem,textoDoPlano,type FontesPlano,type Tarefa} from './domain/planejamento.mjs';
import './calendario.css';

const CHAVE='pcm-planejamento';
const br=(d:string)=>d.split('-').reverse().join('/');
const SEMANA=['domingo','segunda','terça','quarta','quinta','sexta','sábado'];
const diaExtenso=(d:string)=>SEMANA[new Date(d+'T00:00:00Z').getUTCDay()]+', '+br(d);

type Linhas=Parameters<typeof planoDasLinhas>[0];
type Dados=FontesPlano&{linhas:Linhas;tecnicos:{id:string;name:string}[]};

async function carregar(db:SupabaseClient):Promise<Dados>{
 const [ocorrencias,ciclos,pendencias,equipamentos,clientes,linhas,tecnicos]=await Promise.all([
  todas((a,b)=>db.from('scheduled_occurrences').select('id,cycle_id,competence,due_on,status,completed_at,completed_visit_id').in('status',['open','completed']).order('id').range(a,b)),
  todas((a,b)=>db.from('maintenance_cycles').select('id,equipment_id,ended_at').order('id').range(a,b)),
  todas((a,b)=>db.from('technical_pending').select('id,equipment_id,origin_visit_id,status,description,safety_blocking').in('status',['open','in_progress']).order('id').range(a,b)),
  todas((a,b)=>db.from('equipment').select('id,name,asset_code,client_id,active,auvo_id').order('id').range(a,b)),
  todas((a,b)=>db.from('clients').select('id,name,active,auvo_id').order('id').range(a,b)),
  todas((a,b)=>db.from('plan_day_items').select('id,day,note,technician_id').order('id').range(a,b)),
  todas((a,b)=>db.from('profiles').select('id,name').eq('role','technician').eq('active',true).order('name').order('id').range(a,b)),
 ]);
 // Só as visitas que abriram pendências, para deixar a homologação de fora.
 const ids=[...new Set(pendencias.map(p=>p.origin_visit_id).filter(Boolean))],visitas:any[]=[];
 for(let n=0;n<ids.length;n+=200){const r=await db.from('visits').select('id,technician_id,status').in('id',ids.slice(n,n+200));if(r.error)throw r.error;visitas.push(...r.data)}
 return {ocorrencias:encerrarAtendidas(ocorrencias),ciclos,pendencias,visitas,equipamentos,clientes,linhas,tecnicos};
}

export function Planejamento(props:{db:SupabaseClient}){
  if(import.meta.env.VITE_PONTO_TESTE==='1')return <PainelTeste db={props.db} area="agenda"/>;
  return <PlanejamentoOperacional {...props}/>;
}

function PlanejamentoOperacional({db}:Parameters<typeof Planejamento>[0]){
 const hoje=diaCivil(Date.now());
 const [fontes,setFontes]=useState<Dados|null>(null),[falha,setFalha]=useState(false),[tentativa,setTentativa]=useState(0);
 const [dia,setDia]=useState(hoje),[busca,setBusca]=useNoHistorico('plano-busca',''),[futuras,setFuturas]=useNoHistorico('plano-futuras',false),[cliente,setCliente]=useNoHistorico('plano-cliente',''),[tipo,setTipo]=useNoHistorico('plano-tipo',''),[texto,setTexto]=useState(''),[aviso,setAviso]=useState('');
 const [equipamento,setEquipamento]=useNoHistorico('plano-equipamento',''),[vendo,setVendo]=useNoHistorico('plano-vendo','');
 const [linhas,setLinhas]=useState<Linhas>([]),[paraQuem,setParaQuem]=useState(''),[gravando,setGravando]=useState(false);
 // Antes de o plano ir para o banco, ele ficava só no aparelho: o que sobrou só é enviado quando o gestor confirma.
 const [antigo,setAntigo]=useState(()=>{try{return lerPlano(localStorage.getItem(CHAVE))}catch{return lerPlano(null)}});
 const pedido=useRef(0);
 useEffect(()=>{const n=++pedido.current;setFalha(false);setFontes(null);carregar(db).then(f=>{if(n===pedido.current){setLinhas(f.linhas);setFontes(f)}},()=>{if(n===pedido.current)setFalha(true)})},[db,tentativa]);
 const plano=useMemo(()=>planoDasLinhas(linhas),[linhas]);
 /** Sem dia, tira do plano. A tela só muda depois que o banco confirma. */
 const gravar=async(id:string,quando:string|null,nota='',tecnico:string|null=null)=>{
  setGravando(true);
  const {error}=await db.rpc('pcm_set_plan_item',{p_id:id,p_day:quando,p_note:nota,p_technician:tecnico});
  setGravando(false);
  if(error){setAviso('Não foi possível gravar o plano. Confira a conexão e tente de novo.');return false}
  setAviso('');setLinhas(l=>[...l.filter(x=>x.id!==id),...(quando?[{id,day:quando,note:nota,technician_id:tecnico}]:[])]);return true;
 };
 const tarefas=useMemo(()=>fontes?montarTarefas(fontes,hoje):[],[fontes,hoje]);
 const marcar=(t:Tarefa,quando:string|null)=>void gravar(t.id,quando,'',plano.tecnicos[t.id]??(paraQuem||null));
 const novoEncaixe=(conteudo:string)=>gravar('e-'+Date.now(),dia,conteudo,paraQuem||null);
 const doAparelho=[...Object.entries(antigo.datas).filter(([id])=>!plano.datas[id]&&tarefas.some(t=>t.id===id)).map(([id,d])=>({id,d,nota:''})),...antigo.encaixes.filter(e=>!linhas.some(l=>l.id==='e-'+e.id)).map(e=>({id:'e-'+e.id,d:e.dia,nota:e.texto.slice(0,200)}))];
 const esquecer=()=>{try{localStorage.removeItem(CHAVE)}catch{/* sem armazenamento, nada a apagar */}setAntigo(lerPlano(null))};
 const compartilharAntigo=async()=>{for(const i of doAparelho)if(!await gravar(i.id,i.d,i.nota))return;esquecer()};
 const doDia=doTecnico(tarefas.filter(t=>plano.datas[t.id]===dia),plano.tecnicos,vendo),encaixes=doTecnico(plano.encaixes.filter(e=>e.dia===dia),plano.tecnicos,vendo);
 const atrasadas=tarefas.filter(t=>plano.datas[t.id]&&plano.datas[t.id]<hoje),encaixesAtrasados=plano.encaixes.filter(e=>e.dia<hoje);
 const termo=busca.trim().toLocaleLowerCase('pt-BR');
 const lista=(futuras?tarefas:atuais(tarefas,hoje)).filter(t=>(plano.datas[t.id]!==dia)&&(!cliente||t.clienteId===cliente)&&(!equipamento||t.equipamentoId===equipamento)&&(!tipo||t.tipo===tipo)&&(!termo||(t.cliente+' '+t.equipamento+' '+t.titulo+' '+t.detalhe).toLocaleLowerCase('pt-BR').includes(termo)));
 const semData=lista.filter(t=>!plano.datas[t.id]).length;

 const encaixar=async(e:FormEvent)=>{e.preventDefault();if(!texto.trim())return;if(await novoEncaixe(texto.trim()))setTexto('')};
 const Para=({id,dia:d,nota}:{id:string;dia:string;nota:string})=><select aria-label="Técnico deste item" disabled={gravando} value={plano.tecnicos[id]??''} onChange={e=>void gravar(id,d,nota,e.target.value||null)}><option value="">Todos os técnicos</option>{fontes!.tecnicos.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>;
 const enviar=async()=>{
  const conteudo=textoDoPlano(dia,doDia,encaixes);
  try{
   if(typeof navigator.share==='function')await navigator.share({text:conteudo});
   else{await navigator.clipboard.writeText(conteudo);setAviso('Lista copiada. Cole na conversa com o técnico.')}
  }catch(e){if((e as Error)?.name!=='AbortError')setAviso('Não foi possível compartilhar neste aparelho.')}
 };

 const Linha=({t,children}:{t:Tarefa;children:React.ReactNode})=><article className="plan-tarefa">
  <div><b>{t.titulo} · {t.equipamento}</b><small>{t.detalhe}</small>
   {(t.bloqueia||t.vencida)&&<small className="cal-vencido plan-alerta">{[t.bloqueia&&'Bloqueia o uso',t.vencida&&'Prazo vencido'].filter(Boolean).join(' · ')}</small>}
   {plano.datas[t.id]&&plano.datas[t.id]!==dia&&<small>{plano.datas[t.id]<hoje?'Ficou de ':'No plano de '}{br(plano.datas[t.id])}</small>}</div>
  <div className="plan-botoes">{children}</div>
 </article>;

 if(falha)return <section className="panel"><p role="alert">Não foi possível consultar o que está aberto.</p><button type="button" onClick={()=>setTentativa(n=>n+1)}>Tentar novamente</button></section>;
 if(!fontes)return <p role="status">Carregando…</p>;
 return <div className="calendario planejamento">
  <div className="cal-barra">
   <div role="group" aria-label="Escolher o dia"><button type="button" className="secondary-action" aria-pressed={dia===hoje} onClick={()=>setDia(hoje)}>Hoje</button><button type="button" className="secondary-action" aria-pressed={dia===somarDias(hoje,1)} onClick={()=>setDia(somarDias(hoje,1))}>Amanhã</button><input type="date" aria-label="Dia do plano" value={dia} onChange={e=>{if(e.target.value)setDia(e.target.value)}}/></div>
   <button type="button" className="secondary-action" onClick={()=>setTentativa(n=>n+1)}>Atualizar</button>
  </div>
  {aviso&&<p role="status">{aviso}</p>}
  {doAparelho.length>0&&<section className="cal-dia" aria-label="Plano guardado neste aparelho"><p>{doAparelho.length} item(ns) do plano antigo estão guardados só neste aparelho. Ao enviar, todos os técnicos passam a ver.</p><div className="plan-botoes"><button type="button" disabled={gravando} onClick={()=>void compartilharAntigo()}>Enviar ao plano da equipe</button><button type="button" className="secondary-action" disabled={gravando} onClick={esquecer}>Descartar</button></div></section>}
  <label className="plan-para">O que eu puser no plano vai para<select value={paraQuem} onChange={e=>setParaQuem(e.target.value)}><option value="">Todos os técnicos</option>{fontes.tecnicos.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  <section className="cal-dia" aria-label="Plano do dia">
   <h4>Plano de {diaExtenso(dia)} <small>{doDia.length+encaixes.length} item(ns)</small></h4>
   <label className="plan-para">Ver o plano de<select value={vendo} onChange={e=>setVendo(e.target.value)}><option value="">Toda a equipe</option>{fontes.tecnicos.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   {vendo&&<p className="muted">Mostra os itens dessa pessoa e os de todos. A lista enviada é essa.</p>}
   {encaixes.map(e=><article key={e.id} className="plan-tarefa"><div><b>Encaixe</b><small>{e.texto}</small></div><div className="plan-botoes"><Para id={e.id} dia={e.dia} nota={e.texto}/><button type="button" className="secondary-action" disabled={gravando} onClick={()=>void gravar(e.id,null)}>Tirar</button></div></article>)}
   {doDia.map(t=><Linha key={t.id} t={t}><small>{t.cliente}</small><Para id={t.id} dia={dia} nota=""/><button type="button" className="secondary-action" disabled={gravando} onClick={()=>marcar(t,null)}>Tirar</button></Linha>)}
   {!doDia.length&&!encaixes.length&&<p className="muted">{vendo?'Nada no plano dessa pessoa neste dia.':'Nada escolhido para este dia.'}</p>}
   <form onSubmit={encaixar} className="plan-encaixe"><input aria-label="Encaixe de emergência" placeholder="Encaixe de emergência (cliente e problema)" maxLength={200} value={texto} onChange={e=>setTexto(e.target.value)}/><button type="submit" className="secondary-action" disabled={gravando||!texto.trim()}>Encaixar</button></form>
   {(doDia.length>0||encaixes.length>0)&&<button type="button" onClick={()=>void enviar()}>Enviar lista do dia</button>}
  </section>
  <Chamado cadastro={fontes} dia={dia} encaixar={novoEncaixe}/>
  {encaixesAtrasados.length>0&&<section className="cal-dia" aria-label="Encaixes de dias anteriores"><h4>Encaixes de dias anteriores</h4>{encaixesAtrasados.map(e=><article key={e.id} className="plan-tarefa"><div><b>{br(e.dia)}</b><small>{e.texto}</small></div><div className="plan-botoes"><button type="button" className="secondary-action" disabled={gravando} onClick={()=>void gravar(e.id,dia,e.texto,plano.tecnicos[e.id]??null)}>Trazer para o dia</button><button type="button" className="secondary-action" disabled={gravando} onClick={()=>void gravar(e.id,null)}>Encerrar</button></div></article>)}</section>}
  <Filtros ativos={filtrosAtivos(busca,cliente,equipamento,tipo,futuras)} limpar={()=>{setBusca('');setCliente('');setEquipamento('');setTipo('');setFuturas(false)}}>
   <input type="search" aria-label="Filtrar por cliente ou equipamento" placeholder="Filtrar por cliente ou equipamento" value={busca} onChange={e=>setBusca(e.target.value)}/>
   <select aria-label="Filtrar por cliente" value={cliente} onChange={e=>{setCliente(e.target.value);setEquipamento('')}}><option value="">Todos os clientes</option>{[...new Map(tarefas.map(t=>[t.clienteId,t.cliente]))].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>
   <select aria-label="Filtrar por equipamento" value={equipamento} onChange={e=>setEquipamento(e.target.value)}><option value="">Todos os equipamentos</option>{[...new Map(tarefas.filter(t=>!cliente||t.clienteId===cliente).map(t=>[t.equipamentoId,cliente?t.equipamento:t.equipamento+' · '+t.cliente]))].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([id,n])=><option key={id} value={id}>{n}</option>)}</select>
   <select aria-label="Filtrar por tipo" value={tipo} onChange={e=>setTipo(e.target.value)}><option value="">Preventivas e pendências</option><option value="preventiva">Só preventivas</option><option value="pendencia">Só pendências</option></select>
   <label className="plan-opcao"><input type="checkbox" checked={futuras} onChange={e=>setFuturas(e.target.checked)}/> Incluir próximos meses</label>
  </Filtros>
  <p aria-live="polite"><b>{semData}</b> sem data{atrasadas.length>0&&<> · <b>{atrasadas.length}</b> ficaram para trás</>}</p>
  {porClienteNaOrdem(lista).map(g=><section key={g.id} className="cal-dia" aria-label={g.cliente}><h4>{g.cliente} <small>{g.tarefas.length}</small></h4>
   {g.tarefas.map(t=><Linha key={t.id} t={t}><button type="button" className="secondary-action" disabled={gravando} onClick={()=>marcar(t,dia)}>{plano.datas[t.id]?'Mudar para o dia':'Pôr no dia'}</button></Linha>)}
  </section>)}
  {!lista.length&&<section className="panel">Nada a programar{(termo||cliente||equipamento||tipo)&&' com este filtro'}.</section>}
  <p className="muted cal-nota">Mostra preventivas abertas e pendências técnicas não resolvidas. O dia escolhido e os encaixes aparecem na tela inicial do técnico ao abrir ou atualizar, sem notificação, e no Calendário. Não mudam o prazo. Para avisar na hora, use “Enviar lista do dia”. Quando o atendimento é lançado, o item sai daqui.</p>
 </div>;
}
