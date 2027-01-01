import {carimbo,dataHora,ocorrencias,relatos,type PedidoFerramenta,type Recibo} from './controleFerramentas';
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {cachedResult} from './offline';
import {VerFoto} from './FotoFerramenta';
import {termoPendente,ultimas,type Ferramenta,type Registro} from './domain/ferramentas.mjs';

type Dados={ferramentas:Ferramenta[];movimentos:Registro[];equipes:number[];pedidos:PedidoFerramenta[];recebidos:Recibo[];avisos:{tool_id:string;kind:string}[]};
const COLUNAS='id,code,name,serial_number,condition,calibration_due,holder_id,team_id,lost,active,photo_path';

/** O que está com a pessoa ou com a equipe dela. A lista vale sem rede; marcar e avisar precisam de conexão. */
export function MinhasFerramentas({db,owner}:{db:SupabaseClient;owner:string}){
 const [dados,setDados]=useState<Dados>({ferramentas:[],movimentos:[],equipes:[],pedidos:[],recebidos:[],avisos:[]}),[falha,setFalha]=useState(false),[aviso,setAviso]=useState(''),[ocupado,setOcupado]=useState(false),[versao,setVersao]=useState(0);
 const [avisando,setAvisando]=useState<{id:string;tipo:keyof typeof ocorrencias}|null>(null),[nota,setNota]=useState('');
 const [aba,abrir]=useState('');
 useEffect(()=>{
  let vivo=true;
  async function carregar(){
   try{
    const ler=async(chave:string,consulta:()=>PromiseLike<{data:any;error:unknown}>)=>{const r=await cachedResult(db,chave,consulta);if(r.error)throw r.error;return (r.data??[]) as any[]};
    const equipes=(await ler('my-tool-teams',()=>db.from('tool_team_members').select('team_id').eq('profile_id',owner).limit(50))).map(x=>x.team_id as number);
    const minhas=await ler('my-tools',()=>db.from('tools').select(COLUNAS).eq('holder_id',owner).eq('active',true).order('name').limit(200));
    const daEquipe=equipes.length?await ler('my-team-tools',()=>db.from('tools').select(COLUNAS).in('team_id',equipes).eq('active',true).order('name').limit(200)):[];
    const ferramentas=[...minhas,...daEquipe],ids=ferramentas.map(f=>f.id);
    const movimentos=ids.length?await ler('my-tool-moves',()=>db.from('tool_movements').select('id,tool_id,kind,from_id,to_id,from_team,to_team,condition,note,created_at,accepted_at').in('tool_id',ids).order('id',{ascending:false}).limit(1000)):[];
    const pedidos=await ler('my-tool-requests',()=>db.from('tool_requests').select('*').eq('profile_id',owner).order('id',{ascending:false}).limit(200));
    const recebidos=ids.length?await ler('my-tool-stamps',()=>db.from('tool_receipts').select('*').eq('profile_id',owner).order('movement_id',{ascending:false}).limit(1000)):[];
    const avisos=ids.length?await ler('my-tool-reports',()=>db.from('tool_reports').select('tool_id,kind').eq('profile_id',owner).is('resolved_at',null).limit(200)):[];
    if(vivo){setDados({pedidos,ferramentas,movimentos,equipes,recebidos,avisos});setFalha(false)}
   }catch{if(vivo)setFalha(true)}
  }
  void carregar();
  const voltar=()=>void carregar();
  window.addEventListener('online',voltar);window.addEventListener('focus',voltar);
  return()=>{vivo=false;window.removeEventListener('online',voltar);window.removeEventListener('focus',voltar)};
 },[db,owner,versao]);
 async function gravar(funcao:string,args:Record<string,unknown>,feito:string){
  setOcupado(true);
  const {error}=await db.rpc(funcao,args);
  setOcupado(false);setAviso(error?(error.code==='P0001'?error.message+'.':'Não foi possível registrar. Confira a conexão e tente de novo.'):feito);setVersao(v=>v+1);return !error;
 }
 if(falha&&!dados.ferramentas.length)return <p role="alert">Não foi possível consultar as suas ferramentas.</p>;
 const ult=ultimas(dados.movimentos);
 const itens=dados.ferramentas.map(f=>{
  const m=ult.get(f.id),recibo=dados.recebidos.find(r=>r.movement_id===m?.id);
  const falta=!!m&&!recibo&&!f.lost&&!!termoPendente(m)&&(m.to_id===owner||!!m.to_team&&dados.equipes.includes(m.to_team));
  return {f,m,recibo,falta};
 });
 const pendentes=itens.filter(i=>i.falta);
 const lista=aba==='receber'?pendentes:itens;
 const atalhos=[['pedir','Solicitar item',dados.pedidos.filter(p=>p.status==='pendente').length+' em aberto'],['receber','Confirmar recebimento',pendentes.length+' a confirmar'],['meus','Meus itens',itens.length+' com você ou sua equipe']];
 return <section className="panel epi-panel" aria-label="Minhas ferramentas">
  <h3>Ferramentas e equipamentos</h3>
  <div className="epi-tiles">{atalhos.map(([id,titulo,total])=><button key={id} type="button" aria-expanded={aba===id} onClick={()=>{abrir(aba===id?'':id);setAvisando(null);setAviso('');setVersao(v=>v+1)}}><b>{titulo}</b><small>{total}</small></button>)}</div>
  {aviso&&<p role="status">{aviso}</p>}
  {aba==='pedir'&&<>
   <form className="epi-form" onSubmit={async e=>{
    e.preventDefault();const form=e.currentTarget,d=new FormData(form);
    if(await gravar('pcm_request_tool',{p_item:d.get('item'),p_note:d.get('nota')},'Solicitação enviada à gestão.'))form.reset()
   }}>
    <label className="epi-campo">Ferramenta ou equipamento<input name="item" placeholder="Ex.: Furadeira de impacto" required maxLength={120} pattern=".*\S.*"/></label>
    <label className="epi-campo">Observação (opcional)<input name="nota" maxLength={500}/></label>
    <button disabled={ocupado}>Enviar solicitação</button>
   </form>
   {dados.pedidos.map(p=><article className="epi-row" key={p.id}><b>{p.item}</b><small>{dataHora(p.created_at)} · {p.status}{p.note&&' · '+p.note}</small>{p.reply&&<p>Gestão: {p.reply}</p>}</article>)}
  </>}
  {(aba==='meus'||aba==='receber')&&<>
  {!lista.length&&<p>{aba==='receber'?'Nenhum recebimento pendente.':'Nenhum item sob sua responsabilidade.'}</p>}
  {lista.map(({f,m,recibo,falta})=><article className="epi-row" key={f.id} aria-label={f.name}>
   <b>{f.name} · {f.code}</b><small>{[f.serial_number&&'Série '+f.serial_number,f.team_id?'Da equipe':'Com você',f.lost&&'Perda registrada'].filter(Boolean).join(' · ')}</small>
   <VerFoto key={f.photo_path} db={db} caminho={f.photo_path} nome={f.name}/>
   {recibo&&<p>{carimbo(recibo,'você')}</p>}
   {falta&&<button type="button" disabled={ocupado} onClick={async()=>{if(await gravar('pcm_accept_tool',{p_movement:m!.id},'Recebimento confirmado.'))abrir('meus')}}>Confirmar que recebi</button>}
   {!f.lost&&aba==='meus'&&(avisando?.id===f.id?<form className="epi-form" onSubmit={async e=>{
     e.preventDefault();if(await gravar('pcm_report_tool',{p_tool:f.id,p_kind:avisando.tipo,p_note:nota.trim()},'A gestão foi avisada.'))setAvisando(null)
    }}>
    <label className="epi-campo">{ocorrencias[avisando.tipo]} · Observação (opcional)<input maxLength={500} value={nota} onChange={e=>setNota(e.target.value)}/></label>
    <div className="epi-actions"><button disabled={ocupado}>Enviar à gestão</button><button type="button" className="secondary-action" onClick={()=>setAvisando(null)}>Cancelar</button></div>
   </form>:<div className="epi-actions">{(Object.keys(ocorrencias) as (keyof typeof ocorrencias)[]).map(k=>dados.avisos.some(a=>a.tool_id===f.id&&a.kind===k)?<small key={k}>{relatos[k]} · aguardando gestão</small>:<button key={k} type="button" className="secondary-action" disabled={ocupado} onClick={()=>{setAvisando({id:f.id,tipo:k});setNota('');setAviso('')}}>{ocorrencias[k]}</button>)}</div>)}
  </article>)}
  </>}
 </section>;
}
