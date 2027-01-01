// Janela do serviço sobre a Agenda. O conteúdo é o de "Serviços executados": mesmas regras, mesmos botões.
import React,{useEffect,useRef,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {VisitHistory} from './VisitHistory';
import {ComposicaoValor} from './composicao/ComposicaoValor';
import {HistoryEntry} from './history';
import {MultiOrder} from './MultiOrder';
import {useCamada} from './voltar';
import {IconeFechar} from './ui/Icones';
import type {Evento} from './domain/calendario.mjs';

export type Dados={tecnicos:{id:string;name:string}[];clientes:{id:string;name:string}[];equipamentos:{id:string;name:string;asset_code:string|null;client_id:string;active:boolean}[];pessoa:(id:string)=>string;equipamento:(id:string)=>string};
type Props={db:SupabaseClient;owner:string;evento:Evento;dados:Dados;fechar:()=>void;mudou:(dia?:string)=>void;ir:(pagina:string)=>void};

export function ServicoModal({db,owner,evento,dados,fechar,mudou,ir}:Props){
 const caixa=useRef<HTMLDivElement>(null),editados=useRef(new Set<HTMLFormElement>());
 // Só pergunta se ainda houver na tela um formulário com algo digitado e não salvo.
 // A composição do valor diz sozinha se há algo sem salvar (data-sujo).
 const podeFechar=()=>(![...editados.current].some(f=>f.isConnected&&!f.closest('[data-composicao]'))&&!caixa.current?.querySelector('[data-composicao][data-sujo]'))||window.confirm('Há alterações não salvas. Fechar mesmo assim?');
 const tentar=()=>{if(!podeFechar())return false;fechar()};
 useCamada(true,tentar);
 useEffect(()=>{const antes=document.activeElement as HTMLElement|null;caixa.current?.focus();const rolagem=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=rolagem;antes?.focus?.({preventScroll:true})}},[]);
 const salvo=(dia?:string)=>{editados.current.clear();mudou(dia)};
 return <div className="servico-fundo" onClick={e=>{if(e.target===e.currentTarget)tentar()}}>
  <div ref={caixa} className="servico-modal" role="dialog" aria-modal="true" aria-label={'Serviço: '+evento.cliente} tabIndex={-1}
   onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();tentar()}}}
   onChange={e=>{const f=(e.target as HTMLElement).closest('form');if(f)editados.current.add(f)}}>
   <header><h3>{evento.cliente}</h3><button type="button" className="mv-botao-icone" aria-label="Fechar" title="Fechar" onClick={tentar}><IconeFechar/></button></header>
   <div className="servico-corpo">
    {evento.visita?<VisitHistory db={db} owner={owner} admin embedded focusId={evento.visita} onChange={()=>salvo()}/>
    :evento.importado?<><Importado db={db} evento={evento} dados={dados}/><ComposicaoValor key={evento.importado.id} db={db} refId={'hist:'+evento.importado.id}/></>
    :evento.plano?<><Plano db={db} evento={evento} dados={dados} salvo={salvo} fechar={fechar}/><ComposicaoValor key={evento.plano.id} db={db} refId={'plan:'+evento.plano.id}/></>
    :<Aviso db={db} evento={evento} dados={dados} salvo={salvo} fechar={fechar}/>}
    {evento.pagina&&<div className="entry-actions"><button type="button" className="secondary-action" onClick={()=>{if(podeFechar()){fechar();ir(evento.pagina!)}}}>Abrir em {evento.pagina}</button></div>}
   </div>
  </div>
 </div>;
}

