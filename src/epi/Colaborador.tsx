import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {SignaturePad} from '../SignaturePad';
import {subirArquivo,VerAnexos} from '../AnexosSeguranca';
import {comPessoa,CONDICOES,DESTINOS,nomeCondicao,STATUS} from '../domain/epi.mjs';
import {DADOS_MUDARAM,format,mensagem,useAcao,useDados,type Devolucao,type Pedido} from './dados';
import {Assinatura,Detalhes,Selo} from './Comum';
import './epi.css';

const ABRIR='pcm-epi-abrir';
type Visao='request'|'receive'|'meus'|null;

/** Aviso no topo do ambiente do colaborador: só aparece quando há algo para ele fazer. */
export function EpiAviso({db,owner}:{db:SupabaseClient;owner:string}){
 const [n,setN]=useState({assinar:0,respostas:0});
 const ler=useCallback(async()=>{
  try{
   const [a,r]=await Promise.all([
    db.from('epi_requests').select('id').eq('profile_id',owner).eq('status','delivered').limit(100),
    db.from('pcm_epi_returns').select('id').eq('profile_id',owner).in('status',['refused','disputed']).is('seen_at',null).limit(100),
   ]);
   setN({assinar:a.error?0:(a.data??[]).length,respostas:r.error?0:(r.data??[]).length});
  }catch{setN({assinar:0,respostas:0})}
 },[db,owner]);
 useEffect(()=>{void ler();const f=()=>void ler();const t=window.setInterval(f,60000);window.addEventListener('focus',f);window.addEventListener(DADOS_MUDARAM,f);return()=>{window.clearInterval(t);window.removeEventListener('focus',f);window.removeEventListener(DADOS_MUDARAM,f)}},[ler]);
 const abrir=(v:Visao)=>window.dispatchEvent(new CustomEvent(ABRIR,{detail:v}));
 if(!n.assinar&&!n.respostas)return null;
 return <div className="epi-avisos">
  {n.assinar>0&&<button type="button" className="epi-aviso" onClick={()=>abrir('receive')}><b>{n.assinar===1?'1 EPI aguarda sua confirmação':n.assinar+' EPIs aguardam sua confirmação'}</b><small>Marcar recebimento →</small></button>}
  {n.respostas>0&&<button type="button" className="epi-aviso" onClick={()=>abrir('meus')}><b>{n.respostas===1?'A gestão respondeu uma devolução':'A gestão respondeu '+n.respostas+' devoluções'}</b><small>Ver em Meus EPIs →</small></button>}
 </div>;
}

