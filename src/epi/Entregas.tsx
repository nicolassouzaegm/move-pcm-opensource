import {useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {VerAnexos} from '../AnexosSeguranca';
import {comPessoa,CONDICOES,DESTINOS,destinoSugerido,destinosDaDevolucao,nomeCondicao} from '../domain/epi.mjs';
import {format,type Dados,type Devolucao,type Pedido} from './dados';
import {Detalhes,Selo} from './Comum';

type Agir=(f:string,a:Record<string,unknown>,ok:string,chave?:boolean)=>Promise<boolean>;
type Props={dados:Dados;pedidos:Pedido[];agir:Agir;ocupado:boolean;nome:(id:string|null)=>string};

/** Pede a justificativa na própria linha, sem janela do navegador. */
function Justificar({rotulo,confirmar,ocupado,cancelar}:{rotulo:string;ocupado:boolean;cancelar:()=>void;confirmar:(t:string)=>void}){
 const [t,setT]=useState('');
 return <form className="epi-form" onSubmit={e=>{e.preventDefault();confirmar(t)}}><label className="epi-campo">{rotulo}<textarea required minLength={3} maxLength={300} rows={2} value={t} onChange={e=>setT(e.target.value)}/></label><div className="epi-actions"><button type="submit" disabled={ocupado||t.trim().length<3}>Confirmar</button><button type="button" className="secondary-action" onClick={cancelar}>Voltar</button></div></form>;
}
export function Solicitacoes({pedidos,agir,ocupado,nome,atender}:Props&{atender:(p:Pedido)=>void}){
 const abertos=pedidos.filter(p=>p.status==='requested'||p.status==='waiting_stock');
 if(!abertos.length)return <p>Nenhuma solicitação em aberto.</p>;
 return <>{abertos.map(p=><article className="epi-row" key={p.id} aria-label={p.item+' — '+nome(p.profile_id)}><div className="epi-row-top"><div><b>{p.item}</b><small>{nome(p.profile_id)}</small></div><Selo status={p.status}/></div><small>Solicitado em {format(p.requested_at)}</small>
  <div className="epi-actions"><button type="button" disabled={ocupado} onClick={()=>atender(p)}>Entregar</button>{p.status==='requested'&&<button type="button" className="secondary-action" disabled={ocupado} onClick={()=>void agir('pcm_epi_stock',{p_id:p.id},'Solicitação mantida na fila de estoque.')}>Aguardando estoque</button>}<button type="button" className="secondary-action danger" disabled={ocupado} onClick={()=>{if(window.confirm('Anular a solicitação de '+p.item+' de '+nome(p.profile_id)+'?'))void agir('pcm_epi_cancel',{p_id:p.id,p_reason:'Solicitação anulada pela gestão'},'Solicitação anulada.')}}>Anular</button></div>
 </article>)}</>;
}
export function Aguardando({pedidos,agir,ocupado,nome}:Props){
 const [aberto,setAberto]=useState<number|null>(null);
 const lista=pedidos.filter(p=>p.status==='disputed'||p.status==='delivered').sort((a,b)=>Number(b.status==='disputed')-Number(a.status==='disputed'));
 if(!lista.length)return <p>Nenhuma entrega aguardando assinatura.</p>;
 return <>{lista.map(p=><article className={'epi-row'+(p.status==='disputed'?' epi-atencao':'')} key={p.id} aria-label={p.item+' — '+nome(p.profile_id)}><div className="epi-row-top"><div><b>{p.item}</b><small>{nome(p.profile_id)}</small></div><Selo status={p.status}/></div>
  <Detalhes p={p}/><small>Entregue por {nome(p.delivered_by)}</small>
  {p.status==='disputed'&&<p>Divergência: {p.dispute_reason}</p>}
  {aberto===p.id?<Justificar rotulo="Motivo do cancelamento" ocupado={ocupado} cancelar={()=>setAberto(null)} confirmar={async t=>{if(await agir('pcm_epi_cancel',{p_id:p.id,p_reason:t},'Entrega cancelada.'))setAberto(null)}}/>
  :<div className="epi-actions">{p.status==='disputed'&&<button type="button" disabled={ocupado} onClick={()=>void agir('pcm_epi_resend',{p_id:p.id,p_note:''},'Entrega reenviada para confirmação.')}>Reenviar para confirmação</button>}<button type="button" className="secondary-action danger" disabled={ocupado} onClick={()=>setAberto(p.id)}>Cancelar entrega</button></div>}
 </article>)}</>;
}
export function Devolucoes({db,dados,pedidos,agir,ocupado,nome}:Props&{db:SupabaseClient}){
 const meus=new Map(pedidos.map(p=>[p.id,p]));
 const lista=dados.devolucoes.filter(d=>d.status==='pending'&&meus.has(d.request_id));
 return <><h4>DEVOLUÇÕES PENDENTES</h4>{!lista.length&&<p>Nenhuma devolução aguardando confirmação.</p>}{lista.map(d=>{const p=meus.get(d.request_id)!;const item=dados.catalogo.find(c=>c.id===p.catalog_id);return <Pendente key={d.id} db={db} d={d} p={p} exige={!!item?.inspection_required} identificar={!!item?.individual_control&&!p.unit_id} agir={agir} ocupado={ocupado} nome={nome}/>})}</>;
}
/** Entrega anterior ao controle individual: a peça ganha a identificação ao voltar. */
function Identificar({valor,mudar}:{valor:string;mudar:(v:string)=>void}){
 return <label className="epi-campo">Identificação individual<input required maxLength={40} value={valor} onChange={e=>mudar(e.target.value.toUpperCase())} placeholder="Ex.: CIN-001"/></label>;
}
function Pendente({db,d,p,exige,identificar,agir,ocupado,nome}:{db:SupabaseClient;d:Devolucao;p:Pedido;identificar:boolean;exige:boolean;agir:Agir;ocupado:boolean;nome:Props['nome']}){
 const [modo,setModo]=useState<''|'confirmar'|'refused'|'disputed'>(''),[q,setQ]=useState(String(d.quantity)),[condicao,setCondicao]=useState(d.condition),[destino,setDestino]=useState(()=>destinoSugerido(d.condition,exige)),[obs,setObs]=useState(''),[codigo,setCodigo]=useState('');
 async function confirmar(e:FormEvent){e.preventDefault();await agir('pcm_epi_return_confirm',{p_id:d.id,p_qty:Number(q),p_condition:condicao,p_destination:destino,p_note:obs,p_unit_code:codigo},'Devolução confirmada.',true)}
 return <article className="epi-row" aria-label={p.item+' — '+nome(d.profile_id)}><div className="epi-row-top"><div><b>{p.item}</b><small>{nome(d.profile_id)}</small></div><span className="epi-status requested">Devolução pendente</span></div>
  <small>{[p.ca&&'CA '+p.ca,p.unit_code&&'Identificação '+p.unit_code,'Qtd. '+d.quantity].filter(Boolean).join(' · ')}</small>
  <small>Entrega original: {format(p.delivered_at)} · Pedido de devolução: {format(d.requested_at)}</small>
  <small>Condição informada: {CONDICOES[d.condition]} · Motivo: {d.reason}</small>{d.note&&<small>Obs.: {d.note}</small>}
  {d.photo_path&&<VerAnexos db={db} bucket="pcm-epi" anexos={[{id:d.id,path:d.photo_path}]}/>}
  {modo==='confirmar'?<form className="epi-form" aria-label={'Confirmar devolução de '+p.item} onSubmit={confirmar}>
    <div className="epi-campos">
     <label className="epi-campo">Quantidade recebida<input type="number" min={1} max={d.quantity} required value={q} onChange={e=>setQ(e.target.value)}/></label>
     <label className="epi-campo">Condição constatada<select value={condicao} onChange={e=>{setCondicao(e.target.value);setDestino(destinoSugerido(e.target.value,exige))}}>{Object.entries(CONDICOES).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
     <label className="epi-campo">Destino<select value={destino} onChange={e=>setDestino(e.target.value)}>{destinosDaDevolucao(condicao,exige).map(v=><option key={v} value={v}>{DESTINOS[v]}</option>)}</select></label>
     {identificar&&<Identificar valor={codigo} mudar={setCodigo}/>}
     <label className="epi-campo">Observações<input maxLength={300} value={obs} onChange={e=>setObs(e.target.value)}/></label>
    </div>
    <div className="epi-actions"><button type="submit" disabled={ocupado}>Registrar recebimento físico</button><button type="button" className="secondary-action" onClick={()=>setModo('')}>Voltar</button></div></form>
   :modo?<Justificar rotulo={modo==='refused'?'Justificativa da recusa':'Qual é a divergência?'} ocupado={ocupado} cancelar={()=>setModo('')} confirmar={t=>void agir('pcm_epi_return_reject',{p_id:d.id,p_kind:modo,p_reason:t},modo==='refused'?'Devolução recusada. O colaborador foi avisado.':'Divergência registrada. O colaborador foi avisado.')}/>
   :<div className="epi-actions"><button type="button" disabled={ocupado} onClick={()=>setModo('confirmar')}>Confirmar recebimento físico</button><button type="button" className="secondary-action danger" disabled={ocupado} onClick={()=>setModo('refused')}>Recusar devolução</button><button type="button" className="secondary-action" disabled={ocupado} onClick={()=>setModo('disputed')}>Informar divergência</button></div>}
 </article>;
}
export function ComFuncionarios({dados,pedidos,agir,ocupado,nome}:Props){
 const [baixa,setBaixa]=useState<{id:number;perda:boolean}|null>(null);
 const pendentes=new Set(dados.devolucoes.filter(d=>d.status==='pending').map(d=>d.request_id));
 const fora=pedidos.filter(p=>comPessoa(p)>0);
 const pessoas=[...new Set(fora.map(p=>p.profile_id))].sort((a,b)=>nome(a).localeCompare(nome(b),'pt-BR'));
 const inativo=(id:string)=>dados.pessoas.some(x=>x.id===id&&!x.active);
 if(!pessoas.length)return <p>Nenhum EPI retornável com funcionários.</p>;
 return <>{pessoas.map(id=><details className="epi-row" key={id}><summary><b>{nome(id)}</b>{inativo(id)&&' (inativo)'} · {fora.filter(p=>p.profile_id===id).reduce((n,p)=>n+comPessoa(p),0)} item(ns)</summary>
  {fora.filter(p=>p.profile_id===id).map(p=>{const item=dados.catalogo.find(c=>c.id===p.catalog_id);return <article className="epi-sub" key={p.id} aria-label={p.item+' — '+nome(id)}><b>{p.item}</b><small>{[p.ca&&'CA '+p.ca,p.unit_code,'Qtd. '+comPessoa(p),'Recebido em '+format(p.received_at)].filter(Boolean).join(' · ')}</small>
   {pendentes.has(p.id)?<small>Devolução pendente: confirme ou recuse em Devoluções pendentes.</small>
    :baixa?.id===p.id?<Baixa key={String(baixa.perda)} p={p} perda={baixa.perda} exige={!!item?.inspection_required} identificar={!!item?.individual_control&&!p.unit_id} agir={agir} ocupado={ocupado} fechar={()=>setBaixa(null)}/>
    :<div className="epi-actions"><button type="button" className="secondary-action" disabled={ocupado} onClick={()=>setBaixa({id:p.id,perda:false})}>Registrar devolução</button>{!(item?.individual_control&&!p.unit_id)&&<button type="button" className="secondary-action danger" disabled={ocupado} onClick={()=>{if(window.confirm('Descartar '+p.item+' de '+nome(id)+'? Sai dos EPIs da pessoa.'))void agir('pcm_epi_return_by_manager',{p_request:p.id,p_qty:comPessoa(p),p_condition:'danificado',p_destination:'discarded',p_justification:'Descarte',p_unit_code:''},'EPI descartado.',true)}}>Descartar</button>}<button type="button" className="secondary-action danger" disabled={ocupado} onClick={()=>setBaixa({id:p.id,perda:true})}>Registrar perda</button></div>}
  </article>})}
 </details>)}</>;
}
/** Baixa feita pela gestão, sem pedido do colaborador. */
function Baixa({p,perda,exige,identificar,agir,ocupado,fechar}:{p:Pedido;perda:boolean;exige:boolean;identificar:boolean;agir:Agir;ocupado:boolean;fechar:()=>void}){
 const [q,setQ]=useState(String(identificar?1:comPessoa(p))),[condicao,setCondicao]=useState(perda?'perda':''),[destino,setDestino]=useState(perda?'discarded':''),[motivo,setMotivo]=useState(''),[codigo,setCodigo]=useState('');
 async function enviar(e:FormEvent){e.preventDefault();if(await agir('pcm_epi_return_by_manager',{p_request:p.id,p_qty:Number(q),p_condition:condicao,p_destination:destino,p_justification:motivo,p_unit_code:codigo},perda?'Perda registrada.':'Devolução registrada pela gestão.',true))fechar()}
 const titulo=(perda?'Registrar perda de ':'Registrar devolução de ')+p.item;
 return <form className="epi-form" aria-label={titulo} onSubmit={enviar}><b>{titulo}</b>
  <div className="epi-campos">
   <label className="epi-campo">Quantidade<input type="number" min={1} max={identificar?1:comPessoa(p)} required value={q} onChange={e=>setQ(e.target.value)}/></label>
   {perda?<small>Condição: {nomeCondicao('perda')} · destino: {DESTINOS.discarded}</small>:<>
    <label className="epi-campo">Condição constatada<select required value={condicao} onChange={e=>{setCondicao(e.target.value);setDestino(destinoSugerido(e.target.value,exige))}}><option value="">Escolha</option>{Object.entries(CONDICOES).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
    <label className="epi-campo">Destino<select required value={destino} onChange={e=>setDestino(e.target.value)}><option value="">Escolha</option>{destinosDaDevolucao(condicao,exige).map(v=><option key={v} value={v}>{DESTINOS[v]}</option>)}</select></label></>}
   {identificar&&<Identificar valor={codigo} mudar={setCodigo}/>}
   <label className="epi-campo">Justificativa<input required minLength={3} maxLength={200} value={motivo} onChange={e=>setMotivo(e.target.value)}/></label>
  </div>
  <small className="muted">Fica registrado como feito pela gestão, sem assinatura do colaborador.</small>
  <div className="epi-actions"><button type="submit" disabled={ocupado||motivo.trim().length<3}>{perda?'Confirmar perda':'Confirmar devolução'}</button><button type="button" className="secondary-action" onClick={fechar}>Voltar</button></div>
 </form>;
}
