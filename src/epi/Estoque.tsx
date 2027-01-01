import {useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {CONDICOES,DESTINOS,destinosDe,MOVIMENTOS,nomeCondicao,resumoEstoque,SITUACOES} from '../domain/epi.mjs';
import {format,type Dados,type Item,type Unidade} from './dados';
import {Assinatura} from './Comum';

type Agir=(f:string,a:Record<string,unknown>,ok:string,chave?:boolean)=>Promise<boolean>;
type Props={db:SupabaseClient;dados:Dados;agir:Agir;ocupado:boolean;nome:(id:string|null)=>string};
const COLUNAS=[['available','Disponível'],['reserved','Reservado para entrega'],['with_employee','Com funcionários'],['return_pending','Devolução pendente'],['cleaning','Higienização'],['inspection','Inspeção'],['maintenance','Manutenção'],['segregated','Segregado'],['discarded','Descartes']] as const;

export function Estoque({db,dados,agir,ocupado,nome,situacao,setSituacao}:Props&{situacao:string;setSituacao:(s:string)=>void}){
 const [acao,setAcao]=useState<{tipo:'entrada'|'ajuste'|'mover';item?:Item}|null>(null),[busca,setBusca]=useState(''),[aberta,setAberta]=useState<number|null>(null);
 const resumo=resumoEstoque(dados.catalogo,dados.saldos,dados.unidades,dados.pedidos,dados.devolucoes);
 const linhas=resumo.filter(r=>situacao?(r as any)[situacao]>0:r.total+r.discarded>0);
 const q=busca.trim().toUpperCase();
 const unidades=dados.unidades.filter(u=>q?u.code.includes(q):aberta===u.id||(!!situacao&&u.state===situacao));
 const nomeItem=(id:number)=>dados.catalogo.find(c=>c.id===id)?.name??'';
 return <>
  <div className="epi-actions"><button type="button" onClick={()=>setAcao({tipo:'entrada'})}>+ Entrada no estoque</button></div>
  <div className="epi-campos">
   <label className="epi-campo">Situação<select value={situacao} onChange={e=>setSituacao(e.target.value)}><option value="">Todas</option>{COLUNAS.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
   <label className="epi-campo">Buscar unidade<input type="search" value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Ex.: CIN-001"/></label>
  </div>
  {acao&&<Movimentar key={acao.tipo+(acao.item?.id??'')} dados={dados} acao={acao} agir={agir} ocupado={ocupado} fechar={()=>setAcao(null)}/>}
  {!!q&&!unidades.length&&<p>Nenhuma unidade com essa identificação.</p>}
  {unidades.map(u=><article className="epi-row" key={u.id} aria-label={'Unidade '+u.code}><div className="epi-row-top"><div><b>{u.code}</b><small>{nomeItem(u.catalog_id)}</small></div><span className="epi-status">{SITUACOES[u.state]}</span></div>
   <small>{u.holder_id?'Com '+nome(u.holder_id):'Na empresa'}</small>
   <button type="button" className="secondary-action" aria-expanded={aberta===u.id} onClick={()=>setAberta(aberta===u.id?null:u.id)}>{aberta===u.id?'Fechar histórico':'Histórico completo'}</button>
   {aberta===u.id&&<Historia db={db} dados={dados} u={u} nome={nome}/>}
  </article>)}
  {!linhas.length&&<p>{situacao?'Nada nesta situação.':'Nenhum item com movimentação ainda.'}</p>}
  {linhas.map(r=><article className="epi-row" key={r.item.id} aria-label={'Estoque de '+r.item.name}><div className="epi-row-top"><div><b>{r.item.name}</b><small>{r.item.category}{!r.item.active&&' · inativo'}</small></div><span className="epi-status">Total em controle: {r.total}</span></div>
   <div className="epi-saldos">{COLUNAS.filter(([v])=>r[v]>0||v==='available').map(([v,n])=><span key={v}>{n}<b>{r[v]}</b></span>)}</div>
   <div className="epi-actions"><button type="button" className="secondary-action" onClick={()=>setAcao({tipo:'mover',item:r.item})}>Higienizar, inspecionar, liberar ou descartar</button>{!r.item.individual_control&&<button type="button" className="secondary-action" onClick={()=>setAcao({tipo:'ajuste',item:r.item})}>Ajustar saldo</button>}</div>
  </article>)}
 </>;
}
function Movimentar({dados,acao,agir,ocupado,fechar}:{dados:Dados;acao:{tipo:'entrada'|'ajuste'|'mover';item?:Item};agir:Agir;ocupado:boolean;fechar:()=>void}){
 const [id,setId]=useState<number|''>(acao.item?.id??''),[q,setQ]=useState('1'),[codigos,setCodigos]=useState(''),[fab,setFab]=useState(''),[modelo,setModelo]=useState(''),[tam,setTam]=useState(''),[ca,setCa]=useState(''),[obs,setObs]=useState(''),[origem,setOrigem]=useState(''),[dest,setDest]=useState(''),[unidade,setUnidade]=useState<number|''>('');
 const c=dados.catalogo.find(x=>x.id===id);
 // Situações de onde há o que mover, para este item.
 const doItem=dados.unidades.filter(u=>u.catalog_id===id);
 const origens=Object.keys(DESTINOS).filter(s=>s!=='discarded'&&(c?.individual_control?doItem.some(u=>u.state===s):dados.saldos.some(x=>x.catalog_id===id&&x.state===s&&x.quantity>0)));
 async function enviar(e:FormEvent){
  e.preventDefault();let ok=false;
  if(acao.tipo==='entrada')ok=await agir('pcm_epi_entry',{p_catalog:id,p_qty:c?.individual_control?null:Number(q),p_codes:c?.individual_control?codigos.split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean):null,p_manufacturer:fab,p_model:modelo,p_size:tam,p_ca:ca,p_note:obs},'Entrada registrada.',true);
  else if(acao.tipo==='ajuste')ok=await agir('pcm_epi_adjust',{p_catalog:id,p_delta:Number(q),p_reason:obs},'Ajuste registrado.',true);
  else ok=await agir('pcm_epi_move',{p_catalog:id,p_unit:c?.individual_control?unidade:null,p_from:origem,p_to:dest,p_qty:c?.individual_control?1:Number(q),p_note:obs},'Movimentação registrada.',true);
  if(ok)fechar();
 }
 const titulo={entrada:'Entrada no estoque',ajuste:'Ajuste justificado',mover:'Mudar situação'}[acao.tipo];
 return <form className="epi-form" aria-label={titulo} onSubmit={enviar}><h4>{titulo}{acao.item?': '+acao.item.name:''}</h4><div className="epi-campos">
  {!acao.item&&<label className="epi-campo">Tipo de EPI<select required value={id} onChange={e=>setId(e.target.value?Number(e.target.value):'')}><option value="">Escolha</option>{dados.catalogo.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
  {acao.tipo==='entrada'&&<>{c?.individual_control?<label className="epi-campo">Identificações (uma por linha)<textarea required rows={3} value={codigos} onChange={e=>setCodigos(e.target.value.toUpperCase())} placeholder={'CIN-001\nCIN-002'}/></label>:<label className="epi-campo">Quantidade<input type="number" min={1} max={10000} required value={q} onChange={e=>setQ(e.target.value)}/></label>}
   {c?.individual_control&&<><label className="epi-campo">Fabricante<input maxLength={100} value={fab} onChange={e=>setFab(e.target.value)}/></label><label className="epi-campo">Modelo<input maxLength={100} value={modelo} onChange={e=>setModelo(e.target.value)}/></label><label className="epi-campo">Tamanho<input maxLength={40} value={tam} onChange={e=>setTam(e.target.value)}/></label><label className="epi-campo">CA<input inputMode="numeric" maxLength={10} value={ca} onChange={e=>setCa(e.target.value.replace(/\D/g,''))}/></label></>}
   <label className="epi-campo">Observação<input maxLength={300} value={obs} onChange={e=>setObs(e.target.value)}/></label></>}
  {acao.tipo==='ajuste'&&<><label className="epi-campo">Diferença no disponível (use − para baixar)<input type="number" required value={q} onChange={e=>setQ(e.target.value)}/></label><label className="epi-campo">Justificativa<input required minLength={3} maxLength={300} value={obs} onChange={e=>setObs(e.target.value)}/></label></>}
  {acao.tipo==='mover'&&<><label className="epi-campo">De<select required value={origem} onChange={e=>{setOrigem(e.target.value);setDest('');setUnidade('')}}><option value="">Escolha</option>{origens.map(s=><option key={s} value={s}>{DESTINOS[s]}</option>)}</select></label>
   {c?.individual_control?<label className="epi-campo">Unidade<select required value={unidade} onChange={e=>setUnidade(Number(e.target.value))}><option value="">Escolha</option>{doItem.filter(u=>u.state===origem).map(u=><option key={u.id} value={u.id}>{u.code}</option>)}</select></label>:<label className="epi-campo">Quantidade<input type="number" min={1} required value={q} onChange={e=>setQ(e.target.value)}/></label>}
   <label className="epi-campo">Para<select required value={dest} onChange={e=>setDest(e.target.value)}><option value="">Escolha</option>{destinosDe(origem,!!c?.inspection_required).map(s=><option key={s} value={s}>{s==='available'?'Liberar (disponível)':DESTINOS[s]}</option>)}</select></label>
   <label className="epi-campo">{dest==='available'||dest==='discarded'?'Justificativa':'Observação'}<input required={dest==='available'||dest==='discarded'} minLength={dest==='available'||dest==='discarded'?3:undefined} maxLength={300} value={obs} onChange={e=>setObs(e.target.value)}/></label></>}
  </div>
  {acao.tipo==='mover'&&!origens.length&&<p>Não há saldo deste item na empresa.</p>}
  <div className="epi-actions"><button type="submit" disabled={ocupado||!id}>Registrar</button><button type="button" className="secondary-action" onClick={fechar}>Cancelar</button></div>
 </form>;
}
function Historia({db,dados,u,nome}:{db:SupabaseClient;dados:Dados;u:Unidade;nome:Props['nome']}){
 const movimentos=dados.movimentos.filter(m=>m.unit_id===u.id);
 // Recibo anterior ao controle individual não tem unit_id: a ligação está na movimentação da devolução.
 const ligadas=new Set(movimentos.map(m=>m.request_id));
 const entregas=dados.pedidos.filter(p=>p.unit_id===u.id||ligadas.has(p.id)).sort((a,b)=>b.id-a.id);
 return <div className="epi-sub">
  <small>{[u.manufacturer,u.model,u.size&&'Tam. '+u.size,u.ca&&'CA '+u.ca].filter(Boolean).join(' · ')||'Sem fabricante ou modelo cadastrado'}</small>
  {entregas.map(p=><div className="epi-sub" key={p.id}><b>Entrega para {nome(p.profile_id)}</b><small>Entregue em {format(p.delivered_at)} por {nome(p.delivered_by)}</small>
   <small>{p.received_at?'Recebido e assinado por '+nome(p.received_by??p.profile_id)+' em '+format(p.received_at):p.status==='cancelled'?'Cancelada: '+p.cancel_reason:'Sem assinatura'}</small>
   {p.received_at&&<Assinatura db={db} id={p.id}/>}
   {dados.devolucoes.filter(d=>d.request_id===p.id).map(d=><small key={d.id}>{d.by_manager?(d.condition==='perda'?'Perda':'Devolução')+' registrada pela gestão: '+nome(d.resolved_by)+' em '+format(d.resolved_at)+' · '+nomeCondicao(d.condition)+' · '+DESTINOS[d.destination!]+' · '+d.reason:<>Devolução pedida em {format(d.requested_at)} ({CONDICOES[d.condition]}){d.status==='confirmed'?' · confirmada por '+nome(d.resolved_by)+' em '+format(d.resolved_at)+' · constatado: '+CONDICOES[d.found_condition!]+' · '+DESTINOS[d.destination!]:d.status==='pending'?' · aguardando confirmação':' · '+(d.status==='refused'?'recusada':'divergência')+' por '+nome(d.resolved_by)+': '+d.justification}</>}</small>)}
  </div>)}
  <b>Movimentações</b>{movimentos.map(m=><small key={m.id}>{format(m.at)} · {MOVIMENTOS[m.kind]??m.kind}{m.to_state&&' → '+SITUACOES[m.to_state]} · {nome(m.actor)}{m.note&&' · '+m.note}</small>)}
 </div>;
}