export function EpiOperacional({db,owner}:{db:SupabaseClient;owner:string}){
 const {pedidos,catalogo,devolucoes,erro,carregando,carregar}=useDados(db,owner);
 const {agir,ocupado,aviso,setAviso}=useAcao(db,carregar);
 const [visao,setVisao]=useState<Visao>(null),[marcados,setMarcados]=useState<string[]>([]);
 const [assinando,setAssinando]=useState<number|null>(null),[divergindo,setDivergindo]=useState<number|null>(null),[motivo,setMotivo]=useState(''),[devolvendo,setDevolvendo]=useState<number|null>(null);
 useEffect(()=>{const f=(e:Event)=>{setVisao((e as CustomEvent<Visao>).detail);void carregar();document.querySelector('.epi-panel')?.scrollIntoView({block:'start'})};window.addEventListener(ABRIR,f);return()=>window.removeEventListener(ABRIR,f)},[carregar]);
 const emAndamento=pedidos.filter(p=>p.status==='requested'||p.status==='waiting_stock');
 const abertos=pedidos.filter(p=>p.origin==='request'&&['requested','waiting_stock','delivered','disputed'].includes(p.status));
 const aAssinar=pedidos.filter(p=>p.status==='delivered'),divergentes=pedidos.filter(p=>p.status==='disputed');
 const recebidos=pedidos.filter(p=>p.status==='received'),comigo=recebidos.filter(p=>comPessoa(p)>0);
 // Devolvido ou descartado por inteiro sai da lista principal.
 const baixado=(p:Pedido)=>p.returnable!==false&&comPessoa(p)===0&&!devolucoes.some(d=>d.request_id===p.id&&d.status==='pending');
 const respostas=devolucoes.filter(d=>(d.status==='refused'||d.status==='disputed')&&!d.seen_at);
 const opcoes=catalogo.filter(c=>c.active).map(c=>c.name).sort((a,b)=>a.localeCompare(b,'pt-BR'));
 // Vale também a entrega enviada pela gestão que falta assinar: pedir de novo duplicaria.
 const aguardaAssinatura=(nome:string)=>aAssinar.some(p=>p.item===nome);
 const pendente=(nome:string)=>aguardaAssinatura(nome)||abertos.some(p=>p.item===nome);
 const selecionados=marcados.filter(n=>!pendente(n));
 function abrir(v:Visao){setVisao(visao===v?null:v);setAviso('');setAssinando(null);setDivergindo(null);setDevolvendo(null);void carregar()}
 async function assinar(id:number,png:string){
  const r=await db.rpc('pcm_epi_receive',{p_id:id,p_signature:png});if(r.error)throw Error(r.error.message);
  setAviso('Recebimento assinado e registrado.');await carregar();window.dispatchEvent(new Event(DADOS_MUDARAM));setAssinando(null);
 }
 return <section className="panel epi-panel" aria-label="Equipamentos de proteção individual">
  <h3>Equipamentos de proteção individual</h3>
  <div className="epi-tiles">
   <button type="button" aria-expanded={visao==='request'} onClick={()=>abrir('request')}><b>Solicitar EPI</b><small>{emAndamento.length} em andamento</small></button>
   <button type="button" aria-expanded={visao==='receive'} onClick={()=>abrir('receive')}><b>Marcar recebimento</b><small>{aAssinar.length} para assinar</small></button>
   <button type="button" aria-expanded={visao==='meus'} onClick={()=>abrir('meus')}><b>Meus EPIs</b><small>{comigo.length} com você</small></button>
  </div>
  {respostas.map(d=>{const p=pedidos.find(x=>x.id===d.request_id);return <div className="epi-row epi-atencao" key={d.id} role="status"><b>{d.status==='refused'?'Devolução recusada':'Divergência na devolução'}: {p?.item??'equipamento'}</b><small>{d.justification}</small><small>O equipamento continua sob sua responsabilidade.</small><button type="button" className="secondary-action" disabled={ocupado} onClick={()=>void agir('pcm_epi_return_ack',{p_id:d.id},'')}>Ciente</button></div>})}
  {aviso&&<p role="status">{aviso}</p>}
  {erro&&<p role="alert">Não foi possível consultar os EPIs. {erro} <button type="button" onClick={()=>void carregar()}>Atualizar</button></p>}
  {visao==='request'&&<div className="epi-section"><h4>Selecione os EPIs necessários</h4>
   <div className="epi-options">{opcoes.map(nome=><label key={nome}><input type="checkbox" checked={selecionados.includes(nome)} disabled={pendente(nome)||ocupado||carregando||!!erro} onChange={e=>setMarcados(old=>e.target.checked?[...old,nome]:old.filter(x=>x!==nome))}/><span>{nome}{pendente(nome)&&<small>{aguardaAssinatura(nome)?'Já enviado: assine em Marcar recebimento':'Já solicitado'}</small>}</span></label>)}</div>
   <button className="tech-primary" type="button" disabled={ocupado||carregando||!!erro||!selecionados.length} onClick={async()=>{if(await agir('pcm_epi_request',{p_items:selecionados},'Solicitação enviada à gestão.'))setMarcados([])}}>Enviar solicitação</button>
   {abertos.length>0&&<><h4>Minhas solicitações</h4>{abertos.map(p=><div className="epi-row" key={p.id}><b>{p.item}</b><small>{STATUS[p.status]} · {format(p.requested_at)}</small></div>)}</>}
  </div>}
  {visao==='receive'&&<div className="epi-section"><h4>Entregas para confirmar</h4>
   {!aAssinar.length&&<p>{carregando?'Carregando…':'Nenhum EPI aguardando assinatura.'}</p>}
   {aAssinar.map(p=><article className="epi-row" key={p.id} aria-label={p.item}><b>{p.item}</b><Detalhes p={p}/>
    {assinando===p.id?<><p>Confirmo que recebi fisicamente este EPI, com as informações acima.</p><SignaturePad key={p.id} remote autoOpen title="Assinatura do colaborador" subtitle={'Confirmo que recebi '+p.item+(p.ca?' — CA '+p.ca:'')+' — quantidade '+p.quantity} confirmLabel="Confirmar recebimento" onConfirm={png=>assinar(p.id,png)}/><button type="button" className="secondary-action" onClick={()=>setAssinando(null)}>Cancelar</button></>
    :divergindo===p.id?<form onSubmit={async e=>{e.preventDefault();if(await agir('pcm_epi_dispute',{p_id:p.id,p_reason:motivo},'Divergência enviada à gestão.'))setDivergindo(null)}}><label className="epi-campo">O que está errado? (obrigatório)<textarea required minLength={3} maxLength={300} rows={3} value={motivo} onChange={e=>setMotivo(e.target.value)}/></label><div className="epi-actions"><button type="submit" disabled={ocupado||motivo.trim().length<3}>Enviar divergência</button><button type="button" className="secondary-action" onClick={()=>setDivergindo(null)}>Voltar</button></div></form>
    :<div className="epi-actions"><button type="button" disabled={ocupado} onClick={()=>{setAssinando(p.id);setDivergindo(null);setAviso('')}}>Assinar recebimento</button><button type="button" className="secondary-action danger" disabled={ocupado} onClick={()=>{setDivergindo(p.id);setAssinando(null);setMotivo('');setAviso('')}}>Não recebi / informar divergência</button></div>}
   </article>)}
   {divergentes.map(p=><div className="epi-row" key={p.id}><div className="epi-row-top"><b>{p.item}</b><Selo status={p.status}/></div><small>Você informou: {p.dispute_reason}</small><small>Aguardando a gestão. Este item não consta como recebido.</small></div>)}
   {recebidos.length>0&&<details><summary>Histórico de recebimentos ({recebidos.length})</summary>{recebidos.map(p=><div className="epi-row" key={p.id}><b>{p.item}{p.ca?' · CA '+p.ca:''}</b><small>Assinado em {format(p.received_at)}</small><Assinatura db={db} id={p.id}/></div>)}</details>}
  </div>}
  {visao==='meus'&&<div className="epi-section"><h4>Meus EPIs</h4>
   {!recebidos.length&&<p>{carregando?'Carregando…':'Nenhum EPI recebido ainda.'}</p>}
   {recebidos.filter(p=>!baixado(p)).map(p=>{
    const doItem=devolucoes.filter(d=>d.request_id===p.id),aberta=doItem.find(d=>d.status==='pending'),resta=comPessoa(p);
    const situacao=!p.returnable?'Entregue (não é devolvido)':aberta?'Devolução pendente':resta===0?'Devolvido':p.returned_qty?'Com você (devolvido em parte)':'Com você';
    return <article className="epi-row" key={p.id} aria-label={p.item}><div className="epi-row-top"><b>{p.item}</b><span className={'epi-status '+(aberta?'requested':'received')}>{situacao}</span></div>
     <small>{[p.ca&&'CA '+p.ca,p.unit_code&&'Identificação '+p.unit_code,'Qtd. '+(p.returnable?resta:p.quantity),'Recebido em '+format(p.received_at)].filter(Boolean).join(' · ')}</small>
     {doItem.map(d=><HistoricoDevolucao key={d.id} db={db} d={d}/>)}
     {p.returnable&&resta>0&&!aberta&&(devolvendo===p.id?<Devolver db={db} owner={owner} p={p} fechar={()=>setDevolvendo(null)} feito={async()=>{setDevolvendo(null);setAviso('Devolução pendente: entregue o equipamento à gestão para confirmação.');await carregar()}}/>:<button type="button" onClick={()=>{setDevolvendo(p.id);setAviso('')}}>Devolver EPI</button>)}
    </article>})}
   {recebidos.some(baixado)&&<details><summary>Devolvidos ou descartados ({recebidos.filter(baixado).length})</summary>{recebidos.filter(baixado).map(p=><article className="epi-row" key={p.id} aria-label={p.item}><b>{p.item}{p.ca?' · CA '+p.ca:''}</b><small>Recebido em {format(p.received_at)}</small>{devolucoes.filter(d=>d.request_id===p.id).map(d=><HistoricoDevolucao key={d.id} db={db} d={d}/>)}</article>)}</details>}
  </div>}
 </section>
}
function HistoricoDevolucao({db,d}:{db:SupabaseClient;d:Devolucao}){
 if(d.by_manager)return <div className="epi-sub"><small>{d.condition==='perda'?'Perda registrada':'Devolução registrada'} pela gestão em {format(d.resolved_at)} · {d.received_quantity} un. · {d.reason}</small></div>;
 const texto=d.status==='pending'?'Aguardando confirmação da gestão':d.status==='confirmed'?'Confirmada em '+format(d.resolved_at)+' · '+d.received_quantity+' un. · '+DESTINOS[d.destination!]:(d.status==='refused'?'Recusada':'Divergência')+' em '+format(d.resolved_at)+': '+d.justification;
 return <div className="epi-sub"><small>Devolução pedida em {format(d.requested_at)} · {d.quantity} un. · {CONDICOES[d.condition]}</small><small>{texto}</small>{d.photo_path&&<VerAnexos db={db} bucket="pcm-epi" anexos={[{id:d.id,path:d.photo_path}]}/>}</div>;
}
function Devolver({db,owner,p,fechar,feito}:{db:SupabaseClient;owner:string;p:Pedido;fechar:()=>void;feito:()=>Promise<void>}){
 const resta=comPessoa(p);
 const [q,setQ]=useState(String(resta)),[condicao,setCondicao]=useState(''),[motivo,setMotivo]=useState(''),[obs,setObs]=useState(''),[foto,setFoto]=useState<File|null>(null),[enviando,setEnviando]=useState(false),[erro,setErro]=useState('');
 const chave=useRef<{de:string;id:string}|null>(null);
 async function enviar(e:FormEvent){
  e.preventDefault();if(enviando)return;setEnviando(true);setErro('');
  const campos={p_request:p.id,p_qty:Number(q),p_condition:condicao,p_reason:motivo,p_note:obs};
  // A chave vem do conteúdo: reenvio igual não duplica; qualquer mudança (inclusive a foto) é outra operação.
  const de=JSON.stringify([campos,foto&&[foto.name,foto.size,foto.lastModified]]);
  if(chave.current?.de!==de)chave.current={de,id:crypto.randomUUID()};
  const args={p_key:chave.current.id,...campos};
  try{
   if(foto)await subirArquivo(db,'pcm-epi',owner,foto,caminho=>db.rpc('pcm_epi_return',{...args,p_photo:caminho}));
   else{const r=await db.rpc('pcm_epi_return',{...args,p_photo:null});if(r.error)throw r.error}
   window.dispatchEvent(new Event(DADOS_MUDARAM));await feito();
  }catch(x){setErro(mensagem(x))}finally{setEnviando(false)}
 }
 return <form className="epi-form" aria-label={'Devolver '+p.item} onSubmit={enviar}>
  <b>Devolver: {p.item}{p.unit_code?' · '+p.unit_code:''}</b>
  <label className="epi-campo">Quantidade<input type="number" inputMode="numeric" min={1} max={resta} required value={q} onChange={e=>setQ(e.target.value)}/></label>
  <label className="epi-campo">Condição<select required value={condicao} onChange={e=>setCondicao(e.target.value)}><option value="">Escolha</option>{Object.entries(CONDICOES).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
  <label className="epi-campo">Motivo<input required minLength={3} maxLength={200} value={motivo} onChange={e=>setMotivo(e.target.value)} placeholder="Ex.: substituição, desligamento"/></label>
  <label className="epi-campo">Observações<textarea rows={2} maxLength={300} value={obs} onChange={e=>setObs(e.target.value)}/></label>
  <label className="epi-campo">Foto (opcional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFoto(e.target.files?.[0]??null)}/></label>
  {erro&&<p role="alert">{erro}</p>}
  <div className="epi-actions"><button type="submit" disabled={enviando||!condicao||motivo.trim().length<3}>{enviando?'Enviando…':'Enviar devolução'}</button><button type="button" className="secondary-action" onClick={fechar}>Cancelar</button></div>
 </form>;
}
export function FichaEpi({db,owner}:{db:SupabaseClient;owner:string}){
 const [ocupado,setOcupado]=useState(false),[erro,setErro]=useState('');
 async function baixar(){
  setOcupado(true);setErro('');
  try{const {baixarFichaEpi}=await import('../fichaPdf');await baixarFichaEpi(db,owner,nome=>'Ficha EPI - '+nome)}
  catch(e){setErro(mensagem(e))}finally{setOcupado(false)}
 }
 return <div><button type="button" className="secondary-action" disabled={ocupado} onClick={baixar}>{ocupado?'Gerando…':'Baixar ficha de EPI'}</button>{erro&&<p role="alert">{erro}</p>}</div>
}
