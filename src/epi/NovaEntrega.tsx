import {useState,type FormEvent} from 'react';
import {diaCivil} from '../domain/calendario.mjs';
import {comPessoa} from '../domain/epi.mjs';
import {eTeste,format,type Dados,type Pedido} from './dados';

type Linha={n:number;catalog_id:number|'';ca:string;unit_code:string;note:string;quantity:number;request_id:number|null;descartar:''|'sim'|'nao'};
let serie=0;
const nova=(x:Partial<Linha>={}):Linha=>({n:++serie,catalog_id:'',ca:'',unit_code:'',note:'',quantity:1,request_id:null,descartar:'',...x});
export type Inicio={pessoa:string;pedido?:Pedido};

export function NovaEntrega({dados,inicio,demo,agir,ocupado,enviado,verCadastrados}:{dados:Dados;inicio:Inicio|null;demo:boolean;ocupado:boolean;enviado:()=>void;verCadastrados:()=>void;agir:(f:string,a:Record<string,unknown>,ok:string,chave?:boolean)=>Promise<boolean>}){
 const hoje=diaCivil(Date.now());
 const doPedido=(p:Pedido)=>nova({catalog_id:p.catalog_id??'',request_id:p.id,quantity:p.quantity});
 const [pessoa,setPessoa]=useState(inicio?.pessoa??''),[linhas,setLinhas]=useState<Linha[]>(()=>[inicio?.pedido?doPedido(inicio.pedido):nova()]);
 const ativos=dados.catalogo.filter(c=>c.active).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const [novoNome,setNovoNome]=useState('');
 const abertos=dados.pedidos.filter(p=>p.profile_id===pessoa&&(p.status==='requested'||p.status==='waiting_stock'));
 /** A última peça deste EPI que a pessoa ainda tem: é ela que se oferece para descartar. */
 const anterior=(catalogo:number|'')=>dados.pedidos.filter(p=>p.profile_id===pessoa&&p.catalog_id===catalogo&&comPessoa(p)>0&&!dados.devolucoes.some(d=>d.request_id===p.id&&d.status==='pending')
  &&!(dados.catalogo.find(c=>c.id===catalogo)?.individual_control&&!p.unit_id)).sort((a,b)=>String(b.received_at).localeCompare(String(a.received_at))||b.id-a.id)[0];
 const mudar=(n:number,m:Partial<Linha>)=>setLinhas(l=>l.map(x=>x.n===n?{...x,...m}:x));
 /** O nome já existente é reaproveitado (e reativado); o novo entra na lista e na primeira linha sem EPI. */
 async function cadastrar(){
  const nome=novoNome.trim();if(!nome)return;
  const c=dados.catalogo.find(x=>x.name.toLocaleLowerCase('pt-BR')===nome.toLocaleLowerCase('pt-BR'));
  if(!c?.active&&!await agir('pcm_epi_catalog_save',c?{p_id:c.id,p_name:c.name,p_category:c.category,p_disposable:c.disposable,p_returnable:c.returnable,p_individual:c.individual_control,p_inspection:c.inspection_required,p_ca_required:c.ca_required,p_active:true}
   :{p_id:null,p_name:nome,p_category:'Outros',p_disposable:false,p_returnable:true,p_individual:false,p_inspection:false,p_ca_required:false,p_active:true},'EPI cadastrado na lista.'))return;
  setNovoNome('');
 }
 async function enviar(e:FormEvent){
  e.preventDefault();
  // Data de hoje e motivo “Outros” (o banco exige um da lista): a tela pede só o que muda de uma entrega para outra.
  const itens=linhas.map(({n,descartar,...l})=>({...l,reason:'Outros'}));
  const descartes=[...new Map(linhas.filter(l=>l.descartar==='sim').map(l=>anterior(l.catalog_id)).filter(Boolean).map(p=>[p.id,p])).values()];
  if(await agir('pcm_epi_deliver_direct',{p_profile:pessoa,p_date:hoje,p_items:itens},linhas.length===1?'Entrega enviada para confirmação de recebimento.':linhas.length+' entregas enviadas para confirmação de recebimento.',true)){
   // Só depois da entrega gravada: se ela falhar, a peça antiga continua com a pessoa.
   for(const p of descartes)if(!await agir('pcm_epi_return_by_manager',{p_request:p.id,p_qty:1,p_condition:'danificado',p_destination:'discarded',p_justification:'Descarte na entrega de um novo',p_unit_code:''},'Entrega enviada e EPI anterior descartado.',true))break;
   setLinhas([nova()]);setPessoa('');enviado()}
 }
 return <form className="epi-form epi-nova" aria-label="Nova entrega de EPI" onSubmit={enviar}>
  <div className="epi-campos">
   <label className="epi-campo">Colaborador<select required value={pessoa} onChange={e=>{setPessoa(e.target.value);setLinhas(l=>l.map(x=>({...x,request_id:null,descartar:''})))}}><option value="">Escolha</option>{dados.pessoas.filter(p=>p.active&&eTeste(p.id)===demo).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  </div>
  {abertos.filter(p=>!linhas.some(l=>l.request_id===p.id)).map(p=><div className="epi-row" key={p.id}><small>Solicitação em aberto: <b>{p.item}</b> · {format(p.requested_at)}</small><button type="button" className="secondary-action" onClick={()=>setLinhas(l=>[...l.filter(x=>x.catalog_id!==''),doPedido(p)])}>Atender nesta entrega</button></div>)}
  {linhas.map((l,i)=>{
   const c=dados.catalogo.find(x=>x.id===l.catalog_id),unidades=c?dados.unidades.filter(u=>u.catalog_id===c.id&&u.state==='available'):[];
   return <fieldset className="epi-item" key={l.n}><legend>EPI {i+1}{l.request_id?' · atende solicitação'+(l.quantity>1?' · '+l.quantity+' un.':''):''}</legend>
    <div className="epi-campos">
     <label className="epi-campo">EPI<select required disabled={!!l.request_id} value={l.catalog_id} onChange={e=>mudar(l.n,{catalog_id:e.target.value?Number(e.target.value):'',unit_code:'',descartar:''})}><option value="">Escolha</option>{ativos.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}{c&&!c.active&&<option value={c.id}>{c.name} (inativo)</option>}</select></label>
     <label className="epi-campo">{c&&!c.ca_required?'CA (se houver)':'CA'}<input inputMode="numeric" pattern="[0-9]{1,10}" maxLength={10} required={!!c?.ca_required&&!(c.individual_control&&unidades.find(u=>u.code===l.unit_code.toUpperCase().trim())?.ca)} value={l.ca} onChange={e=>mudar(l.n,{ca:e.target.value.replace(/\D/g,'')})}/></label>
     {c?.individual_control&&<label className="epi-campo">Identificação individual<input required maxLength={40} list={'epi-un-'+l.n} value={l.unit_code} onChange={e=>mudar(l.n,{unit_code:e.target.value.toUpperCase()})} placeholder="Ex.: CIN-001"/><datalist id={'epi-un-'+l.n}>{unidades.map(u=><option key={u.id} value={u.code}/>)}</datalist></label>}
     <label className="epi-campo">Observação<input maxLength={300} value={l.note} onChange={e=>mudar(l.n,{note:e.target.value})}/></label>
    </div>
    {pessoa&&anterior(l.catalog_id)&&<fieldset className="epi-descarte"><legend>Já tem {anterior(l.catalog_id).item} (recebido em {format(anterior(l.catalog_id).received_at)}). Descartar o anterior?</legend>
     {([['sim','Sim, descartar'],['nao','Não, continua com ele']] as const).map(([v,n])=><label className="epi-marca" key={v}><input type="radio" required name={'descartar-'+l.n} checked={l.descartar===v} onChange={()=>mudar(l.n,{descartar:v})}/>{n}</label>)}
    </fieldset>}
    {linhas.length>1&&<button type="button" className="secondary-action danger" onClick={()=>setLinhas(x=>x.filter(y=>y.n!==l.n))}>Remover este EPI</button>}
   </fieldset>})}
  <div className="epi-actions"><button type="button" className="secondary-action" disabled={linhas.length>=30} onClick={()=>setLinhas(l=>[...l,nova()])}>+ Adicionar outro EPI</button></div>
  <div className="epi-campos">
   <label className="epi-campo">Cadastrar novo EPI na lista<input maxLength={100} value={novoNome} onChange={e=>setNovoNome(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void cadastrar()}}} placeholder="Nome do EPI"/></label>
  </div>
  <div className="epi-actions"><button type="button" className="secondary-action" disabled={ocupado||!novoNome.trim()} onClick={()=>void cadastrar()}>Cadastrar EPI</button><button type="button" className="secondary-action" onClick={verCadastrados}>Editar ou apagar EPIs cadastrados</button></div>
  <button type="submit" className="epi-enviar" disabled={ocupado}>{ocupado?'Enviando…':'ENVIAR PARA CONFIRMAÇÃO DE RECEBIMENTO'}</button>
  <small className="muted">O colaborador só consta como tendo recebido depois de assinar cada item no próprio acesso.</small>
 </form>;
}