function Importado({db,evento,dados}:{db:SupabaseClient;evento:Evento;dados:Dados}){
 const a=evento.importado!;
 const [os,O]=useState(false),[anexos,A]=useState<{nome:string;url:string}[]>([]);
 useEffect(()=>{let live=true;void db.from('auvo_historical_tasks').select('payload').eq('auvo_task_id',a.auvoId).maybeSingle().then(r=>{if(!live||r.error||!r.data)return;const p=(r.data as {payload:any}).payload;
  A([...(Array.isArray(p.attachments)?p.attachments:[]).map((x:any,i:number)=>({nome:x.description||'Anexo '+(i+1),url:x.url??x.attachmentUrl})),{nome:'Assinatura',url:p.signatureUrl}].filter(x=>/^https:\/\//.test(x.url??'')))});return()=>{live=false}},[db,a.auvoId]);
 return <>
  <div className="history-aberto"><HistoryEntry a={a} equipment={dados.equipamento} people={dados.pessoa}/></div>
  {anexos.length>0&&<p><strong>Anexos: </strong>{anexos.map((x,i)=><a key={i} href={x.url} target="_blank" rel="noreferrer">{x.nome}{i<anexos.length-1?' · ':''}</a>)}</p>}
  <p className="muted">Atendimento importado do Auvo: somente leitura.</p>
  {a.clientId&&<div className="entry-actions"><button type="button" className="primary" onClick={()=>O(true)}>Emitir OS</button></div>}
  {os&&<MultiOrder db={db} items={[{key:'h:'+a.id,clientId:a.clientId,history:a}]} people={dados.pessoa} onClose={()=>O(false)}/>}
 </>;
}

function usarAcao(){
 const [erro,E]=useState(''),[ocupado,B]=useState(false);
 async function rodar(f:()=>PromiseLike<{error:{message:string}|null}>,depois:()=>void){
  if(ocupado)return;if(!navigator.onLine){E('Conecte-se à internet para alterar.');return}
  B(true);E('');try{const r=await f();if(r.error)E(r.error.message);else depois()}catch(e){E((e as Error).message)}finally{B(false)}
 }
 return {erro,ocupado,rodar};
}

function Plano({db,evento,dados,salvo,fechar}:{db:SupabaseClient;evento:Evento;dados:Dados;salvo:(dia?:string)=>void;fechar:()=>void}){
 const l=evento.plano!,{erro,ocupado,rodar}=usarAcao(),agendado=!!l.appointment_time;
 const nomeCliente=dados.clientes.find(c=>c.id===l.appointment_client)?.name;
 const eq=dados.equipamentos.find(e=>e.id===l.appointment_equipment);
 // A observação é o que sobra do rótulo depois da hora, do cliente e do equipamento.
 const obsAtual=(()=>{const partes=[l.appointment_time?.slice(0,5),nomeCliente,eq?.name,eq?.asset_code].filter(Boolean);let t=l.note as string;for(const p of partes){if(t===p)return '';if(t.startsWith(p+' · '))t=t.slice(String(p).length+3)}return t})();
 const [cliente,C]=useState<string>(l.appointment_client??'');
 const [salvoEm,S]=useState('');
 const tecnicos=dados.tecnicos.some(t=>t.id===l.technician_id)||!l.technician_id?dados.tecnicos:[...dados.tecnicos,{id:l.technician_id,name:dados.pessoa(l.technician_id)}];
 const enviar=(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>;
  void rodar(()=>agendado
   ?db.rpc('pcm_edit_appointment',{p_id:l.id,d:f.d,h:f.h,customer:f.customer,eq:f.eq||null,tech:f.tech,obs:f.obs??''})
   :db.rpc('pcm_set_plan_item',{p_id:l.id,p_day:f.d,p_note:f.obs??'',p_technician:f.tech||null}),()=>{S('Alterações salvas.');salvo(f.d)});
 };
 return <>
  <p><strong>{evento.titulo}</strong></p><p className="muted">Situação: agendado, ainda não executado.</p>
  <form className="servico-form" onSubmit={enviar} onChange={()=>S('')}>
   <label>Dia<input type="date" name="d" required defaultValue={l.day}/></label>
   {agendado&&<label>Hora<input type="time" name="h" required defaultValue={l.appointment_time.slice(0,5)}/></label>}
   <label>Responsável<select name="tech" required={agendado} defaultValue={l.technician_id??''}><option value="">{agendado?'Selecione':'Toda a equipe'}</option>{tecnicos.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
   {agendado&&<><label>Cliente<select name="customer" required value={cliente} onChange={e=>C(e.target.value)}><option value="">Selecione</option>{dados.clientes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label>Equipamento<select name="eq" key={cliente} defaultValue={cliente===l.appointment_client?l.appointment_equipment??'':''}><option value="">Sem equipamento</option>{dados.equipamentos.filter(e=>e.client_id===cliente&&(e.active||e.id===l.appointment_equipment)).map(e=><option key={e.id} value={e.id}>{dados.equipamento(e.id)}</option>)}</select></label></>}
   <label className="servico-largo">{agendado?'Descrição / observação':'Observação'}<textarea name="obs" rows={3} maxLength={agendado?160:200} defaultValue={agendado?obsAtual:l.note}/></label>
   {erro&&<p role="alert" className="servico-largo">{erro}</p>}{salvoEm&&<p role="status" className="servico-largo">{salvoEm}</p>}
   <div className="servico-largo entry-actions"><button type="submit" className="report-primary" disabled={ocupado}>Salvar alterações</button>
   <button type="button" className="danger" disabled={ocupado} onClick={()=>{if(window.confirm('Tirar este serviço da Agenda?'))void rodar(()=>db.rpc('pcm_set_plan_item',{p_id:l.id,p_day:null}),()=>{salvo();fechar()})}}>Tirar da Agenda</button></div>
  </form>
 </>;
}

function Aviso({db,evento,dados,salvo,fechar}:{db:SupabaseClient;evento:Evento;dados:Dados;salvo:()=>void;fechar:()=>void}){
 const r=evento.aviso!,{erro,ocupado,rodar}=usarAcao();
 return <>
  <p style={{whiteSpace:'pre-wrap'}}>{r.message}</p>
  <p className="muted">Aviso ao técnico, aguardando lançamento · {r.service_date.split('-').reverse().join('/')}{r.technician_id?' · '+dados.pessoa(r.technician_id):''}</p>
  <form className="servico-form" onSubmit={e=>{e.preventDefault();const motivo=String(new FormData(e.currentTarget).get('motivo'));void rodar(()=>db.rpc('pcm_cancel_launch_request',{p_id:r.id,p_reason:motivo}),()=>{salvo();fechar()})}}>
   <label className="servico-largo">Motivo do cancelamento<input name="motivo" required maxLength={200}/></label>
   {erro&&<p role="alert" className="servico-largo">{erro}</p>}
   <div className="servico-largo entry-actions"><button type="submit" className="danger" disabled={ocupado}>Cancelar aviso</button></div>
  </form>
 </>;
}
